"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, sb } from "../../lib/faml-client";
import { analyser, anneeSeule, type Avis, type Idee, type Log, type Obj, type Routine } from "../../lib/faml-vision";
import type { Notify } from "./Notifs";

// Vision : où je vais, à quel point mes objectifs y mènent, et quoi ajouter ou retirer.
// Les objectifs sont ceux de JamsPlans, dans la même table : rien n'est recopié.
type V = { vision: string; efforts: string[] };
const SANS = "Tous les jours";
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const lignes = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
const quand = (o: Obj) => { const j = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }); return anneeSeule(o) ? "Dans l'année" : o.target_date ? "Avant le " + j(o.target_date) : SANS; };

function Jauge({ n }: { n: number }) {
  const c = 2 * Math.PI * 52;
  return (
    <svg className="vi-jauge" viewBox="0 0 120 120" role="img" aria-label={`Alignement : ${n} %`}>
      <circle cx="60" cy="60" r="52" /><circle cx="60" cy="60" r="52" className="on" strokeDasharray={c} strokeDashoffset={c * (1 - n / 100)} transform="rotate(-90 60 60)" />
      <text x="60" y="60" textAnchor="middle" dominantBaseline="central">{n}<tspan> %</tspan></text>
    </svg>
  );
}
const Barre = ({ t, v }: { t: string; v: number }) => <div className="vi-barre"><span>{t}</span><b>{Math.round(v * 100)} %</b><i><i style={{ transform: `scaleX(${v})` }} /></i></div>;

