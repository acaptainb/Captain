import { describe, expect, it } from "vitest";
import { assemble, CPU_EXAMPLES, parseAddressTrace, runCpu, simulateCache, TCP_HTTP_TRACE } from "./systems";

describe("Systems Lab simulators", () => {
  it("assembles and executes Fibonacci and popcount programs deterministically", () => {
    for (const ex of CPU_EXAMPLES) {
      const asm = assemble(ex.source);
      expect(asm.ok, ex.id).toBe(true);
      if (!asm.ok) continue;
      const res = runCpu(asm.program);
      expect(res.stepLimitHit).toBe(false);
      if (ex.id === "sum") expect(res.state.regs[0]).toBe(15);
      if (ex.id === "fib") expect(res.state.regs[0]).toBe(21);
      if (ex.id === "popcount") expect(res.state.regs[2]).toBe(5);
    }

    const memProg = assemble("MOV R1, 42\nSTORE R1, 10\nLOAD R2, 10\nHALT");
    expect(memProg.ok).toBe(true);
    if (memProg.ok) {
      const out = runCpu(memProg.program);
      expect(out.state.regs[2]).toBe(42);
    }
  });

  it("simulates direct-mapped conflict misses vs 2-way LRU hits", () => {
    // 64 B capacity, 16 B blocks -> 4 lines.
    // Addresses 0x00 and 0x40 map to set 0 in direct-mapped (conflict miss every time),
    // but both stay resident in 2-way set-associative!
    const trace = parseAddressTrace("0x00, 0x40, 0x00, 0x40, 0x00, 0x40")!;
    const dm = simulateCache({ capacityBytes: 64, blockBytes: 16, associativity: 1 }, trace);
    expect(dm.sets).toBe(4);
    expect(dm.hits).toBe(0);
    expect(dm.misses).toBe(6);

    const twoWay = simulateCache({ capacityBytes: 64, blockBytes: 16, associativity: 2 }, trace);
    expect(twoWay.sets).toBe(2);
    expect(twoWay.hits).toBe(4);
    expect(twoWay.misses).toBe(2);
  });

  it("models sequential TCP seq/ack arithmetic", () => {
    expect(TCP_HTTP_TRACE[1]!.ack).toBe(1001);
    expect(TCP_HTTP_TRACE[4]!.ack).toBe(1001 + 37);
  });
});
