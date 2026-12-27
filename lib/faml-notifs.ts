// Règles des notifications du Board. Fonctions pures : ni base, ni réseau, ni heure système.
export type Level = "info" | "attention" | "critique";
export type Notif = { kind: string; title: string; detail: string; level: Level; url: string | null; n: number; since: string; state: "open" | "ignore" | "traite"; resolved: boolean };
// evt : heures d'événements, comptés depuis le dernier « Ignorer » ou « Traiter ». etat : nombre en cours, 0 = réglé.
export type Mesure = { kind: string; url: string | null; level: Level; detail?: string; titre: (n: number) => string } & ({ evt: string[] } | { etat: number });

const JOUR = 24 * 3600_000;
export const s = (n: number, un: string, plusieurs = un + "s") => `${n.toLocaleString("fr-FR")} ${n > 1 ? plusieurs : un}`;

// Compare les mesures aux notifications en base et renvoie les lignes à enregistrer.
export function evaluer(lignes: Notif[], mesures: Mesure[], now: number): Notif[] {
  const par = new Map(lignes.map((l) => [l.kind, l]));
  const out: Notif[] = [];
  for (const m of mesures) {
    const l = par.get(m.kind);
    const base = { kind: m.kind, detail: m.detail || "", level: m.level, url: m.url };
    if ("evt" in m) {
      // Ouverte : elle compte depuis son début. Fermée : depuis le clic. Jamais vue : sur les dernières 24 h.
      const since = l?.state === "open" ? Date.parse(l.since) : Math.max(now - JOUR, l ? Date.parse(l.since) : 0);
      const n = m.evt.filter((t) => Date.parse(t) > since).length;
      if (n > 0 && (l?.state !== "open" || n !== l.n)) out.push({ ...base, title: m.titre(n), n, since: new Date(since).toISOString(), state: "open", resolved: false });
      continue;
    }
    const n = m.etat;
    if (!l) { if (n > 0) out.push({ ...base, title: m.titre(n), n, since: new Date(now).toISOString(), state: "open", resolved: false }); continue; }
    if (l.state === "open") {
      if (n === 0) { if (!l.resolved) out.push({ ...l, resolved: true }); }
      else if (n !== l.n || l.resolved || l.title !== m.titre(n) || l.detail !== base.detail) out.push({ ...l, ...base, title: m.titre(n), n, resolved: false });
    } else if (n > l.n) out.push({ ...base, title: m.titre(n), n, since: new Date(now).toISOString(), state: "open", resolved: false }); // aggravation depuis le clic
    else if (n < l.n) out.push({ ...l, n });
  }
  return out;
}

export type Signaux = { evt?: Record<string, string[]>; etat?: Record<string, number>; reste?: number | null; boutique?: { sav: number | null; commandes: { jour: string; n: number }[]; lu: string | null } };
const VENTES: Record<string, [string, string]> = { figo: ["vente", "ventes"], fabrico: ["mission demandée", "missions demandées"] };

// Traduit ce qu'un SaaS a répondu en mesures. Une donnée absente ne produit rien.
export function mesuresDe(slug: string, nom: string, url: string | null, d: Signaux): Mesure[] {
  const out: Mesure[] = [];
  const evt = (k: string, level: Level, titre: (n: number) => string) => { const e = d.evt?.[k]; if (Array.isArray(e)) out.push({ kind: `${slug}:${k}`, url, level, evt: e, titre }); };
  const etat = (k: string, level: Level, titre: (n: number) => string, detail?: string, u = url) => { const e = d.etat?.[k]; if (typeof e === "number") out.push({ kind: `${slug}:${k}`, url: u, level, etat: e, titre, detail }); };
  const [un, pl] = VENTES[slug] || ["commande", "commandes"];
  evt("comptes", "info", (n) => `${s(n, "nouveau compte", "nouveaux comptes")} chez ${nom}`);
  evt("commandes", "info", (n) => `${s(n, un, pl)} chez ${nom}`);
  evt("messages", "attention", (n) => `${s(n, "message reçu", "messages reçus")} chez ${nom}`);
  etat("sav", "attention", (n) => `${s(n, "demande", "demandes")} de SAV à gérer chez ${nom}`);
  etat("signalements", "attention", (n) => `${s(n, "signalement", "signalements")} à examiner chez ${nom}`);
  etat("paiements", "attention", (n) => `${s(n, "paiement en échec", "paiements en échec")} chez ${nom}`);
  etat("bloques", "attention", (n) => `${s(n, "compte bloqué", "comptes bloqués")} chez ${nom}`);
  etat("credit", d.etat?.credit === 2 ? "critique" : "attention", (n) => `Crédit Anthropic de ${nom} ${n === 2 ? "presque épuisé" : "bas"}`,
    typeof d.reste === "number" ? `Il reste environ ${Math.max(0, d.reste).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $, d'après le solde noté dans ${nom}.` : "", "https://console.anthropic.com/settings/billing");
  if (d.boutique) {
    if (typeof d.boutique.sav === "number") out.push({ kind: "smede:sav", url: "https://folopivot.fr/dashboard?tab=sav", level: "attention", etat: d.boutique.sav, titre: (n) => `${s(n, "demande", "demandes")} de SAV à gérer chez SMEDE` });
    const lu = d.boutique.lu ? new Date(d.boutique.lu).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "";
    for (const c of d.boutique.commandes || []) {
      const j = new Date(c.jour + "T12:00:00Z").toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" });
      out.push({ kind: `smede:commandes:${c.jour}`, url: "https://admin.shopify.com/", level: "info", etat: c.n, titre: (n) => `${s(n, "commande reçue", "commandes reçues")} chez SMEDE le ${j}`, detail: lu ? `Relevé par Folopivot le ${lu}.` : "" });
    }
  }
  return out;
}

export function mesureSite(id: string, nom: string, url: string, e: { ok: boolean; code: number }): Mesure {
  const paye = e.code === 402;
  return { kind: `site:${id}`, url: paye ? "https://admin.shopify.com/" : url, level: "critique", etat: e.ok ? 0 : 1, titre: () => `${nom} est hors ligne`,
    detail: e.ok ? "" : paye ? "La boutique est suspendue pour un problème de facturation (erreur 402) : à régler dans Shopify." : e.code ? `Le site répond par une erreur ${e.code}.` : "Le site ne répond pas." };
}
