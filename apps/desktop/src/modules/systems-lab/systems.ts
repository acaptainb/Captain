/**
 * Programming & Computer Systems Laboratory (doc 03 §11, module 11).
 *
 * Pure deterministic simulators:
 * 1. Tiny 8-register RISC CPU + assembler (`R0..R7`, Z/N flags, 256-byte RAM).
 * 2. Set-associative LRU cache simulator with tag/index/offset breakdown.
 * 3. Synthetic TCP/IP + HTTP packet handshake stepper.
 */

// ---------------------------------------------------------------------------
// 1. CPU & Assembly Simulator
// ---------------------------------------------------------------------------

export type CpuOpcode =
  | "MOV"
  | "ADD"
  | "SUB"
  | "AND"
  | "OR"
  | "XOR"
  | "SHL"
  | "SHR"
  | "CMP"
  | "LOAD"
  | "STORE"
  | "JMP"
  | "JZ"
  | "JNZ"
  | "HALT";

export type Operand = { kind: "reg"; idx: number } | { kind: "imm"; val: number } | { kind: "label"; name: string };

export interface CpuInstr {
  line: number;
  raw: string;
  op: CpuOpcode;
  args: Operand[];
}

export interface CpuState {
  regs: number[];
  pc: number;
  z: boolean;
  n: boolean;
  mem: number[];
  cycles: number;
  halted: boolean;
}

export interface CpuExample {
  id: string;
  title: string;
  source: string;
}

export const CPU_EXAMPLES: readonly CpuExample[] = [
  {
    id: "sum",
    title: "Sum 1..5",
    source: `; Sum integers 1..5 into R0
MOV R0, 0
MOV R1, 5
loop:
ADD R0, R1
SUB R1, 1
JNZ loop
HALT`,
  },
  {
    id: "fib",
    title: "Fibonacci F(8)",
    source: `; Compute F(8) = 21 into R0
MOV R0, 0
MOV R1, 1
MOV R2, 8
next:
CMP R2, 0
JZ done
MOV R3, R0
ADD R3, R1
MOV R0, R1
MOV R1, R3
SUB R2, 1
JMP next
done:
HALT`,
  },
  {
    id: "popcount",
    title: "Bitwise popcount",
    source: `; Count set bits of 0xB5 (10110101 -> 5) into R2
MOV R0, 0xB5
MOV R2, 0
bitloop:
CMP R0, 0
JZ finish
MOV R1, R0
AND R1, 1
ADD R2, R1
SHR R0, 1
JMP bitloop
finish:
HALT`,
  },
];

function parseImm(tok: string): number | null {
  if (/^-?0x[0-9a-f]+$/i.test(tok)) return parseInt(tok, 16) | 0;
  if (/^-?\d+$/.test(tok)) return Number(tok) | 0;
  return null;
}

function parseReg(tok: string): number | null {
  const m = tok.toUpperCase().match(/^R([0-7])$/);
  return m ? Number(m[1]) : null;
}

