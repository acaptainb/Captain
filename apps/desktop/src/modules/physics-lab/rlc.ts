/**
 * Series RLC step response (doc 03 §06). Deterministic, computed two ways:
 * a fourth-order Runge–Kutta integration and the exact closed-form solution,
 * so every run checks itself (the UI shows the largest disagreement).
 *
 * Circuit: a DC source Vs switched on at t = 0 in series with R, L and C.
 *   L di/dt + R i + v_C = Vs,   C dv_C/dt = i
 * Initial conditions: v_C(0) = V0, i(0) = I0.
 * With x = v_C − Vs:  x'' + 2α x' + ω0² x = 0,  α = R/(2L),  ω0 = 1/√(LC).
 * Assumptions (shown in the UI): ideal components, ideal source, no
 * parasitic resistance/capacitance, lumped-element model.
 */

export interface RlcParams {
  /** Ω */
  R: number;
  /** H */
  L: number;
  /** F */
  C: number;
  /** Source voltage after the switch closes, V */
  Vs: number;
  /** Initial capacitor voltage, V */
  V0: number;
  /** Initial current, A */
  I0: number;
  /** Simulated time span, s */
  duration: number;
  /** Number of time steps */
  steps: number;
}

export const DEFAULT_RLC: RlcParams = { R: 10, L: 10e-3, C: 10e-6, Vs: 5, V0: 0, I0: 0, duration: 10e-3, steps: 2000 };

export type Regime = "underdamped" | "critically damped" | "overdamped";

export interface RlcCharacteristics {
  alpha: number;
  omega0: number;
  /** Natural (undamped resonant) frequency, Hz */
  f0: number;
  zeta: number;
  regime: Regime;
  /** Damped angular frequency (underdamped only). */
  omegaD: number | null;
  /** Quality factor Q = ω0 L / R (∞ when R = 0). */
  Q: number;
}

/** Relative tolerance for treating α = ω0 as critical damping. */
const CRITICAL_TOL = 1e-6;

