import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import TasksView from "@/components/TasksView";
import JournalView, { type JCampaign } from "@/components/JournalView";
import { addDays, todayStr } from "@/lib/dates";
import { fetchAll } from "@/lib/fetchall";
import { cprValue, TYPE_LABEL, type CampaignType } from "@/lib/results";
import { resolveGoal } from "@/lib/auto-goal";

export const dynamic = "force-dynamic";

const dow = (d: string) => (new Date(d + "T00:00:00Z").getUTCDay() + 6) % 7; // Monday = 0
const nf = (n: number) => Math.round(n).toLocaleString("en-US");

export default async function TasksPage({ searchParams }: { searchParams: { client?: string; tab?: string; month?: string } }) {
  const sb = createServerSupabase();
  const tabs = (
    <div className="btabs" style={{ marginTop: 0, marginBottom: 12 }}>
      <Link href={`/tasks${searchParams.client ? `?client=${searchParams.client}` : ""}`} className={`btab ${searchParams.tab !== "tasks" ? "on" : ""}`}>Journal</Link>
      <Link href={`/tasks?tab=tasks${searchParams.client ? `&client=${searchParams.client}` : ""}`} className={`btab ${searchParams.tab === "tasks" ? "on" : ""}`}>Tasks & Notes</Link>
    </div>
  );

  if (searchParams.tab === "tasks") {
    const [{ data: tasks }, { data: notes }, { data: clients }] = await Promise.all([
      sb.from("tasks").select("id,title,priority,status,client_id,due_date,created_at").order("created_at", { ascending: false }).limit(500),
      sb.from("notes").select("id,title,body,created_at").order("created_at", { ascending: false }).limit(500),
      sb.from("clients").select("id,name").order("name"),
    ]);
    const initial = ((clients || []) as any[]).some((c) => c.id === searchParams.client) ? String(searchParams.client) : "";
    return (
      <>
        {tabs}
        <TasksView
          key={initial}
          initialClient={initial}
          clients={(clients || []) as any[]}
          tasks={(tasks || []).map((t: any) => ({ id: t.id, title: t.title, priority: t.priority, status: t.status, clientId: t.client_id || "", due: t.due_date || "" }))}
          notes={(notes || []).map((n: any) => ({ id: n.id, title: n.title || "", body: n.body || "", at: n.created_at }))}
        />
      </>
    );
  }

  // ---------- Journal ----------
  const today = todayStr();
  const { data: clients } = await sb.from("clients").select("id,name,period_start,period_end,alert_limits").order("name");
  const list: any[] = clients || [];
  const client = list.find((c) => c.id === searchParams.client) || list[0];
  if (!client) return <>{tabs}<div className="panel empty"><b>No clients yet</b></div></>;

  const month = /^\d{4}-\d{2}$/.test(searchParams.month || "") ? String(searchParams.month) : today.slice(0, 7);
  const first = month + "-01";
  const last = addDays(new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1)).toISOString().slice(0, 10), -1);
  const gridStart = addDays(first, -dow(first));
  const gridEnd = addDays(last, 6 - dow(last));
  const dailyFrom = gridStart < addDays(today, -4) ? gridStart : addDays(today, -4);

  const { data: camps } = await sb.from("campaigns").select("id,meta_id,name,type,effective_status,status,start_time,stop_time").eq("client_id", client.id);
  const ids = (camps || []).map((k: any) => k.id);
  const none = ["00000000-0000-0000-0000-000000000000"];
  const [daily, notesRows, rangeRows, goalRows, postRows] = await Promise.all([
    fetchAll<any>((a, b) => sb.from("insights_daily").select("entity_id,day,spend,results").eq("client_id", client.id).eq("level", "campaign").gte("day", dailyFrom).lte("day", gridEnd).range(a, b) as any),
    sb.from("journal_notes").select("campaign_id,day,body").eq("client_id", client.id).gte("day", gridStart).lte("day", gridEnd).then((r: any) => r.data || []),
    client.period_start ? sb.from("insights_range").select("entity_id,spend,results,auto_budget,synced_at").eq("level", "campaign").eq("date_from", client.period_start).in("entity_id", ids.length ? ids : none).order("synced_at", { ascending: false }).then((r: any) => r.data || []) : [],
    client.period_start ? sb.from("campaign_goals").select("campaign_id,budget,target").eq("period_start", client.period_start).in("campaign_id", ids.length ? ids : none).then((r: any) => r.data || []) : [],
    sb.from("posts").select("meta_campaign_id,caption,permalink,created_at").eq("client_id", client.id).not("meta_campaign_id", "is", null).order("created_at", { ascending: false }).limit(200).then((r: any) => r.data || []),
  ]);

  const dmap: Record<string, Record<string, [number, number]>> = {};
  for (const d of daily) (dmap[d.entity_id] ||= {})[d.day] = [Number(d.spend) || 0, Number(d.results) || 0];
  const nmap: Record<string, Record<string, string>> = {};
  for (const n of notesRows) (nmap[n.day] ||= {})[n.campaign_id || ""] = n.body;

  const nowMs = Date.now();
  const inPeriod = !client.period_start || (today >= client.period_start && (!client.period_end || today <= client.period_end));
  const campaigns: JCampaign[] = (camps || []).map((k: any) => {
    const type = k.type as CampaignType;
    const r = rangeRows.find((x: any) => x.entity_id === k.id);
    const spend = r ? Number(r.spend) : 0, results = r ? Number(r.results) : 0;
    const fresh = k.start_time && nowMs - new Date(k.start_time).getTime() < 3 * 864e5;
    const running = inPeriod && String(k.effective_status || k.status || "") === "ACTIVE" && !(k.stop_time && new Date(k.stop_time).getTime() <= nowMs) && (spend > 0.5 || !!fresh);

    // pace of the last 3 full days → what to expect in 2 days
    let forecast = "";
    if (running && type !== "other") {
      let s = 0, q = 0;
      for (let i = 1; i <= 3; i++) { const v = dmap[k.id]?.[addDays(today, -i)]; if (v) { s += v[0]; q += v[1]; } }
      const avgS = s / 3, avgQ = q / 3;
      if (avgS > 0) {
        const g = resolveGoal(goalRows.find((x: any) => x.campaign_id === k.id), r?.auto_budget, type, client.alert_limits?.[type]);
        const left = g.budget !== null ? g.budget - spend : null;
        forecast = `In 2 days at this pace: +${nf(avgQ * 2)} ${TYPE_LABEL[type].toLowerCase()}, +$${nf(avgS * 2)} spend`
          + (left !== null ? (left > 0 ? ` · budget lasts ${(left / avgS).toFixed(1)} days` : " · budget used") : "");
      }
    }
    const post = postRows.find((p: any) => p.meta_campaign_id === k.meta_id);
    return {
      id: k.id, name: k.name, type, label: TYPE_LABEL[type], running, forecast,
      post: post ? { caption: String(post.caption || "").slice(0, 90), link: post.permalink || "" } : null,
      period: { spend, results, cpr: cprValue(type, spend, results) },
    };
  });

  return (
    <>
      {tabs}
      <JournalView
        key={client.id + month}
        clientId={client.id} clientName={client.name} month={month} today={today}
        gridStart={gridStart} gridEnd={gridEnd}
        campaigns={campaigns} daily={dmap} notes={nmap}
      />
    </>
  );
}
