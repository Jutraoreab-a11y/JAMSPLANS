import { admin, json, viewer } from "../../../../lib/faml-server";
import { COLS, ouvertes, rafraichir } from "../../../../lib/faml-releve";
import type { Notif } from "../../../../lib/faml-notifs";
export const dynamic = "force-dynamic";

// ?rapide=1 : ce qui est déjà en base. Sinon chaque SaaS est relu, en lecture seule, et les sites sont testés.
export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  if (!v.owner) return json({ notifs: [], absents: [] });
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const { data, error } = await db.from("faml_notifs").select(COLS).eq("user_id", v.id);
  if (error) return json({ error: "Notifications indisponibles" }, 503);
  const lignes = (data || []) as Notif[];
  if (new URL(req.url).searchParams.get("rapide")) return json({ notifs: ouvertes(lignes) });

  const r = await rafraichir(db, v.id);
  return r ? json(r) : json({ error: "Notifications indisponibles" }, 503);
}

// Ignorer ou traiter : la notification disparaît et ne revient que s'il se passe quelque chose de nouveau.
export async function POST(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!v.owner || !db) return json({ error: "Réservé au propriétaire" }, 403);
  const b = await req.json().catch(() => ({}));
  if (!["ignore", "traite", "open"].includes(b.state) || typeof b.kind !== "string") return json({ error: "Requête invalide" }, 400);
  const now = new Date().toISOString();
  const { data: l } = await db.from("faml_notifs").select("resolved").eq("user_id", v.id).eq("kind", b.kind).maybeSingle();
  // Annuler (open) rend sa date de départ à la notification.
  const depuis = b.state === "open" ? (typeof b.since === "string" && !isNaN(Date.parse(b.since)) ? { since: b.since } : {}) : { since: now };
  const { error } = await db.from("faml_notifs").update({ state: b.state, updated_at: now, ...depuis, ...(b.state !== "open" && l?.resolved ? { n: 0 } : {}) }).eq("user_id", v.id).eq("kind", b.kind);
  if (error) return json({ error: "Enregistrement impossible, réessaie." }, 500);
  return json({ ok: true });
}
