"use client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Même URL Supabase que JamsPlans = même session : une connexion ouvre tout.
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
let client: SupabaseClient | null | undefined;
export function sb(): SupabaseClient | null {
  if (client === undefined) client = URL_ && ANON ? createClient(URL_, ANON, { auth: { persistSession: true, detectSessionInUrl: false } }) : null;
  return client;
}

// Appel des routes /api/faml/* avec le jeton de la session en cours.
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: T | null }> {
  const s = await sb()?.auth.getSession();
  const token = s?.data.session?.access_token;
  if (!token) return { ok: false, status: 401, data: null };
  try {
    const r = await fetch(path, { ...init, headers: { ...(init.headers || {}), authorization: "Bearer " + token, "content-type": "application/json" } });
    const data = await r.json().catch(() => null);
    return { ok: r.ok, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export type Slide = "business" | "outils" | "upgrade";
export type App = { id: string; slide: Slide; name: string; url: string; builtin?: boolean; note?: string; icon?: string; mono?: string };

// Applications fournies d'office : outils publics uniquement (le dépôt est public,
// les liens personnels et business vivent dans la base ou dans le navigateur).
export const BUILTIN: App[] = [
  { id: "b-jamsplans", slide: "upgrade", name: "JamsPlans", url: "/jamsplans", note: "Agenda", mono: "JP" },
  { id: "b-langue", slide: "upgrade", name: "Anglais", url: "/langue", note: "Langues", mono: "EN" },
  { id: "b-permis", slide: "upgrade", name: "Permis", url: "/permis", note: "Code et pratique", mono: "P" },

  { id: "o-gmail", slide: "outils", name: "Gmail", url: "https://mail.google.com/", icon: "https://ssl.gstatic.com/images/branding/product/2x/gmail_2020q4_48dp.png" },
  { id: "o-outlook", slide: "outils", name: "Outlook", url: "https://outlook.office.com/mail/" },
  { id: "o-claude", slide: "outils", name: "Claude", url: "https://claude.ai/" },
  { id: "o-gemini", slide: "outils", name: "Gemini", url: "https://gemini.google.com/" },
  { id: "o-chatgpt", slide: "outils", name: "ChatGPT", url: "https://chatgpt.com/" },
  { id: "o-canva", slide: "outils", name: "Canva", url: "https://www.canva.com/" },
  { id: "o-shopify", slide: "outils", name: "Shopify", url: "https://admin.shopify.com/", icon: "shopify.com" },
  { id: "o-stripe", slide: "outils", name: "Stripe", url: "https://dashboard.stripe.com/" },
  { id: "o-drive", slide: "outils", name: "Drive", url: "https://drive.google.com/", icon: "https://ssl.gstatic.com/images/branding/product/2x/drive_2020q4_48dp.png" },
  { id: "o-agenda", slide: "outils", name: "Agenda", url: "https://calendar.google.com/", icon: "https://ssl.gstatic.com/images/branding/product/2x/calendar_2020q4_48dp.png" },
  { id: "o-onedrive", slide: "outils", name: "OneDrive", url: "https://www.office.com/" },
  { id: "o-whatsapp", slide: "outils", name: "WhatsApp", url: "https://web.whatsapp.com/", icon: "whatsapp.com" },
  { id: "o-instagram", slide: "outils", name: "Instagram", url: "https://www.instagram.com/" },
  { id: "o-tiktok", slide: "outils", name: "TikTok Studio", url: "https://www.tiktok.com/tiktokstudio" },
  { id: "o-youtube", slide: "outils", name: "YouTube Studio", url: "https://studio.youtube.com/", icon: "youtube.com" },
  { id: "o-meta", slide: "outils", name: "Meta Business", url: "https://business.facebook.com/" },
  { id: "o-elevenlabs", slide: "outils", name: "ElevenLabs", url: "https://elevenlabs.io/app" },
  { id: "o-github", slide: "outils", name: "GitHub", url: "https://github.com/" },
];

// Icône : favicon public pour les grands services, monogramme pour le reste
// (adresses internes, IP, sous-domaines techniques : rien n'est envoyé à un tiers).
export function iconFor(url: string, icon?: string): string | null {
  if (icon) return /^https:\/\//.test(icon) ? icon : `https://www.google.com/s2/favicons?domain=${icon}&sz=128`;
  try {
    const u = new URL(url, "https://x.invalid");
    if (u.hostname === "x.invalid" || /sslip\.io$|nip\.io$|^\d+\.\d+\.\d+\.\d+$|localhost/.test(u.hostname)) return null;
    return `https://www.google.com/s2/favicons?domain=${u.hostname}&sz=128`;
  } catch {
    return null;
  }
}

export function hostOf(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    return /sslip\.io$|nip\.io$/.test(h) ? "Serveur FAUCONDEV" : h;
  } catch { return url.startsWith("/") ? "FAMAL" : url; }
}

// Monogramme : initiales des mots (FOMO.DESK → FD), sinon les deux premières lettres.
export function monogram(name: string): string {
  const words = name.split(/[\s.\-_/]+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const w = words[0] || "?";
  return w.length > 1 ? w[0].toUpperCase() + w[1].toLowerCase() : w.toUpperCase();
}
