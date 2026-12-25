import { admin, json, sha256 } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// POST /api/faml/ingest — utilisé par la routine Claude du matin.
// En-tête x-faml-key : clé dont l'empreinte SHA-256 est dans faml_keys.
// Corps : { report?: { kind?, date, ...contenu }, inbox?: [{ id, unread, label?, address?, url? }] }
export async function POST(req: Request) {
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const key = req.headers.get("x-faml-key") || "";
  if (key.length < 24) return json({ error: "Clé manquante" }, 401);
  const { data: k } = await db.from("faml_keys").select("hash").eq("hash", sha256(key)).maybeSingle();
  if (!k) return json({ error: "Clé refusée" }, 401);

  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return json({ error: "JSON invalide" }, 400);
  const done: string[] = [];

  if (b.report && typeof b.report === "object") {
    const { kind = "commodities", date, ...data } = b.report;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) return json({ error: "report.date attendu au format AAAA-MM-JJ" }, 400);
    const { error } = await db.from("faml_reports").upsert({ kind, report_date: date, data, created_at: new Date().toISOString() }, { onConflict: "kind,report_date" });
    if (error) return json({ error: error.message }, 500);
    done.push("report " + date);
  }

  if (Array.isArray(b.inbox)) {
    for (const m of b.inbox.slice(0, 20)) {
      if (!m || typeof m.id !== "string") continue;
      const unread = Number.isFinite(m.unread) ? Math.max(0, Math.round(m.unread)) : null;
      const { data: row } = await db.from("faml_inbox").select("id").eq("id", m.id).maybeSingle();
      const res = row
        ? await db.from("faml_inbox").update({ unread, updated_at: new Date().toISOString() }).eq("id", m.id)
        : m.label && m.url
        ? await db.from("faml_inbox").insert({ id: m.id, label: String(m.label), address: String(m.address || ""), url: String(m.url), unread })
        : null;
      if (res && !res.error) done.push("inbox " + m.id);
    }
  }
  return json({ ok: true, done });
}
