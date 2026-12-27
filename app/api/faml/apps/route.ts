import { admin, json, viewer } from "../../../../lib/faml-server";
import { iconeOfficielle } from "../../../../lib/faml-net";
import { cleanUrl } from "../../../../lib/faml-url";
export const dynamic = "force-dynamic";

const SLIDES = ["business", "outils", "upgrade"];
const COLS = "id,slide,name,url,pos,icon,icon_fill,cat";
const cleanCat = (c: unknown) => String(c || "").trim().slice(0, 30) || null;

export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ apps: null });
  const { data, error } = await db.from("faml_apps").select(COLS).eq("user_id", v.id).order("pos").order("created_at");
  if (error) return json({ apps: null, error: "Liens indisponibles" }); // le navigateur garde sa copie locale
  return json({ apps: data });
}

export async function POST(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const b = await req.json().catch(() => ({}));
  const url = cleanUrl(String(b.url || ""));
  const name = String(b.name || "").trim().slice(0, 40);
  if (!SLIDES.includes(b.slide) || !url || !name) return json({ error: "Nom ou lien invalide." }, 400);
  const { count } = await db.from("faml_apps").select("id", { count: "exact", head: true }).eq("user_id", v.id);
  if ((count || 0) >= 300) return json({ error: "300 liens au maximum." }, 400);
  const ic = await iconeOfficielle(url).catch(() => null);
  const { data, error } = await db.from("faml_apps").insert({ user_id: v.id, slide: b.slide, name, url, cat: cleanCat(b.cat), pos: Number(b.pos) || 0, ...(ic || {}) }).select(COLS).single();
  if (error) return json({ error: "Ajout impossible, réessaie." }, 500);
  return json({ app: data });
}

// Modifier un lien : l'icône est relue seulement si l'adresse change.
export async function PATCH(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const b = await req.json().catch(() => ({}));
  const url = cleanUrl(String(b.url || ""));
  const name = String(b.name || "").trim().slice(0, 40);
  if (!b.id || !url || !name) return json({ error: "Nom ou lien invalide." }, 400);
  const { data: old } = await db.from("faml_apps").select("url,icon").eq("id", String(b.id)).eq("user_id", v.id).maybeSingle();
  if (!old) return json({ error: "Lien introuvable." }, 404);
  const neuve = old.url !== url || !old.icon ? await iconeOfficielle(url).catch(() => null) : undefined;
  const icone = neuve === undefined ? {} : neuve || { icon: null, icon_fill: false };
  const { data, error } = await db.from("faml_apps").update({ name, url, cat: cleanCat(b.cat), ...icone }).eq("id", String(b.id)).eq("user_id", v.id).select(COLS).single();
  if (error) return json({ error: "Modification impossible, réessaie." }, 500);
  return json({ app: data });
}

export async function DELETE(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!db || !id) return json({ error: "Requête invalide" }, 400);
  const { error } = await db.from("faml_apps").delete().eq("id", id).eq("user_id", v.id);
  if (error) return json({ error: "Suppression impossible, réessaie." }, 500);
  return json({ ok: true });
}
