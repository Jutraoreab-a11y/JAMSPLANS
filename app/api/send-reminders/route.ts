import { admin, json } from "../../../lib/faml-server";
import { envoyer } from "../../../lib/faml-mail";
import type { SupabaseClient } from "@supabase/supabase-js";
export const dynamic = "force-dynamic";

// Rappel du soir de JamsPlans. Appelé toutes les 5 minutes par la planification de FAUCONDEV (POST).
// Dès que l'heure choisie dans Profil est atteinte et qu'il reste des tâches, un mail part : un seul par jour.
// La réponse ne contient que des nombres : rien sur les comptes.

function ici(timezone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, time: `${p.hour}:${p.minute}`, dow: new Date(`${date}T12:00:00Z`).getUTCDay() };
}

async function restantes(db: SupabaseClient, id: string, date: string, dow: number, prieres: boolean): Promise<string[] | null> {
  const [o, r, a, l] = await Promise.all([
    db.from("objectives").select("id,start_date,target_date").eq("user_id", id).eq("is_active", true),
    db.from("routines").select("id,label,objective_id,start_time").eq("user_id", id).eq("is_active", true).eq("day_of_week", dow).order("start_time"),
    db.from("agenda_tasks").select("id,label").eq("user_id", id).eq("is_active", true).lte("start_date", date).gte("end_date", date),
    db.from("daily_logs").select("routine_id,agenda_task_id,status,actual_hours,excused_reason").eq("user_id", id).eq("log_date", date),
  ]);
  if (o.error || r.error || a.error || l.error) return null;
  const obj = new Map((o.data || []).map((x) => [x.id, x]));
  const regle = new Set((l.data || []).filter((x) => x.excused_reason || (x.status !== "not_done" && x.actual_hours > 0)).map((x) => x.routine_id || x.agenda_task_id));
  return [
    ...(r.data || []).filter((x) => { if (!x.objective_id) return true; const g = obj.get(x.objective_id); return !!g && !(g.start_date && date < g.start_date) && !(g.target_date && date > g.target_date); }),
    ...(a.data || []).filter((x) => prieres || !String(x.label).startsWith("🕌 ")),
  ].filter((x) => !regle.has(x.id)).map((x) => String(x.label || "Tâche").replace("🕌 ", ""));
}

// Jours de langue : à l'heure de la routine « Apprendre … mots Anglais / Espagnol / Mandarin / Arabe »,
// un mail invite à aller faire sa série, s'il n'est pas déjà fait. Un seul par jour (colonne last_lang_reminder_date).
const LANGUES: [RegExp, string, string][] = [[/anglais|english/i, "en", "Anglais"], [/espagnol|spanish/i, "es", "Espagnol"], [/mandarin|chinois/i, "zh", "Mandarin"], [/arabe/i, "ar", "Arabe"]];
const EST_LANGUE = /langue|anglais|english|espagnol|mandarin|chinois|arabe|vocabulaire/i;
async function langues(db: SupabaseClient) {
  const { data: profils, error } = await db.from("profiles").select("id,timezone,last_lang_reminder_date").eq("reminder_enabled", true);
  if (error) return { envoyes: 0, echecs: 1 };
  let envoyes = 0, echecs = 0;
  for (const p of profils || []) {
    try {
      const { date, time, dow } = ici(p.timezone || "Europe/Paris");
      if (p.last_lang_reminder_date === date) continue;
      const { data: rs } = await db.from("routines").select("id,label,start_time").eq("user_id", p.id).eq("is_active", true).eq("day_of_week", dow).order("start_time");
      const r = (rs || []).find((x) => EST_LANGUE.test(String(x.label || "")));
      if (!r || time < String(r.start_time || "18:00").slice(0, 5)) continue;
      const { data: fait } = await db.from("daily_logs").select("status,actual_hours").eq("user_id", p.id).eq("log_date", date).eq("routine_id", r.id);
      if ((fait || []).some((x) => x.status !== "not_done" && x.actual_hours > 0)) continue;
      const to = (await db.auth.admin.getUserById(p.id)).data.user?.email;
      if (!to) { echecs++; continue; }
      const { data: pris } = await db.from("profiles").update({ last_lang_reminder_date: date }).eq("id", p.id).or(`last_lang_reminder_date.is.null,last_lang_reminder_date.neq.${date}`).select("id");
      if (!pris?.length) continue;
      const l = LANGUES.find(([re]) => re.test(String(r.label)));
      const titre = String(r.label || "Ta séance de langue");
      const ok = await envoyer(to, `FAMAL : c'est l'heure de ta séance ${l ? "d'" + l[2].toLowerCase() : "de langue"}`, "C'est ton jour de langue",
        [{ titre, detail: "Mots, écriture et écoute : 15 à 20 minutes suffisent." }], { texte: "Commencer ma séance", chemin: "/langue" + (l ? "?l=" + l[1] : "") });
      if (ok) envoyes++;
      else { echecs++; await db.from("profiles").update({ last_lang_reminder_date: p.last_lang_reminder_date }).eq("id", p.id); }
    } catch { echecs++; }
  }
  return { envoyes, echecs };
}

async function passer() {
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const { data: profils, error } = await db.from("profiles").select("id,reminder_time,timezone,last_reminder_sent_date,prayer_enabled").eq("reminder_enabled", true);
  if (error) return json({ error: "Profils indisponibles" }, 503);
  let envoyes = 0, echecs = 0;
  for (const p of profils || []) {
    try {
      const { date, time, dow } = ici(p.timezone || "Europe/Paris");
      if (time < String(p.reminder_time || "20:00").slice(0, 5) || p.last_reminder_sent_date === date) continue;
      const reste = await restantes(db, p.id, date, dow, !!p.prayer_enabled);
      if (!reste?.length) continue;
      const to = (await db.auth.admin.getUserById(p.id)).data.user?.email;
      if (!to) { echecs++; continue; }
      // La date est réservée avant l'envoi : deux passages simultanés ne font pas deux mails.
      const { data: pris } = await db.from("profiles").update({ last_reminder_sent_date: date }).eq("id", p.id).or(`last_reminder_sent_date.is.null,last_reminder_sent_date.neq.${date}`).select("id");
      if (!pris?.length) continue;
      const n = reste.length, texte = `Il te reste ${n} tâche${n > 1 ? "s" : ""} à cocher ce soir`;
      const ok = await envoyer(to, `JamsPlans : ${n} tâche${n > 1 ? "s" : ""} à cocher ce soir`, texte,
        [...reste.slice(0, 8).map((titre) => ({ titre })), ...(n > 8 ? [{ titre: `Et ${n - 8} de plus` }] : [])], { texte: "Ouvrir ma check-liste", chemin: "/jamsplans" });
      if (ok) envoyes++;
      else { echecs++; await db.from("profiles").update({ last_reminder_sent_date: p.last_reminder_sent_date }).eq("id", p.id); } // on réessaiera au prochain passage
    } catch { echecs++; }
  }
  const langue = await langues(db);
  return json({ envoyes, echecs, langue });
}
export const GET = passer;
export const POST = passer;
