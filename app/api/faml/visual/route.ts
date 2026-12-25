import { admin, json, viewer } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

// Visual board : une image privée par compte. Jamais d'adresse publique : il faut la session du compte.
const MAX = 8_000_000; // caractères base64, soit environ 6 Mo d'image

export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const { data, error } = await db.from("faml_visuals").select("data,width,height,updated_at").eq("user_id", v.id).maybeSingle();
  if (error) return json({ error: "Visual board indisponible" }, 503);
  return json({ visual: data });
}

export async function PUT(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const b = await req.json().catch(() => ({}));
  const data = String(b.data || "");
  const width = Math.round(Number(b.width)), height = Math.round(Number(b.height));
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data) || !(width > 0 && height > 0 && width <= 6000 && height <= 6000)) return json({ error: "Image invalide" }, 400);
  if (data.length > MAX) return json({ error: "Image trop lourde" }, 413);
  const { error } = await db.from("faml_visuals").upsert({ user_id: v.id, data, width, height, updated_at: new Date().toISOString() });
  if (error) return json({ error: "Enregistrement impossible, réessaie." }, 500);
  return json({ ok: true });
}

export async function DELETE(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  const db = admin();
  if (!db) return json({ error: "Base indisponible" }, 503);
  const { error } = await db.from("faml_visuals").delete().eq("user_id", v.id);
  if (error) return json({ error: "Suppression impossible, réessaie." }, 500);
  return json({ ok: true });
}
