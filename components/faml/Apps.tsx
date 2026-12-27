"use client";
import { useEffect, useRef, useState } from "react";
import { api, CATS, hostOf, iconFor, lienDe, monogram, type App, type Slide } from "../../lib/faml-client";

export type Saisie = { name: string; url: string; cat: string };
type Etat = { ok: boolean; code: number };

export function AppIcon({ a }: { a: App }) {
  const ic = iconFor(a.url, a.icon);
  const [ko, setKo] = useState<string | null>(null);
  const vue = ic && ko !== ic;
  return (
    <span className={"fd-icon" + (vue ? (a.icon_fill ? " fill" : "") : " mono")}>
      {vue ? <img src={ic} alt="" width={36} height={36} loading="lazy" onError={() => setKo(ic)} /> : <b aria-hidden>{a.mono || monogram(a.name)}</b>}
    </span>
  );
}

const pluriel = (n: number, un: string, pl = un + "s") => `${n} ${n > 1 ? pl : un}`;
const PETIT: Record<string, string> = { SaaS: "SaaS", Marques: "marque", Services: "service" };
const compter = (cat: string, n: number) => (PETIT[cat] ? `${n} ${PETIT[cat]}${n > 1 && cat !== "SaaS" ? "s" : ""}` : `${n} ${cat.toLowerCase()}`);
const AUTRES = "Autres";

function ranger(slide: Slide, apps: App[]): [string, App[]][] {
  if (slide === "upgrade") return apps.length ? [["", apps]] : [];
  const m = new Map<string, App[]>();
  for (const a of apps) { const c = a.cat || AUTRES; m.set(c, [...(m.get(c) || []), a]); }
  const rang = (c: string) => { const i = CATS[slide].indexOf(c); return c === AUTRES ? 999 : i < 0 ? 500 : i; };
  return [...m].sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b, "fr"));
}

