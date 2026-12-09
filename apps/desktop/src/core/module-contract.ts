/**
 * Captain module contract (doc 02 §4), first-sprint subset.
 *
 * Kept deliberately small: the docs say not to build a plugin marketplace
 * prematurely. Fields are added only when a real module needs them.
 */
import type { ComponentType, LazyExoticComponent } from "react";

/** Honest status labels (doc 08 §7). A module must not claim more than it does. */
export type ModuleStatus = "planned" | "prototype" | "beta" | "stable";

/** Roadmap phase from doc 08 §6. */
export type RoadmapPhase = 0 | 1 | 2 | 3 | 4 | 5;

export interface CaptainModule {
  /** Stable ID; also the future directory name under /modules. */
  id: string;
  /** Environment number 1–13 from the product blueprint. */
  number: number;
  title: string;
  summary: string;
  status: ModuleStatus;
  phase: RoadmapPhase;
  /** What does not work yet; displayed to the user, never hidden. */
  limitations: string[];
  /** Present only once a working view exists. Usually lazy-loaded. */
  view?: ComponentType | LazyExoticComponent<ComponentType>;
}
