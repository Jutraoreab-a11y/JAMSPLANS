import { admin, json } from "../../../../lib/faml-server";
import { envoyer } from "../../../../lib/faml-mail";
import { releverSiBesoin } from "../../../../lib/faml-outlook";
import { rafraichir } from "../../../../lib/faml-releve";
export const dynamic = "force-dynamic";

// « Tu as des notifications sur FAMAL » : appelé par la planification de FAUCONDEV toutes les 15 minutes.
// Un mail groupe tout ce qui est nouveau. Une notification déjà annoncée n'est pas répétée.
// Entre 8 h et 22 h, avec au moins 2 h entre deux mails, sauf urgence.
type Etat = { passage?: number; mail?: number; dits?: Record<string, string> };
async function passer() {
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  await releverSiBesoin(db);
  const { data: proprios } = await db.from("faml_owner").select("user_id");
  let envoyes = 0;
  for (const { user_id } of proprios || []) {
    const { data: prefs, error } = await db.from("faml_prefs").select("key,value").eq("user_id", user_id).in("key", ["mails", "mail_etat"]);
    if (error) continue;
    const lire = (k: string) => prefs?.find((x) => x.key === k)?.value;
    if (lire("mails")?.notifs === false) continue;
    const etat = (lire("mail_etat") || {}) as Etat, now = Date.now();
    if (now - (etat.passage || 0) < 10 * 60_000) continue; // appels trop rapprochés
    const garder = (e: Etat) => db.from("faml_prefs").upsert({ user_id, key: "mail_etat", value: e, updated_at: new Date().toISOString() });
    if ((await garder({ ...etat, passage: now })).error) continue;
    const r = await rafraichir(db, user_id);
    if (!r) continue;
    const vives = r.notifs.filter((x) => !x.resolved), dits = etat.dits || {};
    const neuves = vives.filter((x) => dits[x.kind] !== x.since);
    const heure = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).find((x) => x.type === "hour")!.value);
    const urgent = neuves.some((x) => x.level === "critique");
    if (!neuves.length || heure < 8 || heure >= 22 || (!urgent && now - (etat.mail || 0) < 2 * 3600_000)) continue;
    const to = (await db.auth.admin.getUserById(user_id)).data.user?.email;
    if (!to) continue;
    const n = neuves.length, s = n > 1 ? "s" : "";
    const ok = await envoyer(to, n === 1 ? `FAMAL : ${neuves[0].title}` : `FAMAL : ${n} nouvelles notifications`, `Tu as ${n} nouvelle${s} notification${s} sur FAMAL`,
      neuves.slice(0, 8).map((x) => ({ titre: x.title, detail: x.detail })), { texte: "Ouvrir FAMAL", chemin: "/" });
    if (!ok) continue;
    envoyes++;
    await garder({ passage: now, mail: now, dits: Object.fromEntries(vives.map((x) => [x.kind, x.since])) });
  }
  return json({ envoyes });
}
export const GET = passer;
export const POST = passer;
