import { FoodLibraryProvider } from "@/app/food-library";
import { loadPicker } from "@/lib/foods-data";
import { getUserContext } from "@/lib/session";
import { getSupabaseConfig } from "@/lib/supabase/config";

/**
 * Calendar and Food. A layout isn't fetched again when only the day changes, so the saved foods load
 * once here instead of on every tap. Saving, archiving or logging a food refreshes it (revalidatePath).
 */
export default async function DayLayout({ children }: LayoutProps<"/">) {
  const ctx = getSupabaseConfig() ? await getUserContext() : null;
  if (!ctx?.profile.onboarded_at) return children;
  void ctx.supabase.rpc("touch_last_active").then(() => {});
  return <FoodLibraryProvider library={loadPicker(ctx.supabase)}>{children}</FoodLibraryProvider>;
}
