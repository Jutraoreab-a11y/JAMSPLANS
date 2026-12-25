"use client";
import { useEffect, useState } from "react";
import { sb } from "../../lib/faml-client";

// Page d'entrée de FAMAL, volontairement simple : logo, nom, groupe et poste, connexion.
// Tout le reste (marchés, actualités, journal, moodboard) est dans le tableau de bord.

type Identity = { group?: string; name?: string; role?: string } | null;

export default function Landing({ initialError = "", checking = false }: { initialError?: string; checking?: boolean }) {
  const [id, setId] = useState<Identity>(null);

  useEffect(() => {
    fetch("/api/faml/public").then((r) => (r.ok ? r.json() : null)).then((d) => setId(d?.identity || null)).catch(() => setId(null));
  }, []);

  return (
    <div className="fl fl-simple">
      <div className="f-ambient" aria-hidden />
      <main className="fl-center">
        <div className="fl-id">
          <img className="f-logo fl-big" src="/faml-logo.jpg" width={168} height={168} alt="" />
          <h1 className="fl-word">FAMAL</h1>
          <p className="fl-group">{id?.group || "\u00a0"}</p>
          <p className="fl-who">{id?.name ? <>{id.name}{id.role && <span> · {id.role}</span>}</> : "\u00a0"}</p>
        </div>
        <Login initialError={initialError} checking={checking} />
      </main>
      <footer className="fl-foot-simple">{id?.group ? id.group + " · " : ""}FAMAL · accès privé</footer>
    </div>
  );
}

function Login({ initialError, checking }: { initialError: string; checking: boolean }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [mailOpen, setMailOpen] = useState(false);
  const [first, setFirst] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState<"" | "google" | "mail">("");

  async function google() {
    setError(""); setInfo("");
    const c = sb();
    if (!c) return setError("Connexion indisponible pour le moment.");
    setBusy("google");
    const q = new URLSearchParams(window.location.search);
    const suite = q.get("suite") || (q.get("connexion") ? "/" + q.get("connexion") : "");
    const back = window.location.origin + "/?google=1" + (suite ? "&suite=" + encodeURIComponent(suite) : "");
    const { error: err } = await c.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back } });
    if (err) { setBusy(""); setError(err.message); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setInfo("");
    const c = sb();
    if (!c) return setError("Connexion indisponible pour le moment.");
    setBusy("mail");
    if (mode === "in") {
      const { error: err } = await c.auth.signInWithPassword({ email: email.trim(), password });
      setBusy("");
      if (err) setError(/invalid login credentials/i.test(err.message) ? "Adresse mail ou mot de passe incorrect." : /email not confirmed/i.test(err.message) ? "Confirme d'abord ton adresse mail (regarde ta boîte mail)." : err.message);
      else setPassword("");
    } else {
      if (!first.trim()) { setBusy(""); return setError("Écris ton prénom."); }
      if (password.length < 8) { setBusy(""); return setError("Le mot de passe doit faire au moins 8 caractères."); }
      const { data, error: err } = await c.auth.signUp({ email: email.trim(), password, options: { data: { first_name: first.trim() }, emailRedirectTo: window.location.origin + "/" } });
      setBusy("");
      if (err) return setError(/already registered/i.test(err.message) ? "Un compte existe déjà avec cette adresse : connecte-toi." : err.message);
      if (!data.session) setInfo("Compte créé. Ouvre le mail de confirmation, puis reviens te connecter.");
    }
  }

  async function forgot() {
    setError(""); setInfo("");
    if (!email.trim()) return setError("Écris ton adresse mail, puis clique sur « Mot de passe oublié ».");
    const { error: err } = (await sb()?.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + "/nouveau-mot-de-passe" })) || { error: null };
    if (err) setError(err.message);
    else setInfo("Si un compte existe pour cette adresse, un mail de réinitialisation vient de partir.");
  }

  return (
    <div className="fl-login glass" id="fl-login" aria-busy={checking}>
      <h2>{mode === "in" ? "Entrer" : "Créer un compte"}</h2>
      <p>{mode === "in" ? "Une seule connexion ouvre tout : tableau de bord, JamsPlans, langues et journal." : "Ton espace démarre vierge, avec JamsPlans et les outils de langue. Tu y poses ensuite tes propres liens."}</p>
      <div className="fl-card">
        <button className="f-btn f-primary fl-google" type="button" onClick={google} disabled={!!busy || checking}>
          <svg aria-hidden width="18" height="18" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
          {busy === "google" ? "Ouverture de Google…" : "Continuer avec Google"}
        </button>
        {!mailOpen ? (
          <button type="button" className="f-btn f-ghost" onClick={() => setMailOpen(true)}>{mode === "in" ? "Se connecter avec une adresse mail" : "S'inscrire avec une adresse mail"}</button>
        ) : (
          <>
            <div className="fl-or">ou</div>
            <form className="fl-form" onSubmit={submit}>
              {mode === "up" && <>
                <label className="f-label" htmlFor="fl-first">Prénom</label>
                <input id="fl-first" className="f-input" autoComplete="given-name" required value={first} onChange={(e) => setFirst(e.target.value)} autoFocus />
              </>}
              <label className="f-label" htmlFor="fl-mail">Adresse mail</label>
              <input id="fl-mail" className="f-input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={mode === "in"} />
              <label className="f-label" htmlFor="fl-pass">Mot de passe</label>
              <input id="fl-pass" className="f-input" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} required value={password} onChange={(e) => setPassword(e.target.value)} />
              <button className="f-btn f-ghost" type="submit" disabled={!!busy}>{busy === "mail" ? "Un instant…" : mode === "in" ? "Se connecter" : "Créer mon compte"}</button>
              {mode === "in" && <div className="fl-form-foot"><button type="button" className="f-link" onClick={forgot}>Mot de passe oublié ?</button></div>}
            </form>
          </>
        )}
        <p className="fl-msg err" role="alert">{error}</p>
        {info && <p className="fl-msg" role="status">{info}</p>}
        <p className="fl-msg" style={{ textAlign: "center" }}>
          {mode === "in" ? "Pas encore de compte ? " : "Déjà un compte ? "}
          <button type="button" className="f-link" onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(""); setInfo(""); }}>{mode === "in" ? "Créer un compte" : "Se connecter"}</button>
        </p>
      </div>
    </div>
  );
}