export function validateRlc(p: RlcParams): string[] {
  const errs: string[] = [];
  const inRange = (v: number, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi;
  if (!inRange(p.R, 0, 1e6)) errs.push("R must be between 0 Ω and 1 MΩ");
  if (!inRange(p.L, 1e-9, 1e3) ) errs.push("L must be between 1 nH and 1 kH");
  if (!inRange(p.C, 1e-15, 1)) errs.push("C must be between 1 fF and 1 F");
  if (!inRange(p.Vs, -1000, 1000)) errs.push("Source voltage must be between −1000 V and 1000 V");
  if (!inRange(p.V0, -1000, 1000)) errs.push("Initial capacitor voltage must be between −1000 V and 1000 V");
  if (!inRange(p.I0, -100, 100)) errs.push("Initial current must be between −100 A and 100 A");
  if (!(Number.isFinite(p.duration) && p.duration > 0 && p.duration <= 1000)) errs.push("Duration must be greater than 0 and at most 1000 s");
  if (!(Number.isInteger(p.steps) && p.steps >= 100 && p.steps <= 20_000)) errs.push("Steps must be a whole number from 100 to 20,000");
  return errs;
}

export function characteristics(p: Pick<RlcParams, "R" | "L" | "C">): RlcCharacteristics {
  const alpha = p.R / (2 * p.L);
  const omega0 = 1 / Math.sqrt(p.L * p.C);
  const zeta = alpha / omega0;
  const regime: Regime = Math.abs(zeta - 1) < CRITICAL_TOL ? "critically damped" : zeta < 1 ? "underdamped" : "overdamped";
  return {
    alpha,
    omega0,
    f0: omega0 / (2 * Math.PI),
    zeta,
    regime,
    omegaD: regime === "underdamped" ? Math.sqrt(omega0 * omega0 - alpha * alpha) : null,
    Q: p.R === 0 ? Infinity : (omega0 * p.L) / p.R,
  };
}

/** Exact v_C(t) and i(t). */
export function exactAt(p: RlcParams, t: number): { v: number; i: number } {
  const { alpha, omega0, regime, omegaD } = characteristics(p);
  const x0 = p.V0 - p.Vs;
  const dx0 = p.I0 / p.C;
  let x: number;
  let dx: number;
  if (regime === "underdamped") {
    const wd = omegaD!;
    const A = x0;
    const B = (dx0 + alpha * x0) / wd;
    const e = Math.exp(-alpha * t);
    const c = Math.cos(wd * t);
    const s = Math.sin(wd * t);
    x = e * (A * c + B * s);
    dx = e * ((-alpha * A + wd * B) * c + (-alpha * B - wd * A) * s);
  } else if (regime === "critically damped") {
    const A = x0;
    const B = dx0 + alpha * x0;
    const e = Math.exp(-alpha * t);
    x = (A + B * t) * e;
    dx = e * (B - alpha * (A + B * t));
  } else {
    const r = Math.sqrt(alpha * alpha - omega0 * omega0);
    const s1 = -alpha + r;
    const s2 = -alpha - r;
    const A = (dx0 - s2 * x0) / (s1 - s2);
    const B = x0 - A;
    x = A * Math.exp(s1 * t) + B * Math.exp(s2 * t);
    dx = A * s1 * Math.exp(s1 * t) + B * s2 * Math.exp(s2 * t);
  }
  return { v: x + p.Vs, i: p.C * dx };
}

export interface RlcSimulation {
  t: number[];
  /** RK4 results */
  v: number[];
  i: number[];
  /** Exact results at the same instants */
  vExact: number[];
  iExact: number[];
  /** Largest |RK4 − exact|, in V and A. */
  maxErrorV: number;
  maxErrorI: number;
  /** Energy stored at the end vs start, J (½Cv² + ½Li²). */
  energyStart: number;
  energyEnd: number;
  characteristics: RlcCharacteristics;
  /** RK4 substeps per output step (more for stiff circuits). */
  substeps: number;
}

/** Largest |eigenvalue| of the circuit's linear system: the fastest rate the integrator must resolve. */
export function fastestRate(p: Pick<RlcParams, "R" | "L" | "C">): number {
  const { alpha, omega0, regime } = characteristics(p);
  return regime === "overdamped" ? alpha + Math.sqrt(alpha * alpha - omega0 * omega0) : omega0;
}

/** |λ|·dt kept at or below this, so RK4 is stable (limit ≈ 2.8) and accurate even for stiff overdamped circuits. */
const MAX_STEP_RATE = 0.1;
export const MAX_SUBSTEPS = 2_000_000;

/** Internal RK4 substeps per output step. */
export function substepsPerStep(p: RlcParams): number {
  const dtOut = p.duration / p.steps;
  return Math.max(1, Math.ceil((dtOut * fastestRate(p)) / MAX_STEP_RATE));
}

export function simulate(p: RlcParams): RlcSimulation {
  const errs = validateRlc(p);
  if (errs.length) throw new Error(errs.join("; "));
  const sub = substepsPerStep(p);
  if (sub * p.steps > MAX_SUBSTEPS) {
    throw new Error("This circuit changes too fast for the chosen duration: shorten the duration or reduce the resistance.");
  }
  const dtOut = p.duration / p.steps;
  const dt = dtOut / sub;
  // State y = [v_C, i]; y' = [i/C, (Vs − R i − v_C)/L]
  const f = (v: number, i: number): [number, number] => [i / p.C, (p.Vs - p.R * i - v) / p.L];
  const t: number[] = [0];
  const v: number[] = [p.V0];
  const i: number[] = [p.I0];
  let vk = p.V0;
  let ik = p.I0;
  for (let k = 0; k < p.steps; k++) {
    for (let s = 0; s < sub; s++) {
      const [a1, b1] = f(vk, ik);
      const [a2, b2] = f(vk + (dt / 2) * a1, ik + (dt / 2) * b1);
      const [a3, b3] = f(vk + (dt / 2) * a2, ik + (dt / 2) * b2);
      const [a4, b4] = f(vk + dt * a3, ik + dt * b3);
      vk += (dt / 6) * (a1 + 2 * a2 + 2 * a3 + a4);
      ik += (dt / 6) * (b1 + 2 * b2 + 2 * b3 + b4);
    }
    v.push(vk);
    i.push(ik);
    t.push((k + 1) * dtOut);
  }
  const vExact: number[] = [];
  const iExact: number[] = [];
  let maxErrorV = 0;
  let maxErrorI = 0;
  t.forEach((tk, k) => {
    const e = exactAt(p, tk);
    vExact.push(e.v);
    iExact.push(e.i);
    maxErrorV = Math.max(maxErrorV, Math.abs(e.v - v[k]!));
    maxErrorI = Math.max(maxErrorI, Math.abs(e.i - i[k]!));
  });
  const energy = (vv: number, ii: number) => 0.5 * p.C * vv * vv + 0.5 * p.L * ii * ii;
  return {
    t,
    v,
    i,
    vExact,
    iExact,
    maxErrorV,
    maxErrorI,
    energyStart: energy(p.V0, p.I0),
    energyEnd: energy(v.at(-1)!, i.at(-1)!),
    characteristics: characteristics(p),
    substeps: sub,
  };
}

/** A sensible duration showing the transient: several decay times, at least two periods if it oscillates. */
export function suggestedDuration(p: Pick<RlcParams, "R" | "L" | "C">): number {
  const { alpha, omega0, regime } = characteristics(p);
  const period = (2 * Math.PI) / omega0;
  if (regime === "overdamped") {
    const slow = alpha - Math.sqrt(alpha * alpha - omega0 * omega0);
    return 6 / slow;
  }
  const decay = alpha > 0 ? 6 / alpha : 10 * period;
  return Math.min(Math.max(decay, 2 * period), 50 * period);
}

// ---------------------------------------------------------------------------
// Questions (doc 03 §06: "answer related questions"), checked deterministically
// ---------------------------------------------------------------------------

export type Question =
  | { id: "regime"; prompt: string; kind: "choice"; choices: Regime[]; answer: Regime; explanation: string }
  | { id: "f0" | "final"; prompt: string; kind: "number"; unit: string; answer: number; tolerance: number; explanation: string };

export function questionsFor(p: RlcParams): Question[] {
  const c = characteristics(p);
  return [
    {
      id: "regime",
      prompt: "Is this circuit underdamped, critically damped or overdamped?",
      kind: "choice",
      choices: ["underdamped", "critically damped", "overdamped"],
      answer: c.regime,
      explanation: `ζ = α/ω0 = ${c.zeta.toPrecision(3)}: below 1 is underdamped, exactly 1 is critical, above 1 is overdamped.`,
    },
    {
      id: "f0",
      prompt: "What is the natural (resonant) frequency f0 in hertz?",
      kind: "number",
      unit: "Hz",
      answer: c.f0,
      tolerance: 0.02,
      explanation: `f0 = 1 / (2π√(LC)) = ${c.f0.toPrecision(4)} Hz.`,
    },
    {
      id: "final",
      prompt: "What voltage does the capacitor settle to as t → ∞?",
      kind: "number",
      unit: "V",
      answer: p.Vs,
      tolerance: 0.01,
      explanation: `In steady state no current flows (the capacitor blocks DC), so v_C → Vs = ${p.Vs} V.`,
    },
  ];
}

/** Numeric answers pass within the question's relative tolerance (absolute 1e-9 near zero). */
export function checkNumber(q: { answer: number; tolerance: number }, given: number): boolean {
  if (!Number.isFinite(given)) return false;
  return Math.abs(given - q.answer) <= Math.max(Math.abs(q.answer) * q.tolerance, 1e-9);
}

export interface AcSweepResult {
  frequencies: number[];
  gainVc: number[];
  gainVr: number[];
  phaseVcDeg: number[];
  f0: number;
  bandwidthHz: number;
  peakVc: number;
}

/**
 * Analytic AC sinusoidal steady-state sweep for series RLC across 0.1*f0..10*f0 (121 log points).
 * H_C(jw) = 1 / ((1 - (w/w0)^2) + j * wRC),  H_R(jw) = (jwRC) / ((1 - (w/w0)^2) + j * wRC).
 */
export function frequencyResponse(p: RlcParams, points = 121): AcSweepResult {
  const c = characteristics(p);
  const fMin = c.f0 * 0.1;
  const fMax = c.f0 * 10;
  const frequencies: number[] = [];
  const gainVc: number[] = [];
  const gainVr: number[] = [];
  const phaseVcDeg: number[] = [];
  let peakVc = 0;

  for (let k = 0; k < points; k++) {
    const t = k / Math.max(1, points - 1);
    const f = fMin * Math.pow(fMax / fMin, t);
    const w = 2 * Math.PI * f;
    const real = 1 - Math.pow(w / c.omega0, 2);
    const imag = w * p.R * p.C;
    const denom = Math.hypot(real, imag);
    const vc = denom > 0 ? 1 / denom : 0;
    const vr = denom > 0 ? imag / denom : 0;
    const phi = (-Math.atan2(imag, real) * 180) / Math.PI;
    frequencies.push(f);
    gainVc.push(vc);
    gainVr.push(vr);
    phaseVcDeg.push(phi);
    if (vc > peakVc) peakVc = vc;
  }
  const bandwidthHz = Number.isFinite(c.Q) && c.Q > 0 ? c.f0 / c.Q : 0;
  return { frequencies, gainVc, gainVr, phaseVcDeg, f0: c.f0, bandwidthHz, peakVc };
}

/** Superposition y(x) = a1 sin(2*pi*k1*x) + a2 sin(2*pi*k2*x + phaseRad) on x in [0, 4]. */
export function waveSuperposition(
  a1: number,
  k1: number,
  a2: number,
  k2: number,
  phaseDeg: number,
  points = 201,
): { x: number[]; y1: number[]; y2: number[]; sum: number[] } {
  const phaseRad = (phaseDeg * Math.PI) / 180;
  const x: number[] = [];
  const y1: number[] = [];
  const y2: number[] = [];
  const sum: number[] = [];
  for (let i = 0; i < points; i++) {
    const xi = (4 * i) / Math.max(1, points - 1);
    const v1 = a1 * Math.sin(2 * Math.PI * k1 * xi);
    const v2 = a2 * Math.sin(2 * Math.PI * k2 * xi + phaseRad);
    x.push(xi);
    y1.push(v1);
    y2.push(v2);
    sum.push(v1 + v2);
  }
  return { x, y1, y2, sum };
}
