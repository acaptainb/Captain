/**
 * State-vector quantum circuit simulator (doc 03 §07). Pure and deterministic.
 *
 * Convention (shown in the UI): basis states are written |q0 q1 … q(n-1)⟩ with
 * q0 leftmost, as in most textbooks. So in a 2-qubit register, X on q0 turns
 * |00⟩ into |10⟩. Internally q0 is the most significant bit of the index.
 */
import { mulberry32 } from "../../shared/random";

export const MAX_QUBITS = 4;

export interface Complex {
  re: number;
  im: number;
}

export const C = (re: number, im = 0): Complex => ({ re, im });
const add = (a: Complex, b: Complex): Complex => ({ re: a.re + b.re, im: a.im + b.im });
const mul = (a: Complex, b: Complex): Complex => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
export const abs2 = (a: Complex) => a.re * a.re + a.im * a.im;

/** 2×2 matrix [[a, b], [c, d]]. */
export type Mat2 = readonly [Complex, Complex, Complex, Complex];

const S2 = Math.SQRT1_2;

export type FixedGate = "I" | "X" | "Y" | "Z" | "H" | "S" | "Sdg" | "T" | "Tdg";
export type RotationGate = "Rx" | "Ry" | "Rz";
export type TwoQubitGate = "CX" | "CZ" | "SWAP";
export type GateName = FixedGate | RotationGate | TwoQubitGate;

const phase = (theta: number) => C(Math.cos(theta), Math.sin(theta));

export const FIXED: Record<FixedGate, Mat2> = {
  I: [C(1), C(0), C(0), C(1)],
  X: [C(0), C(1), C(1), C(0)],
  Y: [C(0), C(0, -1), C(0, 1), C(0)],
  Z: [C(1), C(0), C(0), C(-1)],
  H: [C(S2), C(S2), C(S2), C(-S2)],
  S: [C(1), C(0), C(0), C(0, 1)],
  Sdg: [C(1), C(0), C(0), C(0, -1)],
  T: [C(1), C(0), C(0), phase(Math.PI / 4)],
  Tdg: [C(1), C(0), C(0), phase(-Math.PI / 4)],
};

export function rotation(gate: RotationGate, theta: number): Mat2 {
  const c = Math.cos(theta / 2);
  const s = Math.sin(theta / 2);
  switch (gate) {
    case "Rx":
      return [C(c), C(0, -s), C(0, -s), C(c)];
    case "Ry":
      return [C(c), C(-s), C(s), C(c)];
    case "Rz":
      return [phase(-theta / 2), C(0), C(0), phase(theta / 2)];
  }
}

export type Op =
  | { gate: FixedGate; target: number }
  | { gate: RotationGate; target: number; theta: number }
  | { gate: "CX" | "CZ"; control: number; target: number }
  | { gate: "SWAP"; a: number; b: number };

export interface Circuit {
  qubits: number;
  ops: Op[];
}

export const isRotation = (g: GateName): g is RotationGate => g === "Rx" || g === "Ry" || g === "Rz";

export function validateCircuit(c: Circuit): string[] {
  const errs: string[] = [];
  if (!Number.isInteger(c.qubits) || c.qubits < 1 || c.qubits > MAX_QUBITS) errs.push(`Use 1–${MAX_QUBITS} qubits`);
  const ok = (q: number) => Number.isInteger(q) && q >= 0 && q < c.qubits;
  c.ops.forEach((op, i) => {
    const where = `Step ${i + 1} (${op.gate})`;
    if (op.gate === "SWAP") {
      if (!ok(op.a) || !ok(op.b)) errs.push(`${where}: qubit out of range`);
      else if (op.a === op.b) errs.push(`${where}: needs two different qubits`);
    } else if (op.gate === "CX" || op.gate === "CZ") {
      if (!ok(op.control) || !ok(op.target)) errs.push(`${where}: qubit out of range`);
      else if (op.control === op.target) errs.push(`${where}: control and target must differ`);
    } else {
      if (!ok(op.target)) errs.push(`${where}: qubit out of range`);
      if (isRotation(op.gate) && !Number.isFinite((op as { theta: number }).theta)) errs.push(`${where}: angle must be a number`);
    }
  });
  return errs;
}

/** |00…0⟩ */
export function zeroState(n: number): Complex[] {
  return Array.from({ length: 1 << n }, (_, i) => (i === 0 ? C(1) : C(0)));
}

const bit = (n: number, q: number) => 1 << (n - 1 - q);

