"use client";

import { createContext, use, type ReactNode } from "react";
import type { FoodLibrary } from "@/lib/foods-data";

const Library = createContext<Promise<FoodLibrary> | null>(null);

export function FoodLibraryProvider({ library, children }: { library: Promise<FoodLibrary>; children: ReactNode }) {
  return <Library value={library}>{children}</Library>;
}

/** Saved foods, meals and recents, loaded by the (day) layout. */
export function useFoodLibrary(): FoodLibrary {
  const library = use(Library);
  if (!library) throw new Error("useFoodLibrary needs the (day) layout");
  return use(library);
}
