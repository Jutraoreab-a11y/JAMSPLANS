import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "crypto";

// Accès serveur de FAMAL : la clé service_role ne quitte jamais le serveur.
const URL_ = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export function admin(): SupabaseClient | null {
  if (!URL_ || !SERVICE) return null;
  return createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type Viewer = { id: string; owner: boolean };

// Vérifie le jeton envoyé par le navigateur (jamais un id fourni par le client).
export async function viewer(req: Request): Promise<Viewer | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token || !URL_) return null;
  const auth = createClient(URL_, ANON || SERVICE, { auth: { persistSession: false } });
  const { data, error } = await auth.auth.getUser(token);
  if (error || !data.user) return null;
  const db = admin();
  let owner = false;
  if (db) {
    const { data: row } = await db.from("faml_owner").select("user_id").eq("user_id", data.user.id).maybeSingle();
    owner = !!row;
  }
  return { id: data.user.id, owner };
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
