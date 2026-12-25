"use client";
import MorningBrief from "./Brief";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { api, BUILTIN, firstNameOf, hostOf, iconFor, monogram, sb, type App, type Slide } from "../../lib/faml-client";
import { dir, fmtPct, fmtPrice, type Report } from "../../lib/faml-report";

type Identity = { name?: string; role?: string; group?: string; city?: string; lat?: number; lon?: number } | null;
type Box = { id: string; label: string; address: string; url: string; unread: number | null; updated_at?: string };
type Task = { id: string; label: string; planning_start: string | null; planning_end: string | null; is_priority: boolean };
type Pane = { key: "today" | "matin" | Slide; label: string };

const LS_APPS = "faml_apps_v1";
const LS_HIDDEN = "faml_hidden_v1";
const readLS = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const writeLS = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein ou bloqué */ } };
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const hhmm = (t: string | null) => (t ? t.slice(0, 5).replace(":", " h ") : "");

export default function Dashboard({ user }: { user: User }) {
  const [owner, setOwner] = useState(false);
  const [ready, setReady] = useState(false);
  const [first, setFirst] = useState("");
  const [ident, setIdent] = useState<Identity>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [active, setActive] = useState(0);
  const [inbox, setInbox] = useState<Box[] | null>(null);
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [custom, setCustom] = useState<App[]>([]);
  const [dbApps, setDbApps] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [editing, setEditing] = useState<Slide | null>(null);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState("");
  const track = useRef<HTMLDivElement>(null);

  const panes: Pane[] = useMemo(
    () => [{ key: "today", label: "Aujourd'hui" }, { key: "matin", label: "Le matin" }, ...(owner ? [{ key: "business", label: "Business" } as Pane] : []), { key: "outils", label: "Connecté" }, { key: "upgrade", label: "Upgrade" }],
    [owner]
  );

  const notify = useCallback((t: string) => { setToast(t); window.setTimeout(() => setToast(""), 2400); }, []);

  // Horloge (une mise à jour par minute suffit).
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Données : rôle, mails, rapport, agenda du jour, applications.
  useEffect(() => {
    let alive = true;
    setHidden(readLS<string[]>(LS_HIDDEN, []));
    firstNameOf(user).then((n) => alive && setFirst(n));
    api<{ owner: boolean; identity: Identity }>("/api/faml/me").then((r) => {
      if (!alive) return;
      const isOwner = !!r.data?.owner;
      setOwner(isOwner); setReady(true); setIdent(isOwner ? r.data?.identity || null : null);
      if (!isOwner) { setInbox([]); setReport(null); return; }
      api<{ inbox: Box[] }>("/api/faml/inbox").then((x) => alive && setInbox(x.data?.inbox || []));
      api<{ report: Report | null }>("/api/faml/report").then((x) => alive && setReport(x.data?.report ?? null));
    });
    api<{ apps: App[] | null }>("/api/faml/apps").then((r) => {
      if (!alive) return;
      if (r.ok && Array.isArray(r.data?.apps)) { setCustom(r.data!.apps!); setDbApps(true); }
      else setCustom(readLS<App[]>(LS_APPS, []));
    });
    const day = todayISO();
    sb()?.from("agenda_tasks").select("id,label,planning_start,planning_end,is_priority")
      .eq("user_id", user.id).eq("is_active", true).lte("start_date", day).gte("end_date", day)
      .order("planning_start", { ascending: true, nullsFirst: false })
      .then(({ data }) => alive && setTasks((data as Task[]) || []));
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
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      if (e.key === "ArrowRight") go(active + 1);
      if (e.key === "ArrowLeft") go(active - 1);
      if (e.key === "Escape") { setMenu(false); setEditing(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, go]);

  const appsFor = (slide: Slide) => [
    ...BUILTIN.filter((a) => a.slide === slide && (owner || !a.owner) && !hidden.includes(a.id)).map((a) => ({ ...a, builtin: true })),
    ...custom.filter((a) => a.slide === slide),
  ];

  async function addApp(slide: Slide, name: string, url: string) {
    const full = /^https?:\/\//i.test(url) || url.startsWith("/") ? url : "https://" + url;
    if (dbApps) {
      const r = await api<{ app: App; error?: string }>("/api/faml/apps", { method: "POST", body: JSON.stringify({ slide, name, url: full, pos: custom.length }) });
      if (!r.ok || !r.data?.app) return notify(r.data?.error || "Ajout impossible, réessaie.");
      setCustom((c) => [...c, r.data!.app]);
    } else {
      const next = [...custom, { id: "l-" + Date.now(), slide, name, url: full }];
      setCustom(next); writeLS(LS_APPS, next);
    }
    notify(name + " ajouté.");
  }

  async function removeApp(a: App) {
    if (a.builtin) {
      const next = [...hidden, a.id]; setHidden(next); writeLS(LS_HIDDEN, next);
    } else if (dbApps && !a.id.startsWith("l-")) {
      const r = await api("/api/faml/apps?id=" + encodeURIComponent(a.id), { method: "DELETE" });
      if (!r.ok) return notify("Suppression impossible, réessaie.");
      setCustom((c) => c.filter((x) => x.id !== a.id));
    } else {
      const next = custom.filter((x) => x.id !== a.id); setCustom(next); writeLS(LS_APPS, next);
    }
    notify(a.name + " retiré.");
  }

  function restoreBuiltins() { setHidden([]); writeLS(LS_HIDDEN, []); notify("Applications d'origine rétablies."); }

  const hour = now?.getHours() ?? 9;
  const greeting = hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour";
  const totalUnread = (inbox || []).reduce((s, b) => s + (b.unread || 0), 0);

  return (
    <div className="fd">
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
          <button type="button" className="fd-avatar" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)} title={user.email || ""}>
            {(first || user.email || "?").slice(0, 1).toUpperCase()}
          </button>
          {menu && (
            <div className="fd-menu" role="menu">
              <p className="fd-menu-mail">{first && <b>{first}</b>}{user.email}</p>
              <a role="menuitem" href="/jamsplans">Ouvrir JamsPlans</a>
              {owner && <a role="menuitem" href="/journal">Lire le Journal</a>}
              {hidden.length > 0 && <button role="menuitem" type="button" onClick={() => { restoreBuiltins(); setMenu(false); }}>Rétablir les applications d'origine</button>}
              <button role="menuitem" type="button" onClick={() => sb()?.auth.signOut().then(() => window.location.replace("/"))}>Se déconnecter</button>
            </div>
          )}
        </div>
      </header>

      <div className="fd-track" ref={track}>
        {panes.map((p) => (
          <section key={p.key} className="fd-pane" aria-label={p.label}>
            <div className="fd-inner">
              {p.key === "today" ? (
                <>
                  <div className="fd-hello">
                    <h1>{greeting}{first ? ", " + first : ""}.</h1>
                    <p suppressHydrationWarning>{now ? now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "\u00a0"}</p>
                    {ident && (ident.name || ident.group) && (
                      <div className="fd-id">
                        {ident.name && <p className="fd-id-who"><b>{ident.name}</b>{ident.role && <span> · {ident.role}</span>}</p>}
                        {ident.group && <p className="fd-id-group">{ident.group}</p>}
                      </div>
                    )}
                  </div>

                  {owner && (
                    <section className="fd-block">
                      <div className="fd-head">
                        <h2>Boîtes mail</h2>
                        {inbox && inbox.some((b) => b.unread !== null) && <span className="fd-sub">{totalUnread.toLocaleString("fr-FR")} non lus au total</span>}
                      </div>
                      {inbox === null ? (
                        <div className="fd-mails">{[0, 1, 2].map((i) => <div key={i} className="fd-mail sk" />)}</div>
                      ) : inbox.length === 0 ? (
                        <p className="fd-empty">Aucune boîte reliée pour l'instant. Elles apparaîtront ici avec leurs messages non lus, relevés chaque matin.</p>
                      ) : (
                        <div className="fd-mails">
                          {inbox.map((b) => (
                            <a key={b.id} className="fd-mail" href={b.url} target="_blank" rel="noreferrer">
                              <span className="fd-mail-label">{b.label}</span>
                              <span className={"fd-mail-n" + (b.unread ? " has" : "")}>{b.unread === null ? "—" : b.unread.toLocaleString("fr-FR")}</span>
                              <span className="fd-mail-meta">{b.unread === null ? "Ouvrir la boîte" : b.unread === 1 ? "message non lu" : "messages non lus"}</span>
                              {b.address && <span className="fd-mail-addr">{b.address}</span>}
                            </a>
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  <div className={"fd-split" + (owner ? "" : " solo")}>
                    {owner && <JournalCard report={report} />}
                    <Agenda tasks={tasks} />
                  </div>
                </>
              ) : p.key === "matin" ? (
                <MorningBrief owner={owner} identity={ident} report={report} />
              ) : (
                <>
                  <AppSpace
                    slide={p.key}
                    owner={owner}
                    ready={ready}
                    apps={appsFor(p.key)}
                    editing={editing === p.key}
                    onEdit={() => setEditing(editing === p.key ? null : (p.key as Slide))}
                    onAdd={(n, u) => addApp(p.key as Slide, n, u)}
                    onRemove={removeApp}
                  />
                  {p.key === "upgrade" && <div className="fd-after"><Agenda tasks={tasks} /></div>}
                </>
              )}
            </div>
          </section>
        ))}
      </div>

      <div className="fd-dots" aria-hidden>{panes.map((p, i) => <i key={p.key} className={i === active ? "on" : ""} />)}</div>
      <div className={"f-toast" + (toast ? " show" : "")} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}

const SPACE_TEXT: Record<Slide, { title: string; sub: string; empty: string }> = {
  business: { title: "Business", sub: "Tes sites et SaaS, un clic pour t'y retrouver.", empty: "Ajoute tes SaaS et boutiques : ils restent dans ton compte, jamais dans le code." },
  outils: { title: "Connecté", sub: "Tes outils de travail, prêts à ouvrir.", empty: "Ajoute tes outils favoris." },
  upgrade: { title: "Upgrade", sub: "Agenda, anglais, permis : ce qui te fait progresser.", empty: "Ajoute un module pour progresser." },
};

function AppSpace({ slide, owner, ready, apps, editing, onEdit, onAdd, onRemove }: {
  slide: Slide; owner: boolean; ready: boolean; apps: App[]; editing: boolean; onEdit: () => void; onAdd: (name: string, url: string) => void; onRemove: (a: App) => void;
}) {
  const t = SPACE_TEXT[slide];
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const u = url.trim();
    if (!name.trim()) return setErr("Donne un nom à l'application.");
    if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(u) && !u.startsWith("/")) return setErr("Le lien doit ressembler à exemple.com.");
    setErr(""); onAdd(name.trim(), u); setName(""); setUrl("");
  }

  return (
    <>
      <div className="fd-hello fd-space">
        <div>
          <h1>{t.title}</h1>
          <p>{t.sub}</p>
        </div>
        <button type="button" className={"f-btn " + (editing ? "f-primary" : "f-ghost")} onClick={onEdit}>{editing ? "Terminé" : "Modifier"}</button>
      </div>

      {ready && apps.length === 0 && !editing && (
        <div className="fd-block fd-start">
          <h3>{slide === "outils" ? "Ton espace est vierge" : "Rien ici pour l'instant"}</h3>
          <p>{slide === "outils" && !owner
            ? "Pose les liens de tes outils : ta messagerie, tes IA, ta boutique, tes réseaux. Ils restent dans ton compte et s'ouvrent en un clic."
            : t.empty}</p>
          <button type="button" className="f-btn f-primary" onClick={onEdit}>Ajouter un lien</button>
        </div>
      )}

      <ul className={"fd-apps" + (editing ? " editing" : "")}>
        {apps.map((a) => {
          const ic = iconFor(a.url, a.icon);
          const internal = a.url.startsWith("/");
          return (
            <li key={a.id} className="fd-app">
              <a href={a.url} target={internal ? undefined : "_blank"} rel="noreferrer" tabIndex={editing ? -1 : undefined} aria-disabled={editing || undefined} onClick={(e) => editing && e.preventDefault()}>
                <span className={"fd-icon" + (ic ? "" : " mono")}>
                  {ic ? <img src={ic} alt="" width={36} height={36} loading="lazy" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).classList.add("mono"); e.currentTarget.remove(); }} /> : null}
                  <b aria-hidden>{a.mono || monogram(a.name)}</b>
                </span>
                <span className="fd-app-name">{a.name}</span>
                <span className="fd-app-host">{a.note || hostOf(a.url)}</span>
              </a>
              {editing && <button type="button" className="fd-x" aria-label={"Retirer " + a.name} onClick={() => onRemove(a)}>×</button>}
            </li>
          );
        })}
      </ul>

      {editing && (
        <form className="fd-block fd-add" onSubmit={submit}>
          <h3>Ajouter une application</h3>
          <p>Un nom et un lien suffisent : l'icône du site s'affiche toute seule.</p>
          <div className="fd-add-row">
            <div>
              <label className="f-label" htmlFor={"n-" + slide}>Nom</label>
              <input id={"n-" + slide} className="f-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ma boutique" maxLength={40} />
            </div>
            <div>
              <label className="f-label" htmlFor={"u-" + slide}>Lien</label>
              <input id={"u-" + slide} className="f-input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="exemple.com" inputMode="url" />
            </div>
            <button className="f-btn f-primary" type="submit">Ajouter</button>
          </div>
          <p className="fl-msg err" role="alert">{err}</p>
        </form>
      )}
    </>
  );
}

function JournalCard({ report }: { report: Report | null | undefined }) {
  if (report === undefined) return <section className="fd-block fd-journal"><div className="sk" style={{ height: 220 }} /></section>;
  if (!report) {
    return (
      <section className="fd-block fd-journal">
        <p className="fj-mast">Le Journal FAMAL</p>
        <h2 className="fj-h">Matières premières</h2>
        <p className="fd-empty">Le prochain numéro paraît chaque matin à 7 h 55, mis en page dès que Claude a fini sa revue des marchés.</p>
      </section>
    );
  }
  const top = (report.items || []).slice(0, 4);
  return (
    <a className="fd-block fd-journal" href="/journal">
      <p className="fj-mast">Le Journal FAMAL · Édition du matin</p>
      <h2 className="fj-h">{report.headline || "Matières premières"}</h2>
      {report.dek && <p className="fj-dek">{report.dek}</p>}
      {top.length > 0 && (
        <ul className="fj-quotes">
          {top.map((c) => (
            <li key={c.name}>
              <span>{c.name}</span>
              <b>{fmtPrice(c.price)}</b>
              <em className={dir(c.change_pct)}>{fmtPct(c.change_pct)}</em>
            </li>
          ))}
        </ul>
      )}
      <span className="f-link">Lire l'édition</span>
    </a>
  );
}

function Agenda({ tasks }: { tasks: Task[] | null }) {
  return (
    <section className="fd-block fd-agenda">
      <div className="fd-head">
        <h2>Agenda du jour</h2>
        <a className="f-link" href="/jamsplans">Ouvrir JamsPlans</a>
      </div>
      {tasks === null ? (
        <ul className="fd-tasks">{[0, 1, 2].map((i) => <li key={i} className="sk" />)}</ul>
      ) : tasks.length === 0 ? (
        <p className="fd-empty">Rien de prévu aujourd'hui dans JamsPlans.</p>
      ) : (
        <ul className="fd-tasks">
          {tasks.map((t) => (
            <li key={t.id}>
              <span className="fd-t-time">{t.planning_start ? hhmm(t.planning_start) : "Journée"}</span>
              <span className="fd-t-label">{t.label}</span>
              {t.is_priority && <span className="fd-t-prio">Priorité</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
