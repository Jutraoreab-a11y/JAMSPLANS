import { admin, json, sha256 } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// GET /api/faml/cours — les 11 cours du rapport matinal, pour la routine du matin uniquement.
// Même en-tête x-faml-key que /api/faml/ingest. Le Board n'utilise pas cette route : il n'affiche que l'or et le Brent.
// Même source que le Board (TradingView, cours différés), sur l'échéance la plus active.

const ASSETS: Array<[string, string, string, string, string]> = [
  ["ICEEUR:BRN1!", "brent", "Brent", "Énergie", "$/baril"],
  ["NYMEX:CL1!", "wti", "WTI", "Énergie", "$/baril"],
  ["NYMEX:NG1!", "gaz", "Gaz naturel (Henry Hub)", "Énergie", "$/MMBtu"],
  ["COMEX:GC1!", "or", "Or", "Métaux", "$/once"],
  ["COMEX:SI1!", "argent", "Argent", "Métaux", "$/once"],
  ["COMEX:HG1!", "cuivre", "Cuivre", "Métaux", "$/livre"],
  ["CBOT:ZW1!", "ble", "Blé (Chicago)", "Agricoles", "¢/boisseau"],
  ["CBOT:ZC1!", "mais", "Maïs", "Agricoles", "¢/boisseau"],
  ["CBOT:ZS1!", "soja", "Soja", "Agricoles", "¢/boisseau"],
  ["ICEUS:KC1!", "cafe", "Café arabica", "Agricoles", "¢/livre"],
  ["ICEUS:SB1!", "sucre", "Sucre", "Agricoles", "¢/livre"],
];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function GET(req: Request) {
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const key = req.headers.get("x-faml-key") || "";
  if (key.length < 24) return json({ error: "Clé manquante" }, 401);
  const { data: k } = await db.from("faml_keys").select("hash").eq("hash", sha256(key)).maybeSingle();
  if (!k) return json({ error: "Clé refusée" }, 401);

  try {
    const r = await fetch("https://scanner.tradingview.com/futures/scan", {
      method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 FAMAL" },
      body: JSON.stringify({ symbols: { tickers: ASSETS.map((x) => x[0]) }, columns: ["close", "change", "time"] }),
      signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    if (!r.ok) throw new Error("cours " + r.status);
    const rows = new Map((((await r.json()) as { data?: Array<{ s: string; d: unknown[] }> }).data || []).map((x) => [x.s, x.d]));
    const items = ASSETS.map(([t, id, name, group, unit]) => {
      const d = rows.get(t) || [];
      const price = num(d[0]), change = num(d[1]), time = num(d[2]);
      return {
        id, name, group, unit, price,
        change_pct: change === null ? null : Math.round(change * 100) / 100,
        // La séance ouvre la veille au soir : + 6 h donne le jour de la séance.
        seance: time === null ? null : new Date((time + 6 * 3600) * 1000).toISOString().slice(0, 10),
      };
    });
    return json({ at: new Date().toISOString(), source: { title: "TradingView, cours différés (échéance la plus active)", url: "https://www.tradingview.com/markets/futures/quotes-all/" }, items });
  } catch {
    return json({ error: "Cours momentanément indisponibles" }, 503);
  }
}
