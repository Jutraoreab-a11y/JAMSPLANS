import { admin, json, viewer } from "../../../../lib/faml-server";
import { iconeOfficielle } from "../../../../lib/faml-net";
import { cleanUrl } from "../../../../lib/faml-url";
export const dynamic = "force-dynamic";

// Réglages du compte : applications d'origine retirées (hidden) ou modifiées (over), et vision.
type Over = Record<string, { name: string; url: string; cat: string | null; icon?: string | null; icon_fill?: boolean }>;
const texte = (x: unknown, n: number) => String(x ?? "").replace(/\u0000/g, "").trim().slice(0, n);
const idOk = (x: unknown): x is string => typeof x === "string" && /^[a-z]-[a-z0-9]{1,30}$/.test(x);

export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const { data, error } = (await admin()?.from("faml_prefs").select("key,value").eq("user_id", v.id)) || { data: null, error: true };
  if (error) return json({ error: "Réglages indisponibles" }, 503);
  return json({ prefs: Object.fromEntries((data || []).map((r) => [r.key, r.value])) });
}

export async function PUT(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const b = await req.json().catch(() => ({}));
  let value: unknown;
  if (b.key === "hidden" && Array.isArray(b.value)) value = [...new Set(b.value.filter(idOk))].slice(0, 100);
  else if (b.key === "vision" && b.value) value = { vision: texte(b.value.vision, 12000), efforts: (Array.isArray(b.value.efforts) ? b.value.efforts : []).map((x: unknown) => texte(x, 300)).filter(Boolean).slice(0, 30) };
  else if (b.key === "mails" && b.value) value = { notifs: b.value.notifs !== false };
  // Avis donnés dans Vision : objectifs gardés malgré la suggestion, idées écartées.
  else if (b.key === "avis" && b.value) { const l = (x: unknown) => [...new Set((Array.isArray(x) ? x : []).map((y) => texte(y, 60)).filter(Boolean))].slice(-200); value = { gardes: l(b.value.gardes), ecartes: l(b.value.ecartes) }; }
  else if (b.key === "over" && b.value) {
    const { id, name, url, cat } = b.value;
    const u = cleanUrl(String(url || "")), n = texte(name, 40);
    if (!idOk(id) || !u || !n) return json({ error: "Nom ou lien invalide." }, 400);
    const { data: row } = await db.from("faml_prefs").select("value").eq("user_id", v.id).eq("key", "over").maybeSingle();
    const over = (row?.value || {}) as Over;
    const ic = b.value.icone ? await iconeOfficielle(u).catch(() => null) : over[id]?.icon && over[id].url === u ? { icon: over[id].icon!, icon_fill: !!over[id].icon_fill } : undefined;
    over[id] = { name: n, url: u, cat: texte(cat, 30) || null, ...(ic === undefined ? {} : ic || { icon: null, icon_fill: false }) };
    value = over;
  } else return json({ error: "Réglage invalide" }, 400);
  const { error } = await db.from("faml_prefs").upsert({ user_id: v.id, key: b.key, value, updated_at: new Date().toISOString() });
  if (error) return json({ error: "Enregistrement impossible, réessaie." }, 500);
  return json({ value });
}
