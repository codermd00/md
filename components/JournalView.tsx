"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { saveJournalNote } from "@/app/(app)/tasks/journal-actions";

export type JCampaign = {
  id: string; name: string; type: string; label: string; running: boolean; forecast: string;
  post: { caption: string; link: string } | null;
  period: { spend: number; results: number; cpr: number | null };
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const addDays = (s: string, n: number) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) + n * 864e5).toISOString().slice(0, 10);
const money = (n: number) => "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const num = (n: number) => Math.round(n).toLocaleString("en-US");
const shiftMonth = (m: string, d: number) => { const t = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + d, 1)); return t.toISOString().slice(0, 7); };

export default function JournalView({ clientId, clientName, month, today, gridStart, gridEnd, campaigns, daily, notes: initialNotes }: {
  clientId: string; clientName: string; month: string; today: string; gridStart: string; gridEnd: string;
  campaigns: JCampaign[]; daily: Record<string, Record<string, [number, number]>>; notes: Record<string, Record<string, string>>;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(initialNotes);
  const [open, setOpen] = useState<string | null>(null);

  const days = useMemo(() => {
    const out: string[] = [];
    for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) out.push(d);
    return out;
  }, [gridStart, gridEnd]);
  const go = (m: string) => router.push(`/tasks?client=${clientId}&month=${m}`);

  async function save(day: string, campId: string, body: string) {
    if ((notes[day]?.[campId] || "") === body.trim()) return;
    setNotes((n) => {
      const d = { ...(n[day] || {}) };
      if (body.trim()) d[campId] = body.trim(); else delete d[campId];
      return { ...n, [day]: d };
    });
    await saveJournalNote({ clientId, campaignId: campId, day, body });
  }

  // campaigns shown for a day: those that spent that day, the running ones from today on, and any that already has a note
  const listFor = (day: string) => campaigns.filter((k) => (daily[k.id]?.[day]?.[0] || 0) > 0 || (day >= today && k.running) || !!notes[day]?.[k.id]);

  const sel = open;
  const dt = sel ? new Date(sel + "T00:00:00Z") : null;
  return (
    <>
      <div className="topbar" style={{ marginBottom: 12 }}>
        <div><div className="h1" style={{ fontSize: 20 }}>{MONTHS[+month.slice(5, 7) - 1]} {month.slice(0, 4)}</div><div className="sub">{clientName}</div></div>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn" onClick={() => go(shiftMonth(month, -1))}>‹</button>
          <button className="btn" onClick={() => go(today.slice(0, 7))}>Today</button>
          <button className="btn" onClick={() => go(shiftMonth(month, 1))}>›</button>
        </div>
      </div>

      <div className="jr-wd">{WD.map((w) => <span key={w}>{w}</span>)}</div>
      <div className="jr-grid">
        {days.map((d) => {
          const n = Object.keys(notes[d] || {}).length;
          return (
            <button key={d} className={`jr-day ${d.slice(0, 7) !== month ? "out" : ""} ${d === today ? "today" : ""}`} onClick={() => setOpen(d)}>
              <span>{+d.slice(8, 10)}</span>
              {n > 0 && <i className="jr-dot">{n}</i>}
            </button>
          );
        })}
      </div>

      {sel && dt && (
        <div className="overlay" onClick={() => setOpen(null)}>
          <div className="modal" style={{ width: 640 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <h2 style={{ margin: 0 }}>{WD[(dt.getUTCDay() + 6) % 7]}, {dt.getUTCDate()} {MONTHS[dt.getUTCMonth()]} {dt.getUTCFullYear()}{sel === today ? " · Today" : ""}</h2>
              <button className="btn" onClick={() => setOpen(null)}>✕</button>
            </div>

            <label className="f" style={{ marginBottom: 14 }}>General
              <textarea key={sel + "g"} rows={2} defaultValue={notes[sel]?.[""] || ""} onBlur={(e) => save(sel, "", e.target.value)} />
            </label>

            {listFor(sel).length === 0 && <div className="sub">No campaigns for this day</div>}
            <div style={{ display: "grid", gap: 12 }}>
              {listFor(sel).map((k) => {
                const v = daily[k.id]?.[sel];
                const spend = v ? v[0] : 0, res = v ? v[1] : 0;
                const cpr = res > 0 ? (k.type === "reach" ? (spend / res) * 1000 : spend / res) : null;
                return (
                  <div className="rc" key={k.id}>
                    <div className="rch"><b style={{ flex: 1, minWidth: 0 }}>{k.name}</b><span className="chip sm mute">{k.label}</span></div>
                    <div className="rcs">
                      <div><span>{sel === today ? "Spent today" : "Spent"}</span><b>{money(spend)}</b></div>
                      <div><span>Results</span><b>{num(res)}</b></div>
                      <div><span>Price</span><b>{cpr === null ? "—" : money(cpr)}</b></div>
                      <div><span>This month</span><b>{money(k.period.spend)} · {num(k.period.results)}</b></div>
                    </div>
                    {k.post && (
                      <div className="sub" style={{ margin: 0 }}>
                        {k.post.link ? <a href={k.post.link} target="_blank" rel="noreferrer" style={{ color: "var(--blue2)" }}>Post</a> : "Post"}: {k.post.caption || "—"}
                      </div>
                    )}
                    {sel === today && k.forecast && <div className="sub" style={{ margin: 0 }}>{k.forecast}</div>}
                    <textarea key={sel + k.id} rows={2} placeholder="Notes" defaultValue={notes[sel]?.[k.id] || ""} onBlur={(e) => save(sel, k.id, e.target.value)} />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
