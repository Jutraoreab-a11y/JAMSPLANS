import { admin, json } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// Page d'entrée : données publiques seulement (aucune donnée de compte).
// Cours différés via l'interface publique de TradingView (même source que FOMO.DESK),
// actualités des dernières 24 h par flux RSS publics, extrait du dernier Journal.
// Tout est gardé 5 minutes en mémoire pour ne pas solliciter les sources à chaque visite.

type Quote = { id: string; label: string; price: number | null; change: number | null; unit?: string; group?: "index" | "commo" };
type Signal = { id: string; label: string; unit: string; price: number | null; change: number | null; sma50: number | null; sma200: number | null; rsi: number | null; bias: "acheteur" | "vendeur" | "neutre" | null; reading: string };
type News = { title: string; url: string; source: string; at: string };

const INDICES: Array<[string, string, string?]> = [
  ["EURONEXT:PX1", "CAC 40"], ["SP:SPX", "S&P 500"], ["NASDAQ:NDX", "Nasdaq 100"], ["XETR:DAX", "DAX 40"],
  ["FX:EURUSD", "EUR / USD"], ["TVC:DXY", "Dollar index"], ["TVC:US10Y", "Taux US 10 ans", "%"], ["BITSTAMP:BTCUSD", "Bitcoin", "USD"],
];
const COMMOS: Array<[string, string, string]> = [
  ["COMEX:GC1!", "Or", "USD/oz"], ["ICEEUR:BRN1!", "Brent", "USD/baril"], ["NYMEX:CL1!", "WTI", "USD/baril"],
  ["NYMEX:NG1!", "Gaz naturel", "USD/MMBtu"], ["COMEX:SI1!", "Argent", "USD/oz"], ["COMEX:HG1!", "Cuivre", "USD/lb"],
];
const FEEDS: Array<[string, string]> = [
  ["https://www.bfmtv.com/rss/economie/", "BFM Business"],
  ["https://www.france24.com/fr/eco-tech/rss", "France 24"],
  ["https://www.latribune.fr/feed.xml", "La Tribune"],
];

let cache: { at: number; body: unknown } | null = null;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

async function scan(market: "global" | "futures", tickers: string[], columns: string[]) {
  const r = await fetch(`https://scanner.tradingview.com/${market}/scan`, {
    method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 FAMAL" },
    body: JSON.stringify({ symbols: { tickers }, columns }), signal: AbortSignal.timeout(8000), cache: "no-store",
  });
  if (!r.ok) throw new Error("cours " + r.status);
  const j = (await r.json()) as { data?: Array<{ s: string; d: unknown[] }> };
  return new Map((j.data || []).map((x) => [x.s, x.d]));
}

// Lecture technique transparente : position du cours face à ses moyennes 50 et 200 jours, RSI 14.
function read(price: number | null, s50: number | null, s200: number | null, rsi: number | null): Pick<Signal, "bias" | "reading"> {
  if (price === null || s50 === null || s200 === null) return { bias: null, reading: "Données insuffisantes pour une lecture." };
  const above50 = price > s50, above200 = price > s200;
  const bias = above50 && above200 ? "acheteur" : !above50 && !above200 ? "vendeur" : "neutre";
  const pos = above50 && above200 ? "au-dessus de ses moyennes 50 et 200 jours" : !above50 && !above200 ? "sous ses moyennes 50 et 200 jours" : above50 ? "au-dessus de sa moyenne 50 jours mais sous la 200 jours" : "sous sa moyenne 50 jours mais au-dessus de la 200 jours";
  const r = rsi === null ? "" : rsi >= 70 ? `, RSI ${Math.round(rsi)} en zone de surachat` : rsi <= 30 ? `, RSI ${Math.round(rsi)} en zone de survente` : `, RSI ${Math.round(rsi)} neutre`;
  return { bias, reading: `Cours ${pos}${r}.` };
}

const decode = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<[^>]+>/g, "")
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
  .replace(/[\u00a0\u2009\u202f]/g, " ").replace(/\s+/g, " ").trim();

async function feed(url: string, source: string): Promise<News[]> {
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 FAMAL" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  if (!r.ok) return [];
  const xml = await r.text();
  return (xml.match(/<item[\s\S]*?<\/item>/g) || []).map((it) => {
    const g = (t: string) => decode((it.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || "");
    const t = Date.parse(g("pubDate") || g("dc:date"));
    const at = Number.isFinite(t) ? new Date(t).toISOString() : "";
    return { title: g("title"), url: g("link"), source, at };
  }).filter((n) => n.title && /^https?:\/\//.test(n.url) && n.at);
}

async function build() {
  const [ix, co, news, site, rep] = await Promise.all([
    scan("global", INDICES.map((x) => x[0]), ["close", "change"]).catch(() => new Map()),
    scan("futures", COMMOS.map((x) => x[0]), ["close", "change", "SMA50", "SMA200", "RSI"]).catch(() => new Map()),
    Promise.all(FEEDS.map(([u, s]) => feed(u, s).catch(() => []))),
    admin()?.from("faml_site").select("value").eq("key", "identity").maybeSingle() ?? null,
    admin()?.from("faml_reports").select("report_date,data").eq("kind", "commodities").order("report_date", { ascending: false }).limit(1).maybeSingle() ?? null,
  ]);

  const markets: Quote[] = [
    ...INDICES.map(([t, label, unit]) => { const d = ix.get(t) || []; return { id: t, label, price: num(d[0]), change: num(d[1]), unit, group: "index" as const }; }),
    ...COMMOS.map(([t, label, unit]) => { const d = co.get(t) || []; return { id: t, label, price: num(d[0]), change: num(d[1]), unit, group: "commo" as const }; }),
  ];
  const signals: Signal[] = COMMOS.slice(0, 2).map(([t, label, unit]) => {
    const d = co.get(t) || [];
    const [price, change, sma50, sma200, rsi] = [num(d[0]), num(d[1]), num(d[2]), num(d[3]), num(d[4])];
    return { id: t, label, unit, price, change, sma50, sma200, rsi, ...read(price, sma50, sma200, rsi) };
  });

  const since = Date.now() - 24 * 3600 * 1000;
  const seen = new Set<string>();
  const latest = news.flat().filter((n) => Date.parse(n.at) >= since).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .filter((n) => { const k = n.title.toLowerCase().slice(0, 60); if (seen.has(k)) return false; seen.add(k); return true; });
  // Au plus 3 titres par source, pour mêler les rédactions.
  const perSource = new Map<string, number>();
  const mixed = latest.filter((n) => { const c = perSource.get(n.source) || 0; if (c >= 3) return false; perSource.set(n.source, c + 1); return true; }).slice(0, 8);

  const r = (rep as { data?: { report_date: string; data: Record<string, unknown> } | null } | null)?.data;
  const journal = r ? { date: r.report_date, headline: (r.data.headline as string) || null, dek: (r.data.dek as string) || null, overall: (r.data.overall as string) || null } : null;
  const identity = ((site as { data?: { value: unknown } | null } | null)?.data?.value as Record<string, unknown>) || null;

  return {
    at: new Date().toISOString(),
    identity,
    markets,
    signals,
    news: mixed,
    journal,
    sources: { markets: "TradingView (cours différés d'environ 10 min), source utilisée par FOMO.DESK", news: FEEDS.map((f) => f[1]) },
  };
}

export async function GET() {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return json(cache.body);
  try {
    const body = await build();
    cache = { at: Date.now(), body };
    return json(body);
  } catch {
    return json(cache?.body ?? { error: "Données momentanément indisponibles" }, cache ? 200 : 503);
  }
}
