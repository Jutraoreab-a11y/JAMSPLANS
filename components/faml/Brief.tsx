"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// Slide « Le matin » du tableau de bord : météo, marchés, lecture FOMO.DESK de l'or et du Brent,
// Journal, actualités des 24 dernières heures et moodboard (propriétaire).

type Quote = { id: string; label: string; price: number | null; change: number | null; unit?: string; group?: "index" | "commo" };
type Signal = { id: string; label: string; unit: string; price: number | null; change: number | null; sma50: number | null; sma200: number | null; rsi: number | null; bias: "acheteur" | "vendeur" | "neutre" | null; reading: string };
type News = { title: string; url: string; source: string; at: string };
type Pub = {
  at: string;
  identity: { group?: string; name?: string; role?: string; city?: string; lat?: number; lon?: number } | null;
  markets: Quote[]; signals: Signal[]; news: News[];
  journal: { date: string; headline: string | null; dek: string | null; overall: string | null } | null;
  sources: { markets: string; news: string[] };
};
type Weather = { city: string; temp: number; code: number; max: number; min: number };

const MOOD = [
  { src: "/moodboard/01-identite.png", cap: "Identité · FAMAL et Faucon Bleu Holding" },
  { src: "/moodboard/02-palette.png", cap: "Palette · nuit, verre et glacier" },
  { src: "/moodboard/03-typographie.png", cap: "Typographie · serif éditoriale, sans précise, chiffres mono" },
  { src: "/moodboard/04-matiere.png", cap: "Matière · verre fumé et lumière froide" },
  { src: "/moodboard/05-principes.png", cap: "Principes · ce qui ne se négocie pas" },
];

const fmt = (v: number | null, d = 2) => (v === null ? "—" : v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v: number | null) => (v === null ? "" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %");
const cls = (v: number | null) => (v === null || Math.abs(v) < 0.005 ? "flat" : v > 0 ? "up" : "down");
const digits = (q: Quote) => (q.price !== null && q.price < 10 ? (q.id.includes("EURUSD") ? 4 : 3) : 2);
const ago = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `il y a ${m} min` : `il y a ${Math.round(m / 60)} h`; };
const WMO: Record<number, string> = { 0: "Ciel clair", 1: "Peu nuageux", 2: "Éclaircies", 3: "Couvert", 45: "Brouillard", 48: "Brouillard givrant", 51: "Bruine", 53: "Bruine", 55: "Bruine", 61: "Pluie faible", 63: "Pluie", 65: "Forte pluie", 66: "Pluie verglaçante", 67: "Pluie verglaçante", 71: "Neige faible", 73: "Neige", 75: "Forte neige", 77: "Grésil", 80: "Averses", 81: "Averses", 82: "Fortes averses", 85: "Averses de neige", 86: "Averses de neige", 95: "Orage", 96: "Orage et grêle", 99: "Orage et grêle" };