export default function Apps({ slide, owner, ready, apps, editing, retires, onEdit, onSave, onRemove, onRestore }: {
  slide: Slide; owner: boolean; ready: boolean; apps: App[]; editing: boolean; retires: number; onEdit: () => void; onSave: (s: Saisie, a: App | null) => Promise<string | null>; onRemove: (a: App) => void; onRestore: () => void;
}) {
  const [cible, setCible] = useState<App | null>(null);
  const [f, setF] = useState<Saisie>({ name: "", url: "", cat: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [etats, setEtats] = useState<Record<string, Etat> | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const vide = { name: "", url: "", cat: CATS[slide][0] || "" };

  useEffect(() => { setCible(null); setF(vide); setErr(""); }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (slide !== "business" || !owner) return;
    let alive = true;
    const lire = () => document.visibilityState === "visible" && api<{ etats: Record<string, Etat> | null }>("/api/faml/etat").then((r) => alive && r.data?.etats && setEtats(r.data.etats));
    lire(); const t = window.setInterval(lire, 5 * 60_000);
    return () => { alive = false; window.clearInterval(t); };
  }, [slide, owner]);

  const groupes = ranger(slide, apps);
  const cats = [...new Set([...CATS[slide], ...groupes.map(([c]) => c).filter((c) => c && c !== AUTRES)])];
  const pannes = etats ? apps.filter((a) => etats[a.id] && !etats[a.id].ok) : [];
  const testes = etats ? apps.filter((a) => etats[a.id]).length : 0;
  const titre = slide === "business" ? "Business" : slide === "outils" ? "Outils" : "Upgrade";
  const phrase = slide === "upgrade" ? "Agenda, anglais, permis : ce qui te fait progresser."
    : !apps.length ? "Tes liens, un clic pour t'y retrouver."
    : slide === "business" ? `Tes ${apps.length} business répartis en ${pluriel(groupes.length, "catégorie")} : ${groupes.map(([c, l]) => compter(c, l.length)).join(", ")}.`
    : `Tes ${pluriel(apps.length, "outil")}, rangés en ${pluriel(groupes.length, "catégorie")}.`;

  function choisir(a: App) { setCible(a); setF({ name: a.name, url: a.url, cat: a.cat || "" }); setErr(""); form.current?.scrollIntoView({ block: "center" }); form.current?.querySelector("input")?.focus({ preventScroll: true }); }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const u = f.url.trim();
    if (!f.name.trim()) return setErr("Donne un nom à ce lien.");
    if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(u) && !/^(\/|(apple)?notes:)/.test(u)) return setErr("Le lien doit ressembler à exemple.com.");
    setErr(""); setBusy(true);
    const probleme = await onSave({ name: f.name.trim(), url: u, cat: f.cat.trim() }, cible);
    setBusy(false);
    if (probleme) return setErr(probleme);
    setCible(null); setF(vide);
  }

  return (
    <>
      <div className="fd-hello fd-space">
        <div>
          <h1>{titre}</h1>
          <p>{phrase}</p>
          {testes > 0 && <p className="ap-etat">{pannes.length ? <><b>{pluriel(pannes.length, "site")} hors ligne</b>, {testes - pannes.length} en ligne.</> : `Tes ${testes} sites sont en ligne.`}</p>}
        </div>
        <button type="button" className={"f-btn " + (editing ? "f-primary" : "f-ghost")} onClick={onEdit}>{editing ? "Terminé" : "Modifier"}</button>
      </div>

      {editing && (
        <form ref={form} className="fd-block fd-add ap-form" onSubmit={submit}>
          <h3>{cible ? `Modifier ${cible.name}` : "Ajouter un lien"}</h3>
          <p>{cible ? "Le changement est gardé dans ton compte." : "L'icône officielle du site est récupérée toute seule. Pour changer un lien existant, touche-le ci-dessous."}</p>
          <div className={"fd-add-row" + (slide === "upgrade" ? "" : " ap-row")}>
            <div><label className="f-label" htmlFor={"n-" + slide}>Nom</label><input id={"n-" + slide} className="f-input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ma boutique" maxLength={40} /></div>
            <div><label className="f-label" htmlFor={"u-" + slide}>Lien</label><input id={"u-" + slide} className="f-input" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="exemple.com" inputMode="url" autoCapitalize="off" /></div>
            {slide !== "upgrade" && <div><label className="f-label" htmlFor={"c-" + slide}>Catégorie</label><input id={"c-" + slide} className="f-input" list={"l-" + slide} value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })} maxLength={30} placeholder="SaaS" /><datalist id={"l-" + slide}>{cats.map((c) => <option key={c} value={c} />)}</datalist></div>}
            <button className="f-btn f-primary" type="submit" disabled={busy}>{busy ? "Lecture du site…" : cible ? "Enregistrer" : "Ajouter"}</button>
          </div>
          <div className="ap-bas">
            <p className="fl-msg err" role="alert">{err}</p>
            {cible ? <button type="button" className="f-link" onClick={() => { setCible(null); setF(vide); }}>Annuler</button> : retires > 0 && <button type="button" className="f-link" onClick={onRestore}>{retires > 1 ? `Remettre les ${retires} liens d'origine retirés` : "Remettre le lien d'origine retiré"}</button>}
          </div>
        </form>
      )}

      {ready && apps.length === 0 && !editing && (
        <div className="fd-block fd-start">
          <h3>Ton espace est vierge</h3>
          <p>Pose les liens dont tu te sers chaque jour. Ils restent dans ton compte et s'ouvrent en un clic.</p>
          <button type="button" className="f-btn f-primary" onClick={onEdit}>Ajouter un lien</button>
        </div>
      )}

      <div className="ap-cats">
      {groupes.map(([c, l]) => (
        <section key={c || "tout"} className={"ap-cat" + (l.length > 4 || !c ? " large" : "")}>
          {c && <h2>{c}<small>{l.length}</small></h2>}
          <ul className={"fd-apps" + (editing ? " editing" : "")}>
            {l.map((a) => {
              const panne = etats?.[a.id] && !etats[a.id].ok;
              return (
                <li key={a.id} className={"fd-app" + (cible?.id === a.id ? " sel" : "")}>
                  <a href={a.url} target={/^https?:/.test(a.url) ? "_blank" : undefined} rel="noreferrer" onClick={(e) => { if (editing) { e.preventDefault(); choisir(a); } else if (lienDe(a.url) !== a.url) { e.preventDefault(); window.location.href = lienDe(a.url); } }}>
                    <AppIcon a={a} />
                    <span className="fd-app-name">{a.name}</span>
                    {panne ? <span className="fd-app-host ko">Hors ligne</span> : (a.note || hostOf(a.url)) && <span className="fd-app-host">{a.note || hostOf(a.url)}</span>}
                  </a>
                  {editing && <button type="button" className="fd-x" aria-label={"Retirer " + a.name} onClick={() => { if (cible?.id === a.id) { setCible(null); setF(vide); } onRemove(a); }}>×</button>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      </div>
    </>
  );
}
