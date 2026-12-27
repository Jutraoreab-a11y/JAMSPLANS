"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { hostOf, lienDe, type App } from "../../lib/faml-client";
import { AppIcon } from "./Apps";

// Recherche rapide (⌘K) : ouvre un site, un outil ou un espace de FAMAL.
const nu = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
type Ligne = { id: string; nom: string; sous: string; app?: App; go?: () => void };

export default function Recherche({ open, onClose, apps, espaces }: { open: boolean; onClose: () => void; apps: App[]; espaces: { label: string; go: () => void }[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) { setQ(""); setI(0); d.showModal(); } if (!open && d.open) d.close(); }, [open]);
  const list = useMemo<Ligne[]>(() => {
    const tout: Ligne[] = [...apps.map((a) => ({ id: a.id, nom: a.name, sous: [a.cat, hostOf(a.url)].filter(Boolean).join(" · "), app: a })), ...espaces.map((e) => ({ id: "e-" + e.label, nom: e.label, sous: "Espace FAMAL", go: e.go }))];
    const m = nu(q.trim());
    if (!m) return tout.slice(0, 8);
    return tout.map((x) => ({ x, r: nu(x.nom).startsWith(m) ? 0 : nu(x.nom).includes(m) ? 1 : nu(x.sous).includes(m) ? 2 : 9 })).filter((y) => y.r < 9).sort((a, b) => a.r - b.r).slice(0, 8).map((y) => y.x);
  }, [q, apps, espaces]);
  const ouvrir = (x?: Ligne) => {
    if (!x) return;
    onClose();
    if (x.go) return x.go();
    const u = lienDe(x.app!.url);
    if (/^https?:/.test(u)) window.open(u, "_blank", "noopener"); else window.location.href = u;
  };
  return (
    <dialog ref={ref} className="fd-search" aria-label="Recherche rapide" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <input className="f-input" value={q} placeholder="Ouvrir un site, un outil, un espace" aria-label="Rechercher" autoComplete="off" role="combobox" aria-expanded aria-controls="fd-res" aria-activedescendant={list[i] ? "r-" + list[i].id : undefined}
        onChange={(e) => { setQ(e.target.value); setI(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setI((n) => Math.min(list.length - 1, n + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setI((n) => Math.max(0, n - 1)); }
          if (e.key === "Enter") { e.preventDefault(); ouvrir(list[i]); }
        }} />
      <ul id="fd-res" role="listbox">
        {list.map((x, n) => (
          <li key={x.id} id={"r-" + x.id} role="option" aria-selected={n === i} className={n === i ? "on" : ""} onMouseMove={() => setI(n)} onClick={() => ouvrir(x)}>
            {x.app ? <AppIcon a={x.app} /> : <span className="fd-icon mono"><b aria-hidden>F</b></span>}
            <span><b>{x.nom}</b>{x.sous && <small>{x.sous}</small>}</span>
          </li>
        ))}
        {list.length === 0 && <li className="vide">Aucun résultat pour « {q} ».</li>}
      </ul>
    </dialog>
  );
}
