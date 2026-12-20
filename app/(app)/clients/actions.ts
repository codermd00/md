"use server";
import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { syncClient, syncAll } from "@/lib/sync";
import { normAct } from "@/lib/meta";

async function requireUser() {
  const sb = createServerSupabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) throw new Error("Unauthorized");
  return sb;
}

export type ClientInput = {
  id?: string; name: string; ig_username: string; ad_account_id: string;
  period_start: string; period_end: string; budget: string; business_type: string; city: string;
  page_id: string; ig_user_id: string; run_posts: boolean;
  branches?: { page_id: string; ig_user_id: string; ig_username: string }[];
  alert_messages: string; alert_engagement: string; alert_reach: string; alert_visit: string; alert_leads: string; alert_thruplay: string;
  contact_channel?: string; contact_handle?: string; contact_every?: string;
};

export async function saveClient(input: ClientInput): Promise<{ ok: boolean; message: string }> {
  const sb = await requireUser();
  const name = input.name.trim();
  const acc = normAct(input.ad_account_id);
  if (!name) return { ok: false, message: "Name is required" };
  if (!/^\d{6,}$/.test(acc)) return { ok: false, message: "Invalid ad account ID" };
  if (input.period_start && input.period_end && input.period_end < input.period_start)
    return { ok: false, message: "Period end is before start" };

  const pageId = input.page_id.trim(), igId = input.ig_user_id.trim();
  if ((pageId && !/^\d{5,}$/.test(pageId)) || (igId && !/^\d{5,}$/.test(igId)))
    return { ok: false, message: "Page ID / Instagram ID must be numbers" };
  for (const [col, v] of [["page_id", pageId], ["ig_user_id", igId]] as const) {
    if (!v) continue;
    const { data: dup } = await sb.from("clients").select("name").eq(col, v).neq("id", input.id || "00000000-0000-0000-0000-000000000000").limit(1);
    if (dup?.length) return { ok: false, message: `${col === "page_id" ? "Page ID" : "Instagram ID"} already used by ${dup[0].name}` };
  }

  const row = {
    page_id: pageId || null, ig_user_id: igId || null, run_posts: !!input.run_posts,
    alert_limits: Object.fromEntries(
      (["messages", "engagement", "reach", "visit", "leads", "thruplay"] as const)
        .map((t) => [t, Number((input as any)["alert_" + t])] as const).filter(([, v]) => v > 0)
    ),
    ...(input.contact_channel !== undefined ? {
      contact_channel: input.contact_channel === "whatsapp" || input.contact_channel === "telegram" ? input.contact_channel : null,
      contact_handle: (input.contact_handle || "").trim() || null,
      contact_every: Number(input.contact_every) > 0 ? Math.round(Number(input.contact_every)) : null,
    } : {}),
    name, ad_account_id: acc,
    ig_username: input.ig_username.trim().replace(/^@/, "") || null,
    period_start: input.period_start || null, period_end: input.period_end || null,
    budget: Number(input.budget) || 0,
    business_type: input.business_type.trim() || null, city: input.city.trim() || null,
  };
  let id = input.id;
  let oldStart: string | null = null;
  if (id) {
    const { data: old } = await sb.from("clients").select("period_start").eq("id", id).maybeSingle();
    oldStart = old?.period_start || null;
    const { error } = await sb.from("clients").update(row).eq("id", id);
    if (error) return { ok: false, message: error.code === "23505" ? "This ad account belongs to another client" : error.message };
  } else {
    const { data, error } = await sb.from("clients").insert(row).select("id").single();
    if (error) return { ok: false, message: error.code === "23505" ? "This ad account belongs to another client" : error.message };
    id = data.id;
  }
  if (input.branches) {
    const extra = input.branches.map((b) => ({ page_id: (b.page_id || "").trim(), ig_user_id: (b.ig_user_id || "").trim(), ig_username: (b.ig_username || "").trim().replace(/^@/, "") }))
      .filter((b) => (b.page_id || b.ig_user_id) && /^\d{5,}$/.test(b.page_id || "0".repeat(5)) && /^\d{5,}$/.test(b.ig_user_id || "0".repeat(5)));
    await sb.from("client_accounts").delete().eq("client_id", id!);
    if (extra.length) await sb.from("client_accounts").insert(extra.map((b) => ({ client_id: id, page_id: b.page_id || null, ig_user_id: b.ig_user_id || null, ig_username: b.ig_username || null })));
  }
  const r = await syncClient(id!);
  revalidatePath("/clients");
  return { ok: true, message: r.ok ? `Saved and synced (${r.detail})` : `Saved, but sync failed: ${r.detail}` };
}

export async function deleteClient(id: string): Promise<{ ok: boolean; message: string }> {
  const sb = await requireUser();
  const { error } = await sb.from("clients").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/clients");
  return { ok: true, message: "Deleted" };
}

export async function syncNow(id?: string): Promise<{ ok: boolean; message: string }> {
  await requireUser();
  if (id) {
    const r = await syncClient(id);
    revalidatePath("/clients"); revalidatePath(`/clients/${id}`);
    return { ok: r.ok, message: r.detail };
  }
  const rs = await syncAll();
  revalidatePath("/clients");
  const bad = rs.filter((r) => !r.ok);
  return { ok: bad.length === 0, message: bad.length ? `${bad.length} failed: ${bad[0].detail}` : `Synced ${rs.length} client(s)` };
}
