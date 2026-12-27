import { PageHeader } from "@/app/page-header";
import { TabBar } from "@/app/tab-bar";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { loadAllFoods, loadPicker } from "@/lib/foods-data";
import { FoodsManager } from "./foods-manager";

export default async function FoodsPage() {
  await connection();
  const { supabase, profile } = await requireUser();
  if (!profile.onboarded_at) redirect("/onboarding");
  const [all, { meals }] = await Promise.all([loadAllFoods(supabase), loadPicker(supabase)]);
  return (
    <main className="page">
      <PageHeader title="Foods & meals" />
      <FoodsManager
        foods={all}
        meals={meals}
        required={{ protein: profile.require_protein, fat: profile.require_fat, carbs: profile.require_carbs }}
      />
      <TabBar active="foods" />
    </main>
  );
}
