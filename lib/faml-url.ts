// Adresse acceptée pour une application : un site, une page de FAMAL, ou l'app Notes du Mac.
export function cleanUrl(u: string): string | null {
  const s = u.trim().slice(0, 2000);
  if (/^(notes|applenotes):(\/\/)?[\w\-/?=&%.]*$/i.test(s) || /^\/[a-z0-9/_-]*$/i.test(s) && !s.startsWith("//")) return s;
  const full = /^https?:\/\//i.test(s) ? s : "https://" + s;
  try {
    const x = new URL(full);
    return (x.protocol === "https:" || x.protocol === "http:") && x.hostname.includes(".") && !x.username ? x.toString() : null;
  } catch { return null; }
}
