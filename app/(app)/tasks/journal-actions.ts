"use server";
import { createServerSupabase } from "@/lib/supabase/server";

/** Saves (or clears) the note of one day: for one campaign, or the general one when campaignId is empty. */
export async function saveJournalNote(i: { clientId: string; campaignId: string; day: string; body: string }): Promise<{ ok: boolean; message: string }> {
  const sb = createServerSupabase();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) return { ok: false, message: "Unauthorized" };
  if (!i.clientId || !/^\d{4}-\d{2}-\d{2}$/.test(i.day)) return { ok: false, message: "Invalid" };
  const body = i.body.trim().slice(0, 5000);
  let q = sb.from("journal_notes").select("id").eq("client_id", i.clientId).eq("day", i.day);
  q = i.campaignId ? q.eq("campaign_id", i.campaignId) : q.is("campaign_id", null);
  const { data: ex } = await q.limit(1);
  const id = ex?.[0]?.id;
  if (!body) {
    if (id) await sb.from("journal_notes").delete().eq("id", id);
    return { ok: true, message: "" };
  }
  const { error } = id
    ? await sb.from("journal_notes").update({ body, updated_at: new Date().toISOString() }).eq("id", id)
    : await sb.from("journal_notes").insert({ client_id: i.clientId, campaign_id: i.campaignId || null, day: i.day, body });
  return error ? { ok: false, message: error.message } : { ok: true, message: "" };
}
