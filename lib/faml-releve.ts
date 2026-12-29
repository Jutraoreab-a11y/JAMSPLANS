import type { SupabaseClient } from "@supabase/supabase-js";
import { etatSite } from "./faml-net";
import { evaluer, mesuresDe, mesureSite, type Mesure, type Notif, type Signaux } from "./faml-notifs";

// Relève de tous les SaaS et sites du propriétaire, en lecture seule. Sert au Board et aux mails de notification.
export const COLS = "kind,title,detail,level,url,n,since,state,resolved";
type Acces = { slug: string; nom: string; api: string; anon: string; key: string };
const RANG = { critique: 0, attention: 1, info: 2 } as const;
export const ouvertes = (l: Notif[]) => l.filter((x) => x.state === "open").sort((a, b) => Number(a.resolved) - Number(b.resolved) || RANG[a.level] - RANG[b.level] || b.since.localeCompare(a.since));

async function signaux(a: Acces): Promise<Signaux | null> {
  try {
    const r = await fetch(a.api + "/rest/v1/rpc/famal_signaux", {
      method: "POST", headers: { "content-type": "application/json", apikey: a.anon, authorization: "Bearer " + a.anon },
      body: JSON.stringify({ p_key: a.key }), signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function rafraichir(db: SupabaseClient, userId: string): Promise<{ notifs: Notif[]; absents: string[] } | null> {
  const [{ data: conf }, { data: apps }] = await Promise.all([
    db.from("faml_site").select("value").eq("key", "signaux").maybeSingle(),
    db.from("faml_apps").select("id,name,url").eq("user_id", userId).eq("slide", "business").like("url", "http%").limit(60),
  ]);
  const acces = (conf?.value || []) as Acces[];
  const absents: string[] = [];
  const mesures: Mesure[] = (await Promise.all([
    ...acces.map(async (a) => {
      const d = await signaux(a);
      if (!d) { absents.push(a.nom); return []; }
      return mesuresDe(a.slug, a.nom, apps?.find((x) => x.name === a.nom)?.url || null, d);
    }),
    ...(apps || []).map(async (x) => [mesureSite(x.id, x.name, x.url, await etatSite(x.url))]),
  ])).flat();

  // Un clic pendant la lecture l'emporte : on repart de l'état relu juste avant d'enregistrer.
  const { data: frais, error } = await db.from("faml_notifs").select(COLS).eq("user_id", userId);
  if (error) return null;
  const base = (frais || []) as Notif[];
  const maj = evaluer(base, mesures, Date.now());
  if (maj.length) await db.from("faml_notifs").upsert(maj.map((m) => ({ ...m, user_id: userId, updated_at: new Date().toISOString() })));
  const par = new Map(base.map((l) => [l.kind, l]));
  for (const m of maj) par.set(m.kind, m);
  return { notifs: ouvertes([...par.values()]), absents };
}

