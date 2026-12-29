import { admin, json, viewer } from "../../../../lib/faml-server";
import { envoyer } from "../../../../lib/faml-mail";
export const dynamic = "force-dynamic";

// Bouton « Tester le rappel » de JamsPlans : un mail d'essai, seulement à l'adresse du compte connecté.
const dernier = new Map<string, number>();
export async function POST(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Reconnecte-toi puis réessaie." }, 401);
  if (Date.now() - (dernier.get(v.id) || 0) < 60_000) return json({ error: "Un essai vient de partir. Attends une minute." }, 429);
  const to = (await admin()?.auth.admin.getUserById(v.id))?.data.user?.email;
  if (!to) return json({ error: "Adresse mail du compte introuvable." }, 503);
  dernier.set(v.id, Date.now());
  const ok = await envoyer(to, "JamsPlans : essai du rappel du soir", "Ton rappel du soir fonctionne", [{ titre: "Tu recevras un mail comme celui-ci les soirs où il reste des tâches à cocher." }], { texte: "Ouvrir ma check-liste", chemin: "/jamsplans" });
  if (!ok) dernier.delete(v.id);
  return ok ? json({ ok: true }) : json({ error: "Le mail n'est pas parti, réessaie plus tard." }, 502);
}
