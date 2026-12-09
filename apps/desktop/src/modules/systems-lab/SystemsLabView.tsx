import { useMemo, useState } from "react";
import { assemble, CPU_EXAMPLES, type CpuState, initialCpuState, parseAddressTrace, runCpu, simulateCache, stepCpu, TCP_HTTP_TRACE } from "./systems";

export function SystemsLabView() {
  const [tab, setTab] = useState<"cpu" | "cache" | "packets">("cpu");
  return (
    <div className="systems-lab">
      <div className="tabs" role="tablist" aria-label="Systems lab tool">
        <button type="button" role="tab" aria-selected={tab === "cpu"} className={tab === "cpu" ? "primary" : undefined} onClick={() => setTab("cpu")}>
          CPU & Assembly
        </button>
        <button type="button" role="tab" aria-selected={tab === "cache"} className={tab === "cache" ? "primary" : undefined} onClick={() => setTab("cache")}>
          Cache Simulator
        </button>
        <button type="button" role="tab" aria-selected={tab === "packets"} className={tab === "packets" ? "primary" : undefined} onClick={() => setTab("packets")}>
          TCP / HTTP Packets
        </button>
      </div>
      {tab === "cpu" ? <CpuPanel /> : tab === "cache" ? <CachePanel /> : <PacketPanel />}
    </div>
  );
}

