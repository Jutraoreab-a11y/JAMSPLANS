import { json } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// Or et Brent seulement (aucune donnée de compte).
// Cours différés via l'interface publique de TradingView, la même source que FOMO.DESK.
// Gardés 5 minutes en mémoire pour ne pas solliciter la source à chaque visite.

type Signal = { id: string; label: string; unit: string; price: number | null; change: number | null; sma50: number | null; sma200: number | null; rsi: number | null; bias: "acheteur" | "vendeur" | "neutre" | null; reading: string };

const ASSETS: Array<[string, string, string]> = [["COMEX:GC1!", "Or", "USD/oz"], ["ICEEUR:BRN1!", "Brent", "USD/baril"]];
let cache: { at: number; body: unknown } | null = null;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// Lecture technique transparente : position du cours face à ses moyennes 50 et 200 jours, RSI 14.
function read(price: number | null, s50: number | null, s200: number | null, rsi: number | null): Pick<Signal, "bias" | "reading"> {
  if (price === null || s50 === null || s200 === null) return { bias: null, reading: "Données insuffisantes pour une lecture." };
  const above50 = price > s50, above200 = price > s200;
  const bias = above50 && above200 ? "acheteur" : !above50 && !above200 ? "vendeur" : "neutre";
  const pos = above50 && above200 ? "au-dessus de ses moyennes 50 et 200 jours" : !above50 && !above200 ? "sous ses moyennes 50 et 200 jours" : above50 ? "au-dessus de sa moyenne 50 jours mais sous la 200 jours" : "sous sa moyenne 50 jours mais au-dessus de la 200 jours";
  const r = rsi === null ? "" : rsi >= 70 ? `, RSI ${Math.round(rsi)} en zone de surachat` : rsi <= 30 ? `, RSI ${Math.round(rsi)} en zone de survente` : `, RSI ${Math.round(rsi)} neutre`;
  return { bias, reading: `Cours ${pos}${r}.` };
}

async function build() {
  const r = await fetch("https://scanner.tradingview.com/futures/scan", {
    method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 FAMAL" },
    body: JSON.stringify({ symbols: { tickers: ASSETS.map((x) => x[0]) }, columns: ["close", "change", "SMA50", "SMA200", "RSI"] }),
    signal: AbortSignal.timeout(8000), cache: "no-store",
  });
  if (!r.ok) throw new Error("cours " + r.status);
  const rows = new Map((((await r.json()) as { data?: Array<{ s: string; d: unknown[] }> }).data || []).map((x) => [x.s, x.d]));
  const signals: Signal[] = ASSETS.map(([t, label, unit]) => {
    const [price, change, sma50, sma200, rsi] = [0, 1, 2, 3, 4].map((i) => num((rows.get(t) || [])[i]));
    return { id: t, label, unit, price, change, sma50, sma200, rsi, ...read(price, sma50, sma200, rsi) };
  });
  return { at: new Date().toISOString(), signals };
}

export async function GET() {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return json(cache.body);
  try {
    const body = await build();
    cache = { at: Date.now(), body };
    return json(body);
  } catch {
    return json(cache?.body ?? { error: "Cours momentanément indisponibles" }, cache ? 200 : 503);
  }
}
