"use client";
import { useCallback, useEffect, useState } from "react";
import { api, sb } from "../../lib/faml-client";
import type { Notify } from "./Notifs";

// Vision : où je vais, ce que je suis prêt à faire, et mes objectifs par année.
// Les objectifs sont ceux de JamsPlans, dans la même table : rien n'est recopié.
type V = { vision: string; efforts: string[] };
type Obj = { id: string; title: string; category: string; target_date: string | null; achieved: boolean; given_up: boolean };
const SANS = "Sans échéance";

export default function Vision({ userId, notify }: { userId: string; notify: Notify }) {
  const [v, setV] = useState<V | null | undefined>(undefined);
  const [edit, setEdit] = useState(false);
  const [vision, setVision] = useState("");
  const [efforts, setEfforts] = useState("");
  const [objs, setObjs] = useState<Obj[] | null | undefined>(undefined);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const an = new Date().getFullYear();

  const charger = useCallback(async () => {
    const r = await sb()?.from("objectives").select("id,title,category,target_date,achieved,given_up").eq("user_id", userId).eq("is_active", true).order("target_date");
    setObjs(!r || r.error ? null : (r.data as Obj[]));
  }, [userId]);
  useEffect(() => {
    let alive = true;
    api<{ prefs: { vision?: V } }>("/api/faml/prefs").then((r) => alive && setV(r.ok ? r.data?.prefs.vision || { vision: "", efforts: [] } : null));
    charger();
    const back = () => document.visibilityState === "visible" && charger(); // retour depuis JamsPlans
    document.addEventListener("visibilitychange", back);
    return () => { alive = false; document.removeEventListener("visibilitychange", back); };
  }, [charger]);

  const ouvrir = () => { setVision(v?.vision || ""); setEfforts((v?.efforts || []).join("\n")); setEdit(true); };
  async function garder(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const r = await api<{ value: V; error?: string }>("/api/faml/prefs", { method: "PUT", body: JSON.stringify({ key: "vision", value: { vision, efforts: efforts.split("\n") } }) });
    setBusy(false);
    if (!r.ok || !r.data?.value) return notify(r.data?.error || "Enregistrement impossible, réessaie.");
    setV(r.data.value); setEdit(false); notify("Vision enregistrée.");
  }
  async function ajouter(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget, d = new FormData(f), title = String(d.get("titre") || "").trim(), annee = Number(d.get("annee"));
    if (!title) return setErr("Écris ton objectif.");
    if (!(annee >= an && annee <= an + 50)) return setErr(`Choisis une année à partir de ${an}.`);
    setErr(""); setBusy(true);
    const j = new Date(), today = `${an}-${String(j.getMonth() + 1).padStart(2, "0")}-${String(j.getDate()).padStart(2, "0")}`;
    const r = await sb()?.from("objectives").insert({ user_id: userId, title: title.slice(0, 200), category: "Autre", start_date: annee > an ? `${annee}-01-01` : today, target_date: `${annee}-12-31`, weekly_hours_target: 0, achieved: false, current_year: annee, history: [], is_monthly: false, monthly_completions: {}, given_up: false }).select("id").single();
    setBusy(false);
    if (!r || r.error) return setErr("Ajout impossible, réessaie.");
    f.reset(); notify("Objectif ajouté, aussi dans JamsPlans."); charger();
  }

  const annees = new Map<string, Obj[]>();
  for (const o of objs || []) { const k = o.target_date?.slice(0, 4) || SANS; annees.set(k, [...(annees.get(k) || []), o]); }
  const groupes = [...annees].sort(([a], [b]) => (a === SANS ? 1 : b === SANS ? -1 : a.localeCompare(b)));

  return (
    <div className="vi">
      {v === undefined ? <div className="sk vi-sk" /> : v === null ? <p className="fd-empty">Vision momentanément indisponible.</p> : edit ? (
        <form className="fd-block vi-form" onSubmit={garder}>
          <div><label className="f-label" htmlFor="vi-v">Ma vision</label>
            <textarea id="vi-v" className="f-input" rows={5} maxLength={3000} value={vision} onChange={(e) => setVision(e.target.value)} placeholder="Où je serai, ce que j'aurai construit, pour qui." autoFocus /></div>
          <div><label className="f-label" htmlFor="vi-e">Ce que je suis prêt à faire (une ligne par engagement)</label>
            <textarea id="vi-e" className="f-input" rows={5} maxLength={6000} value={efforts} onChange={(e) => setEfforts(e.target.value)} placeholder={"Me lever à 6 h\nTravailler mon anglais chaque jour"} /></div>
          <div className="vi-act"><button className="f-btn f-primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer ma vision"}</button><button type="button" className="f-link" onClick={() => setEdit(false)}>Annuler</button></div>
        </form>
      ) : (
        <section className="fd-block vi-main">
          <div className="fd-head"><h2>Ma vision</h2>{(v.vision || v.efforts.length > 0) && <button type="button" className="f-btn f-ghost f-sm" onClick={ouvrir}>Modifier</button>}</div>
          {v.vision ? <p className="vi-txt">{v.vision}</p> : <p className="fd-empty">Écris où tu veux aller. Tu la reliras ici chaque jour.</p>}
          {v.efforts.length > 0 && <><h3>Ce que je suis prêt à faire</h3><ul>{v.efforts.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
          {!v.vision && v.efforts.length === 0 && <button type="button" className="f-btn f-primary" onClick={ouvrir}>Écrire ma vision</button>}
        </section>
      )}

      <div className="fd-head vi-h"><h2>Mes objectifs par année</h2><a className="f-link" href="/jamsplans">Ouvrir JamsPlans</a></div>
      {objs === undefined ? <div className="sk vi-sk" /> : objs === null ? <p className="fd-empty">Objectifs momentanément indisponibles.</p> : groupes.length === 0 ? <p className="fd-empty">Aucun objectif pour l'instant. Ajoute le premier ci-dessous.</p> : (
        <div className="vi-ans">
          {groupes.map(([k, l]) => {
            const faits = l.filter((o) => o.achieved).length;
            return (
              <section key={k} className="fd-block">
                <div className="fd-head"><h3>{k}</h3><span className="fd-sub">{faits > 0 ? `${faits} sur ${l.length} atteint${faits > 1 ? "s" : ""}` : `${l.length} objectif${l.length > 1 ? "s" : ""}`}</span></div>
                <ul>{l.map((o) => <li key={o.id} className={o.achieved ? "ok" : ""}><span>{o.title}<small>{o.category}</small></span>{(o.achieved || o.given_up) && <em>{o.achieved ? "Atteint" : "Pas réussi"}</em>}</li>)}</ul>
              </section>
            );
          })}
        </div>
      )}
      <form className="fd-block fd-add" onSubmit={ajouter}>
        <h3>Ajouter un objectif</h3>
        <p>Il s'ajoute aussi dans JamsPlans, où tu peux le modifier et le planifier.</p>
        <div className="fd-add-row vi-add">
          <div><label className="f-label" htmlFor="vi-t">Objectif</label><input id="vi-t" name="titre" className="f-input" maxLength={200} placeholder="Ouvrir ma première boutique" /></div>
          <div><label className="f-label" htmlFor="vi-a">Année</label><input id="vi-a" name="annee" className="f-input" type="number" min={an} max={an + 50} defaultValue={an + (new Date().getMonth() > 9 ? 1 : 0)} /></div>
          <button className="f-btn f-primary" disabled={busy}>Ajouter</button>
        </div>
        <p className="fl-msg err" role="alert">{err}</p>
      </form>
    </div>
  );
}
