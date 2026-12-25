import { admin, json, viewer } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// Tâches ouvertes de FONTH pour le propriétaire. L'accès (adresse et clé en lecture seule)
// est rangé dans faml_site, jamais dans le code ni dans le navigateur.
export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  if (!v.owner) return json({ error: "Réservé au propriétaire" }, 403);
  const { data } = (await admin()?.from("faml_site").select("value").eq("key", "fonth").maybeSingle()) || { data: null };
  const c = data?.value as { api: string; anon: string; key: string; app: string } | undefined;
  if (!c?.api || !c.key) return json({ tasks: null, app: null });
  try {
    const r = await fetch(c.api + "/rest/v1/rpc/fonth_famal_tasks", {
      method: "POST", headers: { "content-type": "application/json", apikey: c.anon, authorization: "Bearer " + c.anon },
      body: JSON.stringify({ p_key: c.key }), signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    const tasks = r.ok ? await r.json() : null;
    return json({ tasks: Array.isArray(tasks) ? tasks : null, app: c.app });
  } catch {
    return json({ tasks: null, app: c.app });
  }
}
