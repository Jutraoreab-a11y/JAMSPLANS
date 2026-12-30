import type { SupabaseClient } from "@supabase/supabase-js";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Boîtes Microsoft 365 : FAMAL lit seulement le nombre de messages non lus (autorisation Mail.ReadBasic.All).
// L'accès est chiffré en base et ne repart jamais vers le navigateur.
export type Acces = { tenant: string; client: string; secret: string; boites: string[] };
export type Etat = { at?: number; erreurs?: Record<string, string> };
export type Lecture = { ok: true; n: number } | { ok: false; erreur: string };

const cle = () => {
  const s = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("clé serveur absente");
  return createHash("sha256").update("famal-outlook:" + s).digest();
};
export function chiffrer(a: unknown): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", cle(), iv);
  const corps = Buffer.concat([c.update(JSON.stringify(a), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corps]).toString("base64");
}
export function dechiffrer<T = Acces>(t: string): T | null {
  try {
    const b = Buffer.from(t, "base64"), d = createDecipheriv("aes-256-gcm", cle(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
  } catch { return null; }
}

// Connexion à Microsoft : renvoie un jeton d'une heure, ou une explication claire.
export async function jeton(a: Pick<Acces, "tenant" | "client" | "secret">): Promise<{ jeton?: string; erreur?: string }> {
  try {
    const r = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(a.tenant)}/oauth2/v2.0/token`, {
      method: "POST", signal: AbortSignal.timeout(8000),
      body: new URLSearchParams({ client_id: a.client, client_secret: a.secret, grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default" }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.access_token) return { jeton: d.access_token };
    const e = String(d.error_description || "");
    if (/AADSTS7000222/.test(e)) return { erreur: "Le secret Microsoft a expiré. Crée-en un nouveau et colle sa valeur ici." };
    if (/AADSTS7000215/.test(e)) return { erreur: "Le secret est refusé. Colle la colonne « Valeur », pas « ID de secret »." };
    if (/AADSTS700016/.test(e)) return { erreur: "ID d'application introuvable dans cet annuaire." };
    if (/AADSTS(90002|900023|900021)/.test(e)) return { erreur: "ID de l'annuaire introuvable." };
    return { erreur: "Microsoft refuse la connexion. Vérifie les trois valeurs." };
  } catch { return { erreur: "Microsoft ne répond pas. Réessaie dans un instant." }; }
}

export async function nonLus(token: string, adresse: string): Promise<Lecture> {
  try {
    const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(adresse)}/mailFolders/inbox?$select=unreadItemCount`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const n = (await r.json()).unreadItemCount;
      return Number.isInteger(n) && n >= 0 ? { ok: true, n } : { ok: false, erreur: "Réponse illisible de Microsoft." };
    }
    if (r.status === 401 || r.status === 403) return { ok: false, erreur: "Autorisation pas encore accordée. Vérifie Mail.ReadBasic.All et le consentement de l'administrateur ; il peut prendre quelques minutes." };
    if (r.status === 404) return { ok: false, erreur: "Boîte introuvable dans ce Microsoft 365." };
    return { ok: false, erreur: "Lecture impossible pour l'instant." };
  } catch { return { ok: false, erreur: "Microsoft ne répond pas." }; }
}

export async function charger(db: SupabaseClient): Promise<{ acces: Acces | null; etat: Etat; existe: boolean }> {
  const { data, error } = await db.from("faml_secrets").select("value,etat").eq("key", "outlook").maybeSingle();
  if (error) throw new Error("secrets indisponibles");
  return { acces: data ? dechiffrer(data.value) : null, etat: (data?.etat || {}) as Etat, existe: !!data };
}

const nom = (a: string) => { const [g, d] = a.split("@"); return `${g[0].toUpperCase()}${g.slice(1)} · ${d.split(".")[0]}`.slice(0, 40); };

// Écrit les compteurs. Une boîte illisible passe à « inconnu » : jamais un ancien chiffre présenté comme actuel.
export async function relever(db: SupabaseClient, acces: Acces, token?: string): Promise<Etat> {
  const erreurs: Record<string, string> = {};
  const j = token ? { jeton: token } : await jeton(acces);
  const { data: lignes, error } = await db.from("faml_inbox").select("id,address,pos");
  if (error) throw new Error("boîtes indisponibles");
  let pos = Math.max(0, ...(lignes || []).map((l) => l.pos || 0));
  const lues = await Promise.all(acces.boites.map(async (b): Promise<Lecture> => (j.jeton ? nonLus(j.jeton, b) : { ok: false, erreur: (j as { erreur?: string }).erreur || "Connexion refusée." })));
  for (const [i, adresse] of acces.boites.entries()) {
    const l = lues[i], unread = l.ok ? l.n : null, updated_at = new Date().toISOString();
    if (!l.ok) erreurs[adresse] = l.erreur;
    const ligne = lignes?.find((x) => String(x.address).toLowerCase() === adresse);
    if (ligne) await db.from("faml_inbox").update({ unread, updated_at }).eq("id", ligne.id);
    else await db.from("faml_inbox").insert({ id: "ms-" + adresse.replace(/[^a-z0-9]+/g, "-"), label: nom(adresse), address: adresse, url: "https://outlook.office.com/mail/", unread, pos: ++pos, updated_at });
  }
  const etat: Etat = { at: Date.now(), erreurs };
  await db.from("faml_secrets").update({ etat }).eq("key", "outlook");
  return etat;
}

// Boîtes retirées : celles ajoutées ici disparaissent, les autres gardent leur lien sans compteur.
export async function oublier(db: SupabaseClient, adresses: string[]) {
  for (const a of adresses) {
    const { data } = await db.from("faml_inbox").select("id").eq("address", a);
    for (const { id } of data || []) {
      if (/^(ms|gm)-/.test(String(id))) await db.from("faml_inbox").delete().eq("id", id);
      else await db.from("faml_inbox").update({ unread: null }).eq("id", id);
    }
  }
}

export async function releverSiBesoin(db: SupabaseClient, secondes = 30): Promise<void> {
  try {
    const { acces, etat } = await charger(db);
    if (!acces || Date.now() - (etat.at || 0) < secondes * 1000) return;
    await relever(db, acces);
  } catch { console.error("[outlook] relevé impossible"); }
}
