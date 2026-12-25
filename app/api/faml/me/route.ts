import { json, viewer } from "../../../../lib/faml-server";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const v = await viewer(req);
  if (!v) return json({ error: "Session manquante" }, 401);
  return json({ owner: v.owner });
}