export function assemble(source: string): { ok: true; program: CpuInstr[] } | { ok: false; errors: string[] } {
  const lines = source.split(/\r?\n/);
  const labels = new Map<string, number>();
  const rawInstrs: { line: number; text: string }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const clean = lines[i]!.split(";")[0]!.trim();
    if (!clean) continue;
    const lblMatch = clean.match(/^([A-Za-z_]\w*):(.*)$/);
    if (lblMatch) {
      labels.set(lblMatch[1]!.toLowerCase(), rawInstrs.length);
      const rest = lblMatch[2]!.trim();
      if (rest) rawInstrs.push({ line: i + 1, text: rest });
    } else {
      rawInstrs.push({ line: i + 1, text: clean });
    }
  }

  const program: CpuInstr[] = [];
  const errors: string[] = [];
  const OPS = new Set<string>(["MOV", "ADD", "SUB", "AND", "OR", "XOR", "SHL", "SHR", "CMP", "LOAD", "STORE", "JMP", "JZ", "JNZ", "HALT"]);

  for (const item of rawInstrs) {
    const m = item.text.match(/^([A-Za-z]+)(?:\s+(.*))?$/);
    if (!m) {
      errors.push(`Line ${item.line}: cannot parse "${item.text}".`);
      continue;
    }
    const op = m[1]!.toUpperCase();
    if (!OPS.has(op)) {
      errors.push(`Line ${item.line}: unknown instruction "${op}".`);
      continue;
    }
    const argParts = m[2] ? m[2].split(",").map((s) => s.trim()).filter(Boolean) : [];
    const args: Operand[] = [];
    let argErr = false;
    for (const a of argParts) {
      const r = parseReg(a);
      if (r !== null) {
        args.push({ kind: "reg", idx: r });
        continue;
      }
      const imm = parseImm(a);
      if (imm !== null) {
        args.push({ kind: "imm", val: imm });
        continue;
      }
      if (["JMP", "JZ", "JNZ"].includes(op) && labels.has(a.toLowerCase())) {
        args.push({ kind: "label", name: a.toLowerCase() });
        continue;
      }
      errors.push(`Line ${item.line}: invalid operand "${a}".`);
      argErr = true;
    }
    if (argErr) continue;

    if (op === "HALT" && args.length !== 0) errors.push(`Line ${item.line}: HALT takes no operands.`);
    else if (["JMP", "JZ", "JNZ"].includes(op) && args.length !== 1) errors.push(`Line ${item.line}: ${op} takes 1 target.`);
    else if (!["HALT", "JMP", "JZ", "JNZ"].includes(op) && (args.length !== 2 || args[0]?.kind !== "reg")) {
      errors.push(`Line ${item.line}: ${op} expects a register and a second operand.`);
    } else {
      // Resolve labels to instruction indices.
      const resolved = args.map((a) => (a.kind === "label" ? { kind: "imm" as const, val: labels.get(a.name)! } : a));
      program.push({ line: item.line, raw: item.text, op: op as CpuOpcode, args: resolved });
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, program };
}

export function initialCpuState(): CpuState {
  return { regs: Array(8).fill(0), pc: 0, z: false, n: false, mem: Array(256).fill(0), cycles: 0, halted: false };
}

export function stepCpu(state: CpuState, program: readonly CpuInstr[]): CpuState {
  if (state.halted || state.pc < 0 || state.pc >= program.length) {
    return { ...state, halted: true };
  }
  const instr = program[state.pc]!;
  const regs = state.regs.slice();
  const mem = state.mem.slice();
  const valOf = (op: Operand) => (op.kind === "reg" ? (regs[op.idx] ?? 0) : op.kind === "imm" ? op.val : 0);
  let pc = state.pc + 1;
  let z = state.z;
  let n = state.n;
  let halted = false;
  const setFlags = (v: number) => {
    const i = v | 0;
    z = i === 0;
    n = i < 0;
    return i;
  };

  switch (instr.op) {
    case "MOV":
      regs[instr.args[0]!.kind === "reg" ? instr.args[0]!.idx : 0] = setFlags(valOf(instr.args[1]!));
      break;
    case "ADD": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      regs[dst] = setFlags(regs[dst]! + valOf(instr.args[1]!));
      break;
    }
    case "SUB": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      regs[dst] = setFlags(regs[dst]! - valOf(instr.args[1]!));
      break;
    }
    case "AND": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      regs[dst] = setFlags(regs[dst]! & valOf(instr.args[1]!));
      break;
    }
    case "OR": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      regs[dst] = setFlags(regs[dst]! | valOf(instr.args[1]!));
      break;
    }
    case "XOR": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      regs[dst] = setFlags(regs[dst]! ^ valOf(instr.args[1]!));
      break;
    }
    case "SHL": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      regs[dst] = setFlags(regs[dst]! << (valOf(instr.args[1]!) & 31));
      break;
    }
    case "SHR": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      regs[dst] = setFlags(regs[dst]! >>> (valOf(instr.args[1]!) & 31));
      break;
    }
    case "CMP": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      setFlags(regs[dst]! - valOf(instr.args[1]!));
      break;
    }
    case "LOAD": {
      const dst = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      const addr = ((valOf(instr.args[1]!) % mem.length) + mem.length) % mem.length;
      regs[dst] = setFlags(mem[addr]!);
      break;
    }
    case "STORE": {
      const src = (instr.args[0] as { kind: "reg"; idx: number }).idx;
      const addr = ((valOf(instr.args[1]!) % mem.length) + mem.length) % mem.length;
      mem[addr] = regs[src]! & 0xff;
      break;
    }
    case "JMP":
      pc = valOf(instr.args[0]!);
      break;
    case "JZ":
      if (z) pc = valOf(instr.args[0]!);
      break;
    case "JNZ":
      if (!z) pc = valOf(instr.args[0]!);
      break;
    case "HALT":
      halted = true;
      pc = state.pc;
      break;
  }
  return { regs, pc, z, n, mem, cycles: state.cycles + 1, halted };
}

