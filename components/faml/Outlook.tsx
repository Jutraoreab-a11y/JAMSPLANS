"use client";
import { useRef, useState } from "react";
import { api } from "../../lib/faml-client";
import type { Notify } from "./Notifs";

// Liaison Microsoft 365 : guide pas à pas et formulaire. Le secret part au serveur et ne revient jamais ici.
type Vue = { relie: boolean; illisible?: boolean; tenant: string; client: string; boites: string[]; etat: { at?: number; erreurs?: Record<string, string> } };
const ETAPES: [string, string][] = [
  ["Créer l'application", "Sur entra.microsoft.com, ouvre Inscriptions d'applications, puis Nouvelle inscription. Nom : FAMAL. Types de comptes : cet annuaire uniquement. Laisse l'adresse de redirection vide, puis S'inscrire."],
  ["Autoriser la lecture", "Dans Autorisations de l'API, choisis Ajouter une autorisation, Microsoft Graph, Autorisations d'application. Coche Mail.ReadBasic.All et ajoute-la."],
  ["Donner ton accord", "Sur la même page, clique sur Accorder un consentement d'administrateur. Une coche verte doit apparaître."],
  ["Créer le secret", "Dans Certificats et secrets, clique sur Nouveau secret client, puis Ajouter. Copie tout de suite la colonne Valeur : elle ne s'affiche qu'une fois."],
  ["Coller ici", "Les deux ID sont dans Vue d'ensemble. Colle-les ci-dessous avec le secret."],
];

export default function Outlook({ adresses, notify, onChange }: { adresses: string[]; notify: Notify; onChange: () => void }) {
  const d = useRef<HTMLDialogElement>(null);
  const [vue, setVue] = useState<Vue | null>(null);
  const [f, setF] = useState({ client: "", tenant: "", secret: "", boites: "" });
  const [err, setErr] = useState<{ t: string; champ?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sur, setSur] = useState(false);

  const poser = (v: Vue) => { setVue(v); setF({ client: v.client, tenant: v.tenant, secret: "", boites: (v.boites.length ? v.boites : adresses).join("\n") }); };
  async function ouvrir() {
    setErr(null); setSur(false); d.current?.showModal();
    const r = await api<Vue>("/api/faml/outlook");
    if (r.ok && r.data) poser(r.data); else setErr({ t: "Liaison indisponible pour l'instant. Ferme et réessaie." });
  }
  const fermer = () => { d.current?.close(); setF((x) => ({ ...x, secret: "" })); };
  async function relier(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr(null);
    const r = await api<Vue & { error?: string; champ?: string }>("/api/faml/outlook", { method: "PUT", body: JSON.stringify({ ...f, boites: f.boites.split(/[\s,;]+/) }) });
    setBusy(false);
    if (!r.ok || !r.data) return setErr({ t: r.data?.error || "Connexion impossible, réessaie.", champ: r.data?.champ });
    poser(r.data); onChange();
    if (!Object.keys(r.data.etat.erreurs || {}).length) { fermer(); notify("Outlook est relié."); }
  }
  async function couper() {
    if (!sur) return setSur(true);
    setBusy(true);
    const r = await api<Vue>("/api/faml/outlook", { method: "DELETE" });
    setBusy(false); setSur(false);
    if (!r.ok || !r.data) return setErr({ t: "Suppression impossible, réessaie." });
    poser(r.data); onChange(); fermer(); notify("Outlook n'est plus relié. Supprime aussi l'application dans Microsoft.");
  }
  const champ = (k: "client" | "tenant" | "secret", label: string, aide: string) => (
    <div>
      <label className="f-label" htmlFor={"ol-" + k}>{label}</label>
      <input id={"ol-" + k} className="f-input" type={k === "secret" ? "password" : "text"} autoComplete={k === "secret" ? "new-password" : "off"} spellCheck={false} placeholder={aide} value={f[k]} aria-invalid={err?.champ === k} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  const erreurs = Object.entries(vue?.etat.erreurs || {});
  return (
    <>
      <button type="button" className="f-link" onClick={ouvrir}>Relier Outlook</button>
      <dialog ref={d} className="ap-dossier ol" aria-label="Relier Outlook" onClose={() => setF((x) => ({ ...x, secret: "" }))} onClick={(e) => e.target === e.currentTarget && fermer()}>
        <div className="ap-d">
          <div className="fd-head"><h2>{vue?.relie ? "Outlook relié" : "Relier Outlook"}</h2><button type="button" className="f-icon-btn" aria-label="Fermer" onClick={fermer}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
          <p className="ol-intro">FAMAL lit seulement le nombre de messages non lus. L'autorisation Microsoft donne accès aux expéditeurs et aux objets, jamais au contenu.</p>
          {vue?.illisible && <p className="fl-msg err" role="alert">L'accès enregistré n'est plus lisible. Colle un nouveau secret.</p>}
          {vue && (
            <>
              <details open={!vue.relie}>
                <summary>Créer l'accès Microsoft, 5 minutes</summary>
                <ol>{ETAPES.map(([t, x]) => <li key={t}><b>{t}</b><span>{x}</span></li>)}</ol>
                <a className="f-btn f-ghost" href="https://entra.microsoft.com/" target="_blank" rel="noreferrer">Ouvrir Microsoft Entra</a>
              </details>
              <form onSubmit={relier}>
                {champ("client", "ID d'application (client)", "00000000-0000-0000-0000-000000000000")}
                {champ("tenant", "ID de l'annuaire (locataire)", "00000000-0000-0000-0000-000000000000")}
                {champ("secret", "Valeur du secret", vue.relie ? "Déjà enregistrée. Vide = inchangée" : "Colonne « Valeur »")}
                <div>
                  <label className="f-label" htmlFor="ol-boites">Boîtes à suivre, une par ligne</label>
                  <textarea id="ol-boites" className="f-input" rows={3} spellCheck={false} value={f.boites} aria-invalid={err?.champ === "boites"} onChange={(e) => setF({ ...f, boites: e.target.value })} />
                </div>
                {err && <p className="fl-msg err" role="alert">{err.t}</p>}
                {erreurs.length > 0 && <ul className="ol-err" role="status">{erreurs.map(([a, t]) => <li key={a}><b>{a}</b> {t}</li>)}</ul>}
                <div className="ol-bas">
                  <button className="f-btn f-primary" type="submit" disabled={busy}>{busy ? "Lecture chez Microsoft…" : vue.relie ? "Enregistrer" : "Relier mes boîtes"}</button>
                  {(vue.relie || vue.illisible) && <button type="button" className="f-link" disabled={busy} onClick={couper}>{sur ? "Confirmer la suppression" : "Supprimer la liaison"}</button>}
                </div>
              </form>
            </>
          )}
          {!vue && (err ? <p className="fl-msg err" role="alert">{err.t}</p> : <p className="fl-msg">Chargement…</p>)}
        </div>
      </dialog>
    </>
  );
}
