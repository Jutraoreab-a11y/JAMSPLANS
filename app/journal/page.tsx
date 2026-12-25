"use client";

import { useEffect, useState } from "react";
import { api, sb } from "../../lib/faml-client";
import { dir, fmtPct, fmtPrice, longDate, TREND_LABEL, type Commodity, type Report } from "../../lib/faml-report";
import "../faml.css";

// Le Journal FAMAL : le rapport matinal des matières premières mis en page comme un quotidien.
export default function Journal() {
  const [state, setState] = useState<"load" | "out" | "forbidden" | "ok">("load");
  const [report, setReport] = useState<Report | null>(null);
  const [dates, setDates] = useState<string[]>([]);

  async function load(date?: string) {
    const r = await api<{ report: Report | null; dates: string[] }>("/api/faml/report" + (date ? "?date=" + date : ""));
    if (r.status === 401) return setState("out");
    if (r.status === 403) return setState("forbidden");
    setReport(r.data?.report ?? null);
    setDates(r.data?.dates || []);
    setState("ok");
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    sb()?.auth.getSession().then(({ data }) => (data.session ? load(new URLSearchParams(location.search).get("date") || undefined) : setState("out")));
  }, []);

  if (state === "out") { if (typeof window !== "undefined") window.location.replace("/?suite=/journal"); return null; }

  const items = report?.items || [];
  const groups = Array.from(new Set(items.map((c) => c.group || "Marchés")));

  return (
    <div className="fj">
      <div className="f-ambient" aria-hidden />
      <div className="fj-paper">
        <nav className="fj-bar">
          <a href="/" className="f-link">Tableau de bord</a>
          {dates.length > 1 && (
            <label className="fj-pick">
              <span className="f-label">Numéro</span>
              <select className="f-input" value={report?.date || ""} onChange={(e) => load(e.target.value)}>
                {dates.map((d) => <option key={d} value={d}>{longDate(d)}</option>)}
              </select>
            </label>
          )}
        </nav>

        <header className="fj-masthead">
          <div className="fj-rule-top">
            <span suppressHydrationWarning>{report ? longDate(report.date) : ""}</span>
            <span>Édition du matin</span>
            <span>{report?.data_time ? "Données : " + report.data_time : ""}</span>
          </div>
          <h1 className="fj-title">Le Journal FAMAL</h1>
          <p className="fj-tagline">Matières premières · Énergie · Métaux · Agricoles</p>
        </header>

        {state === "load" && <div className="sk" style={{ height: 420, marginTop: 32 }} />}
        {state === "forbidden" && <p className="fj-note">Ce journal est réservé au propriétaire du tableau de bord.</p>}
        {state === "ok" && !report && <p className="fj-note">Aucun numéro pour l'instant. Le premier paraîtra demain matin à 7 h 55.</p>}

        {report && (
          <>
            {items.length > 0 && (
              <div className="fj-ticker" aria-label="Cours">
                {items.map((c) => (
                  <span key={c.name}><b>{c.name}</b> {fmtPrice(c.price)} <em className={dir(c.change_pct)}>{arrow(c.change_pct)} {fmtPct(c.change_pct)}</em></span>
                ))}
              </div>
            )}

            <article className="fj-lead">
              {report.overall && <p className="fj-kicker">Tendance générale · {TREND_LABEL[report.overall]}</p>}
              <h2>{report.headline || "La séance des matières premières"}</h2>
              {report.dek && <p className="fj-dek-lg">{report.dek}</p>}
              {report.lead && report.lead.length > 0 && <div className="fj-cols">{report.lead.map((p, i) => <p key={i}>{p}</p>)}</div>}
            </article>

            {items.length > 0 && (
              <section className="fj-section">
                <h3 className="fj-sh">Les cours</h3>
                <table className="fj-table">
                  <thead><tr><th>Marché</th><th>Dernier</th><th>Unité</th><th>Variation</th><th>Sens</th></tr></thead>
                  <tbody>
                    {items.map((c) => (
                      <tr key={c.name}>
                        <td>{c.name}</td>
                        <td className="num">{fmtPrice(c.price)}</td>
                        <td className="unit">{c.unit || ""}</td>
                        <td className={"num " + dir(c.change_pct)}>{arrow(c.change_pct)} {fmtPct(c.change_pct)}</td>
                        <td><span className={"fj-trend " + (c.trend || "neutre")}>{TREND_LABEL[c.trend || "neutre"]}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {groups.map((g) => (
              <section className="fj-section" key={g}>
                <h3 className="fj-sh">{g}</h3>
                <div className="fj-grid">{items.filter((c) => (c.group || "Marchés") === g).map((c) => <Story key={c.name} c={c} />)}</div>
              </section>
            ))}

            {(report.synthesis || (report.agenda && report.agenda.length > 0)) && (
              <section className="fj-section fj-bottom">
                {report.synthesis && (
                  <div className="fj-edito">
                    <h3 className="fj-sh">L'analyse</h3>
                    {report.synthesis.trend && <p className="fj-edito-p">{report.synthesis.trend}</p>}
                    {report.synthesis.risks && report.synthesis.risks.length > 0 && (
                      <>
                        <h4>Risques principaux</h4>
                        <ul>{report.synthesis.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
                      </>
                    )}
                    {report.synthesis.scenarios && report.synthesis.scenarios.length > 0 && (
                      <table className="fj-table fj-scen">
                        <thead><tr><th>Scénario</th><th>Déclencheur</th><th>Niveaux</th></tr></thead>
                        <tbody>{report.synthesis.scenarios.map((s, i) => <tr key={i}><td>{s.name}</td><td>{s.trigger || ""}</td><td>{s.levels || ""}</td></tr>)}</tbody>
                      </table>
                    )}
                  </div>
                )}
                {report.agenda && report.agenda.length > 0 && (
                  <aside className="fj-agenda">
                    <h3 className="fj-sh">À l'agenda</h3>
                    <ul>{report.agenda.map((a, i) => <li key={i}><span>{a.time || ""}</span>{a.event}</li>)}</ul>
                  </aside>
                )}
              </section>
            )}

            {report.sources && report.sources.length > 0 && (
              <footer className="fj-sources">
                <h3 className="fj-sh">Sources</h3>
                <ol>{report.sources.map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noreferrer">{s.title || hostname(s.url)}</a></li>)}</ol>
              </footer>
            )}
            <p className="fj-disclaimer">Rédigé par Claude à partir de sources publiques citées ci-dessus. Information générale, pas un conseil en investissement personnalisé.</p>
          </>
        )}
      </div>
    </div>
  );
}

function Story({ c }: { c: Commodity }) {
  return (
    <article className="fj-story">
      <header>
        <h4>{c.name}</h4>
        <span className={"fj-trend " + (c.trend || "neutre")}>{TREND_LABEL[c.trend || "neutre"]}</span>
      </header>
      <p className="fj-price"><b>{fmtPrice(c.price)}</b> <span>{c.unit || ""}</span> <em className={dir(c.change_pct)}>{arrow(c.change_pct)} {fmtPct(c.change_pct)}</em></p>
      {c.summary && <p>{c.summary}</p>}
      {c.drivers && c.drivers.length > 0 && <><h5>Moteurs</h5><ul>{c.drivers.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
      {c.sentiment && <><h5>Sentiment</h5><p>{c.sentiment}</p></>}
      {c.watch && c.watch.length > 0 && <><h5>À surveiller</h5><ul>{c.watch.map((d, i) => <li key={i}>{d}</li>)}</ul></>}
    </article>
  );
}

const arrow = (n?: number | null) => (n == null || !Number.isFinite(n) || n === 0 ? "■" : n > 0 ? "▲" : "▼");
const hostname = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