function CpuPanel() {
  const [source, setSource] = useState(CPU_EXAMPLES[0]!.source);
  const compiled = useMemo(() => assemble(source), [source]);
  const [cpu, setCpu] = useState<CpuState>(initialCpuState);

  const reset = () => setCpu(initialCpuState());

  return (
    <section className="panel">
      <div className="measure-bar">
        <h2>Tiny 8-Register RISC CPU</h2>
        <div className="actions">
          {CPU_EXAMPLES.map((ex) => (
            <button
              key={ex.id}
              type="button"
              onClick={() => {
                setSource(ex.source);
                reset();
              }}
            >
              {ex.title}
            </button>
          ))}
        </div>
      </div>

      <div className="systems-grid">
        <div>
          <label>
            Assembly source
            <textarea
              aria-label="Assembly source"
              rows={12}
              style={{ width: "100%", fontFamily: "var(--mono)" }}
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                reset();
              }}
            />
          </label>
          {!compiled.ok && (
            <ul className="errors" role="alert">
              {compiled.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
          <div className="actions" style={{ marginTop: "0.75rem" }}>
            <button
              type="button"
              disabled={!compiled.ok || cpu.halted}
              onClick={() => compiled.ok && setCpu((s) => stepCpu(s, compiled.program))}
            >
              Step
            </button>
            <button
              type="button"
              className="primary"
              disabled={!compiled.ok}
              onClick={() => compiled.ok && setCpu(runCpu(compiled.program).state)}
            >
              Run to HALT
            </button>
            <button type="button" onClick={reset}>
              Reset
            </button>
          </div>
        </div>

        <div>
          <div className="kpi-row">
            <div className="stat-tile">
              <span className="stat-label">PC</span>
              <span className="stat-tile-value">{cpu.pc}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Cycles</span>
              <span className="stat-tile-value">{cpu.cycles}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Flags</span>
              <span className="stat-tile-value">
                Z={cpu.z ? 1 : 0} N={cpu.n ? 1 : 0}
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">State</span>
              <span className="stat-tile-value">{cpu.halted ? "HALTED" : "READY"}</span>
            </div>
          </div>

          <table className="table amp-table">
            <thead>
              <tr>
                <th>Reg</th>
                <th>Dec</th>
                <th>Hex</th>
              </tr>
            </thead>
            <tbody>
              {cpu.regs.map((v, i) => (
                <tr key={i}>
                  <td>R{i}</td>
                  <td>{v}</td>
                  <td>0x{(v >>> 0).toString(16).toUpperCase().padStart(8, "0")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {compiled.ok && compiled.program[cpu.pc] && (
            <p className="muted" style={{ marginTop: "0.5rem" }}>
              Next instruction: <code>{compiled.program[cpu.pc]!.raw}</code>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function CachePanel() {
  const [capacityBytes, setCapacityBytes] = useState(64);
  const [blockBytes, setBlockBytes] = useState(16);
  const [associativity, setAssociativity] = useState(1);
  const [traceText, setTraceText] = useState("0x00, 0x40, 0x00, 0x40, 0x10, 0x14, 0x00");

  const parsed = useMemo(() => parseAddressTrace(traceText), [traceText]);
  const result = useMemo(
    () => (parsed ? simulateCache({ capacityBytes, blockBytes, associativity }, parsed) : null),
    [capacityBytes, blockBytes, associativity, parsed],
  );

  return (
    <section className="panel">
      <h2>Set-Associative LRU Cache Simulator</h2>
      <div className="settings-grid">
        <label>
          Capacity
          <select aria-label="Cache capacity" value={capacityBytes} onChange={(e) => setCapacityBytes(Number(e.target.value))}>
            {[64, 128, 256, 512, 1024].map((v) => (
              <option key={v} value={v}>
                {v} B
              </option>
            ))}
          </select>
        </label>
        <label>
          Block size
          <select aria-label="Block size" value={blockBytes} onChange={(e) => setBlockBytes(Number(e.target.value))}>
            {[8, 16, 32, 64].map((v) => (
              <option key={v} value={v}>
                {v} B
              </option>
            ))}
          </select>
        </label>
        <label>
          Associativity
          <select aria-label="Associativity" value={associativity} onChange={(e) => setAssociativity(Number(e.target.value))}>
            <option value={1}>Direct-mapped (1-way)</option>
            <option value={2}>2-way set-associative</option>
            <option value={4}>4-way set-associative</option>
          </select>
        </label>
      </div>
      <label style={{ display: "block", marginTop: "0.75rem" }}>
        Byte address trace (hex or decimal)
        <input aria-label="Address trace" style={{ width: "100%", fontFamily: "var(--mono)" }} value={traceText} onChange={(e) => setTraceText(e.target.value)} />
      </label>

      {!result ? (
        <p className="errors" role="alert">
          Enter non-negative decimal or 0x-prefixed hex addresses.
        </p>
      ) : (
        <>
          <div className="kpi-row" style={{ marginTop: "1rem" }}>
            <div className="stat-tile">
              <span className="stat-label">Sets</span>
              <span className="stat-tile-value">{result.sets}</span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Index / Offset bits</span>
              <span className="stat-tile-value">
                {result.indexBits} / {result.offsetBits}
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Hits / Misses</span>
              <span className="stat-tile-value">
                {result.hits} / {result.misses}
              </span>
            </div>
            <div className="stat-tile">
              <span className="stat-label">Hit rate</span>
              <span className="stat-tile-value">{(result.hitRate * 100).toFixed(1)}%</span>
            </div>
          </div>

          <table className="table amp-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Address</th>
                <th>Tag</th>
                <th>Set</th>
                <th>Offset</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {result.accesses.map((a) => (
                <tr key={a.step}>
                  <td>{a.step}</td>
                  <td>0x{a.address.toString(16).toUpperCase()}</td>
                  <td>0x{a.tag.toString(16).toUpperCase()}</td>
                  <td>{a.setIndex}</td>
                  <td>{a.offset}</td>
                  <td>{a.hit ? "HIT" : a.evictedTag !== null ? `MISS (evicted tag 0x${a.evictedTag.toString(16).toUpperCase()})` : "MISS"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

function PacketPanel() {
  const [step, setStep] = useState(0);
  const current = TCP_HTTP_TRACE[step]!;
  return (
    <section className="panel">
      <h2>TCP 3-Way Handshake & HTTP/1.1 Packet Trace</h2>
      <div className="measure-bar">
        <button type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          Previous packet
        </button>
        <span>
          Packet {current.step} of {TCP_HTTP_TRACE.length}: <strong>{current.direction}</strong> [{current.flags}]
        </span>
        <button type="button" onClick={() => setStep((s) => Math.min(TCP_HTTP_TRACE.length - 1, s + 1))} disabled={step === TCP_HTTP_TRACE.length - 1}>
          Next packet
        </button>
      </div>
      <p>{current.summary}</p>
      <p className="muted">
        Seq = {current.seq} · Ack = {current.ack}
      </p>
      <table className="table">
        <tbody>
          {current.layers.map((l) => (
            <tr key={l.layer}>
              <th scope="row">{l.layer}</th>
              <td>
                <code>{l.fields}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
