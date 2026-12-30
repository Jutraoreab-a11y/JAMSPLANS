"use client";
import { useCallback, useEffect, useState } from "react";
import { api, sb } from "../../lib/faml-client";
import type { Report } from "../../lib/faml-report";
import { phraseDuJour } from "../../lib/phrases";
import Notifs from "./Notifs";
import Outlook from "./Outlook";
import Gmail from "./Gmail";
import type { Notify } from "./Notifs";

// Slide « Board » : notifications, priorités, rapport du matin, or et Brent, tâches par source, boîtes mail.

export type Identity = { name?: string; role?: string; group?: string; city?: string; lat?: number; lon?: number } | null;
export type Box = { id: string; label: string; address: string; url: string; unread: number | null; updated_at?: string };
type Signal = { id: string; label: string; unit: string; price: number | null; change: number | null; sma50: number | null; sma200: number | null; rsi: number | null; bias: "acheteur" | "vendeur" | "neutre" | null; reading: string };
type Weather = { city: string; temp: number; code: number; max: number; min: number };
type Todo = { id: string; label: string; when: string; note?: string; prio?: boolean; late?: boolean };

const fmt = (v: number | null) => (v === null ? "—" : v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (v: number | null) => (v === null ? "" : (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v)) + " %");
const cls = (v: number | null) => (v === null || Math.abs(v) < 0.005 ? "flat" : v > 0 ? "up" : "down");
const WMO: Record<number, string> = { 0: "Ciel clair", 1: "Peu nuageux", 2: "Éclaircies", 3: "Couvert", 45: "Brouillard", 48: "Brouillard givrant", 51: "Bruine", 53: "Bruine", 55: "Bruine", 61: "Pluie faible", 63: "Pluie", 65: "Forte pluie", 66: "Pluie verglaçante", 67: "Pluie verglaçante", 71: "Neige faible", 73: "Neige", 75: "Forte neige", 77: "Grésil", 80: "Averses", 81: "Averses", 82: "Fortes averses", 85: "Averses de neige", 86: "Averses de neige", 95: "Orage", 96: "Orage et grêle", 99: "Orage et grêle" };

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const shortDay = (s: string) => new Date(s + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

export default function Board({ userId, owner, ready, first, now, identity, inbox, reloadInbox, report, notify }: {
  userId: string; owner: boolean; ready: boolean; first: string; now: Date | null; identity: Identity; inbox: Box[] | null; reloadInbox: () => void; report: Report | null | undefined; notify: Notify;
}) {
  const hour = now?.getHours() ?? 9;
  const greeting = hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour";
  const t = useTasks(userId, owner, ready);
  return (
    <>
      <div className="fd-hello bd-hello">
        <div>
          {identity?.group && <p className="fd-id-group">{identity.group}</p>}
          <h1>{greeting}{first ? ", " + first : ""}.</h1>
          <p className="bd-phrase">{now ? phraseDuJour(now) : "\u00a0"}</p>
        </div>
        {ready && <Lieu identity={identity} now={now} />}
      </div>
      <div className={"bd-now" + (owner ? "" : " solo")}>
        {owner && <Notifs notify={notify} />}
        <Priorites t={t} />
      </div>
      <div className={"bd-top" + (owner ? "" : " solo")}>
        {owner && <JournalCard report={report} />}
        <Signals />
      </div>
      <Tasks owner={owner} t={t} />
      {owner && <Mails inbox={inbox} notify={notify} reload={reloadInbox} />}
    </>
  );
}

type Ville = { city: string; lat: number; lon: number };
const position = () => new Promise<{ lat: number; lon: number } | null>((ok) => {
  if (!navigator.geolocation) return ok(null);
  navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }), () => ok(null), { timeout: 10_000, maximumAge: 15 * 60_000 });
});
// Nom de la commune : service public français, puis un service mondial hors de France.
async function communeDe(lat: number, lon: number): Promise<string> {
  const la = lat.toFixed(3), lo = lon.toFixed(3);
  try { const j = await (await fetch(`https://geo.api.gouv.fr/communes?lat=${la}&lon=${lo}&fields=nom`)).json(); if (j[0]?.nom) return j[0].nom; } catch { /* suite */ }
  try { const j = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${la}&longitude=${lo}&localityLanguage=fr`)).json(); if (j.city || j.locality) return j.city || j.locality; } catch { /* suite */ }
  return "Ma position";
}
const memo = (k: string, v?: unknown) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage bloqué */ } return null; };

// Date, ville et température de l'endroit où se trouve la personne. Une ville choisie à la main reste prioritaire.
function Lieu({ identity, now }: { identity: Identity; now: Date | null }) {
  const [wx, setWx] = useState<Weather | null>(null);
  const [edit, setEdit] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(async (v: Ville) => {
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${v.lat.toFixed(3)}&longitude=${v.lon.toFixed(3)}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
      const j = await r.json();
      setWx({ city: v.city, temp: j.current.temperature_2m, code: j.current.weather_code, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0] });
    } catch { setWx((w) => w); }
  }, []);
  const localiser = useCallback(async () => {
    const p = await position();
    if (!p) return false;
    const v = { city: await communeDe(p.lat, p.lon), ...p };
    memo("famal_position", v); await load(v);
    return true;
  }, [load]);
  useEffect(() => {
    const choisie = memo("famal_ville") as Ville | null;
    if (choisie) { load(choisie); return; }
    // En attendant la position : la dernière connue, sinon la ville du compte.
    const repli = (memo("famal_position") || memo("famal_city")) as Ville | null;
    load(repli || (identity?.lat && identity?.lon ? { city: identity.city || "Paris", lat: identity.lat, lon: identity.lon } : { city: "Paris", lat: 48.8566, lon: 2.3522 })).then(localiser);
  }, [identity, load, localiser]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("ville") || "").trim();
    if (!q) return setEdit(false);
    try {
      const j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=fr`)).json();
      const g = j.results?.[0];
      if (!g) return setErr("Ville introuvable.");
      const v = { city: g.name, lat: g.latitude, lon: g.longitude };
      memo("famal_ville", v); setErr(""); setEdit(false); load(v);
    } catch { setErr("Météo injoignable, réessaie."); }
  }
  async function ici() {
    setErr("");
    if (await localiser()) { memo("famal_ville", null); setEdit(false); }
    else setErr("Position refusée ou introuvable. Autorise-la dans ton navigateur, à gauche de l'adresse du site.");
  }

  const jour = now?.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) || "";
  if (edit) return (
    <form className="bd-city" onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && setEdit(false)}>
      <label className="f-label" htmlFor="ville">Ville affichée</label>
      <div><input id="ville" name="ville" className="f-input" defaultValue={wx?.city} autoFocus maxLength={60} /><button className="f-btn f-ghost" type="submit">Changer</button></div>
      <button type="button" className="f-link bd-ici" onClick={ici}>Utiliser ma position</button>
      {err && <p className="fl-msg err" role="alert">{err}</p>}
    </form>
  );
  return (
    <button type="button" className="fb-weather glass" onClick={() => setEdit(true)} title="Changer de ville">
      {wx && <span className="fb-temp">{Math.round(wx.temp)}°</span>}
      <span><b className="bd-jour">{jour}</b>{wx ? `${wx.city} · ${WMO[wx.code] || "Météo"} · ${Math.round(wx.min)}° / ${Math.round(wx.max)}°` : "Météo indisponible"}</span>
    </button>
  );
}

