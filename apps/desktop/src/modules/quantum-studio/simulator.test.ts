import { describe, expect, it } from "vitest";
import {
  type Circuit,
  type Complex,
  type Op,
  PRESETS,
  applyDepolarizingNoise,
  applyOp,
  basisLabel,
  blochVector,
  evolve,
  formatAngle,
  opLabel,
  parseAngle,
  probabilities,
  resizeCircuit,
  sample,
  validateCircuit,
  zeroState,
} from "./simulator";

const S2 = Math.SQRT1_2;
const final = (c: Circuit) => evolve(c).at(-1)!;
const expectState = (actual: Complex[], expected: [number, number][]) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((a, i) => {
    expect(a.re).toBeCloseTo(expected[i]![0], 12);
    expect(a.im).toBeCloseTo(expected[i]![1], 12);
  });
};
const run1 = (ops: Op[]) => final({ qubits: 1, ops });

describe("single-qubit gates", () => {
  it("H makes an equal superposition and X flips", () => {
    expectState(run1([{ gate: "H", target: 0 }]), [[S2, 0], [S2, 0]]);
    expectState(run1([{ gate: "X", target: 0 }]), [[0, 0], [1, 0]]);
  });

  it("satisfies standard identities: HZH = X, S·S = Z, T·T = S, Y = iXZ", () => {
    const plusOne = run1([{ gate: "H", target: 0 }]); // test on a state with both amplitudes non-zero
    const then = (ops: Op[]) => ops.reduce((s, op) => applyOp(s, 1, op), plusOne);
    const same = (a: Op[], b: Op[]) => expectState(then(a), then(b).map((c) => [c.re, c.im]));
    same([{ gate: "H", target: 0 }, { gate: "Z", target: 0 }, { gate: "H", target: 0 }], [{ gate: "X", target: 0 }]);
    same([{ gate: "S", target: 0 }, { gate: "S", target: 0 }], [{ gate: "Z", target: 0 }]);
    same([{ gate: "T", target: 0 }, { gate: "T", target: 0 }], [{ gate: "S", target: 0 }]);
    same([{ gate: "S", target: 0 }, { gate: "Sdg", target: 0 }], [{ gate: "I", target: 0 }]);
    // Y|0> = i|1>
    expectState(run1([{ gate: "Y", target: 0 }]), [[0, 0], [0, 1]]);
  });

  it("rotations: Rx(π)|0> = −i|1>, Ry(π/2)|0> = |+>, Rz only changes phase", () => {
    expectState(run1([{ gate: "Rx", target: 0, theta: Math.PI }]), [[0, 0], [0, -1]]);
    expectState(run1([{ gate: "Ry", target: 0, theta: Math.PI / 2 }]), [[S2, 0], [S2, 0]]);
    const p = probabilities(run1([{ gate: "H", target: 0 }, { gate: "Rz", target: 0, theta: 1.234 }]));
    expect(p[0]).toBeCloseTo(0.5, 12);
  });
});

