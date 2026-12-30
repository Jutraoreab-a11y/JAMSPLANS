import type { SupabaseClient } from "@supabase/supabase-js";
import { connect } from "tls";
import { chiffrer, dechiffrer, type Etat, type Lecture } from "./faml-outlook";

// Gmail en direct : FAMAL demande à Gmail le nombre de messages non lus de la boîte de réception, rien d'autre.
// Le mot de passe d'application est chiffré en base et ne repart jamais vers le navigateur.
export type Compte = { adresse: string; mdp: string };
export const ADRESSE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
export const MDP = /^[a-z]{16}$/;

type Serveur = { host: string; port: number; ca?: string };
const GMAIL: Serveur = { host: "imap.gmail.com", port: 993 };

export function nonLusGmail(c: Compte, s: Serveur = GMAIL): Promise<Lecture> {
  return new Promise((fin) => {
    if (!ADRESSE.test(c.adresse) || !MDP.test(c.mdp)) return fin({ ok: false, erreur: "Adresse ou mot de passe d'application mal formé." });
    let tampon = "", etape = 0, n: number | null = null, clos = false;
    const rendre = (l: Lecture) => { if (clos) return; clos = true; clearTimeout(garde); sock.destroy(); fin(l); };
    const sock = connect({ host: s.host, port: s.port, servername: s.host, ca: s.ca });
    const garde = setTimeout(() => rendre({ ok: false, erreur: "Gmail ne répond pas." }), 8000);
    sock.setEncoding("utf8");
    sock.on("error", () => rendre({ ok: false, erreur: "Gmail ne répond pas." }));
    sock.on("close", () => rendre({ ok: false, erreur: "Gmail a coupé la connexion." }));
    sock.on("data", (d: string) => {
      tampon += d;
      if (tampon.length > 100_000) return rendre({ ok: false, erreur: "Réponse illisible de Gmail." });
      let i: number;
      while (!clos && (i = tampon.indexOf("\r\n")) >= 0) {
        const l = tampon.slice(0, i); tampon = tampon.slice(i + 2);
        if (etape === 0 && /^\* OK/i.test(l)) { etape = 1; sock.write(`a1 LOGIN "${c.adresse}" "${c.mdp}"\r\n`); }
        else if (/^a1 OK/i.test(l)) { etape = 2; sock.write("a2 STATUS INBOX (UNSEEN)\r\n"); }
        else if (/^a1 (NO|BAD)/i.test(l)) rendre({ ok: false, erreur: /AUTHENTICATIONFAILED|application-specific|invalid credentials/i.test(l) ? "Gmail refuse ce mot de passe. Crée un nouveau mot de passe d'application et colle-le ici." : "Gmail refuse la connexion pour l'instant." });
        else if (etape === 2 && /^\* STATUS /i.test(l)) { const m = /UNSEEN (\d+)/i.exec(l); if (m) n = Number(m[1]); }
        else if (/^a2 /i.test(l)) { sock.write("a3 LOGOUT\r\n"); rendre(n !== null && /^a2 OK/i.test(l) ? { ok: true, n } : { ok: false, erreur: "Lecture impossible pour l'instant." }); }
      }
    });
  });
}

export async function chargerGmail(db: SupabaseClient): Promise<{ comptes: Compte[]; etat: Etat; illisible: boolean }> {
  const { data, error } = await db.from("faml_secrets").select("value,etat").eq("key", "gmail").maybeSingle();
  if (error) throw new Error("secrets indisponibles");
  const comptes = data ? dechiffrer<Compte[]>(data.value) : [];
  return { comptes: comptes || [], etat: (data?.etat || {}) as Etat, illisible: !comptes };
}

export async function garderGmail(db: SupabaseClient, comptes: Compte[]): Promise<boolean> {
  const { error } = comptes.length
    ? await db.from("faml_secrets").upsert({ key: "gmail", value: chiffrer(comptes), etat: {}, updated_at: new Date().toISOString() })
    : await db.from("faml_secrets").delete().eq("key", "gmail");
  return !error;
}

// Écrit les compteurs. Une boîte illisible passe à « inconnu », jamais à un ancien chiffre.
export async function releverGmail(db: SupabaseClient, comptes: Compte[], deja: Record<string, Lecture> = {}): Promise<Etat> {
  const erreurs: Record<string, string> = {};
  const { data: lignes, error } = await db.from("faml_inbox").select("id,address,pos");
  if (error) throw new Error("boîtes indisponibles");
  let pos = Math.max(0, ...(lignes || []).map((l) => l.pos || 0));
  const lues = await Promise.all(comptes.map((c) => deja[c.adresse] || nonLusGmail(c)));
  for (const [i, { adresse }] of comptes.entries()) {
    const l = lues[i], unread = l.ok ? l.n : null, updated_at = new Date().toISOString();
    if (!l.ok) erreurs[adresse] = l.erreur;
    const ligne = lignes?.find((x) => String(x.address).toLowerCase() === adresse);
    if (ligne) await db.from("faml_inbox").update({ unread, updated_at }).eq("id", ligne.id);
    else await db.from("faml_inbox").insert({ id: "gm-" + adresse.replace(/[^a-z0-9]+/g, "-"), label: "Gmail · " + adresse.split("@")[0].slice(0, 28), address: adresse, url: "https://mail.google.com/mail/?authuser=" + encodeURIComponent(adresse), unread, pos: ++pos, updated_at });
  }
  const etat: Etat = { at: Date.now(), erreurs };
  await db.from("faml_secrets").update({ etat }).eq("key", "gmail");
  return etat;
}

export async function releverGmailSiBesoin(db: SupabaseClient, secondes = 15): Promise<void> {
  try {
    const { comptes, etat } = await chargerGmail(db);
    if (!comptes.length || Date.now() - (etat.at || 0) < secondes * 1000) return;
    await releverGmail(db, comptes);
  } catch { console.error("[gmail] relevé impossible"); }
}
