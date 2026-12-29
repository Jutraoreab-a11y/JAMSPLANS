import { admin, json, viewer } from "../../../../lib/faml-server";
import { charger, chiffrer, jeton, oublier, relever, type Acces } from "../../../../lib/faml-outlook";
export const dynamic = "force-dynamic";

// Liaison Microsoft 365, réservée au propriétaire. Le secret entre, il ne ressort jamais.
const GUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const MAIL = /^[^\s@/\\?#]+@[^\s@/\\?#]+\.[a-z]{2,}$/;
const t = (x: unknown) => String(x ?? "").trim();

async function garde(req: Request) {
  const v = await viewer(req);
  if (!v) return { non: json({ error: "Session manquante" }, 401) };
  if (!v.owner) return { non: json({ error: "Réservé au propriétaire" }, 403) };
  const db = admin();
  return db ? { db } : { non: json({ error: "Base indisponible" }, 503) };
}
const vue = (a: Acces | null, etat: object, existe: boolean) => ({ relie: !!a, illisible: existe && !a, tenant: a?.tenant || "", client: a?.client || "", boites: a?.boites || [], etat });

export async function GET(req: Request) {
  const { db, non } = await garde(req);
  if (!db) return non;
  try { const { acces, etat, existe } = await charger(db); return json(vue(acces, etat, existe)); }
  catch { return json({ error: "Liaison indisponible" }, 503); }
}

export async function PUT(req: Request) {
  const { db, non } = await garde(req);
  if (!db) return non;
  const b = await req.json().catch(() => ({}));
  try {
    const { acces: avant } = await charger(db);
    const tenant = t(b.tenant), client = t(b.client);
    const secret = t(b.secret) || (avant && avant.tenant === tenant && avant.client === client ? avant.secret : "");
    const boites = [...new Set((Array.isArray(b.boites) ? b.boites : []).map((x: unknown) => t(x).toLowerCase()).filter(Boolean))] as string[];
    if (!GUID.test(client)) return json({ error: "L'ID d'application n'a pas le bon format.", champ: "client" }, 400);
    if (!GUID.test(tenant)) return json({ error: "L'ID de l'annuaire n'a pas le bon format.", champ: "tenant" }, 400);
    if (!secret) return json({ error: "Colle la valeur du secret.", champ: "secret" }, 400);
    if (GUID.test(secret)) return json({ error: "C'est l'ID du secret. Colle plutôt la colonne « Valeur ».", champ: "secret" }, 400);
    if (secret.length > 300 || /\s/.test(secret)) return json({ error: "Le secret n'a pas le bon format.", champ: "secret" }, 400);
    if (!boites.length || boites.length > 15) return json({ error: "Indique entre 1 et 15 adresses.", champ: "boites" }, 400);
    const fausse = boites.find((x) => !MAIL.test(x));
    if (fausse) return json({ error: `Adresse invalide : ${fausse}`, champ: "boites" }, 400);
    const j = await jeton({ tenant, client, secret });
    if (!j.jeton) return json({ error: j.erreur }, 400);
    const acces: Acces = { tenant, client, secret, boites };
    const { error } = await db.from("faml_secrets").upsert({ key: "outlook", value: chiffrer(acces), etat: {}, updated_at: new Date().toISOString() });
    if (error) return json({ error: "Enregistrement impossible, réessaie." }, 500);
    await oublier(db, (avant?.boites || []).filter((x) => !boites.includes(x)));
    return json(vue(acces, await relever(db, acces, j.jeton), true));
  } catch { return json({ error: "Liaison impossible pour l'instant, réessaie." }, 503); }
}

export async function DELETE(req: Request) {
  const { db, non } = await garde(req);
  if (!db) return non;
  try {
    const { acces } = await charger(db);
    const { error } = await db.from("faml_secrets").delete().eq("key", "outlook");
    if (error) return json({ error: "Suppression impossible, réessaie." }, 500);
    if (acces) await oublier(db, acces.boites);
    return json(vue(null, {}, false));
  } catch { return json({ error: "Suppression impossible, réessaie." }, 503); }
}
