"use client";
import type React from "react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markSeen, setClientPriority } from "@/app/(app)/overview/actions";

export type OvChip = { text: string; tone: "bad" | "warn" | "mute"; seen?: { campaignId: string; periodStart: string; spend: number } };
export type OvCard = {
  id: string; name: string; left: string; ring: number; ringText: string; color: string; count: number;
  chips: OvChip[]; priority: boolean; late: boolean; account: boolean; noTarget: boolean;
};
type Tab = "all" | "priority" | "late" | "account" | "none";
const TABS: { k: Tab; l: string }[] = [{ k: "all", l: "All" }, { k: "priority", l: "Priority" }, { k: "late", l: "Late" }, { k: "account", l: "Account issues" }, { k: "none", l: "No target" }];

export default function OverviewGrid({ cards }: { cards: OvCard[] }) {
  const [tab, setTab] = useState<Tab>("all");
  const [pending, start] = useTransition();
  const router = useRouter();
  const match = (c: OvCard, t: Tab) => t === "all" || (t === "priority" && c.priority) || (t === "late" && c.late) || (t === "account" && c.account) || (t === "none" && c.noTarget);
  const shown = cards.filter((c) => match(c, tab)).sort((a, b) => Number(b.priority) - Number(a.priority));
  const n = (t: Tab) => cards.filter((c) => match(c, t)).length;
  return (
    <>
      <div className="btabs" style={{ marginTop: 0, marginBottom: 12 }}>
        {TABS.map((t) => <span key={t.k} className={`btab ${tab === t.k ? "on" : ""}`} onClick={() => setTab(t.k)}>{t.l} · {n(t.k)}</span>)}
      </div>
      <div className="ovgrid">
        {shown.map((c) => (
          <Link href={`/performance?client=${c.id}`} className="ovc" key={c.id}>
            <div className="hd">
              <span className="who">
                <span className="ring" style={{ "--p": c.ring, "--c": c.color } as React.CSSProperties}><i>{c.ringText}</i></span>
                <span style={{ minWidth: 0 }}><b>{c.name}</b><small>{c.left}</small></span>
              </span>
              <span className="cnt" style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                {c.count} campaign{c.count === 1 ? "" : "s"}
                <button
                  title={c.priority ? "Remove from Priority" : "Add to Priority"}
                  disabled={pending}
                  style={{ all: "unset", cursor: "pointer", fontSize: 18, lineHeight: 1, color: c.priority ? "var(--orange)" : "var(--t3)" }}
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); start(async () => { await setClientPriority(c.id, !c.priority); router.refresh(); }); }}
                >{c.priority ? "★" : "☆"}</button>
              </span>
            </div>
            {c.chips.length > 0 && (
              <div className="chips">
                {c.chips.map((x, i) => (
                  <span key={i} className={`chip sm ${x.tone}`} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {x.text}
                    {x.seen && (
                      <button
                        title="Seen"
                        disabled={pending}
                        style={{ all: "unset", cursor: "pointer", fontWeight: 700, lineHeight: 1, padding: "0 2px" }}
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); const s = x.seen!; start(async () => { await markSeen(s.campaignId, s.periodStart, s.spend); router.refresh(); }); }}
                      >✓</button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </Link>
        ))}
      </div>
      {shown.length === 0 && <div className="panel"><div className="fnd ok"><b>Nothing here</b></div></div>}
    </>
  );
}
