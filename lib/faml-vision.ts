// Alignement entre la vision et les objectifs. Calcul pur, fait dans le navigateur :
// le texte de la vision n'est envoyé à aucune IA. Le résultat change dès qu'un objectif, un check-in ou un mot change.
export type Obj = { id: string; title: string; category: string; start_date: string | null; target_date: string | null; achieved: boolean; given_up: boolean; weekly_hours_target?: number | null };
export type Routine = { id: string; objective_id: string | null; day_of_week: number };
export type Log = { routine_id: string | null; objective_id: string | null; log_date: string; status: string | null; actual_hours: number | null };
export type Avis = { gardes: string[]; ecartes: string[] };
type Axe = { id: string; nom: string; v: RegExp; o: RegExp; idees: string[] };

const plat = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’]/g, "'").toLowerCase();

// v : mots cherchés dans la vision. o : mots cherchés dans le titre et la catégorie d'un objectif.
const AXES: Axe[] = [
  { id: "business", nom: "Business", v: /\bsocietes?\b|entrepris|\bsaas\b|\bgroupe\b|chiffre d'affaires|private equity|\bboites?\b|\bbusiness\b|entrepreneur/, o: /smede|\bsaas\b|business|client|boutique|vente|insta|tiktok|entrepris|societe|marque|chiffre/, idees: ["Atteindre un palier de chiffre d'affaires", "Signer mes 10 prochains clients"] },
  { id: "finance", nom: "Trading et investissement", v: /\btrad(er|ing|e)\b|tresorerie|\bbrent\b|investi|finance|bourse/, o: /trad|\bprop|bourse|invest|brent|epargn|finance/, idees: ["Investir une somme fixe chaque mois", "Tenir mon plan de trading toute l'année"] },
  { id: "revenus", nom: "Travail et revenus", v: /\btravail|\bcarriere|\bsalaire|\brevenus?\b/, o: /\btravail|emploi|\bposte\b|\bcdi\b|alternance|\bstage|salaire|revenu/, idees: ["Augmenter mes revenus mensuels"] },
  { id: "savoir", nom: "Savoir et études", v: /\blire\b|\blecture|etude|apprend|\binforme|curiosite|diplome/, o: /\blire\b|livre|lecture|\bd?s?cg\b|dscg|licence|master|diplome|etude|educ|formation|cours\b/, idees: ["Lire 24 livres dans l'année", "Obtenir une nouvelle certification"] },
  { id: "monde", nom: "Langues et voyages", v: /voyag|langue|anglais|partout dans le monde/, o: /anglais|espagnol|mandarin|arabe|langue|voyag/, idees: ["Faire un voyage d'affaires", "Découvrir un nouveau pays"] },
  { id: "corps", nom: "Santé et sport", v: /\bsante\b|\bcorps\b|\bsport|seances?\b|\bforme\b/, o: /sport|muscu|\d ?kg\b|courir|course a pied|sante|nutrition|sommeil|boxe|combat/, idees: ["Faire 3 séances de sport par semaine"] },
  { id: "foi", nom: "Foi", v: /priere|pieu|islam|\bfoi\b|\bdieu\b|coran/, o: /islam|priere|coran|relig|\bfoi\b|ramadan/, idees: ["Faire mes 5 prières chaque jour"] },
  { id: "famille", nom: "Famille", v: /famille|enfants?\b|\bfemme\b|\bmari\b|\bpere\b|\bmere\b|\bfils\b|\bfrere|\bles miens\b/, o: /famille|enfant|\bfemme\b|\bmari|parent|\bmere\b|\bpere\b|proches/, idees: ["Réserver un moment en famille chaque semaine", "Offrir quelque chose d'important à ma mère"] },
  { id: "patrimoine", nom: "Immobilier", v: /immeuble|appartement|immobilier|\bterrain/, o: /immo|immeuble|appart|terrain|\bmaison\b|locati/, idees: ["Préparer mon premier investissement immobilier"] },
  { id: "route", nom: "Permis et véhicules", v: /voiture|porsche|range rover|mercedes|permis|\bmoto\b|aviation/, o: /permis|\bmoto\b|voiture|vehicule/, idees: ["Avoir mon permis"] },
  { id: "mental", nom: "Mental", v: /visualis|heureux|serein|discipline|\binquiet|bonheur/, o: /visualis|medit|discipline|gratitude/, idees: ["Relire ma vision chaque matin"] },
];

export type AxeVu = { id: string; nom: string; engagement: boolean; objectifs: Obj[]; etat: "actif" | "prevu" | "vide" };
export type Idee = { cle: string; axe: string; titre: string; annee: number };
export type ARevoir = { obj: Obj; raison: string };
export type Analyse = { score: number; couverture: number; regularite: number | null; faits: number; prevus: number; axes: AxeVu[]; commentaires: string[]; ajouter: Idee[]; revoir: ARevoir[] };

const J = 86400_000;
const utc = (d: string) => Date.parse(d + "T12:00:00Z");
const jour = (t: number) => new Date(t).toISOString().slice(0, 10);
export const anneeSeule = (o: { start_date: string | null; target_date: string | null }) => { const y = (o.start_date || "").slice(0, 4); return y && o.start_date === `${y}-01-01` && o.target_date === `${y}-12-31` ? y : null; };
const pl = (n: number, un: string, p = un + "s") => `${n} ${n > 1 ? p : un}`;
const liste = (l: string[]) => (l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " et " + l[l.length - 1]);

export function analyser(vision: string, efforts: string[], tous: Obj[], routines: Routine[], logs: Log[], avis: Avis, today: string): Analyse | null {
  const engage = plat(efforts.join("\n")), texte = plat(vision) + "\n" + engage;
  const ouverts = tous.filter((o) => !o.achieved && !o.given_up);
  const vivants = ouverts.filter((o) => !o.target_date || o.target_date >= today);
  const mots = (o: Obj) => plat(o.title + " " + o.category);
  const cites = AXES.filter((a) => a.v.test(texte) && !avis.ecartes.includes("axe:" + a.id));
  if (!cites.length) return null;

  const avecRoutine = new Set(routines.map((r) => r.objective_id));
  const axes: AxeVu[] = cites.map((a) => {
    const objectifs = vivants.filter((o) => a.o.test(mots(o)));
    const actif = objectifs.some((o) => avecRoutine.has(o.id) && (!o.start_date || o.start_date <= today));
    return { id: a.id, nom: a.nom, engagement: a.v.test(engage), objectifs, etat: actif ? "actif" : objectifs.length ? "prevu" : "vide" };
  });
  // Un axe pris en engagement compte double. Prévu mais pas encore commencé : compté aux deux tiers.
  const poids = (a: AxeVu) => (a.engagement ? 2 : 1);
  const total = axes.reduce((t, a) => t + poids(a), 0);
  const couverture = axes.reduce((t, a) => t + poids(a) * (a.etat === "actif" ? 1 : a.etat === "prevu" ? 2 / 3 : 0), 0) / total;

  // Régularité : séances cochées sur séances prévues, 14 derniers jours complets.
  const par = new Map(ouverts.map((o) => [o.id, o]));
  const fait = new Set(logs.filter((l) => l.routine_id && l.status !== "not_done" && ((l.actual_hours || 0) > 0 || l.status === "done")).map((l) => l.log_date + l.routine_id));
  let prevus = 0, faits = 0;
  for (let i = 1; i <= 14; i++) {
    const t = utc(today) - i * J, d = jour(t), dow = new Date(t).getUTCDay();
    for (const r of routines) {
      const o = r.objective_id ? par.get(r.objective_id) : null;
      if (r.day_of_week !== dow || !o || (o.start_date && d < o.start_date) || (o.target_date && d > o.target_date)) continue;
      prevus++; if (fait.has(d + r.id)) faits++;
    }
  }
  const regularite = prevus ? faits / prevus : null;
  const score = Math.round(100 * (regularite === null ? couverture : 0.7 * couverture + 0.3 * regularite));

  const commentaires: string[] = [];
  const vides = axes.filter((a) => a.etat === "vide").sort((a, b) => poids(b) - poids(a));
  if (vides.length) commentaires.push(`Ta vision parle de ${liste(vides.slice(0, 3).map((a) => a.nom.toLowerCase()))}, mais aucun objectif en cours ne ${vides.length > 1 ? "les" : "le"} porte.`);
  else commentaires.push("Chaque grand axe de ta vision a au moins un objectif.");
  if (regularite !== null) commentaires.push(regularite >= 0.7 ? `Tu tiens le rythme : ${faits} séances cochées sur ${prevus} prévues en 14 jours.` : `Le point faible est la régularité : ${pl(faits, "séance cochée", "séances cochées")} sur ${prevus} prévues en 14 jours.`);
  const bientot = vivants.filter((o) => o.target_date && utc(o.target_date) - utc(today) <= 7 * J);
  if (bientot.length) commentaires.push(`${bientot.length > 1 ? "Se terminent" : "Se termine"} dans la semaine : ${liste(bientot.slice(0, 3).map((o) => o.title))}.`);

  const an = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) > 9 ? 1 : 0);
  const deja = new Set(tous.map((o) => plat(o.title)));
  const ajouter = vides.flatMap((v) => { const titre = AXES.find((a) => a.id === v.id)!.idees.find((t) => !deja.has(plat(t)) && !avis.ecartes.includes(t.slice(0, 60))); return titre ? [{ cle: titre.slice(0, 60), axe: v.nom, titre, annee: an }] : []; }).slice(0, 3);

  const recent = new Set(logs.filter((l) => utc(today) - utc(l.log_date) <= 30 * J && l.status !== "not_done" && (l.actual_hours || 0) > 0).map((l) => l.objective_id));
  const servis = new Set(axes.flatMap((a) => a.objectifs.map((o) => o.id)));
  const revoir: (ARevoir & { r: number })[] = [];
  for (const o of ouverts) {
    if (avis.gardes.includes(o.id)) continue;
    if (o.target_date && o.target_date < today) revoir.push({ obj: o, r: 0, raison: "Son échéance est passée." });
    else if (!servis.has(o.id)) revoir.push({ obj: o, r: 1, raison: "Aucun lien trouvé avec ta vision." });
    else if (avecRoutine.has(o.id) && o.start_date && utc(today) - utc(o.start_date) >= 30 * J && !recent.has(o.id)) revoir.push({ obj: o, r: 2, raison: "Aucune séance cochée depuis 30 jours." });
  }
  revoir.sort((a, b) => a.r - b.r);
  return { score, couverture, regularite, faits, prevus, axes, commentaires, ajouter, revoir: revoir.slice(0, 3) };
}
