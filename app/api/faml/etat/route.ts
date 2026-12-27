import { admin, json, viewer } from "../../../../lib/faml-server";
import { etatSite } from "../../../../lib/faml-net";
export const dynamic = "force-dynamic";

// État des sites de la slide Business : en ligne ou en panne, relu au plus toutes les 4 minutes.
export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  if (!v.owner) return json({ error: "Réservé au propriétaire" }, 403);
  const { data } = (await admin()?.from("faml_apps").select("id,url").eq("user_id", v.id).eq("slide", "business").like("url", "http%").limit(60)) || { data: null };
  if (!data) return json({ etats: null }, 503);
  return json({ etats: Object.fromEntries(await Promise.all(data.map(async (a) => [a.id, await etatSite(a.url)]))) });
}
