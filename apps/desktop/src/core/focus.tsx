import { createContext, useContext } from "react";

/** A saved item the user asked to open, e.g. from a search result (D-048). */
export interface FocusTarget {
  collection: string;
  id: string;
}

const FocusContext = createContext<FocusTarget | null>(null);

export const FocusProvider = FocusContext.Provider;

/**
 * The id of the item to open when the module was reached from search, if it
 * belongs to `collection`. The shell remounts the module for each request,
 * so views can read this once when they mount.
 */
export function useFocusTarget(collection: string): string | null {
  const f = useContext(FocusContext);
  return f && f.collection === collection ? f.id : null;
}
