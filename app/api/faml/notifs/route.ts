import { admin, json, viewer } from "../../../../lib/faml-server";
import { etatSite } from "../../../../lib/faml-net";
import { evaluer, mesuresDe, mesureSite, type Mesure, type Notif, type Signaux } from "../../../../lib/faml-notifs";
export const dynamic = "force-dynamic";

const COLS = "kind,title,detail,level,url,n,since,state,resolved";
type Acces = { slug: string; nom: string; api: string; anon: string; key: string };
const RANG = { critique: 0, attention: 1, info: 2 } as const;
const ouvertes = (l: Notif[]) => l.filter((x) => x.state === "open").sort((a, b) => Number(a.resolved) - Number(b.resolved) || RANG[a.level] - RANG[b.level] || b.since.localeCompare(a.since));

async function signaux(a: Acces): Promise<Signaux | null> {
  try {
    const r = await fetch(a.api + "/rest/v1/rpc/famal_signaux", {
      method: "POST", headers: { "content-type": "application/json", apikey: a.anon, authorization: "Bearer " + a.anon },
      body: JSON.stringify({ p_key: a.key }), signal: AbortSignal.timeout(8000), cache: "no-store",
    });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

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

  const [{ data: conf }, { data: apps }] = await Promise.all([
    db.from("faml_site").select("value").eq("key", "signaux").maybeSingle(),
    db.from("faml_apps").select("id,name,url").eq("user_id", v.id).eq("slide", "business").like("url", "http%").limit(60),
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
  const { data: frais } = await db.from("faml_notifs").select(COLS).eq("user_id", v.id);
  const base = (frais || lignes) as Notif[];
  const maj = evaluer(base, mesures, Date.now());
  if (maj.length) await db.from("faml_notifs").upsert(maj.map((m) => ({ ...m, user_id: v.id, updated_at: new Date().toISOString() })));
  const par = new Map(base.map((l) => [l.kind, l]));
  for (const m of maj) par.set(m.kind, m);
  return json({ notifs: ouvertes([...par.values()]), absents });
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