export function runCpu(program: readonly CpuInstr[], maxSteps = 2000): { state: CpuState; stepLimitHit: boolean } {
  let s = initialCpuState();
  for (let i = 0; i < maxSteps && !s.halted; i++) {
    s = stepCpu(s, program);
  }
  return { state: s, stepLimitHit: !s.halted };
}

// ---------------------------------------------------------------------------
// 2. Cache Hierarchy Simulator
// ---------------------------------------------------------------------------

export interface CacheConfig {
  /** Total cache capacity in bytes (power of 2). */
  capacityBytes: number;
  /** Block/line size in bytes (power of 2). */
  blockBytes: number;
  /** Ways per set (1 = direct-mapped). */
  associativity: number;
}

export interface CacheAccess {
  step: number;
  address: number;
  tag: number;
  setIndex: number;
  offset: number;
  hit: boolean;
  evictedTag: number | null;
}

export interface CacheResult {
  sets: number;
  offsetBits: number;
  indexBits: number;
  hits: number;
  misses: number;
  hitRate: number;
  accesses: CacheAccess[];
}

export function parseAddressTrace(text: string): number[] | null {
  const tokens = text
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return null;
  const out: number[] = [];
  for (const t of tokens) {
    const v = /^0x[0-9a-f]+$/i.test(t) ? parseInt(t, 16) : /^\d+$/.test(t) ? Number(t) : NaN;
    if (!Number.isInteger(v) || v < 0) return null;
    out.push(v >>> 0);
  }
  return out;
}

export function simulateCache(cfg: CacheConfig, addresses: readonly number[]): CacheResult {
  const totalLines = Math.max(1, Math.floor(cfg.capacityBytes / cfg.blockBytes));
  const sets = Math.max(1, Math.floor(totalLines / cfg.associativity));
  const offsetBits = Math.round(Math.log2(cfg.blockBytes));
  const indexBits = Math.round(Math.log2(sets));

  // Per set: array of { tag, lastUsed }
  const cache: { tag: number; lastUsed: number }[][] = Array.from({ length: sets }, () => []);
  const accesses: CacheAccess[] = [];
  let hits = 0;

  addresses.forEach((address, step) => {
    const offset = address & (cfg.blockBytes - 1);
    const blockAddr = address >>> offsetBits;
    const setIndex = blockAddr & (sets - 1);
    const tag = blockAddr >>> indexBits;
    const set = cache[setIndex]!;
    const found = set.find((w) => w.tag === tag);
    let evictedTag: number | null = null;
    if (found) {
      hits++;
      found.lastUsed = step;
    } else {
      if (set.length >= cfg.associativity) {
        let lruIdx = 0;
        for (let i = 1; i < set.length; i++) {
          if (set[i]!.lastUsed < set[lruIdx]!.lastUsed) lruIdx = i;
        }
        evictedTag = set[lruIdx]!.tag;
        set[lruIdx] = { tag, lastUsed: step };
      } else {
        set.push({ tag, lastUsed: step });
      }
    }
    accesses.push({ step: step + 1, address, tag, setIndex, offset, hit: Boolean(found), evictedTag });
  });

  const misses = addresses.length - hits;
  return {
    sets,
    offsetBits,
    indexBits,
    hits,
    misses,
    hitRate: addresses.length === 0 ? 0 : hits / addresses.length,
    accesses,
  };
}

