import { admin, json, viewer } from "../../../../lib/faml-server";
import { ADRESSE, MDP, chargerGmail, garderGmail, nonLusGmail, releverGmail, type Compte } from "../../../../lib/faml-gmail";
import { oublier, type Etat } from "../../../../lib/faml-outlook";
export const dynamic = "force-dynamic";

// Liaison Gmail, réservée au propriétaire. Le mot de passe entre, il ne ressort jamais.
async function garde(req: Request) {
  const v = await viewer(req);
  if (!v) return { non: json({ error: "Session manquante" }, 401) };
  if (!v.owner) return { non: json({ error: "Réservé au propriétaire" }, 403) };
  const db = admin();
  return db ? { db } : { non: json({ error: "Base indisponible" }, 503) };
}
const vue = (c: Compte[], etat: Etat, illisible = false) => ({ boites: c.map((x) => x.adresse), illisible, erreurs: etat.erreurs || {} });

export async function GET(req: Request) {
  const { db, non } = await garde(req);
  if (!db) return non;
  try { const { comptes, etat, illisible } = await chargerGmail(db); return json(vue(comptes, etat, illisible)); }
  catch { return json({ error: "Liaison indisponible" }, 503); }
}

export async function PUT(req: Request) {
  const { db, non } = await garde(req);
  if (!db) return non;
  const b = await req.json().catch(() => ({}));
  const adresse = String(b.adresse ?? "").trim().toLowerCase(), mdp = String(b.mdp ?? "").replace(/\s+/g, "").toLowerCase();
  if (!ADRESSE.test(adresse)) return json({ error: "Adresse Gmail invalide.", champ: "adresse" }, 400);
  if (!MDP.test(mdp)) return json({ error: "Un mot de passe d'application compte 16 lettres. Ne mets pas ton mot de passe Google habituel.", champ: "mdp" }, 400);
  try {
    const l = await nonLusGmail({ adresse, mdp });
    if (!l.ok) return json({ error: l.erreur, champ: "mdp" }, 400);
    const { comptes: avant } = await chargerGmail(db);
    const comptes = [...avant.filter((c) => c.adresse !== adresse), { adresse, mdp }];
    if (comptes.length > 10) return json({ error: "10 boîtes Gmail au maximum." }, 400);
    if (!(await garderGmail(db, comptes))) return json({ error: "Enregistrement impossible, réessaie." }, 500);
    return json(vue(comptes, await releverGmail(db, comptes, { [adresse]: l })));
  } catch { return json({ error: "Liaison impossible pour l'instant, réessaie." }, 503); }
}

export async function DELETE(req: Request) {
  const { db, non } = await garde(req);
  if (!db) return non;
  const adresse = String((await req.json().catch(() => ({}))).adresse ?? "");
  try {
    const { comptes, etat } = await chargerGmail(db);
    const reste = comptes.filter((c) => c.adresse !== adresse);
    if (!(await garderGmail(db, reste))) return json({ error: "Suppression impossible, réessaie." }, 500);
    await oublier(db, comptes.filter((c) => !reste.includes(c)).map((c) => c.adresse));
    return json(vue(reste, etat));
  } catch { return json({ error: "Suppression impossible, réessaie." }, 503); }
}
