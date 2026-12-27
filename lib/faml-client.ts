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
export type App = { id: string; slide: Slide; name: string; url: string; builtin?: boolean; note?: string; icon?: string | null; icon_fill?: boolean; mono?: string; owner?: boolean; cat?: string | null };

// Ordre des catégories proposées. Une autre, écrite à la main, se range après.
export const CATS: Record<Slide, string[]> = {
  business: ["SaaS", "Marques", "Services"],
  outils: ["Création", "IA", "Trading", "Vente", "Réseaux", "Organisation", "Veille", "Code"],
  upgrade: [],
};

// Applications fournies d'office. Tout compte démarre avec JamsPlans et les outils de langue ;
// le reste (owner: true) n'apparaît que pour le propriétaire. Les autres comptes posent leurs propres liens.
// Le dépôt est public : les liens personnels et business vivent dans la base ou dans le navigateur.
export const BUILTIN: App[] = [
  { id: "b-jamsplans", slide: "upgrade", name: "JamsPlans", url: "/jamsplans", note: "Agenda", icon: "/icons/jamsplans.svg", icon_fill: true },
  { id: "b-langue", slide: "upgrade", name: "Anglais", url: "/langue", note: "Langues", icon: "/icons/avion.svg", icon_fill: true },
  { id: "b-duolingo", slide: "upgrade", name: "Duolingo", url: "https://www.duolingo.com/learn", note: "Leçon du jour", icon: "/icons/duolingo.png", icon_fill: true },
  { id: "b-permis", slide: "upgrade", name: "Permis", url: "/permis", note: "Code et pratique", icon: "/icons/volant.svg", icon_fill: true, owner: true },

  { id: "o-gmail", slide: "outils", cat: "Organisation", name: "Gmail", url: "https://mail.google.com/", icon: "/icons/gmail.png", owner: true },
  { id: "o-outlook", slide: "outils", cat: "Organisation", name: "Outlook", url: "https://outlook.office.com/mail/", icon: "/icons/outlook.png", icon_fill: true, owner: true },
  { id: "o-claude", slide: "outils", cat: "IA", name: "Claude", url: "https://claude.ai/", icon: "/icons/claude.png", icon_fill: true, owner: true },
  { id: "o-gemini", slide: "outils", cat: "IA", name: "Gemini", url: "https://gemini.google.com/", icon: "/icons/gemini.png", owner: true },
  { id: "o-chatgpt", slide: "outils", cat: "IA", name: "ChatGPT", url: "https://chatgpt.com/", icon: "/icons/chatgpt.png", icon_fill: true, owner: true },
  { id: "o-canva", slide: "outils", cat: "Création", name: "Canva", url: "https://www.canva.com/", icon: "/icons/canva.png", icon_fill: true, owner: true },
  { id: "o-shopify", slide: "outils", cat: "Vente", name: "Shopify", url: "https://admin.shopify.com/", icon: "/icons/shopify.png", owner: true },
  { id: "o-stripe", slide: "outils", cat: "Vente", name: "Stripe", url: "https://dashboard.stripe.com/", icon: "/icons/stripe.png", icon_fill: true, owner: true },
  { id: "o-drive", slide: "outils", cat: "Organisation", name: "Google Drive", url: "https://drive.google.com/", icon: "/icons/drive.png", owner: true },
  { id: "o-agenda", slide: "outils", cat: "Organisation", name: "Google Agenda", url: "https://calendar.google.com/", icon: "/icons/agenda.png", owner: true },
  { id: "o-onedrive", slide: "outils", cat: "Organisation", name: "Microsoft 365", url: "https://www.office.com/", icon: "/icons/microsoft.svg", owner: true },
  { id: "o-whatsapp", slide: "outils", cat: "Réseaux", name: "WhatsApp", url: "https://web.whatsapp.com/", icon: "/icons/whatsapp.png", owner: true },
  { id: "o-instagram", slide: "outils", cat: "Réseaux", name: "Instagram", url: "https://www.instagram.com/", icon: "/icons/instagram.png", icon_fill: true, owner: true },
  { id: "o-tiktok", slide: "outils", cat: "Réseaux", name: "TikTok Studio", url: "https://www.tiktok.com/tiktokstudio", icon: "/icons/tiktok.png", icon_fill: true, owner: true },
  { id: "o-youtube", slide: "outils", cat: "Réseaux", name: "YouTube Studio", url: "https://studio.youtube.com/", icon: "/icons/youtube.png", owner: true },
  { id: "o-meta", slide: "outils", cat: "Vente", name: "Meta Business Suite", url: "https://business.facebook.com/", icon: "/icons/meta.png", owner: true },
  { id: "o-elevenlabs", slide: "outils", cat: "Création", name: "ElevenLabs", url: "https://elevenlabs.io/app", icon: "/icons/elevenlabs.png", icon_fill: true, owner: true },
  { id: "o-github", slide: "outils", cat: "Code", name: "GitHub", url: "https://github.com/", icon: "/icons/github.png", icon_fill: true, owner: true },
  { id: "o-tradingview", slide: "outils", cat: "Trading", name: "TradingView", url: "https://www.tradingview.com/chart/", icon: "/icons/tradingview.png", icon_fill: true, owner: true },
  { id: "o-xtb", slide: "outils", cat: "Trading", name: "XTB", url: "https://www.xtb.com/fr", icon: "/icons/xtb.png", icon_fill: true, owner: true },
  { id: "o-trends", slide: "outils", cat: "Veille", name: "Google Trends", url: "https://trends.google.com/trending?geo=FR", icon: "/icons/trends.png", owner: true },
  { id: "o-notes", slide: "outils", cat: "Organisation", name: "Notes", url: "notes://", note: "Sur ton Mac", icon: "/icons/notes.png", icon_fill: true, owner: true },
];

