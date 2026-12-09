import type { CaptainModule } from "./module-contract";

export class ModuleRegistryError extends Error {}

/**
 * Validated, immutable registry of Captain environments.
 * Validation runs at construction so a bad registration fails at startup,
 * not when the user navigates.
 */
export class ModuleRegistry {
  private readonly byId: ReadonlyMap<string, CaptainModule>;
  readonly modules: readonly CaptainModule[];

  constructor(modules: readonly CaptainModule[]) {
    const byId = new Map<string, CaptainModule>();
    const numbers = new Set<number>();
    for (const m of modules) {
      if (!/^[a-z][a-z0-9-]*$/.test(m.id)) {
        throw new ModuleRegistryError(`Invalid module id "${m.id}" (kebab-case required)`);
      }
      if (byId.has(m.id)) throw new ModuleRegistryError(`Duplicate module id "${m.id}"`);
      if (numbers.has(m.number)) throw new ModuleRegistryError(`Duplicate module number ${m.number}`);
      if (m.status !== "planned" && !m.view) {
        throw new ModuleRegistryError(`Module "${m.id}" is "${m.status}" but has no view`);
      }
      if (m.status === "planned" && m.view) {
        throw new ModuleRegistryError(`Module "${m.id}" has a view but is still labelled "planned"`);
      }
      byId.set(m.id, m);
      numbers.add(m.number);
    }
    this.byId = byId;
    this.modules = [...modules].sort((a, b) => a.number - b.number);
  }

  get(id: string): CaptainModule | undefined {
    return this.byId.get(id);
  }
}
