import http from "http";
import https from "https";
import net from "net";
import dns from "dns";

// Lecture d'adresses fournies par un compte (icône d'un lien, état d'un site).
// Le contrôle se fait au moment de la connexion : aucune adresse interne n'est joignable, même par redirection.
const prive = new net.BlockList();
for (const [a, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as [string, number][]) prive.addSubnet(a, n, "ipv4");
for (const [a, n] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96], ["2002::", 16]] as [string, number][]) prive.addSubnet(a, n, "ipv6");
const interdite = (ip: string) => {
  const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (v4) return prive.check(v4, "ipv4");
  if (/^::ffff:/i.test(ip)) return true;
  return prive.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4");
};
const lookup = ((host: string, opts: dns.LookupAllOptions, cb: (e: Error | null, a?: unknown, f?: number) => void) => {
  dns.lookup(host, { ...opts, all: true }, (e, list) => {
    if (e) return cb(e);
    const l = list as unknown as dns.LookupAddress[];
    if (!l.length || l.some((x) => interdite(x.address))) return cb(new Error("adresse interdite"));
    if (opts.all) cb(null, l); else cb(null, l[0].address, l[0].family);
  });
}) as unknown as net.LookupFunction;

export type Reponse = { status: number; type: string; body: Buffer; url: string };
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

export function lire(adresse: string, o: { max: number; delai?: number; sauts?: number; tronquer?: boolean }): Promise<Reponse> {
  return new Promise((ok, ko) => {
    let u: URL;
    try { u = new URL(adresse); } catch { return ko(new Error("adresse invalide")); }
    const hote = u.hostname.replace(/^\[|\]$/g, "");
    if (!/^https?:$/.test(u.protocol) || u.port || u.username || (net.isIP(hote) && interdite(hote))) return ko(new Error("adresse interdite"));
    const fin = setTimeout(() => req.destroy(new Error("délai dépassé")), o.delai ?? 6000);
    const req = (u.protocol === "https:" ? https : http).get(u, { lookup, headers: { "user-agent": UA, accept: "*/*", "accept-language": "fr,en;q=0.7", "accept-encoding": "identity" } }, (r) => {
      const status = r.statusCode || 0;
      if (status >= 300 && status < 400 && r.headers.location) {
        r.resume(); clearTimeout(fin);
        if ((o.sauts ?? 5) <= 0) return ko(new Error("trop de redirections"));
        let suite: string;
        try { suite = new URL(r.headers.location, u).toString(); } catch { return ko(new Error("redirection invalide")); }
        return lire(suite, { ...o, sauts: (o.sauts ?? 5) - 1 }).then(ok, ko);
      }
      const bouts: Buffer[] = []; let taille = 0;
      const rendre = () => { clearTimeout(fin); ok({ status, type: String(r.headers["content-type"] || ""), body: Buffer.concat(bouts), url: u.toString() }); };
      r.on("data", (d: Buffer) => {
        taille += d.length;
        if (taille > o.max) { if (o.tronquer) { rendre(); req.destroy(); } else { clearTimeout(fin); req.destroy(); ko(new Error("trop lourd")); } return; }
        bouts.push(d);
      });
      r.on("end", rendre); r.on("error", ko);
    });
    req.on("error", (e) => { clearTimeout(fin); ko(e); });
  });
}

// Type réel du fichier, d'après ses premiers octets.
function image(b: Buffer): string | null {
  if (b.length < 40) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.toString("latin1", 0, 3) === "GIF") return "image/gif";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (b.readUInt32BE(0) === 0x00000100) return "image/x-icon";
  if (/<svg[\s>]/i.test(b.toString("utf8", 0, 1500))) return "image/svg+xml";
  return null;
}

export type Icone = { icon: string; icon_fill: boolean };

// Icône officielle d'un site : celle déclarée dans sa page (la plus nette d'abord), sinon /favicon.ico.
export async function iconeOfficielle(adresse: string): Promise<Icone | null> {
  let hote = "";
  try { const u = new URL(adresse); if (!/^https?:$/.test(u.protocol)) return null; hote = u.hostname; } catch { return null; }
  // Les pages Microsoft demandent une connexion avant de donner leur icône.
  if (/(^|\.)(microsoft\.com|cloud\.microsoft|office\.com|microsoft365\.com)$/.test(hote) && !/^outlook\./.test(hote)) return { icon: "/icons/microsoft.svg", icon_fill: false };
  const pistes: { url: string; note: number; fill: boolean }[] = [];
  let base = adresse;
  try {
    const p = await lire(adresse, { max: 400_000, tronquer: true });
    base = p.url;
    for (const [tag] of p.body.toString("utf8").matchAll(/<link\b[^>]*>/gi)) {
      const at = (n: string) => tag.match(new RegExp(`\\b${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"))?.slice(1).find((x) => x !== undefined) ?? "";
      const rel = at("rel").toLowerCase(), href = at("href").replace(/&amp;/g, "&");
      if (!href || href.startsWith("data:") || !/(^|\s)(shortcut icon|icon|apple-touch-icon(-precomposed)?)(\s|$)/.test(rel)) continue;
      const apple = rel.includes("apple");
      const px = Math.max(0, ...(at("sizes").match(/\d+/g) || []).map(Number));
      const svg = /svg/i.test(at("type") + href);
      try { pistes.push({ url: new URL(href, base).toString(), note: apple ? 1000 + px : svg ? 900 : Math.min(px, 512), fill: apple }); } catch { /* lien invalide */ }
    }
  } catch { /* page illisible : on tente /favicon.ico */ }
  try { pistes.push({ url: new URL("/favicon.ico", base).toString(), note: -1, fill: false }); } catch { /* rien */ }
  for (const x of pistes.sort((a, b) => b.note - a.note).slice(0, 4)) {
    try {
      const r = await lire(x.url, { max: 150_000, delai: 5000 });
      const type = r.status === 200 ? image(r.body) : null;
      if (type) return { icon: `data:${type};base64,${r.body.toString("base64")}`, icon_fill: x.fill };
    } catch { /* piste suivante */ }
  }
  return null;
}

export type Etat = { ok: boolean; code: number };
const vus = new Map<string, { at: number; p: Promise<Etat> }>();
// Une page protégée (401, 403, 429) répond : le site est en ligne. Une panne est confirmée par un second essai.
async function tester(url: string): Promise<Etat> {
  const un = async (): Promise<Etat> => {
    try { const r = await lire(url, { max: 2000, tronquer: true, delai: 9000 }); return { ok: r.status < 400 || [401, 403, 405, 429].includes(r.status), code: r.status }; }
    catch { return { ok: false, code: 0 }; }
  };
  const a = await un();
  if (a.ok) return a;
  await new Promise((r) => setTimeout(r, 2000));
  return un();
}
export function etatSite(url: string): Promise<Etat> {
  const v = vus.get(url);
  if (v && Date.now() - v.at < 4 * 60_000) return v.p;
  if (vus.size > 300) vus.clear();
  const p = tester(url);
  vus.set(url, { at: Date.now(), p });
  return p;
}
