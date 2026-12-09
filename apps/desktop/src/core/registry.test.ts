import { describe, expect, it } from "vitest";
import type { CaptainModule } from "./module-contract";
import { ModuleRegistry, ModuleRegistryError } from "./registry";
import { registry } from "../modules";

const View = () => null;
const mod = (over: Partial<CaptainModule>): CaptainModule => ({
  id: "a",
  number: 1,
  title: "A",
  summary: "",
  status: "planned",
  phase: 1,
  limitations: [],
  ...over,
});

describe("ModuleRegistry", () => {
  it("sorts by environment number and looks up by id", () => {
    const r = new ModuleRegistry([mod({ id: "b", number: 2 }), mod({ id: "a", number: 1 })]);
    expect(r.modules.map((m) => m.id)).toEqual(["a", "b"]);
    expect(r.get("b")?.number).toBe(2);
    expect(r.get("zzz")).toBeUndefined();
  });

  it.each([
    ["duplicate id", [mod({}), mod({ number: 2 })]],
    ["duplicate number", [mod({}), mod({ id: "b" })]],
    ["bad id", [mod({ id: "Bad Id" })]],
    ["non-planned without view", [mod({ status: "prototype" })]],
    ["planned with a view", [mod({ view: View })]],
  ])("rejects %s", (_name, modules) => {
    expect(() => new ModuleRegistry(modules)).toThrow(ModuleRegistryError);
  });
});

describe("Captain module catalogue", () => {
  it("registers all 13 environments, numbered 1–13", () => {
    expect(registry.modules.map((m) => m.number)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
  });

  it("only marks modules with a working view as available", () => {
    for (const m of registry.modules) expect(m.status === "planned").toBe(m.view === undefined);
  });
});
