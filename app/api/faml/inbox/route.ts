import { admin, json, viewer } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  if (!v.owner) return json({ error: "Réservé au propriétaire" }, 403);
  const db = admin();
  if (!db) return json({ inbox: [] });
  const { data, error } = await db.from("faml_inbox").select("id,label,address,url,unread,updated_at").order("pos");
  if (error) return json({ inbox: [], error: error.message });
  return json({ inbox: data });
}