// ---------------------------------------------------------------------------
// 3. Synthetic TCP/IP Handshake + HTTP Packet Stepper
// ---------------------------------------------------------------------------

export interface PacketStep {
  step: number;
  direction: "Client → Server" | "Server → Client";
  flags: string;
  seq: number;
  ack: number;
  summary: string;
  layers: { layer: string; fields: string }[];
}

export const TCP_HTTP_TRACE: readonly PacketStep[] = [
  {
    step: 1,
    direction: "Client → Server",
    flags: "SYN",
    seq: 1000,
    ack: 0,
    summary: "Client initiates TCP 3-way handshake with initial sequence number 1000.",
    layers: [
      { layer: "IPv4", fields: "Src 192.0.2.10 → Dst 198.51.100.42 · Proto TCP (6) · TTL 64" },
      { layer: "TCP", fields: "SrcPort 52414 → DstPort 80 · Seq 1000 · Flags [SYN] · Win 65535" },
    ],
  },
  {
    step: 2,
    direction: "Server → Client",
    flags: "SYN, ACK",
    seq: 5000,
    ack: 1001,
    summary: "Server acknowledges client's SYN (ack = 1001) and sends its own ISN 5000.",
    layers: [
      { layer: "IPv4", fields: "Src 198.51.100.42 → Dst 192.0.2.10 · Proto TCP (6) · TTL 64" },
      { layer: "TCP", fields: "SrcPort 80 → DstPort 52414 · Seq 5000 · Ack 1001 · Flags [SYN, ACK]" },
    ],
  },
  {
    step: 3,
    direction: "Client → Server",
    flags: "ACK",
    seq: 1001,
    ack: 5001,
    summary: "Client acknowledges server's SYN (ack = 5001). TCP connection ESTABLISHED.",
    layers: [
      { layer: "IPv4", fields: "Src 192.0.2.10 → Dst 198.51.100.42 · Proto TCP (6)" },
      { layer: "TCP", fields: "SrcPort 52414 → DstPort 80 · Seq 1001 · Ack 5001 · Flags [ACK]" },
    ],
  },
  {
    step: 4,
    direction: "Client → Server",
    flags: "PSH, ACK",
    seq: 1001,
    ack: 5001,
    summary: "Client sends 37-byte HTTP/1.1 GET request.",
    layers: [
      { layer: "TCP", fields: "Seq 1001 · Ack 5001 · Len 37 · Flags [PSH, ACK]" },
      { layer: "HTTP", fields: "GET /index.html HTTP/1.1\\r\\nHost: example.test\\r\\n\\r\\n" },
    ],
  },
  {
    step: 5,
    direction: "Server → Client",
    flags: "PSH, ACK",
    seq: 5001,
    ack: 1038,
    summary: "Server acknowledges 37 request bytes (ack = 1038) and returns HTTP 200 OK.",
    layers: [
      { layer: "TCP", fields: "Seq 5001 · Ack 1038 · Len 45 · Flags [PSH, ACK]" },
      { layer: "HTTP", fields: "HTTP/1.1 200 OK\\r\\nContent-Length: 2\\r\\n\\r\\nOK" },
    ],
  },
];