function JournalCard({ report }: { report: Report | null | undefined }) {
  if (report === undefined) return <section className="fd-block fd-journal"><div className="sk" style={{ height: 220 }} /></section>;
  if (!report) return (
    <section className="fd-block fd-journal">
      <p className="fj-mast">Le Journal FAMAL</p>
      <h2 className="fj-h">Rapport du matin</h2>
      <p className="fd-empty">Aucune édition reçue pour l'instant. Elle s'affichera ici dès que la revue des matières premières de 7 h 55 sera envoyée à FAMAL.</p>
    </section>
  );
  const day = new Date(report.date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return (
    <a className="fd-block fd-journal" href={"/journal?date=" + report.date}>
      <p className="fj-mast">Le Journal FAMAL · {day}</p>
      <h2 className="fj-h">{report.headline || "Rapport du matin"}</h2>
      {(report.dek || report.lead?.[0]) && <p className="fj-dek">{report.dek || report.lead?.[0]}</p>}
      <span className="f-link">Lire l'édition</span>
    </a>
  );
}

function Signals() {
  const [d, setD] = useState<{ at: string; signals: Signal[] } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/faml/public").then((r) => (r.ok ? r.json() : null)).then((x) => alive && setD(x?.signals ? x : null)).catch(() => alive && setD((p) => p ?? null));
    load();
    const t = window.setInterval(load, 5 * 60_000);
    return () => { alive = false; window.clearInterval(t); };
  }, []);
  const list = d?.signals?.filter((s) => s.price !== null) || [];
  return (
    <section className="fd-block bd-sigs">
      <div className="fd-head">
        <h2>Or et Brent</h2>
        {d && <span className="fd-sub">Relevé à {new Date(d.at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>}
      </div>
      {d === undefined ? <div className="sk" style={{ height: 220 }} /> : list.length === 0 ? (
        <p className="fd-empty">Cours momentanément indisponibles.</p>
      ) : list.map((s) => (
        <article key={s.id}>
          <header><h3>{s.label}</h3><span className={"f-pill " + (s.bias || "")}>{s.bias ? "Biais " + s.bias : "Sans lecture"}</span></header>
          <p className="bd-price"><b>{fmt(s.price)}</b><small>{s.unit}</small><em className={cls(s.change)}>{pct(s.change)}</em></p>
          <p className="bd-read">{s.reading}</p>
        </article>
      ))}
      {list.length > 0 && <p className="fl-note">Cours de FOMO.DESK, différés d'environ 10 min. Lecture technique, pas un conseil en investissement.</p>}
    </section>
  );
}

type Agenda = { id: string; label: string; start_date: string; end_date: string; planning_start: string | null; is_priority: boolean };
type Routine = { id: string; label: string; objective_id: string | null; start_time: string | null; is_priority: boolean };
type FonthTask = { id: string; name: string; project: string; status: string | null; priority: string | null; due: string | null };
const PRAYER = "🕌 ";
const STATUS: Record<string, string> = { working: "En cours", stuck: "Bloqué", todo: "À lancer", budget_alert: "Alerte budget" };
const hhmm = (t: string | null) => (t ? t.slice(0, 5).replace(":", " h ") : "Journée");

// Même règle que la check-liste de JamsPlans : routines du jour, tâches d'agenda couvrant la date, moins ce qui est déjà fait.
async function loadJams(userId: string): Promise<Todo[] | null> {
  const c = sb();
  if (!c) return null;
  const day = iso(new Date());
  const [a, r, o, l, p] = await Promise.all([
    c.from("agenda_tasks").select("id,label,start_date,end_date,planning_start,is_priority").eq("user_id", userId).eq("is_active", true).lte("start_date", day).gte("end_date", day),
    c.from("routines").select("id,label,objective_id,start_time,is_priority").eq("user_id", userId).eq("is_active", true).eq("day_of_week", new Date().getDay()),
    c.from("objectives").select("id,start_date,target_date").eq("user_id", userId),
    c.from("daily_logs").select("routine_id,agenda_task_id,status").eq("user_id", userId).eq("log_date", day),
    c.from("profiles").select("prayer_enabled").eq("id", userId).maybeSingle(),
  ]);
  if (a.error || r.error) return null;
  const done = new Set(((l.data as { routine_id: string | null; agenda_task_id: string | null; status: string }[]) || []).filter((x) => x.status === "done").map((x) => x.routine_id || x.agenda_task_id));
  const obj = new Map(((o.data as { id: string; start_date: string | null; target_date: string | null }[]) || []).map((x) => [x.id, x]));
  const prayer = !!(p.data as { prayer_enabled?: boolean } | null)?.prayer_enabled;
  const all = [
    ...((r.data as Routine[]) || []).filter((x) => { const g = x.objective_id ? obj.get(x.objective_id) : null; return !g || !((g.start_date && day < g.start_date) || (g.target_date && day > g.target_date)); })
      .map((x) => ({ id: x.id, label: x.label, t: x.start_time, prio: x.is_priority })),
    ...((a.data as Agenda[]) || []).filter((x) => !x.label.startsWith(PRAYER) || prayer).map((x) => ({ id: x.id, label: x.label.replace(PRAYER, ""), t: x.planning_start, prio: x.is_priority })),
  ];
  return all.filter((x) => !done.has(x.id)).sort((x, y) => (x.t || "99").localeCompare(y.t || "99")).map((x) => ({ id: x.id, label: x.label, when: hhmm(x.t), prio: x.prio }));
}

type Taches = { jams: Todo[] | null | undefined; fonth: Todo[] | null | undefined; fonthUrl: string | null };
function useTasks(userId: string, owner: boolean, ready: boolean): Taches {
  const [jams, setJams] = useState<Todo[] | null | undefined>(undefined);
  const [fonth, setFonth] = useState<Todo[] | null | undefined>(undefined);
  const [fonthUrl, setFonthUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => {
      loadJams(userId).catch(() => null).then((x) => alive && setJams(x));
      if (owner) api<{ tasks: FonthTask[] | null; app: string | null }>("/api/faml/fonth").then((r) => {
        if (!alive) return;
        const day = iso(new Date());
        setFonthUrl(r.data?.app || null);
        setFonth(r.data?.tasks ? r.data.tasks.map((t) => {
          const due = t.due && /^\d{4}-\d{2}-\d{2}/.test(t.due) ? t.due.slice(0, 10) : null;
          return { id: t.id, label: t.name, when: !due ? "Sans date" : due === day ? "Aujourd'hui" : shortDay(due), late: !!due && due < day, prio: t.priority === "high" || t.priority === "critical", note: [t.project, t.status ? STATUS[t.status] : ""].filter(Boolean).join(" · ") };
        }) : null);
      });
    };
    if (ready) load();
    const back = () => { if (ready && document.visibilityState === "visible") load(); }; // au retour sur l'onglet, listes à jour
    document.addEventListener("visibilitychange", back);
    return () => { alive = false; document.removeEventListener("visibilitychange", back); };
  }, [userId, owner, ready]);
  return { jams, fonth, fonthUrl };
}

// Trois priorités du jour : le retard d'abord, puis ce qui est marqué prioritaire, puis l'heure la plus proche.
function Priorites({ t }: { t: Taches }) {
  const loading = t.jams === undefined;
  const list = [
    ...(t.jams || []).map((x) => ({ ...x, src: "JamsPlans" })),
    ...(t.fonth || []).filter((x) => x.late || x.prio || x.when === "Aujourd'hui").map((x) => ({ ...x, src: "FONTH" })),
  ].map((x, i) => ({ x, i, r: x.late ? 0 : x.prio ? 1 : 2 })).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, 3).map((y) => y.x);
  return (
    <section className="fd-block bd-prio">
      <div className="fd-head"><h2>{list.length > 1 ? `Tes ${list.length} priorités du jour` : "Ta priorité du jour"}</h2></div>
      {loading ? <div className="sk" style={{ height: 120 }} /> : list.length === 0 ? (
        <p className="fd-empty">{t.jams === null ? "Tâches momentanément indisponibles." : "Rien d'ouvert aujourd'hui."} <a className="f-link" href="/jamsplans">Ouvrir JamsPlans</a></p>
      ) : (
        <ol>{list.map((x) => <li key={x.src + x.id}><span><b>{x.label}</b><small className={x.late ? "late" : ""}>{x.late ? "En retard · " : ""}{x.when} · {x.src}</small></span></li>)}</ol>
      )}
    </section>
  );
}

