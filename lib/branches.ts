import type { SupabaseClient } from "@supabase/supabase-js";

export type Branch = { page_id: string | null; ig_user_id: string | null; ig_username: string | null };

/** All Page / Instagram pairs of a client: the main one (on the client row) first, then the extra ones. */
export async function loadBranches(db: SupabaseClient, clientId: string): Promise<Branch[]> {
  const [{ data: c }, { data: x }] = await Promise.all([
    db.from("clients").select("page_id,ig_user_id,ig_username").eq("id", clientId).maybeSingle(),
    db.from("client_accounts").select("page_id,ig_user_id,ig_username").eq("client_id", clientId).order("created_at"),
  ]);
  const out: Branch[] = [];
  const seen = new Set<string>();
  const add = (b: Branch) => {
    const key = `${b.page_id || ""}|${b.ig_user_id || ""}`;
    if ((!b.page_id && !b.ig_user_id) || seen.has(key)) return;
    seen.add(key); out.push(b);
  };
  if (c) add({ page_id: c.page_id || null, ig_user_id: c.ig_user_id || null, ig_username: c.ig_username || null });
  for (const b of (x || []) as any[]) add({ page_id: b.page_id || null, ig_user_id: b.ig_user_id || null, ig_username: b.ig_username || null });
  return out;
}
