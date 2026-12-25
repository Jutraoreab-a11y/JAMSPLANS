import { admin, json, viewer } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

const SLIDES = ["business", "outils", "upgrade"];
const cleanUrl = (u: string) => {
  const s = u.trim();
  const full = /^https?:\/\//i.test(s) ? s : "https://" + s;
  try { const x = new URL(full); return x.protocol === "https:" || x.protocol === "http:" ? x.toString() : null; } catch { return null; }
};

export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ apps: null });
  const list = (cols: string) => db.from("faml_apps").select(cols).eq("user_id", v.id).order("pos");
  let { data, error } = await list("id,slide,name,url,pos,icon,icon_fill");
  if (error) ({ data, error } = await list("id,slide,name,url,pos")); // base sans les colonnes d'icône
  if (error) return json({ apps: null, error: error.message }); // table absente : le navigateur garde sa copie locale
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
  if (!SLIDES.includes(b.slide) || !url || !name) return json({ error: "Nom, lien ou slide invalide" }, 400);
  const { data, error } = await db.from("faml_apps").insert({ user_id: v.id, slide: b.slide, name, url, pos: Number(b.pos) || 0 }).select("id,slide,name,url,pos").single();
  if (error) return json({ error: error.message }, 500);
  return json({ app: data });
}

export async function DELETE(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!db || !id) return json({ error: "Requête invalide" }, 400);
  const { error } = await db.from("faml_apps").delete().eq("id", id).eq("user_id", v.id);
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
}
