import { admin, json, viewer } from "../../../../lib/faml-server";
import { releverSiBesoin } from "../../../../lib/faml-outlook";
import { releverGmailSiBesoin } from "../../../../lib/faml-gmail";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  if (!v.owner) return json({ error: "Réservé au propriétaire" }, 403);
  const db = admin();
  if (!db) return json({ inbox: [] });
  await Promise.all([releverSiBesoin(db), releverGmailSiBesoin(db)]);
  const { data, error } = await db.from("faml_inbox").select("id,label,address,url,unread,updated_at").order("pos");
  if (error) return json({ inbox: [], error: error.message });
  // Un relevé de plus de 10 minutes n'est plus le vrai chiffre : il n'est pas montré.
  const limite = Date.now() - 10 * 60_000;
  return json({ inbox: (data || []).map((b) => (Date.parse(b.updated_at) < limite ? { ...b, unread: null } : b)) });
}
