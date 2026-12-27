"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/faml-client";
import type { Notif } from "../../lib/faml-notifs";

// Notifications du Board. Chacune reste jusqu'à « Ignorer » ou « Traiter », gardé dans le compte.
export type Notify = (t: string, undo?: () => void) => void;
const quand = (iso: string) => {
  const d = new Date(iso), j = new Date(); const h = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === j.toDateString()) return `Depuis ${h}`;
  j.setDate(j.getDate() - 1);
  return d.toDateString() === j.toDateString() ? `Depuis hier, ${h}` : `Depuis le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`;
};
const NIVEAU = { critique: "Urgent", attention: "À voir", info: "Nouveau" } as const;

export default function Notifs({ notify }: { notify: Notify }) {
  const [list, setList] = useState<Notif[] | null | undefined>(undefined);
  const [absents, setAbsents] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const clics = useRef(0);

  const relire = useCallback(async () => {
    const avant = clics.current;
    const r = await api<{ notifs: Notif[]; absents: string[] }>("/api/faml/notifs");
    if (avant !== clics.current) return; // un clic a eu lieu pendant la lecture : on garde l'écran
    if (r.ok && r.data) { setList(r.data.notifs); setAbsents(r.data.absents || []); } else setList((l) => l ?? null);
  }, []);
  useEffect(() => {
    let alive = true;
    api<{ notifs: Notif[] }>("/api/faml/notifs?rapide=1").then((r) => { if (!alive) return; if (r.ok && r.data?.notifs.length) setList((l) => l ?? r.data!.notifs); relire(); });
    const t = window.setInterval(() => document.visibilityState === "visible" && relire(), 5 * 60_000);
    return () => { alive = false; window.clearInterval(t); };
  }, [relire]);

  async function fermer(x: Notif, state: "ignore" | "traite") {
    clics.current++;
    setList((l) => l?.filter((y) => y.kind !== x.kind));
    const remettre = () => setList((l) => (l?.some((y) => y.kind === x.kind) ? l : [x, ...(l || [])]));
    const r = await api("/api/faml/notifs", { method: "POST", body: JSON.stringify({ kind: x.kind, state }) });
    if (!r.ok) { remettre(); return notify("Enregistrement impossible, réessaie."); }
    notify(state === "ignore" ? "Notification ignorée." : "Notification traitée.", async () => {
      clics.current++;
      const a = await api("/api/faml/notifs", { method: "POST", body: JSON.stringify({ kind: x.kind, state: "open", since: x.since }) });
      if (a.ok) remettre(); else notify("Annulation impossible.");
    });
  }

  const shown = all ? list : list?.slice(0, 4);
  return (
    <section className="fd-block bd-notifs" aria-label="Notifications">
      <div className="fd-head"><h2>Notifications</h2>{!!list?.length && <span className="fd-sub">{list.length} à traiter</span>}</div>
      {list === undefined ? <div className="sk" style={{ height: 120 }} />
        : list === null ? <p className="fd-empty">Notifications momentanément indisponibles.</p>
        : list.length === 0 ? <p className="fd-empty">Rien à signaler sur les dernières 24 heures.</p>
        : (
          <ul>
            {shown!.map((x) => (
              <li key={x.kind}>
                <span className={"bd-niv " + (x.resolved ? "ok" : x.level)}>{x.resolved ? "Réglé" : NIVEAU[x.level]}</span>
                <span className="bd-n-t"><b>{x.title}</b><small>{x.resolved ? "Le problème a disparu depuis." : x.detail || quand(x.since)}</small></span>
                <span className="bd-n-act">
                  <button type="button" className="f-link" onClick={() => fermer(x, "ignore")} aria-label={"Ignorer : " + x.title}>Ignorer</button>
                  {x.url && !x.resolved
                    ? <a className="f-btn f-ghost f-sm" href={x.url} target="_blank" rel="noreferrer" onClick={() => fermer(x, "traite")} aria-label={"Traiter : " + x.title}>Traiter</a>
                    : <button type="button" className="f-btn f-ghost f-sm" onClick={() => fermer(x, "traite")} aria-label={"Traiter : " + x.title}>Traiter</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      {list && list.length > 4 && <button type="button" className="bd-more f-link" onClick={() => setAll(!all)}>{all ? "Réduire" : `Voir les ${list.length} notifications`}</button>}
      {absents.length > 0 && <p className="fl-note">Sans réponse pour l'instant : {absents.join(", ")}.</p>}
    </section>
  );
}