export default function Vision({ userId, notify }: { userId: string; notify: Notify }) {
  const [v, setV] = useState<V | null | undefined>(undefined);
  const [avis, setAvis] = useState<Avis>({ gardes: [], ecartes: [] });
  const [edit, setEdit] = useState(false);
  const [tout, setTout] = useState(false);
  const [vision, setVision] = useState("");
  const [efforts, setEfforts] = useState("");
  const [data, setData] = useState<{ objs: Obj[]; routines: Routine[]; logs: Log[] } | null | undefined>(undefined);
  const [an, setAn] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const annee = new Date().getFullYear(), today = iso(new Date());

  const charger = useCallback(async () => {
    const c = sb(); if (!c) return setData(null);
    const depuis = iso(new Date(Date.now() - 31 * 86400_000));
    const [o, r, l] = await Promise.all([
      c.from("objectives").select("id,title,category,start_date,target_date,achieved,given_up,weekly_hours_target").eq("user_id", userId).eq("is_active", true).order("target_date"),
      c.from("routines").select("id,objective_id,day_of_week").eq("user_id", userId).eq("is_active", true),
      c.from("daily_logs").select("routine_id,objective_id,log_date,status,actual_hours").eq("user_id", userId).gte("log_date", depuis),
    ]);
    setData((avant) => (o.error || r.error || l.error ? avant || null : { objs: o.data as Obj[], routines: r.data as Routine[], logs: l.data as Log[] }));
  }, [userId]);
  useEffect(() => {
    let alive = true;
    api<{ prefs: { vision?: V; avis?: Avis } }>("/api/faml/prefs").then((r) => { if (!alive) return; setV(r.ok ? r.data?.prefs.vision || { vision: "", efforts: [] } : null); if (r.data?.prefs.avis) setAvis(r.data.prefs.avis); });
    charger();
    // Ce qui est coché ou modifié dans JamsPlans remonte ici tout seul.
    const relire = () => document.visibilityState === "visible" && charger();
    const t = window.setInterval(relire, 30_000);
    document.addEventListener("visibilitychange", relire);
    return () => { alive = false; window.clearInterval(t); document.removeEventListener("visibilitychange", relire); };
  }, [charger]);

  // Pendant l'écriture, le calcul suit le brouillon mot à mot.
  const texte = edit ? vision : v?.vision || "", engagements = useMemo(() => (edit ? lignes(efforts) : v?.efforts || []), [edit, efforts, v]);
  const a = useMemo(() => (data ? analyser(texte, engagements, data.objs, data.routines, data.logs, avis, today) : null), [data, texte, engagements, avis, today]);

  const ouvrir = () => { setVision(v?.vision || ""); setEfforts((v?.efforts || []).join("\n")); setEdit(true); };
  async function garder(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const r = await api<{ value: V; error?: string }>("/api/faml/prefs", { method: "PUT", body: JSON.stringify({ key: "vision", value: { vision, efforts: lignes(efforts) } }) });
    setBusy(false);
    if (!r.ok || !r.data?.value) return notify(r.data?.error || "Enregistrement impossible, réessaie.");
    setV(r.data.value); setEdit(false); notify("Vision enregistrée.");
  }
  async function creer(title: string, y: number, category: string): Promise<boolean> {
    setBusy(true);
    const r = await sb()?.from("objectives").insert({ user_id: userId, title: title.slice(0, 200), category, start_date: `${y}-01-01`, target_date: `${y}-12-31`, weekly_hours_target: 0, achieved: false, current_year: y, history: [], is_monthly: false, monthly_completions: {}, given_up: false }).select("id").single();
    setBusy(false);
    if (!r || r.error) return false;
    await charger(); return true;
  }
  async function ajouter(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget, d = new FormData(f), title = String(d.get("titre") || "").trim(), y = Number(d.get("annee"));
    if (!title) return setErr("Écris ton objectif.");
    setErr("");
    if (!(await creer(title, y, "Autre"))) return setErr("Ajout impossible, réessaie.");
    f.reset(); setAn(String(y)); notify(`Objectif ajouté pour ${y}, aussi dans JamsPlans.`);
  }
  const prendre = async (i: Idee) => notify((await creer(i.titre, i.annee, i.axe)) ? `Ajouté pour ${i.annee}, aussi dans JamsPlans.` : "Ajout impossible, réessaie.");
  async function donner(next: Avis) {
    const avant = avis; setAvis(next);
    const r = await api("/api/faml/prefs", { method: "PUT", body: JSON.stringify({ key: "avis", value: next }) });
    if (!r.ok) { setAvis(avant); notify("Enregistrement impossible, réessaie."); }
  }
  // Retirer met l'objectif et ses routines de côté : rien n'est effacé, et « Annuler » remet tout.
  async function retirer(o: Obj) {
    const c = sb(); if (!c) return;
    const ids = (data?.routines || []).filter((r) => r.objective_id === o.id).map((r) => r.id);
    const mettre = async (on: boolean) => {
      const x = await c.from("objectives").update({ is_active: on }).eq("id", o.id).eq("user_id", userId).select("id");
      if (x.error || !x.data?.length) return false;
      if (ids.length && (await c.from("routines").update({ is_active: on }).in("id", ids).eq("user_id", userId)).error) return false;
      return true;
    };
    setBusy(true); const ok = await mettre(false); setBusy(false); await charger();
    if (!ok) return notify("Retrait incomplet, réessaie.");
    notify(`« ${o.title} » retiré.`, async () => { if (!(await mettre(true))) notify("Annulation impossible."); charger(); });
  }

  const groupes = new Map<string, Obj[]>();
  for (const o of data?.objs || []) { const k = o.target_date?.slice(0, 4) || SANS; groupes.set(k, [...(groupes.get(k) || []), o]); }
  const cles = [...groupes.keys()].sort((x, y) => (x === SANS ? 1 : y === SANS ? -1 : x.localeCompare(y)));
  const vue = cles.includes(an) ? an : cles.includes(String(annee + 1)) && new Date().getMonth() > 9 ? String(annee + 1) : cles[0];
  const l = groupes.get(vue) || [], faits = l.filter((o) => o.achieved).length;
  const long = (v?.vision.length || 0) > 260;

  return (
    <div className="vi">
      <div className="vi-top">
        <section className="fd-block vi-score" aria-label="Alignement avec ma vision" aria-live="polite">
          {data === undefined || v === undefined ? <div className="sk vi-sk" /> : !data ? <p className="fd-empty">Objectifs momentanément indisponibles.</p> : !a ? (
            <><h2>Alignement</h2><p className="fd-empty">Écris ta vision en quelques phrases : business, famille, santé, voyages… Le pourcentage apparaît ici et suit chaque changement.</p></>
          ) : (
            <>
              <div className="vi-s-top"><Jauge n={a.score} /><div><h2>Alignement avec ta vision</h2><Barre t="Vision couverte" v={a.couverture} />{a.regularite !== null && <Barre t="Régularité, 14 jours" v={a.regularite} />}</div></div>
              <ul className="vi-com">{a.commentaires.map((x) => <li key={x}>{x}</li>)}</ul>
              <details><summary>Comment c'est calculé</summary><p>FAMAL repère les grands axes de ta vision, puis cherche un objectif pour chacun, d'après les mots employés. Les axes de tes engagements comptent double.{a.regularite !== null && " La note vaut 70 % pour la vision couverte et 30 % pour les séances cochées dans JamsPlans."} Le calcul se fait dans ton navigateur : ta vision n'est envoyée à aucune IA.</p></details>
            </>
          )}
        </section>

        {v === undefined ? <div className="sk vi-sk" /> : v === null ? <section className="fd-block"><p className="fd-empty">Vision momentanément indisponible.</p></section> : edit ? (
          <form className="fd-block vi-form" onSubmit={garder}>
            <div><label className="f-label" htmlFor="vi-v">Ma vision</label>
              <textarea id="vi-v" className="f-input" rows={7} maxLength={12000} value={vision} onChange={(e) => setVision(e.target.value)} placeholder="Où je serai, ce que j'aurai construit, pour qui." autoFocus /></div>
            <div><label className="f-label" htmlFor="vi-e">Mes engagements, un par ligne</label>
              <textarea id="vi-e" className="f-input" rows={5} maxLength={6000} value={efforts} onChange={(e) => setEfforts(e.target.value)} placeholder={"Me lever à 6 h\nTravailler mon anglais chaque jour"} /></div>
            <div className="vi-act"><button className="f-btn f-primary" disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer ma vision"}</button><button type="button" className="f-link" onClick={() => setEdit(false)}>Annuler</button></div>
          </form>
        ) : (
          <section className="fd-block vi-main">
            <div className="fd-head"><h2>Ma vision</h2>{(v.vision || v.efforts.length > 0) && <button type="button" className="f-btn f-ghost f-sm" onClick={ouvrir}>Modifier</button>}</div>
            {v.vision ? <p className={"vi-txt" + (tout ? " tout" : "")}>{v.vision}</p> : <p className="fd-empty">Écris où tu veux aller. Tu la reliras ici chaque jour.</p>}
            {long && <button type="button" className="f-link vi-plus" aria-expanded={tout} onClick={() => setTout(!tout)}>{tout ? "Réduire" : "Lire en entier"}</button>}
            {v.efforts.length > 0 && <div className="vi-eng"><h3>Ce que je suis prêt à faire</h3><ul>{v.efforts.map((x, i) => <li key={i} title={x}>{x}</li>)}</ul></div>}
            {!v.vision && v.efforts.length === 0 && <button type="button" className="f-btn f-primary" onClick={ouvrir}>Écrire ma vision</button>}
          </section>
        )}
      </div>

      {a && (
        <ul className="vi-axes" aria-label="Axes de ma vision">
          {a.axes.map((x) => <li key={x.id} className={x.etat} title={x.objectifs.map((o) => o.title).join(", ") || "Aucun objectif"}><b>{x.nom}</b><small>{x.etat === "vide" ? "Aucun objectif" : x.etat === "prevu" ? "Prévu" : x.objectifs.length > 1 ? `${x.objectifs.length} objectifs` : "1 objectif"}</small></li>)}
        </ul>
      )}

      {a && (a.ajouter.length > 0 || a.revoir.length > 0) && (
        <div className="vi-idees">
          {a.ajouter.length > 0 && <section className="fd-block"><h2>À ajouter</h2><ul>{a.ajouter.map((i) => (
            <li key={i.cle}><span><b>{i.titre}</b><small>{i.axe} · pour {i.annee}</small></span>
              <span className="vi-b"><button type="button" className="f-link" aria-label={"Écarter : " + i.titre} onClick={() => donner({ ...avis, ecartes: [...avis.ecartes, i.cle] })}>Écarter</button><button type="button" className="f-btn f-primary f-sm" disabled={busy} aria-label={"Ajouter : " + i.titre} onClick={() => prendre(i)}>Ajouter</button></span></li>))}</ul></section>}
          {a.revoir.length > 0 && <section className="fd-block"><h2>À revoir</h2><ul>{a.revoir.map(({ obj, raison }) => (
            <li key={obj.id}><span><b>{obj.title}</b><small>{raison}</small></span>
              <span className="vi-b"><button type="button" className="f-link" aria-label={"Garder : " + obj.title} onClick={() => donner({ ...avis, gardes: [...avis.gardes, obj.id] })}>Garder</button><button type="button" className="f-btn f-ghost f-sm" disabled={busy} aria-label={"Retirer : " + obj.title} onClick={() => retirer(obj)}>Retirer</button></span></li>))}</ul></section>}
        </div>
      )}

      <section className="fd-block vi-objs">
        <div className="fd-head"><h2>Mes objectifs</h2><a className="f-link" href="/jamsplans">Ouvrir JamsPlans</a></div>
        {cles.length > 0 && <div className="fd-nav vi-ans" role="group" aria-label="Année">{cles.map((k) => <button key={k} type="button" className={"fd-tab" + (k === vue ? " on" : "")} aria-pressed={k === vue} onClick={() => setAn(k)}>{k} <small>{groupes.get(k)!.length}</small></button>)}</div>}
        {data && !cles.length && <p className="fd-empty">Aucun objectif pour l'instant. Ajoute le premier.</p>}
        {faits > 0 && <p className="fd-sub">{faits} sur {l.length} atteint{faits > 1 ? "s" : ""}</p>}
        <ul className="vi-l">{l.map((o) => <li key={o.id} className={o.achieved ? "ok" : ""}><b>{o.title}</b><small>{o.achieved ? "Atteint" : o.given_up ? "Pas réussi" : quand(o)}</small></li>)}</ul>
        <form className="vi-add" onSubmit={ajouter}>
          <div><label className="f-label" htmlFor="vi-t">Nouvel objectif</label><input id="vi-t" name="titre" className="f-input" maxLength={200} placeholder="Avoir mon permis" /></div>
          <div><label className="f-label" htmlFor="vi-a">Pour l'année</label><select id="vi-a" name="annee" className="f-input" defaultValue={annee + (new Date().getMonth() > 9 ? 1 : 0)}>{Array.from({ length: 21 }, (_, i) => <option key={i} value={annee + i}>{annee + i}</option>)}</select></div>
          <button className="f-btn f-primary" disabled={busy}>Ajouter</button>
        </form>
        <p className="fl-msg err" role="alert">{err}</p>
      </section>
    </div>
  );
}
