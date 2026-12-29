"use client";
import Board, { type Box, type Identity } from "./Board";
import Visual from "./Visual";
import Apps, { type Saisie } from "./Apps";
import Recherche from "./Recherche";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { api, BUILTIN, firstNameOf, sb, type App, type Slide } from "../../lib/faml-client";
import type { Report } from "../../lib/faml-report";

type Over = Record<string, { name: string; url: string; cat: string | null; icon?: string | null; icon_fill?: boolean }>;
type Pane = { key: "board" | "visual" | Slide; label: string };

const LS_APPS = "faml_apps_v1";
const LS_HIDDEN = "faml_hidden_v1";
const readLS = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const writeLS = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein ou bloqué */ } };

export default function Dashboard({ user }: { user: User }) {
  const [owner, setOwner] = useState(false);
  const [ready, setReady] = useState(false);
  const [first, setFirst] = useState("");
  const [ident, setIdent] = useState<Identity>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [active, setActive] = useState(0);
  const [inbox, setInbox] = useState<Box[] | null>(null);
  const loadInbox = useCallback(() => { api<{ inbox: Box[] }>("/api/faml/inbox").then((x) => setInbox((old) => (x.ok && x.data?.inbox) || old || [])); }, []);
  // Compteurs de mails : relus toutes les 5 minutes et au retour sur l'onglet.
  useEffect(() => {
    if (!owner) return;
    const vu = () => { if (!document.hidden) loadInbox(); };
    const t = setInterval(vu, 5 * 60_000);
    document.addEventListener("visibilitychange", vu);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vu); };
  }, [owner, loadInbox]);
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [custom, setCustom] = useState<App[]>([]);
  const [dbApps, setDbApps] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [editing, setEditing] = useState<Slide | null>(null);
  const [menu, setMenu] = useState(false);
  const [over, setOver] = useState<Over>({});
  const [search, setSearch] = useState(false);
  const [mails, setMails] = useState(true);
  const [toast, setToast] = useState<{ t: string; undo?: () => void } | null>(null);
  const minuteur = useRef(0);
  const track = useRef<HTMLDivElement>(null);

  const panes: Pane[] = useMemo(
    () => [{ key: "board", label: "Board" }, { key: "visual", label: "Visual board" }, ...(owner ? [{ key: "business", label: "Business" } as Pane] : []), { key: "outils", label: "Outils" }, { key: "upgrade", label: "Upgrade" }],
    [owner]
  );

  const notify = useCallback((t: string, undo?: () => void) => {
    window.clearTimeout(minuteur.current); setToast({ t, undo });
    minuteur.current = window.setTimeout(() => setToast(null), undo ? 6000 : 2600);
  }, []);

  // Horloge (une mise à jour par minute suffit).
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Données : rôle, mails, rapport, applications.
  useEffect(() => {
    let alive = true;
    // Applications d'origine retirées ou modifiées : gardées dans le compte. Un ancien choix resté dans ce navigateur y est repris une fois.
    const local = readLS<string[]>(LS_HIDDEN, []);
    setHidden(local);
    api<{ prefs: { hidden?: string[]; over?: Over; mails?: { notifs?: boolean } } }>("/api/faml/prefs").then((r) => {
      if (!alive || !r.ok || !r.data) return;
      setOver(r.data.prefs.over || {}); setMails(r.data.prefs.mails?.notifs !== false);
      if (r.data.prefs.hidden) { setHidden(r.data.prefs.hidden); writeLS(LS_HIDDEN, r.data.prefs.hidden); }
      else if (local.length) api("/api/faml/prefs", { method: "PUT", body: JSON.stringify({ key: "hidden", value: local }) });
    });
    firstNameOf(user).then((n) => alive && setFirst(n));
    api<{ owner: boolean; identity: Identity }>("/api/faml/me").then((r) => {
      if (!alive) return;
      const isOwner = !!r.data?.owner;
      setOwner(isOwner); setReady(true); setIdent(isOwner ? r.data?.identity || null : null);
      if (!isOwner) { setInbox([]); setReport(null); return; }
      loadInbox();
      api<{ report: Report | null }>("/api/faml/report").then((x) => alive && setReport(x.data?.report ?? null));
    });
    api<{ apps: App[] | null }>("/api/faml/apps").then((r) => {
      if (!alive) return;
      if (r.ok && Array.isArray(r.data?.apps)) { setCustom(r.data!.apps!); setDbApps(true); }
      else setCustom(readLS<App[]>(LS_APPS, []));
    });
    return () => { alive = false; };
  }, [user.id]);

  // Slide active selon le défilement horizontal.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setActive(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [panes.length]);

  // La hauteur de la piste suit la slide affichée : pas de grand vide sous une slide courte.
  useEffect(() => {
    const el = track.current;
    const pane = el?.children[active] as HTMLElement | undefined;
    if (!el || !pane) return;
    const fit = () => { el.style.height = pane.offsetHeight + "px"; };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(pane);
    return () => ro.disconnect();
  }, [active, panes.length]);

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const n = Math.max(0, Math.min(panes.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setActive(n);
    setEditing(null);
  }, [panes.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((x) => !x); return; }
      const t = e.target as HTMLElement;
      if (document.querySelector("dialog[open]")) return;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (e.key === "ArrowRight") go(active + 1);
      if (e.key === "ArrowLeft") go(active - 1);
      if (e.key === "Escape") { setMenu(false); setEditing(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, go]);

  const appsFor = (slide: Slide): App[] => [
    ...BUILTIN.filter((a) => a.slide === slide && (owner || !a.owner) && !hidden.includes(a.id)).map((a) => {
      const o = over[a.id];
      if (!o) return { ...a, builtin: true };
      const meme = o.url === a.url;
      return { ...a, builtin: true, name: o.name, url: o.url, cat: o.cat, note: meme ? a.note : undefined, icon: o.icon !== undefined ? o.icon : a.icon, icon_fill: o.icon !== undefined ? o.icon_fill : a.icon_fill };
    }),
    ...custom.filter((a) => a.slide === slide),
  ];

  // Ajoute ou modifie un lien. Renvoie le texte de l'erreur, ou rien si c'est enregistré.
  async function saveApp(slide: Slide, f: Saisie, a: App | null): Promise<string | null> {
    if (a?.builtin) {
      const change = f.url !== a.url;
      const r = await api<{ value?: Over; error?: string }>("/api/faml/prefs", { method: "PUT", body: JSON.stringify({ key: "over", value: { id: a.id, ...f, icone: change } }) });
      if (!r.ok || !r.data?.value) return r.data?.error || "Modification impossible, réessaie.";
      setOver(r.data.value);
    } else if (dbApps) {
      const r = await api<{ app: App; error?: string }>("/api/faml/apps", { method: a ? "PATCH" : "POST", body: JSON.stringify({ id: a?.id, slide, ...f, pos: custom.length }) });
      if (!r.ok || !r.data?.app) return r.data?.error || "Enregistrement impossible, réessaie.";
      const app = r.data.app;
      setCustom((c) => (a ? c.map((x) => (x.id === a.id ? app : x)) : [...c, app]));
    } else {
      const url = /^(https?:\/\/|\/|(apple)?notes:)/i.test(f.url) ? f.url : "https://" + f.url;
      const next = a ? custom.map((x) => (x.id === a.id ? { ...x, ...f, url } : x)) : [...custom, { id: "l-" + Date.now(), slide, ...f, url }];
      setCustom(next); writeLS(LS_APPS, next);
    }
    notify(f.name + (a ? " enregistré." : " ajouté."));
    return null;
  }

  async function basculerMails() {
    const v = !mails; setMails(v);
    const r = await api("/api/faml/prefs", { method: "PUT", body: JSON.stringify({ key: "mails", value: { notifs: v } }) });
    if (!r.ok) { setMails(!v); return notify("Enregistrement impossible, réessaie."); }
    notify(v ? "Tu recevras un mail à chaque nouveauté." : "Mails de notification coupés.");
  }

  async function saveHidden(next: string[], texte: string) {
    const avant = hidden;
    setHidden(next);
    const r = await api("/api/faml/prefs", { method: "PUT", body: JSON.stringify({ key: "hidden", value: next }) });
    if (!r.ok) { setHidden(avant); return notify("Enregistrement impossible, réessaie."); }
    writeLS(LS_HIDDEN, next);
    notify(texte);
  }

  async function removeApp(a: App) {
    if (a.builtin) return saveHidden([...hidden, a.id], a.name + " retiré.");
    if (dbApps && !a.id.startsWith("l-")) {
      const r = await api("/api/faml/apps?id=" + encodeURIComponent(a.id), { method: "DELETE" });
      if (!r.ok) return notify("Suppression impossible, réessaie.");
      setCustom((c) => c.filter((x) => x.id !== a.id));
    } else {
      const next = custom.filter((x) => x.id !== a.id); setCustom(next); writeLS(LS_APPS, next);
    }
    notify(a.name + " retiré.", () => saveApp(a.slide, { name: a.name, url: a.url, cat: a.cat || "" }, null));
  }

  const retiresDe = (slide: Slide) => BUILTIN.filter((a) => a.slide === slide && (owner || !a.owner) && hidden.includes(a.id)).map((a) => a.id);
  const toutes = [...(owner ? appsFor("business") : []), ...appsFor("outils"), ...appsFor("upgrade")];
  const espaces = [...panes.map((p, i) => ({ label: p.label, go: () => go(i) })), ...(owner ? [{ label: "Journal", go: () => window.location.assign("/journal") }] : [])];

  return (
    <div className={"fd s-" + (panes[active]?.key || "board")}>
      <div className="f-ambient" aria-hidden />
      <header className="fd-top">
        <a className="fd-brand" href="/" aria-label="FAMAL, accueil">
          <img className="f-logo" src="/faml-logo.jpg" width={40} height={40} alt="" />
          <span>FAMAL</span>
        </a>
        <nav className="fd-nav" aria-label="Espaces">
          {panes.map((p, i) => (
            <button key={p.key} type="button" className={"fd-tab" + (i === active ? " on" : "")} aria-current={i === active ? "page" : undefined} onClick={() => go(i)}>
              {p.label}
            </button>
          ))}
        </nav>
        <div className="fd-me">
          <span className="fd-clock" suppressHydrationWarning>{now ? now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
          <button type="button" className="f-icon-btn fd-find" aria-label="Recherche rapide" title="Recherche rapide (⌘K)" onClick={() => setSearch(true)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.500" /></svg>
          </button>
          <button type="button" className="fd-avatar" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} title={user.email || ""}>
            {(first || user.email || "?").slice(0, 1).toUpperCase()}
          </button>
          {menu && (
            <div className="fd-menu" role="menu">
              <p className="fd-menu-mail">{first && <b>{first}</b>}{user.email}</p>
              <a role="menuitem" href="/jamsplans">Ouvrir JamsPlans</a>
              {owner && <a role="menuitem" href="/journal">Lire le Journal</a>}
              {owner && <button role="menuitemcheckbox" aria-checked={mails} type="button" className="fd-switch" onClick={basculerMails}>Mails de notification<i aria-hidden /></button>}
              <button role="menuitem" type="button" onClick={() => sb()?.auth.signOut().then(() => window.location.replace("/"))}>Se déconnecter</button>
            </div>
          )}
        </div>
      </header>

      <div className="fd-track" ref={track}>
        {panes.map((p) => (
          <section key={p.key} className="fd-pane" aria-label={p.label}>
            <div className="fd-inner">
              {p.key === "board" ? (
                <Board userId={user.id} owner={owner} ready={ready} first={first} now={now} identity={ident} inbox={inbox} reloadInbox={loadInbox} report={report} notify={notify} />
              ) : p.key === "visual" ? (
                <Visual userId={user.id} notify={notify} />
              ) : (
                <Apps
                  slide={p.key}
                  owner={owner}
                  ready={ready}
                  apps={appsFor(p.key)}
                  editing={editing === p.key}
                  retires={retiresDe(p.key).length}
                  onEdit={() => setEditing(editing === p.key ? null : (p.key as Slide))}
                  onSave={(f, a) => saveApp(p.key as Slide, f, a)}
                  onRemove={removeApp}
                  onRestore={() => { const d = retiresDe(p.key as Slide); saveHidden(hidden.filter((x) => !d.includes(x)), "Liens d'origine remis."); }}
                />
              )}
            </div>
          </section>
        ))}
      </div>

      <div className="fd-dots" aria-hidden>{panes.map((p, i) => <i key={p.key} className={i === active ? "on" : ""} />)}</div>
      <Recherche open={search} onClose={() => setSearch(false)} apps={toutes} espaces={espaces} />
      <div className={"f-toast" + (toast ? " show" : "")} role="status" aria-live="polite">{toast?.t}{toast?.undo && <button type="button" onClick={() => { toast.undo!(); setToast(null); }}>Annuler</button>}</div>
    </div>
  );
}
