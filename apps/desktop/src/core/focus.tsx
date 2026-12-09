import { createContext, useContext } from "react";
import type { SearchResult } from "./search";

/** A saved item the user asked to open, e.g. from a search result (D-048). */
export interface FocusTarget {
  collection: string;
  id: string;
}

const FocusContext = createContext<FocusTarget | null>(null);
const NavigateContext = createContext<((target: { moduleId: string; collection?: string; id?: string }) => void) | null>(null);

export const FocusProvider = FocusContext.Provider;
export const NavigateProvider = NavigateContext.Provider;

/**
 * The id of the item to open when the module was reached from search, if it
 * belongs to `collection`. The shell remounts the module for each request,
 * so views can read this once when they mount.
 */
export function useFocusTarget(collection: string): string | null {
  const f = useContext(FocusContext);
  return f && f.collection === collection ? f.id : null;
}

/** Lets modules like Knowledge Vault and Research Assistant open cited items across Captain. */
export function useNavigateItem() {
  return useContext(NavigateContext);
}

export function toNavigateTarget(r: Pick<SearchResult, "moduleId" | "collection" | "id">) {
  return { moduleId: r.moduleId, collection: r.collection, id: r.id };
}
