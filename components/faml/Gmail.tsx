"use client";
import { useRef, useState } from "react";
import { api } from "../../lib/faml-client";
import type { Notify } from "./Notifs";

// Liaison Gmail : guide et formulaire. Le mot de passe d'application part au serveur et ne revient jamais ici.
type Vue = { boites: string[]; illisible?: boolean; erreurs: Record<string, string> };
const ETAPES: [string, string][] = [
  ["Ouvrir la page Google", "Clique sur le bouton ci-dessous et connecte-toi au bon compte Gmail. Google demande que la validation en deux étapes soit active."],
  ["Créer le mot de passe", "Écris FAMAL comme nom d'application, puis Créer. Google affiche 16 lettres."],
  ["Coller ici", "Colle ces 16 lettres ci-dessous. N'utilise jamais ton mot de passe Google habituel."],
];

export default function Gmail({ adresses, notify, onChange }: { adresses: string[]; notify: Notify; onChange: () => void }) {
  const d = useRef<HTMLDialogElement>(null);
  const [vue, setVue] = useState<Vue | null>(null);
  const [adresse, setAdresse] = useState("");
  const [mdp, setMdp] = useState("");
  const [err, setErr] = useState<{ t: string; champ?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sur, setSur] = useState("");

  async function ouvrir() {
    setErr(null); setSur(""); setVue(null); d.current?.showModal();
    const r = await api<Vue>("/api/faml/gmail");
    if (!r.ok || !r.data) return setErr({ t: "Liaison indisponible pour l'instant. Ferme et réessaie." });
    const v = r.data;
    setVue(v); setAdresse(adresses.find((a) => !v.boites.includes(a) || v.erreurs[a]) || "");
  }
  const fermer = () => d.current?.close();
  async function relier(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setErr(null);
    const r = await api<Vue & { error?: string; champ?: string }>("/api/faml/gmail", { method: "PUT", body: JSON.stringify({ adresse, mdp }) });
    setBusy(false);
    if (!r.ok || !r.data) return setErr({ t: r.data?.error || "Connexion impossible, réessaie.", champ: r.data?.champ });
    setMdp(""); onChange(); fermer(); notify("Gmail est relié en direct.");
  }
  async function couper(a: string) {
    if (sur !== a) return setSur(a);
    setBusy(true);
    const r = await api<Vue>("/api/faml/gmail", { method: "DELETE", body: JSON.stringify({ adresse: a }) });
    setBusy(false); setSur("");
    if (!r.ok || !r.data) return setErr({ t: "Suppression impossible, réessaie." });
    setVue(r.data); onChange(); notify("Boîte retirée. Supprime aussi le mot de passe FAMAL dans Google.");
  }
  return (
    <>
      <button type="button" className="f-link" onClick={ouvrir}>Relier Gmail</button>
      <dialog ref={d} className="ap-dossier ol" aria-label="Relier Gmail" onClose={() => setMdp("")} onClick={(e) => e.target === e.currentTarget && fermer()}>
        <div className="ap-d">
          <div className="fd-head"><h2>Relier Gmail</h2><button type="button" className="f-icon-btn" aria-label="Fermer" onClick={fermer}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg></button></div>
          <p className="ol-intro">FAMAL ne lit que le nombre de messages non lus. Le mot de passe d'application ouvre toute la boîte : il est chiffré, et tu peux le supprimer dans Google à tout moment.</p>
          {vue?.illisible && <p className="fl-msg err" role="alert">L'accès enregistré n'est plus lisible. Relie de nouveau ta boîte.</p>}
          {vue && (
            <>
              {vue.boites.length > 0 && <ul className="gm-l">{vue.boites.map((a) => <li key={a}><span>{a}</span><button type="button" className="f-link" disabled={busy} onClick={() => couper(a)}>{sur === a ? "Confirmer" : "Retirer"}</button>{vue.erreurs[a] && <small>{vue.erreurs[a]}</small>}</li>)}</ul>}
              <details open={!vue.boites.length}>
                <summary>Créer le mot de passe d'application, 2 minutes</summary>
                <ol>{ETAPES.map(([t, x]) => <li key={t}><b>{t}</b><span>{x}</span></li>)}</ol>
                <a className="f-btn f-ghost" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Ouvrir Google</a>
              </details>
              <form onSubmit={relier}>
                <div><label className="f-label" htmlFor="gm-a">Adresse Gmail</label>
                  <input id="gm-a" className="f-input" type="email" autoComplete="off" spellCheck={false} value={adresse} aria-invalid={err?.champ === "adresse"} onChange={(e) => setAdresse(e.target.value)} /></div>
                <div><label className="f-label" htmlFor="gm-m">Mot de passe d'application</label>
                  <input id="gm-m" className="f-input" type="password" autoComplete="new-password" placeholder="16 lettres" value={mdp} aria-invalid={err?.champ === "mdp"} onChange={(e) => setMdp(e.target.value)} /></div>
                {err && <p className="fl-msg err" role="alert">{err.t}</p>}
                <div className="ol-bas"><button className="f-btn f-primary" type="submit" disabled={busy}>{busy ? "Lecture chez Gmail…" : "Relier ma boîte"}</button></div>
              </form>
            </>
          )}
          {!vue && (err ? <p className="fl-msg err" role="alert">{err.t}</p> : <p className="fl-msg">Chargement…</p>)}
        </div>
      </dialog>
    </>
  );
}
