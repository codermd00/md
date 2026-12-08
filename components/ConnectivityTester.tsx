"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runConnectivity, createClientFromTest } from "@/app/(app)/settings/actions";
import type { ConnectivityResult } from "@/lib/connectivity";

export default function ConnectivityTester() {
  const [acc, setAcc] = useState("");
  const [res, setRes] = useState<ConnectivityResult | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const [name, setName] = useState("");
  const [pageId, setPageId] = useState("");
  const [igId, setIgId] = useState("");
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState("");

  function run() {
    setErr(""); setRes(null);
    start(async () => {
      try {
        const r = await runConnectivity(acc);
        setRes(r); setName(r.accountName || ""); setPageId(r.pageId || ""); setIgId(r.igUserId || ""); setAddMsg("");
      }
      catch (e: any) { setErr(e?.message || "Test failed"); }
    });
  }

  async function addClient() {
    if (!res) return;
    setAdding(true); setAddMsg("");
    const ig = res.igs?.find((g) => g.id === igId);
    const r = await createClientFromTest({ adAccountId: res.adAccountId, name, pageId, igUserId: igId, igUsername: ig?.username || "", status: res.accountStatus, currency: res.currency });
    setAdding(false);
    if (r.ok || r.id) router.push(`/clients/${r.id}`);
    else setAddMsg(r.message);
  }

  const failed = res?.checks.filter((c) => !c.ok).length ?? 0;

  return (
    <div className="card">
      <h3>Connection Test</h3>
      <div className="row" style={{ marginTop: 14 }}>
        <label className="f">Ad Account ID<input value={acc} onChange={(e) => setAcc(e.target.value)} placeholder="1234567890 or act_1234567890" /></label>
        <div style={{ flex: "0 0 auto", minWidth: 0 }}>
          <button className="btn pri" onClick={run} disabled={pending || !acc.trim()}>{pending ? "Testing..." : "Test"}</button>
        </div>
      </div>
      {err && <div className="msg err">{err}</div>}
      {res && (
        <>
          <div className="checks">
            {res.checks.map((c) => (
              <div className="chk" key={c.key}>
                <i className={`dot ${c.ok ? "ok" : "bad"}`} />
                <b>{c.label}</b><span>{c.detail}</span>
              </div>
            ))}
          </div>
          <div className={`msg ${failed ? "err" : ""}`}>
            {failed ? `${failed} check(s) failed` : "All checks passed ✓"}
          </div>
          {(res.pages?.length || res.igs?.length) ? (
            <div style={{ marginTop: 10 }}>
              {res.pages?.map((p) => <div className="kv" key={p.id}><span>Page · {p.name}</span><span>{p.id}</span></div>)}
              {res.igs?.map((g) => <div className="kv" key={g.id}><span>Instagram</span><span>{g.id} · @{g.username}</span></div>)}
            </div>
          ) : null}
          {res.accountName && (
            <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
              <label className="f">Client name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
              {(res.pages?.length || 0) > 1 && (
                <label className="f">Page<select value={pageId} onChange={(e) => setPageId(e.target.value)}>
                  {res.pages!.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              )}
              {(res.igs?.length || 0) > 1 && (
                <label className="f">Instagram<select value={igId} onChange={(e) => setIgId(e.target.value)}>
                  {res.igs!.map((g) => <option key={g.id} value={g.id}>@{g.username || g.id}</option>)}</select></label>
              )}
              <button className="btn pri" onClick={addClient} disabled={adding || !name.trim()}>{adding ? "Adding..." : "Add as new client"}</button>
              {addMsg && <div className="msg err">{addMsg}</div>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