function Tasks({ owner, t: { jams, fonth, fonthUrl } }: { owner: boolean; t: Taches }) {
  const total = (jams?.length || 0) + (fonth?.length || 0);
  return (
    <section className="bd-tasks">
      <div className="fd-head"><h2>À faire</h2>{total > 0 && <span className="fd-sub">{total} {total > 1 ? "tâches ouvertes" : "tâche ouverte"}</span>}</div>
      <div className={"bd-src" + (owner ? "" : " solo")}>
        <Source name="JamsPlans" sub="Aujourd'hui" href="/jamsplans" list={jams} empty="Rien à faire aujourd'hui, ou tout est coché." fail="Tâches JamsPlans momentanément indisponibles." />
        {owner && <Source name="FONTH" sub="Projets" href={fonthUrl} list={fonth} empty="Aucune tâche ouverte dans tes projets FONTH." fail="Tâches FONTH momentanément indisponibles." />}
      </div>
    </section>
  );
}

function Source({ name, sub, href, list, empty, fail }: { name: string; sub: string; href: string | null; list: Todo[] | null | undefined; empty: string; fail: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list?.slice(0, 6);
  return (
    <section className="fd-block">
      <div className="fd-head">
        <h3>{name}<small>{sub}</small></h3>
        {href && <a className="f-link" href={href} target={href.startsWith("/") ? undefined : "_blank"} rel="noreferrer">Ouvrir</a>}
      </div>
      {list === undefined ? <ul className="fd-tasks">{[0, 1, 2].map((i) => <li key={i} className="sk" />)}</ul>
        : list === null ? <p className="fd-empty">{fail}</p>
        : list.length === 0 ? <p className="fd-empty">{empty}</p>
        : (
          <ul className="fd-tasks">
            {shown!.map((t) => (
              <li key={t.id}>
                <span className={"fd-t-time" + (t.late ? " late" : "")}>{t.when}{t.late && <i>En retard</i>}</span>
                <span className="fd-t-label">{t.label}{t.note && <small>{t.note}</small>}</span>
                {t.prio && <span className="fd-t-prio">Priorité</span>}
              </li>
            ))}
          </ul>
        )}
      {list && list.length > 6 && <button type="button" className="bd-more f-link" onClick={() => setAll(!all)}>{all ? "Réduire" : `Voir les ${list.length} tâches`}</button>}
    </section>
  );
}

// Logo du service d'après l'adresse de la boîte.
const mailLogo = (url: string) => (/outlook|office|live\.com|hotmail/.test(url) ? { src: "/icons/outlook.png", name: "Outlook" } : /google|gmail/.test(url) ? { src: "/icons/gmail.png", name: "Gmail" } : null);

function Mails({ inbox, notify, reload }: { inbox: Box[] | null; notify: Notify; reload: () => void }) {
  const known = (inbox || []).filter((b) => b.unread !== null);
  const de = (n: string) => (inbox || []).filter((b) => mailLogo(b.url)?.name === n && b.address).map((b) => b.address);
  const total = known.reduce((s, b) => s + (b.unread || 0), 0);
  return (
    <section className="bd-mails">
      <div className="fd-head"><h2>Boîtes mail</h2>{known.length > 0 && <span className="fd-sub">{total.toLocaleString("fr-FR")} {total > 1 ? "non lus" : "non lu"}</span>}{inbox && <span className="bd-relier"><Gmail adresses={de("Gmail")} notify={notify} onChange={reload} /><Outlook adresses={de("Outlook")} notify={notify} onChange={reload} /></span>}</div>
      {inbox === null ? <div className="fd-mails">{[0, 1].map((i) => <div key={i} className="fd-mail sk" />)}</div>
        : inbox.length === 0 ? <p className="fd-empty">Aucune boîte reliée pour l'instant.</p>
        : (
          <div className="fd-mails">
            {inbox.map((b) => {
              const logo = mailLogo(b.url);
              return (
                <a key={b.id} className="fd-mail" href={b.url} target="_blank" rel="noreferrer">
                  {logo && <img src={logo.src} alt={logo.name} width={44} height={44} />}
                  <span className="bd-mail-t"><b>{b.label}</b><small>{b.address || logo?.name || "Messagerie"}</small></span>
                  {b.unread === null ? <span className="bd-mail-open">Ouvrir</span> : <span className={"bd-mail-n" + (b.unread ? " has" : "")}>{b.unread.toLocaleString("fr-FR")}<small>{b.unread > 1 ? "non lus" : "non lu"}</small></span>}
                </a>
              );
            })}
          </div>
        )}
    </section>
  );
}