function applyMat(state: Complex[], n: number, target: number, m: Mat2, control?: number): Complex[] {
  const out = state.slice();
  const t = bit(n, target);
  const ctl = control === undefined ? 0 : bit(n, control);
  for (let i = 0; i < state.length; i++) {
    if (i & t) continue; // visit each pair once, from its |…0…⟩ member
    if (ctl && !(i & ctl)) continue;
    const a0 = state[i]!;
    const a1 = state[i | t]!;
    out[i] = add(mul(m[0], a0), mul(m[1], a1));
    out[i | t] = add(mul(m[2], a0), mul(m[3], a1));
  }
  return out;
}

export function applyOp(state: Complex[], n: number, op: Op): Complex[] {
  switch (op.gate) {
    case "CX":
      return applyMat(state, n, op.target, FIXED.X, op.control);
    case "CZ":
      return applyMat(state, n, op.target, FIXED.Z, op.control);
    case "SWAP": {
      const out = state.slice();
      const ba = bit(n, op.a);
      const bb = bit(n, op.b);
      for (let i = 0; i < state.length; i++) {
        const swapped = (i & ~(ba | bb)) | (i & ba ? bb : 0) | (i & bb ? ba : 0);
        out[swapped] = state[i]!;
      }
      return out;
    }
    case "Rx":
    case "Ry":
    case "Rz":
      return applyMat(state, n, op.target, rotation(op.gate, op.theta));
    default:
      return applyMat(state, n, op.target, FIXED[op.gate]);
  }
}

/** States after each step: index 0 is |0…0⟩, index k is after the first k ops. */
export function evolve(c: Circuit): Complex[][] {
  const errs = validateCircuit(c);
  if (errs.length) throw new Error(errs.join("; "));
  const states = [zeroState(c.qubits)];
  for (const op of c.ops) states.push(applyOp(states.at(-1)!, c.qubits, op));
  return states;
}

export function basisLabel(index: number, n: number): string {
  return index.toString(2).padStart(n, "0");
}

export function probabilities(state: readonly Complex[]): number[] {
  return state.map(abs2);
}

/** Draws `shots` measurement outcomes of all qubits; reproducible for a given seed. */
export function sample(probs: readonly number[], shots: number, seed: number): number[] {
  const rng = mulberry32(seed);
  const cdf: number[] = [];
  let acc = 0;
  for (const p of probs) cdf.push((acc += p));
  const counts = probs.map(() => 0);
  for (let s = 0; s < shots; s++) {
    const r = rng() * acc;
    let lo = 0;
    let hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid]! > r) hi = mid;
      else lo = mid + 1;
    }
    counts[lo]!++;
  }
  return counts;
}

export interface BlochVector {
  x: number;
  y: number;
  z: number;
  /** Length of the vector: 1 for a pure single-qubit state, < 1 when entangled with other qubits. */
  r: number;
}

/** Bloch vector of one qubit from its reduced density matrix (partial trace over the others). */
export function blochVector(state: readonly Complex[], n: number, q: number): BlochVector {
  const b = bit(n, q);
  let rho00 = 0;
  let rho11 = 0;
  let rho01 = C(0);
  for (let i = 0; i < state.length; i++) {
    if (i & b) continue;
    const a0 = state[i]!;
    const a1 = state[i | b]!;
    rho00 += abs2(a0);
    rho11 += abs2(a1);
    // rho01 += a0 * conj(a1)
    rho01 = add(rho01, mul(a0, C(a1.re, -a1.im)));
  }
  // `+ 0` turns -0 into 0 so nothing displays as "−0.00".
  const x = 2 * rho01.re + 0;
  const y = -2 * rho01.im + 0;
  const z = rho00 - rho11 + 0;
  return { x, y, z, r: Math.sqrt(x * x + y * y + z * z) };
}

/** Gate label shown on the circuit, with the angle for rotations. */
export function opLabel(op: Op): string {
  if (op.gate === "Sdg") return "S†";
  if (op.gate === "Tdg") return "T†";
  if (isRotation(op.gate)) return `${op.gate}(${formatAngle((op as { theta: number }).theta)})`;
  return op.gate;
}

export function formatAngle(theta: number): string {
  const k = theta / Math.PI;
  for (const [num, den] of [[1, 1], [1, 2], [1, 4], [3, 4], [1, 3], [2, 3], [1, 6], [-1, 1], [-1, 2], [-1, 4], [2, 1]] as const) {
    if (Math.abs(k - num / den) < 1e-9) {
      const sign = num < 0 ? "−" : "";
      const n = Math.abs(num);
      return `${sign}${n === 1 ? "" : n}π${den === 1 ? "" : `/${den}`}`;
    }
  }
  return theta.toFixed(3);
}