describe("multi-qubit behaviour", () => {
  it("uses |q0 q1⟩ order: X on q0 gives |10⟩", () => {
    const s = final({ qubits: 2, ops: [{ gate: "X", target: 0 }] });
    expect(probabilities(s)).toEqual([0, 0, 1, 0]);
    expect(basisLabel(2, 2)).toBe("10");
  });

  it("builds Bell and GHZ states", () => {
    expectState(final(PRESETS.find((p) => p.id === "bell")!.circuit), [[S2, 0], [0, 0], [0, 0], [S2, 0]]);
    const ghz = probabilities(final(PRESETS.find((p) => p.id === "ghz")!.circuit));
    expect(ghz[0]).toBeCloseTo(0.5, 12);
    expect(ghz[7]).toBeCloseTo(0.5, 12);
    expect(ghz.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });

  it("CX only acts when the control is 1; CZ is symmetric; SWAP swaps", () => {
    expect(probabilities(final({ qubits: 2, ops: [{ gate: "CX", control: 0, target: 1 }] }))).toEqual([1, 0, 0, 0]);
    expect(probabilities(final({ qubits: 2, ops: [{ gate: "X", target: 0 }, { gate: "CX", control: 0, target: 1 }] }))).toEqual([0, 0, 0, 1]);
    const prep: Op[] = [{ gate: "H", target: 0 }, { gate: "H", target: 1 }];
    expectState(
      final({ qubits: 2, ops: [...prep, { gate: "CZ", control: 0, target: 1 }] }),
      final({ qubits: 2, ops: [...prep, { gate: "CZ", control: 1, target: 0 }] }).map((c) => [c.re, c.im]),
    );
    expect(probabilities(final({ qubits: 3, ops: [{ gate: "X", target: 0 }, { gate: "SWAP", a: 0, b: 2 }] }))).toEqual([0, 1, 0, 0, 0, 0, 0, 0]);
  });

  it("preserves the norm through a long random circuit", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const gates = ["H", "X", "Y", "Z", "S", "T", "Tdg"] as const;
    const ops: Op[] = [];
    for (let i = 0; i < 200; i++) {
      const k = rnd();
      if (k < 0.6) ops.push({ gate: gates[Math.floor(rnd() * gates.length)]!, target: Math.floor(rnd() * 4) });
      else if (k < 0.75) ops.push({ gate: "Ry", target: Math.floor(rnd() * 4), theta: rnd() * 6 });
      else {
        const c = Math.floor(rnd() * 4);
        ops.push({ gate: rnd() < 0.5 ? "CX" : "CZ", control: c, target: (c + 1 + Math.floor(rnd() * 3)) % 4 });
      }
    }
    for (const s of evolve({ qubits: 4, ops })) expect(probabilities(s).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
});

describe("Bloch vectors", () => {
  it("points along z for |0>, x for |+>, y for |+i>", () => {
    expect(blochVector(zeroState(1), 1, 0)).toMatchObject({ x: 0, y: 0, z: 1, r: 1 });
    const plus = blochVector(run1([{ gate: "H", target: 0 }]), 1, 0);
    expect(plus.x).toBeCloseTo(1, 12);
    const plusI = blochVector(final(PRESETS.find((p) => p.id === "phase")!.circuit), 1, 0);
    expect([plusI.x, plusI.y, plusI.z].map((v) => Number(v.toFixed(12)))).toEqual([0, 1, 0]);
  });

  it("shrinks to the centre for a maximally entangled qubit", () => {
    const bell = final(PRESETS.find((p) => p.id === "bell")!.circuit);
    expect(blochVector(bell, 2, 0).r).toBeCloseTo(0, 12);
    // A product state keeps unit length per qubit.
    const product = final({ qubits: 2, ops: [{ gate: "H", target: 0 }, { gate: "X", target: 1 }] });
    expect(blochVector(product, 2, 0).r).toBeCloseTo(1, 12);
    expect(blochVector(product, 2, 1).z).toBeCloseTo(-1, 12);
  });
});

describe("measurement sampling", () => {
  it("is reproducible, sums to the shot count, and respects certainties", () => {
    const p = [0.5, 0, 0, 0.5];
    expect(sample(p, 1000, 42)).toEqual(sample(p, 1000, 42));
    expect(sample(p, 1000, 42)).not.toEqual(sample(p, 1000, 43));
    const c = sample(p, 1000, 42);
    expect(c.reduce((a, b) => a + b, 0)).toBe(1000);
    expect([c[1], c[2]]).toEqual([0, 0]);
    expect(sample([0, 1], 50, 1)).toEqual([0, 50]);
  });

  it("matches the probabilities within statistical tolerance", () => {
    const n = 20_000;
    const c = sample([0.25, 0.75], n, 9);
    const sd = Math.sqrt(n * 0.25 * 0.75);
    expect(Math.abs(c[0]! - n * 0.25)).toBeLessThan(4 * sd);
  });
});

describe("circuit editing helpers", () => {
  it("validates qubit ranges, distinct control/target, and angles", () => {
    expect(validateCircuit({ qubits: 5, ops: [] })).toEqual(["Use 1–4 qubits"]);
    expect(validateCircuit({ qubits: 2, ops: [{ gate: "CX", control: 1, target: 1 }, { gate: "H", target: 2 }, { gate: "Rx", target: 0, theta: NaN }] })).toEqual([
      "Step 1 (CX): control and target must differ",
      "Step 2 (H): qubit out of range",
      "Step 3 (Rx): angle must be a number",
    ]);
    expect(() => evolve({ qubits: 1, ops: [{ gate: "H", target: 3 }] })).toThrow(/out of range/);
  });

  it("drops ops on removed qubits when the register shrinks", () => {
    const c: Circuit = { qubits: 3, ops: [{ gate: "H", target: 2 }, { gate: "CX", control: 0, target: 1 }, { gate: "SWAP", a: 0, b: 2 }] };
    expect(resizeCircuit(c, 2).ops).toEqual([{ gate: "CX", control: 0, target: 1 }]);
  });

  it("parses and formats angles", () => {
    expect(parseAngle("pi/2")).toBeCloseTo(Math.PI / 2, 12);
    expect(parseAngle("π/4")).toBeCloseTo(Math.PI / 4, 12);
    expect(parseAngle("-pi")).toBeCloseTo(-Math.PI, 12);
    expect(parseAngle("3pi/4")).toBeCloseTo((3 * Math.PI) / 4, 12);
    expect(parseAngle("2*pi")).toBeCloseTo(2 * Math.PI, 12);
    expect(parseAngle("0.5")).toBe(0.5);
    expect(parseAngle("abc")).toBeNull();
    expect(formatAngle(Math.PI / 2)).toBe("π/2");
    expect(formatAngle((3 * Math.PI) / 4)).toBe("3π/4");
    expect(formatAngle(-Math.PI)).toBe("−π");
    expect(formatAngle(0.5)).toBe("0.500");
    expect(opLabel({ gate: "Ry", target: 0, theta: Math.PI })).toBe("Ry(π)");
    expect(opLabel({ gate: "Tdg", target: 0 })).toBe("T†");
  });
});

describe("quantum algorithm presets and noise", () => {
  it("runs Deutsch-Jozsa, Grover |11>, Teleportation, and applies depolarizing noise", () => {
    const grover = probabilities(evolve(PRESETS.find((p) => p.id === "grover-11")!.circuit).at(-1)!);
    expect(grover[3]).toBeCloseTo(1, 10);

    const dj = probabilities(evolve(PRESETS.find((p) => p.id === "deutsch-jozsa")!.circuit).at(-1)!);
    // |q0=1, q1=0/1> -> basis indices 2 and 3 have 0.5 each (q0 is |1>)
    expect(dj[2]! + dj[3]!).toBeCloseTo(1, 10);

    const teleport = evolve(PRESETS.find((p) => p.id === "teleport-setup")!.circuit).at(-1)!;
    // Target qubit q2 holds |+i> (y = +1) when coherently decoded.
    const blochQ2 = blochVector(teleport, 3, 2);
    expect(blochQ2.y).toBeCloseTo(1, 10);

    const noisy = applyDepolarizingNoise([1, 0, 0, 0], 0.2);
    expect(noisy[0]).toBeCloseTo(0.85, 10);
    expect(noisy[1]).toBeCloseTo(0.05, 10);
  });
});
