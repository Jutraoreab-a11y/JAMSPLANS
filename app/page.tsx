"use client";

import { Car, Compass, Globe, Smartphone, Target, TrendingUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createClient, type User } from "@supabase/supabase-js";
import "./hub.css";

// Même compte et même session que JamsPlans (même URL Supabase = même stockage de session).
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = SUPABASE_URL && SUPABASE_ANON_KEY ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: false } }) : null;

// Page d'accueil « FAMAL » : un bouton par module.
//  - JamsPlans    -> /jamsplans   (app/jamsplans/page.tsx)
//  - JAMAL PERMIS -> /permis      (public/permis.html, via rewrite dans next.config.js)
//  - Langue       -> /langue      (public/langue.html, via rewrite dans next.config.js)
// Un seul compte (Supabase, celui de JamsPlans) ouvre tous les modules : connecté = tout est débloqué.
export default function Home() {
  const [today, setToday] = useState("");
  const [toast, setToast] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // undefined = on vérifie encore la session, null = pas connecté
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState("");
  const [firstName, setFirstName] = useState("");

  useEffect(() => {
    // Les liens de Supabase (mot de passe oublié, confirmation d'email) renvoient
    // à la racine du site : on les transmet à JamsPlans, qui sait les traiter.
    const { hash, search } = window.location;
    // Retour de Google : la session arrive dans l'adresse, on l'enregistre puis on nettoie l'adresse.
    const google = new URLSearchParams(search).has("google");
    const retour = new URLSearchParams(hash.slice(1));
    if (google) window.history.replaceState(null, "", window.location.pathname);
    const access_token = google ? retour.get("access_token") : null;
    const refresh_token = google ? retour.get("refresh_token") : null;
    if (google && !(access_token && refresh_token)) setError(retour.get("error_description") || "La connexion Google n'a pas abouti. Réessaie.");
    if (!google && (/access_token|type=recovery|error_description|error_code/.test(hash) || /[?&]code=/.test(search))) {
      window.location.replace((/type=recovery|error_code|error_description/.test(hash) ? "/nouveau-mot-de-passe" : "/jamsplans") + search + hash);
      return;
    }
    setToday(
      new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })
    );

    const wanted = new URLSearchParams(search).get("connexion");
    if (wanted === "permis") notify("Connecte-toi pour ouvrir JAMAL PERMIS.");
    if (wanted === "langue") notify("Connecte-toi pour ouvrir Langue.");

    if (!supabase) { setUser(null); return; } // Supabase non configuré : pas de compte possible
    let alive = true;
    const session = access_token && refresh_token ? supabase.auth.setSession({ access_token, refresh_token }) : supabase.auth.getSession();
    session.then(({ data, error: err }) => {
      if (!alive) return;
      setUser(data.session?.user ?? null);
      if (google && err) setError("La connexion Google n'a pas abouti. Réessaie.");
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setUser(session?.user ?? null);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Prénom pour l'accueil : d'abord celui enregistré à l'inscription, sinon celui du profil JamsPlans.
  useEffect(() => {
    if (!user) { setFirstName(""); return; }
    const meta = (user.user_metadata?.first_name as string | undefined)?.trim();
    const remember = (name: string) => {
      try { localStorage.setItem("famal_first_name", JSON.stringify({ id: user.id, name })); } catch { /* sans stockage, pas grave */ }
    };
    if (meta) { setFirstName(meta); remember(meta); return; }
    let alive = true;
    supabase
      ?.from("profiles")
      .select("first_name")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        const n = (data?.first_name as string | undefined)?.trim();
        if (alive && n) { setFirstName(n); remember(n); }
      });
    return () => { alive = false; };
  }, [user]);

  const locked = user === null; // connecté = false ; en cours de vérification = on laisse passer

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setInfo("");
    if (!supabase) { setBusy(false); setError("Connexion indisponible pour le moment."); return; }
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) {
      setError(
        /invalid login credentials/i.test(err.message)
          ? "Adresse mail ou mot de passe incorrect."
          : /email not confirmed/i.test(err.message)
          ? "Confirme d'abord ton adresse mail (regarde ta boîte mail)."
          : err.message
      );
    } else setPassword("");
  }

  async function signInGoogle() {
    setError("");
    setInfo("");
    if (!supabase) { setError("Connexion indisponible pour le moment."); return; }
    setBusy(true);
    const { error: err } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin + "/?google=1" } });
    if (err) { setBusy(false); setError(err.message); }
  }

  async function forgot() {
    setError("");
    setInfo("");
    if (!email.trim()) { setError("Écris ton adresse mail ci-dessus, puis clique sur « Mot de passe oublié »."); return; }
    if (!supabase) { setError("Connexion indisponible pour le moment."); return; }
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + "/nouveau-mot-de-passe" });
    if (err) setError(err.message);
    else setInfo("Si un compte existe pour cette adresse, un mail de réinitialisation vient d'être envoyé.");
  }

  function guard(e: React.MouseEvent) {
    if (!locked) return;
    e.preventDefault();
    notify("Connecte-toi pour ouvrir tes modules.");
    document.getElementById("hub-login")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function notify(text: string) {
    setToast(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 2200);
  }

  function soon(e: React.MouseEvent, name: string) {
    e.preventDefault();
    if (locked) return guard(e);
    notify(name + " sera branché très bientôt.");
  }

  return (
    <div className="hub">
      <div className="wrap">
        <div className="top">
          <div className="brand"><span className="brand-dot">F</span> FAMAL</div>
          <div className="session">
            <span suppressHydrationWarning style={{ textTransform: "capitalize" }}>{today}</span>
            {user && (
              <>
                <b title={user.email ?? ""}>{user.email}</b>
                <button className="linkbtn" onClick={() => supabase?.auth.signOut()}>Déconnexion</button>
              </>
            )}
          </div>
        </div>

        <section className="hero">
          <span className="pill">Upgrade</span>
          <h1>
            {user && firstName ? <>Bienvenue <em>{firstName}</em>, dans ton espace pour progresser.</> : <>Bienvenue dans <em>ton espace</em> pour progresser.</>}
          </h1>
          <p>Discipline, permis, langues : tout ce que tu construis pour devenir meilleur chaque jour, au même endroit. Choisis un module et avance.</p>
        </section>

        <section className="pbs" aria-label="Le problème">
          {[
            ["Ce que tu veux", "Devenir meilleur, chaque jour", "Tenir ta discipline, réussir ton permis, parler une autre langue.", "tes objectifs, tes révisions et ton récap du soir au même endroit."],
            ["Tes chances seul", "La motivation retombe vite", "Sans cadre ni rappel de tes erreurs, on révise au hasard, puis on arrête.", "chaque erreur revient jusqu'à ce qu'elle soit acquise."],
            ["Le délai", "Des mois sans voir tes progrès", "Quand rien n'est suivi, impossible de savoir si tu avances.", "un petit pas par jour, noté et récapitulé."],
            ["Les sacrifices", "Des soirées entre dix applications", "Un carnet pour le planning, une appli pour le permis, une autre pour les langues.", "un seul compte ouvre tous tes modules."],
          ].map(([k, t, pb, r]) => (
            <article className="pb" key={k}><span>{k}</span><h3>{t}</h3><p>{pb}</p><p className="r"><b>Avec FAMAL :</b> {r}</p></article>
          ))}
        </section>

        {locked && (
          <section className="login" id="hub-login">
            <h3>Connecte-toi</h3>
            <p className="sub">Un seul compte ouvre tous tes modules : JamsPlans, JAMAL PERMIS, Langue.</p>
            <button className="google" type="button" onClick={signInGoogle} disabled={busy}>Continuer avec Google</button>
            <p className="ou">ou avec ton mot de passe</p>
            <form onSubmit={signIn}>
              <input type="email" placeholder="Adresse mail" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <input type="password" placeholder="Mot de passe" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <p className="err" role="alert">{error}</p>
              {info && <p className="info">{info}</p>}
              <button className="go" type="submit" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
            </form>
            <p className="more">
              <button type="button" className="textlink" onClick={forgot}>Mot de passe oublié ?</button>
              {" · "}Pas encore de compte ? <a href="/jamsplans">Créer un compte</a>
            </p>
          </section>
        )}

        <section className="grid" aria-label="Mes modules">
          <a className={"card c-plans" + (locked ? " locked" : "")} href="/jamsplans" aria-label="Ouvrir JamsPlans" onClick={guard}>
            <span className="badge">En ligne</span>
            <div className="icon"><Target aria-hidden size={24} /></div>
            <h2>JamsPlans</h2>
            <p>Ta discipline au quotidien : objectifs, planning, journée type, check-liste du soir et récap pour ne rien lâcher.</p>
            <div className="tags"><span className="tag">Objectifs</span><span className="tag">Planning</span><span className="tag">Récap</span></div>
            <span className="btn">Ouvrir JamsPlans <span>→</span></span>
          </a>

          <a className={"card c-permis" + (locked ? " locked" : "")} href="/permis" aria-label="Ouvrir JAMAL PERMIS" onClick={guard}>
            <span className="badge">En ligne</span>
            <div className="icon"><Car aria-hidden size={24} /></div>
            <h2>JAMAL PERMIS</h2>
            <p>Apprends les questions de l'épreuve pratique du permis, avec correction et révision de tes erreurs jusqu'à l'examen.</p>
            <div className="tags"><span className="tag">Quiz</span><span className="tag">Corrigé</span><span className="tag">Historique</span></div>
            <span className="btn">Commencer <span>→</span></span>
          </a>

          <a className={"card c-langue" + (locked ? " locked" : "")} href="/langue" aria-label="Ouvrir Langue" onClick={guard}>
            <span className="badge">En ligne</span>
            <div className="icon"><Globe aria-hidden size={24} /></div>
            <h2>Langue</h2>
            <p>Apprends le vocabulaire en anglais, espagnol, mandarin et arabe : une question à la fois, avec correction et révision des mots ratés.</p>
            <div className="tags"><span className="tag">Anglais</span><span className="tag">Espagnol</span><span className="tag">Mandarin</span><span className="tag">Arabe</span></div>
            <span className="btn">Commencer <span>→</span></span>
          </a>

          <a className="card add" href="#nouveau" aria-label="Ajouter un module" onClick={(e) => soon(e, "Un nouveau module")}>
            <div className="plus">+</div>
            <h3>Un autre module ?</h3>
            <p style={{ margin: 0, fontSize: "13.5px" }}>Cet espace grandit avec toi.</p>
          </a>
        </section>

        <section className="values">
          <div className="value"><i><Compass aria-hidden size={20} /></i><div><b>Un seul endroit</b><span>Tous tes outils d'apprentissage réunis, sans te perdre.</span></div></div>
          <div className="value"><i><TrendingUp aria-hidden size={20} /></i><div><b>Progresse chaque jour</b><span>De petites actions régulières, suivies et récapitulées.</span></div></div>
          <div className="value"><i><Smartphone aria-hidden size={20} /></i><div><b>Partout avec toi</b><span>Sur téléphone comme sur ordinateur.</span></div></div>
        </section>

        <footer>FAMAL · Upgrade — fait pour avancer, un jour après l'autre.</footer>
      </div>

      <div className={"toast" + (toast ? " show" : "")} role="status" aria-live="polite">{toast}</div>
    </div>
  );
}
