import { resolveGoal } from "@/lib/auto-goal";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase/server";
import { daysLeft, todayStr } from "@/lib/dates";
import { cprValue, TYPE_LABEL, type CampaignType } from "@/lib/results";
import { campaignStart, computeProgress } from "@/lib/progress";
import { EditClientButton } from "@/components/ClientPageEdit";

export const dynamic = "force-dynamic";
const money = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const ago = (iso: string | null) => {
  if (!iso) return "Never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "Now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const limitText = (t: string, v: number) => "$" + (v < 0.01 ? v.toFixed(3) : v.toFixed(2)) + (t === "reach" ? " /1K" : "");

export default async function ClientPage({ params }: { params: { id: string } }) {
  const sb = createServerSupabase();
  const { data: c } = await sb.from("clients").select("*").eq("id", params.id).single();
  if (!c) notFound();

  const { data: camps } = await sb.from("campaigns").select("id,name,type,effective_status,start_time,stop_time").eq("client_id", c.id);
  const { data: accts } = await sb.from("client_accounts").select("page_id,ig_user_id,ig_username").eq("client_id", c.id).order("created_at");
  const ids = (camps || []).map((k: any) => k.id);
  const today = todayStr();
  const [{ data: ranges }, { data: goals }, { data: thr }] = await Promise.all([
    ids.length ? sb.from("insights_range").select("entity_id,date_from,spend,results,synced_at,auto_budget").eq("level", "campaign").in("entity_id", ids).order("synced_at", { ascending: false }) : Promise.resolve({ data: [] as any[] }),
    c.period_start && ids.length ? sb.from("campaign_goals").select("campaign_id,budget,target").eq("period_start", c.period_start).in("campaign_id", ids) : Promise.resolve({ data: [] as any[] }),
    sb.from("settings").select("value").eq("key", "late_threshold"),
  ]);
  const threshold = Number((thr || [])[0]?.value) || 95;

  // Budget split per campaign: spent, still reserved for it, and what is committed in total
  const rows = (camps || []).map((k: any) => {
    const r = (ranges || []).find((x: any) => x.entity_id === k.id && (!c.period_start || x.date_from === c.period_start));
    const spend = r ? Number(r.spend) : 0;
    const g = resolveGoal((goals || []).find((x: any) => x.campaign_id === k.id), r?.auto_budget, k.type, ((c.alert_limits || {}) as any)[k.type]);
    const budget = g.budget;
    const target = g.target;
    return { k, spend, budget, target, balance: budget !== null ? budget - spend : null, committed: Math.max(budget || 0, spend) };
  }).filter((x: any) => x.spend > 0 || (x.budget || 0) > 0 || x.k.effective_status === "ACTIVE").sort((a: any, b: any) => b.committed - a.committed);

  // running = ON in Meta, not past its stop date, and it spent this month (or just started). A campaign stays running between ad sets.
  const nowMs = Date.now();
  const running = (k: any, spend: number): boolean => {
    if (String(k.effective_status || "") !== "ACTIVE") return false;
    if (k.stop_time && new Date(k.stop_time).getTime() <= nowMs) return false;
    const fresh = k.start_time && nowMs - new Date(k.start_time).getTime() < 3 * 864e5;
    return spend > 0.5 || !!fresh;
  };
  // every campaign that spent this month stays listed; stopped ones are only marked, never judged
  const live = rows.filter((x: any) => x.spend > 0 || running(x.k, x.spend)).map((x: any) => {
    const r = (ranges || []).find((y: any) => y.entity_id === x.k.id && (!c.period_start || y.date_from === c.period_start));
    const result = r ? Number(r.results) : 0;
    const p = computeProgress({
      type: x.k.type, periodStart: campaignStart(c.period_start, x.k.start_time, c.period_end), periodEnd: c.period_end, today,
      result, spend: x.spend, goalTarget: x.target, goalBudget: x.budget, threshold,
    });
    const on = running(x.k, x.spend);
    return { ...x, result, p, on, cpr: cprValue(x.k.type as CampaignType, x.spend, result) };
  }).sort((a: any, b: any) => (b.on ? 1 : 0) - (a.on ? 1 : 0) || (a.p.status === "late" ? 0 : 1) - (b.p.status === "late" ? 0 : 1) || b.spend - a.spend);
  const liveOn = live.filter((x: any) => x.on);


  const total = Number(c.budget) || 0;
  const spent = rows.reduce((s: number, x: any) => s + x.spend, 0);
  // only campaigns running now still hold their unspent budget; finished ones release it
  const reserved = liveOn.reduce((s: number, x: any) => s + Math.max(0, (x.budget || 0) - x.spend), 0);
  const committed = spent + reserved;
  const free = total - committed;            // not given to any campaign yet
  const left = daysLeft(c.period_end, todayStr());
  const pct = (n: number) => (total > 0 ? Math.min(100, Math.max(0, (n / total) * 100)) : 0);
  const limits = (c.alert_limits || {}) as Record<string, number>;
  const limitRows = Object.entries(limits).filter(([, v]) => Number(v) > 0);

  const lim = (t: string) => (limits[t] != null ? String(limits[t]) : "");
  const editInput = {
    id: c.id, name: c.name, ig_username: c.ig_username || "", ad_account_id: c.ad_account_id || "",
    period_start: c.period_start || "", period_end: c.period_end || "", budget: String(c.budget || ""),
    business_type: c.business_type || "", city: c.city || "", page_id: c.page_id || "", ig_user_id: c.ig_user_id || "", run_posts: c.run_posts !== false,
    branches: (accts || []).map((a: any) => ({ page_id: a.page_id || "", ig_user_id: a.ig_user_id || "", ig_username: a.ig_username || "" })),
    alert_messages: lim("messages"), alert_engagement: lim("engagement"), alert_reach: lim("reach"), alert_visit: lim("visit"), alert_leads: lim("leads"), alert_thruplay: lim("thruplay"), contact_channel: c.contact_channel || "", contact_handle: c.contact_handle || "", contact_every: c.contact_every ? String(c.contact_every) : "",
  };

  const info: [string, string][] = [
    ["Ad account", c.ad_account_id ? `act_${c.ad_account_id}` : "—"],
    ["Instagram", [c.ig_username, ...(accts || []).map((a: any) => a.ig_username)].filter(Boolean).map((u: any) => `@${u}`).join(" · ") || "—"],
    ["Business", c.business_type || "—"],
    ["City", c.city || "—"],
    ["Currency", c.currency || "—"],
    ["Period", `${c.period_start || "—"} → ${c.period_end || "—"}`],
    ["Days left", left === null ? "—" : String(left)],
    ["Posts fetching", c.run_posts ? "On" : "Off"],
    ["Last sync", ago(c.synced_at)],
  ];

  return (
    <>
      <Link href="/clients" className="back">← Clients</Link>
      <div className="topbar">
        <div>
          <div className="h1">{c.name}</div>
          <div className="sub">{c.ig_username ? `@${c.ig_username}` : ""}</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <EditClientButton initial={editInput} />
          <Link className="btn" href={`/performance?client=${c.id}`}>Performance</Link>
          <span className={`chip ${c.account_status === "active" ? "ok" : c.account_status ? "bad" : "warn"}`}>{c.account_status || "Not synced"}</span>
        </div>
      </div>

      <div className="grid g4" style={{ marginBottom: 18 }}>
        <div className="card"><div className="sub">Budget</div><div className="h1">{money(total)}</div></div>
        <div className="card"><div className="sub">Spent</div><div className="h1">{money(spent)}</div></div>
        <div className="card"><div className="sub">Remaining</div><div className="h1">{money(Math.max(0, total - spent))}</div></div>
        <div className="card"><div className="sub">Available to allocate</div><div className="h1" style={free < 0 ? { color: "var(--red)" } : undefined}>{money(free)}</div></div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h3>Budget split</h3>
        <div style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden", background: "var(--surface2)" }}>
          <i style={{ width: `${pct(spent)}%`, background: "var(--blue2)" }} />
          <i style={{ width: `${pct(reserved)}%`, background: "var(--orange)" }} />
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 10, fontSize: 12.5 }}>
          <span><i className="wdotl" style={{ background: "var(--blue2)" }} />Spent {money(spent)}</span>
          <span><i className="wdotl" style={{ background: "var(--orange)" }} />Reserved for campaigns {money(reserved)}</span>
          <span><i className="wdotl" style={{ background: "var(--surface2)", border: "1px solid var(--border)" }} />Free {money(Math.max(0, free))}</span>
        </div>
        {free < 0 && <div className="sub" style={{ marginTop: 8, color: "var(--red)" }}>Campaign budgets exceed the client budget by {money(-free)}</div>}
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <h3>Campaigns this month</h3>
        {live.length === 0 ? (
          <div className="empty"><b>No campaigns this month</b></div>
        ) : (
          <div className="rcl">
            {live.map(({ k, spend, budget, target, result, p, cpr, on }: any) => {
              const st = p.status as string;
              const cls = !on ? "mute" : st === "achieved" || st === "on_track" ? "ok" : st === "no_target" ? "warn" : "bad";
              const label = ({ achieved: "Achieved", on_track: "On track", late: "Late", missed: "Missed", no_target: "No target" } as Record<string, string>)[st];
              const chipText = on ? label : "Stopped";
              return (
                <div className="rc" key={k.id}>
                  <div className="rch">
                    <b>{k.name}</b>
                    <span className="chip mute sm">{TYPE_LABEL[k.type as CampaignType]}</span>
                    <span className={`chip sm ${cls}`} style={{ marginLeft: "auto" }}>{chipText}</span>
                  </div>
                  <div className="rcs">
                    <div><span>Budget</span><b>{budget !== null ? money(budget) : "—"}</b></div>
                    <div><span>Spent</span><b>{money(spend)}</b></div>
                    <div><span>Price</span><b>{cpr === null ? "—" : limitText(k.type, cpr)}</b></div>
                    <div><span>Results</span><b>{result.toLocaleString("en-US")}{target !== null ? ` / ${target.toLocaleString("en-US")}` : ""}</b></div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid g2" style={{ marginBottom: 18 }}>
        <div className="card">
          <h3>Details</h3>
          {info.map(([l, v]) => <div className="dsum" key={l} style={{ cursor: "default" }}><span className="sub" style={{ margin: 0 }}>{l}</span><b>{v}</b></div>)}
        </div>
        <div className="card">
          <h3>Cost limits</h3>
          {limitRows.length === 0 ? <div className="sub" style={{ margin: 0 }}>No limits set</div> : limitRows.map(([t, v]) => (
            <div className="dsum" key={t} style={{ cursor: "default" }}><span className="sub" style={{ margin: 0 }}>{TYPE_LABEL[t as CampaignType] || t}</span><b>{limitText(t, Number(v))}</b></div>
          ))}
        </div>
      </div>

    </>
  );
}
