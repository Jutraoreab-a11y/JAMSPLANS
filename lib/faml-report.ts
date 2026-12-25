// Forme du rapport matinal envoyé par la routine Claude (POST /api/faml/ingest).
export type Trend = "haussier" | "baissier" | "neutre";
export type Commodity = {
  name: string;            // « Brent »
  group?: string;          // « Énergie » | « Métaux » | « Agricoles »
  price?: number | null;   // dernier niveau lu sur la source
  unit?: string;           // « $/baril »
  change_pct?: number | null; // variation sur la séance de référence, en %
  trend?: Trend;
  summary?: string;        // mouvement récent, 1 à 3 phrases
  drivers?: string[];      // facteurs moteurs
  sentiment?: string;      // positionnement, ton des analystes
  watch?: string[];        // à surveiller aujourd'hui
};
export type Report = {
  date: string;            // AAAA-MM-JJ
  data_time?: string;      // heure de référence des données, ex. « 07:40 Paris »
  headline?: string;
  dek?: string;            // chapô
  lead?: string[];         // paragraphes de l'article principal
  overall?: Trend;
  items?: Commodity[];
  agenda?: { time?: string; event: string }[];
  synthesis?: { trend?: string; risks?: string[]; scenarios?: { name: string; trigger?: string; levels?: string }[] };
  sources?: { title?: string; url: string }[];
};

export const TREND_LABEL: Record<Trend, string> = { haussier: "Haussier", baissier: "Baissier", neutre: "Neutre" };

export function fmtPrice(n?: number | null) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return n.toLocaleString("fr-FR", { minimumFractionDigits: n < 10 ? 3 : 2, maximumFractionDigits: n < 10 ? 3 : 2 });
}
export function fmtPct(n?: number | null) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " %";
}
export const dir = (n?: number | null) => (n == null || !Number.isFinite(n) || n === 0 ? "flat" : n > 0 ? "up" : "down");
export function longDate(iso: string) {
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
