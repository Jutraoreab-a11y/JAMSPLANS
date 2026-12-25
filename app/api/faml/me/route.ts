import { admin, json, viewer } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// Rôle de la personne connectée. L'identité (nom, poste, groupe) n'est renvoyée qu'au propriétaire.
export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  if (!v.owner) return json({ owner: false, identity: null });
  const { data } = (await admin()?.from("faml_site").select("value").eq("key", "identity").maybeSingle()) || { data: null };
  return json({ owner: true, identity: (data as { value?: unknown } | null)?.value || null });
}
