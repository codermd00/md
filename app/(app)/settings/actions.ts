"use server";
import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { testClientConnectivity, type ConnectivityResult } from "@/lib/connectivity";

async function requireUser() {
  const sb = createServerSupabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) throw new Error("Unauthorized");
  return sb;
}

export async function runConnectivity(adAccount: string): Promise<ConnectivityResult> {
  await requireUser();
  if (!adAccount.trim()) throw new Error("Enter the ad account ID");
  return testClientConnectivity(adAccount);
}

const NUMERIC = ["late_threshold", "goal_risk_days", "day_hours", "default_budget", "default_days", "sync_interval"] as const;
const BOOLS = ["notify_new_post", "notify_run_done", "notify_error"] as const;

export async function saveSettings(formData: FormData): Promise<{ ok: boolean; message: string }> {
  const sb = await requireUser();
  const rows: { key: string; value: unknown }[] = [];
  for (const k of NUMERIC) {
    const n = Number(formData.get(k));
    if (!Number.isFinite(n) || n <= 0) return { ok: false, message: `Invalid value: ${k}` };
    if (k === "sync_interval" && n < 5) return { ok: false, message: "Minimum sync interval is 5 minutes" };
    rows.push({ key: k, value: n });
  }
  const times = String(formData.get("alert_times") || "").split(",").map((t) => t.trim()).filter(Boolean);
  if (times.some((t) => !/^([01]?\d|2[0-3]):[0-5]\d$/.test(t))) return { ok: false, message: "Alert times must look like 12:00,18:00" };
  rows.push({ key: "alert_times", value: times.join(",") });
  for (const k of BOOLS) rows.push({ key: k, value: formData.get(k) === "on" });
  const { error } = await sb.from("settings").upsert(rows, { onConflict: "key" });
  if (error) return { ok: false, message: error.message };
  // Ready posts with no ad set chosen yet follow the new defaults
  await sb.from("posts").update({
    budget: rows.find((r) => r.key === "default_budget")?.value, days: rows.find((r) => r.key === "default_days")?.value,
  }).eq("status", "ready").is("meta_adset_id", null);
  revalidatePath("/settings");
  revalidatePath("/content");
  return { ok: true, message: "Saved" };
}

/** Creates a client from a successful connection test; the month's details are completed on the client page. */
export async function createClientFromTest(i: { adAccountId: string; name: string; branches: { pageId: string; igId: string; igUsername: string }[]; status?: string; currency?: string }): Promise<{ ok: boolean; message: string; id?: string }> {
  const sb = await requireUser();
  const name = i.name.trim();
  const acc = String(i.adAccountId || "").replace(/^act_/, "").trim();
  if (!name) return { ok: false, message: "Name is required" };
  if (!/^\d{6,}$/.test(acc)) return { ok: false, message: "Invalid ad account ID" };
  const br = (i.branches || []).filter((b) => b.pageId || b.igId);
  const pageId = br[0]?.pageId || "", igId = br[0]?.igId || "";
  const checks: [string, string][] = [["ad_account_id", acc], ...br.flatMap((b) => [["page_id", b.pageId], ["ig_user_id", b.igId]] as [string, string][])];
  for (const [col, v] of checks) {
    if (!v) continue;
    const { data: dup } = await sb.from("clients").select("id,name").eq(col, v).limit(1);
    if (dup?.length) return { ok: false, message: `${col === "ad_account_id" ? "Ad account" : col === "page_id" ? "Page" : "Instagram"} already used by ${dup[0].name}`, id: col === "ad_account_id" ? dup[0].id : undefined };
  }
  const { data, error } = await sb.from("clients").insert({
    name, ad_account_id: acc, page_id: pageId || null, ig_user_id: igId || null,
    ig_username: (br[0]?.igUsername || "").replace(/^@/, "") || null,
    account_status: i.status || null, currency: i.currency || null, budget: 0, run_posts: true,
  }).select("id").single();
  if (error) return { ok: false, message: error.message };
  if (br.length > 1) {
    await sb.from("client_accounts").insert(br.slice(1).map((b) => ({ client_id: data.id, page_id: b.pageId || null, ig_user_id: b.igId || null, ig_username: (b.igUsername || "").replace(/^@/, "") || null })));
  }
  revalidatePath("/clients");
  return { ok: true, message: "Client added", id: data.id };
}
