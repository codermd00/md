"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { markContacted } from "@/app/(app)/overview/actions";

export type DueClient = { id: string; name: string; link: string; channel: string; days: number | null };

/** Clients not contacted for longer than their chosen number of days. "Chat" opens the conversation and counts as contacted. */
export default function ContactDue({ list }: { list: DueClient[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!list.length) return null;
  const done = (id: string) => start(async () => { await markContacted(id); router.refresh(); });
  return (
    <div className="panel" style={{ marginBottom: 12 }}>
      <h3 style={{ margin: "0 0 8px" }}>Contact · {list.length}</h3>
      {list.map((c) => (
        <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: "1px solid var(--line)" }}>
          <b style={{ flex: 1, minWidth: 0 }}>{c.name}</b>
          <span className="chip sm warn">{c.days === null ? "Never" : `${c.days}d`}</span>
          {c.link && (
            <a className="btn" href={c.link} target="_blank" rel="noreferrer" onClick={() => done(c.id)}>{c.channel === "telegram" ? "Telegram" : "WhatsApp"}</a>
          )}
          <button className="btn" disabled={pending} title="Mark as contacted" onClick={() => done(c.id)}>✓</button>
        </div>
      ))}
    </div>
  );
}