// L'app Notes a une adresse différente sur iPhone et sur Mac.
export const lienDe = (url: string) => (/^notes:/.test(url) && /iPhone|iPad/.test(navigator.userAgent) ? url.replace(/^notes:/, "mobilenotes:") : url);

// Icône : favicon public pour les grands services, monogramme pour le reste
// (adresses internes, IP, sous-domaines techniques : rien n'est envoyé à un tiers).
export function iconFor(url: string, icon?: string | null): string | null {
  if (icon) return /^(https:\/\/|\/|data:image\/)/.test(icon) ? icon : `https://www.google.com/s2/favicons?domain=${icon}&sz=128`;
  try {
    const u = new URL(url, "https://x.invalid");
    if (!/^https?:$/.test(u.protocol) || u.hostname === "x.invalid" || /sslip\.io$|nip\.io$|^\d+\.\d+\.\d+\.\d+$|localhost/.test(u.hostname)) return null;
    return `https://www.google.com/s2/favicons?domain=${u.hostname}&sz=128`;
  } catch {
    return null;
  }
}

export function hostOf(url: string): string {
  try {
    if (!/^https?:/.test(url)) return url.startsWith("/") ? "FAMAL" : "";
    const h = new URL(url).hostname.replace(/^www\./, "");
    return /sslip\.io$|nip\.io$/.test(h) ? "" : h;
  } catch { return url.startsWith("/") ? "FAMAL" : url; }
}

// Monogramme : initiales des mots (FOMO.DESK → FD), sinon les deux premières lettres.
export function monogram(name: string): string {
  const words = name.split(/[\s.\-_/]+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  const w = words[0] || "?";
  return w.length > 1 ? w[0].toUpperCase() + w[1].toLowerCase() : w.toUpperCase();
}

// Prénom du compte : métadonnées (inscription ou Google), sinon profil JamsPlans, sinon mémoire du navigateur.
export async function firstNameOf(user: { id: string; user_metadata?: Record<string, unknown> }): Promise<string> {
  const m = user.user_metadata || {};
  const direct = (m.first_name || m.given_name || (typeof m.full_name === "string" ? m.full_name.split(" ")[0] : "") || (typeof m.name === "string" ? m.name.split(" ")[0] : "")) as string;
  if (direct && String(direct).trim()) return String(direct).trim();
  try {
    const { data } = (await sb()?.from("profiles").select("first_name").eq("id", user.id).maybeSingle()) || { data: null };
    const n = (data as { first_name?: string } | null)?.first_name;
    if (n && n.trim()) return n.trim();
  } catch { /* profil absent */ }
  try { const c = JSON.parse(localStorage.getItem("famal_first_name") || "null"); if (c && c.id === user.id && c.name) return String(c.name); } catch { /* rien */ }
  return "";
}

// Après connexion, revenir à la page demandée (une seule connexion pour tout FAMAL).
export function nextPath(): string | null {
  try {
    const q = new URLSearchParams(window.location.search);
    const n = q.get("suite") || (q.get("connexion") ? "/" + q.get("connexion") : null);
    return n && /^\/[a-z0-9/_-]*$/i.test(n) && n !== "/" ? n : null;
  } catch { return null; }
}