export default function MorningBrief({ owner }: { owner: boolean }) {
  const [pub, setPub] = useState<Pub | null | undefined>(undefined);
  const [wx, setWx] = useState<Weather | null>(null);

  useEffect(() => {
    fetch("/api/faml/public").then((r) => (r.ok ? r.json() : null)).then((d) => setPub(d && !d.error ? d : null)).catch(() => setPub(null));
  }, []);

  const loadWeather = useCallback(async (city: string, lat: number, lon: number) => {
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
      const j = await r.json();
      setWx({ city, temp: j.current.temperature_2m, code: j.current.weather_code, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0] });
    } catch { setWx(null); }
  }, []);
  useEffect(() => {
    if (pub === undefined) return;
    let saved: { city: string; lat: number; lon: number } | null = null;
    try { saved = JSON.parse(localStorage.getItem("famal_city") || "null"); } catch { /* rien */ }
    const id = owner ? pub?.identity : null;
    const c = saved || (id?.lat && id?.lon ? { city: id.city || "Paris", lat: id.lat, lon: id.lon } : { city: "Paris", lat: 48.8566, lon: 2.3522 });
    loadWeather(c.city, c.lat, c.lon);
  }, [pub, owner, loadWeather]);

  async function changeCity() {
    const q = window.prompt("Ville pour la météo", wx?.city || "");
    if (!q || !q.trim()) return;
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim())}&count=1&language=fr`);
      const j = await r.json();
      const g = j.results?.[0];
      if (!g) return window.alert("Ville introuvable.");
      const c = { city: g.name, lat: g.latitude, lon: g.longitude };
      localStorage.setItem("famal_city", JSON.stringify(c));
      loadWeather(c.city, c.lat, c.lon);
    } catch { /* réseau */ }
  }

  const markets = pub?.markets?.filter((q) => q.price !== null) || [];

  return (
    <div className="fb">
      <div className="fd-hello fb-hello">
        <h1>Le matin</h1>
        <p>Marchés, météo et actualités en un coup d'œil.</p>
        {wx && (
          <button type="button" className="fb-weather glass" onClick={changeCity} title="Changer de ville">
            <span className="fb-temp">{Math.round(wx.temp)}°</span>
            <span><b>{wx.city}</b>{WMO[wx.code] || "Météo"} · {Math.round(wx.min)}° / {Math.round(wx.max)}°</span>
          </button>
        )}
      </div>

        <section className="fl-section">
          <div>
            <div className="fl-sh">
              <div><span className="fl-kick">Ce matin</span><h2>Comment vont les marchés</h2></div>
              <p>{pub?.at ? `Relevé ${ago(pub.at)}. ` : ""}Cours différés d'environ 10 minutes.</p>
            </div>
            {pub === undefined ? (
              <div className="fl-tape">{Array.from({ length: 8 }, (_, i) => <div key={i} className="fl-q sk" />)}</div>
            ) : markets.length === 0 ? (
              <p className="fl-note">Les cours sont momentanément indisponibles. Ils reviennent au prochain relevé.</p>
            ) : (
              <>
                {([["index", "Indices, devises et taux"], ["commo", "Matières premières"]] as const).map(([g, title]) => {
                  const list = markets.filter((q) => (q.group || "index") === g);
                  if (!list.length) return null;
                  return (
                    <div key={g} className="fl-group-q">
                      <h3 className="fl-sub">{title}</h3>
                      <div className={"fl-tape" + (g === "commo" ? " six" : "")}>
                        {list.map((q) => (
                          <div key={q.id} className="fl-q glass">
                            <span>{q.label}</span>
                            <b>{fmt(q.price, digits(q))}{q.unit === "%" ? " %" : ""}</b>
                            <em className={cls(q.change)}>{pct(q.change) || "0,00 %"}</em>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </section>

        {pub?.signals && pub.signals.some((s) => s.price !== null) && (
          <section className="fl-section">
            <div>
              <div className="fl-sh">
                <div><span className="fl-kick">Selon FOMO.DESK</span><h2>Or et Brent : le biais du moment</h2></div>
                <p>Règle affichée : cours face à ses moyennes 50 et 200 jours, RSI 14. Lecture technique, pas un ordre.</p>
              </div>
              <div className="fl-sigs">
                {pub.signals.map((s) => (
                  <article key={s.id} className="fl-sig glass">
                    <header>
                      <h3>{s.label}</h3>
                      <span className={"f-pill " + (s.bias || "")}>{s.bias ? "Biais " + s.bias : "Sans lecture"}</span>
                    </header>
                    <p className="fl-sig-p">{fmt(s.price)}<small>{s.unit}</small><em className={cls(s.change)}>{pct(s.change)}</em></p>
                    <dl>
                      <div><dt>Moyenne 50 j</dt><dd>{fmt(s.sma50)}</dd></div>
                      <div><dt>Moyenne 200 j</dt><dd>{fmt(s.sma200)}</dd></div>
                      <div><dt>RSI 14</dt><dd>{s.rsi === null ? "—" : Math.round(s.rsi)}</dd></div>
                    </dl>
                    <p>{s.reading}</p>
                  </article>
                ))}
              </div>
              <p className="fl-note">Biais acheteur : cours au-dessus des deux moyennes. Biais vendeur : en dessous des deux. Neutre : entre les deux. Information générale sur les données de FOMO.DESK, pas un conseil en investissement personnalisé.</p>
            </div>
          </section>
        )}

        <section className="fl-section">
          <div className="fl-split">
            <div>
              <div className="fl-sh"><div><span className="fl-kick">Le Journal FAMAL</span><h2>Rapport commodities</h2></div></div>
              {owner ? (
                <a className="fl-journal glass" href={pub?.journal ? "/journal?date=" + pub.journal.date : "/journal"}>
                  <span className="fl-kick" suppressHydrationWarning>{pub?.journal ? new Date(pub.journal.date + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : "Édition du matin"}</span>
                  <h3>{pub?.journal?.headline || "Le prochain numéro paraît chaque matin à 7 h 55"}</h3>
                  <p>{pub?.journal?.dek || "Pétrole, gaz, métaux et produits agricoles : prix, sens, moteurs, scénarios et sources, mis en page comme un quotidien."}</p>
                  <span className="f-link">Lire l'édition</span>
                </a>
              ) : (
                <div className="fl-journal glass">
                  <span className="fl-kick">Édition du matin</span>
                  <h3>Le journal des matières premières</h3>
                  <p>Réservé au propriétaire de cet espace.</p>
                </div>
              )}
            </div>
            <div>
              <div className="fl-sh"><div><span className="fl-kick">Dernières 24 heures</span><h2>À savoir</h2></div></div>
              <div className="fl-news glass">
                {pub === undefined ? (
                  <ul>{[0, 1, 2, 3].map((i) => <li key={i}><div className="sk" style={{ height: 52, margin: "12px 0" }} /></li>)}</ul>
                ) : !pub?.news?.length ? (
                  <p className="fl-note" style={{ margin: "16px 0" }}>Aucune actualité récupérée pour l'instant.</p>
                ) : (
                  <ul>
                    {pub.news.map((n) => (
                      <li key={n.url}><a href={n.url} target="_blank" rel="noreferrer"><strong>{n.title}</strong><span>{n.source} · {ago(n.at)}</span></a></li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </section>

        {owner && (
        <section className="fl-section">
          <div>
            <div className="fl-sh">
              <div><span className="fl-kick">Direction artistique</span><h2>Moodboard</h2></div>
              <p>Cinq planches en 1920 × 1080 : à télécharger ou à afficher en grand.</p>
            </div>
            <Moodboard />
          </div>
        </section>
        )}
    </div>
  );
}

function Moodboard() {
  const [i, setI] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const n = MOOD.length;
  const go = (k: number) => setI(((k % n) + n) % n);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!stage.current || document.fullscreenElement !== stage.current) return;
      if (e.key === "ArrowRight") setI((x) => (x + 1) % n);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + n) % n);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [n]);

  const full = () => { const el = stage.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.(); };

  return (
    <div className="fl-mood glass">
      <div className="fl-stage" ref={stage} onDoubleClick={full}>
        {MOOD.map((m, k) => <img key={m.src} src={m.src} alt={m.cap} className={k === i ? "on" : ""} loading={k === 0 ? "eager" : "lazy"} />)}
      </div>
      <div className="fl-ctrl">
        <div className="fl-ctrl-l">
          <button type="button" className="f-icon-btn" aria-label="Planche précédente" onClick={() => go(i - 1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          <span className="fl-count">{i + 1} / {n}</span>
          <button type="button" className="f-icon-btn" aria-label="Planche suivante" onClick={() => go(i + 1)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M9 6l6 6-6 6" /></svg>
          </button>
        </div>
        <span className="fl-cap">{MOOD[i].cap}</span>
        <div className="fl-ctrl-r">
          <a className="f-btn f-ghost f-sm" href={MOOD[i].src} download>Télécharger</a>
          <button type="button" className="f-btn f-ghost f-sm" onClick={full}>Plein écran</button>
        </div>
      </div>
      <ul className="fl-thumbs">
        {MOOD.map((m, k) => (
          <li key={m.src}><button type="button" className={k === i ? "on" : ""} aria-label={m.cap} onClick={() => go(k)}><img src={m.src} alt="" loading="lazy" /></button></li>
        ))}
      </ul>
    </div>
  );
}
