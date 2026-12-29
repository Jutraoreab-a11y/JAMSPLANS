// Mails de FAMAL, envoyés par la messagerie du serveur FAUCONDEV du projet.
// Tout se déduit de l'adresse de la base (https://api.<domaine>/s/<projet>) : aucune adresse en dur dans le dépôt.
const BASE = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const CLE = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const m = BASE.match(/^(https?:\/\/)api\.([^/]+)\/s\/([\w-]+)/);

export const SITE = (process.env.FAMAL_URL || (m ? `${m[1]}faucondev-${m[3]}.${m[2]}` : "")).replace(/\/$/, "");
const h = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type Ligne = { titre: string; detail?: string };
export async function envoyer(to: string, sujet: string, intro: string, lignes: Ligne[], bouton: { texte: string; chemin: string }): Promise<boolean> {
  if (!m || !CLE || !to) return false;
  const lien = SITE + bouton.chemin;
  const body = [intro, "", ...lignes.map((l) => `- ${l.titre}${l.detail ? ` (${l.detail})` : ""}`), "", `${bouton.texte} : ${lien}`].join("\n");
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="color-scheme" content="dark"></head><body style="margin:0;background:#070b14;color:#eef2fa;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#070b14"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#111827" style="max-width:520px;border-radius:24px;border:1px solid #263044"><tr><td style="padding:32px">
<p style="margin:0 0 24px;font-size:14px;font-weight:700;letter-spacing:4px;color:#5cc8ff">FAMAL</p>
<h1 style="margin:0 0 ${lignes.length ? 16 : 24}px;font-size:24px;line-height:1.25;color:#eef2fa">${h(intro)}</h1>
${lignes.map((l) => `<p style="margin:0;padding:12px 0;border-top:1px solid #263044;font-size:15px;line-height:1.5;color:#eef2fa">${h(l.titre)}${l.detail ? `<br><span style="font-size:13px;color:#a9b4c8">${h(l.detail)}</span>` : ""}</p>`).join("")}
<p style="margin:${lignes.length ? 24 : 0}px 0 0"><a href="${h(lien)}" style="display:inline-block;padding:14px 24px;border-radius:999px;background:#5cc8ff;color:#06121d;font-weight:700;font-size:15px;text-decoration:none">${h(bouton.texte)}</a></p>
</td></tr></table></td></tr></table></body></html>`;
  try {
    const r = await fetch(`${m[1]}api.${m[2]}/messages/v1/${m[3]}/send`, {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${CLE}` },
      body: JSON.stringify({ channel: "email", to, subject: sujet, body, html, from_name: "FAMAL" }), signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) console.error("[mail] refusé", r.status);
    return r.ok;
  } catch { console.error("[mail] messagerie injoignable"); return false; }
}
