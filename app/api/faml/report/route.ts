import { admin, json, viewer } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// GET /api/faml/report?date=AAAA-MM-JJ (sans date : le dernier paru) + la liste des numéros.
export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  if (!v.owner) return json({ error: "Réservé au propriétaire" }, 403);
  const db = admin();
  if (!db) return json({ report: null, dates: [] });
  const date = new URL(req.url).searchParams.get("date");
  const kind = new URL(req.url).searchParams.get("kind") || "commodities";
  let q = db.from("faml_reports").select("report_date,data,created_at").eq("kind", kind);
  q = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? q.eq("report_date", date) : q.order("report_date", { ascending: false }).limit(1);
  const [{ data, error }, list] = await Promise.all([
    q.maybeSingle(),
    db.from("faml_reports").select("report_date").eq("kind", kind).order("report_date", { ascending: false }).limit(30),
  ]);
  if (error) return json({ report: null, dates: [], error: error.message });
  return json({ report: data ? { date: data.report_date, ...(data.data as object) } : null, dates: (list.data || []).map((r) => r.report_date) });
}