/** Parses "pi/2", "π/4", "-pi", "3pi/4", "0.5" into radians; null if not understood. */
export function parseAngle(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(/π/g, "pi").replace(/\s+/g, "").replace(/^−/, "-");
  if (!t) return null;
  const m = /^(-?)(\d*\.?\d*)?\*?pi(?:\/(\d+(?:\.\d+)?))?$/.exec(t);
  if (m) {
    const coef = m[2] ? Number(m[2]) : 1;
    const den = m[3] ? Number(m[3]) : 1;
    if (!Number.isFinite(coef) || !den) return null;
    return (m[1] ? -1 : 1) * (coef * Math.PI) / den;
  }
  const v = Number(t);
  return Number.isFinite(v) ? v : null;
}

export const PRESETS: { id: string; name: string; circuit: Circuit; note?: string }[] = [
  { id: "superposition", name: "Equal superposition (H on every qubit)", circuit: { qubits: 2, ops: [{ gate: "H", target: 0 }, { gate: "H", target: 1 }] } },
  { id: "bell", name: "Bell state (|00⟩ + |11⟩)/√2", circuit: { qubits: 2, ops: [{ gate: "H", target: 0 }, { gate: "CX", control: 0, target: 1 }] } },
  {
    id: "ghz",
    name: "GHZ state (|000⟩ + |111⟩)/√2",
    circuit: { qubits: 3, ops: [{ gate: "H", target: 0 }, { gate: "CX", control: 0, target: 1 }, { gate: "CX", control: 1, target: 2 }] },
  },
  { id: "minus", name: "|−⟩ state (X then H)", circuit: { qubits: 1, ops: [{ gate: "X", target: 0 }, { gate: "H", target: 0 }] } },
  { id: "phase", name: "Phase only: H S on |0⟩ (|+i⟩)", circuit: { qubits: 1, ops: [{ gate: "H", target: 0 }, { gate: "S", target: 0 }] } },
  {
    id: "deutsch-jozsa",
    name: "Deutsch–Jozsa balanced oracle (2 qubits)",
    note: "Hadamard-transforms both qubits (target q1 prepared in |−⟩), applies balanced oracle CX(q0→q1), then H on q0 measures |1⟩ cleanly vs |0⟩ for constant functions.",
    circuit: {
      qubits: 2,
      ops: [
        { gate: "X", target: 1 },
        { gate: "H", target: 0 },
        { gate: "H", target: 1 },
        { gate: "CX", control: 0, target: 1 },
        { gate: "H", target: 0 },
      ],
    },
  },
  {
    id: "grover-11",
    name: "Grover's search for |11⟩ (1 iteration)",
    note: "Uniform superposition (H, H) -> CZ phase oracle marks |11⟩ with −1 -> diffuser (H, H, X, X, CZ, X, X, H, H) amplifies |11⟩ to 100% probability in 1 step.",
    circuit: {
      qubits: 2,
      ops: [
        { gate: "H", target: 0 },
        { gate: "H", target: 1 },
        { gate: "CZ", control: 0, target: 1 },
        { gate: "H", target: 0 },
        { gate: "H", target: 1 },
        { gate: "X", target: 0 },
        { gate: "X", target: 1 },
        { gate: "CZ", control: 0, target: 1 },
        { gate: "X", target: 0 },
        { gate: "X", target: 1 },
        { gate: "H", target: 0 },
        { gate: "H", target: 1 },
      ],
    },
  },
  {
    id: "teleport-setup",
    name: "Quantum teleportation circuit (q0 |+i⟩ → q2)",
    note: "Prepares |+i⟩ on q0 and Bell pair on (q1, q2), then applies Bell-basis decoding (CX q0→q1, H q0) and coherent corrections (CX q1→q2, CZ q0→q2) yielding |+i⟩ on q2.",
    circuit: {
      qubits: 3,
      ops: [
        { gate: "H", target: 0 },
        { gate: "S", target: 0 },
        { gate: "H", target: 1 },
        { gate: "CX", control: 1, target: 2 },
        { gate: "CX", control: 0, target: 1 },
        { gate: "H", target: 0 },
        { gate: "CX", control: 1, target: 2 },
        { gate: "CZ", control: 0, target: 2 },
      ],
    },
  },
];

/** Applies symmetric readout depolarizing noise: p' = (1 - noise)*p + noise * (1 / 2^n). */
export function applyDepolarizingNoise(probs: readonly number[], noiseRate: number): number[] {
  const r = Math.min(1, Math.max(0, noiseRate));
  if (r === 0 || probs.length === 0) return [...probs];
  const uniform = 1 / probs.length;
  return probs.map((p) => (1 - r) * p + r * uniform);
}

/** Changes the register size, dropping ops that touch removed qubits. */
export function resizeCircuit(c: Circuit, qubits: number): Circuit {
  const keep = (q: number) => q < qubits;
  const ops = c.ops.filter((op) => {
    if (op.gate === "SWAP") return keep(op.a) && keep(op.b);
    if (op.gate === "CX" || op.gate === "CZ") return keep(op.control) && keep(op.target);
    return keep(op.target);
  });
  return { qubits, ops };
}
