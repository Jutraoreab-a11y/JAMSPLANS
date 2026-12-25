"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { nextPath, sb } from "../lib/faml-client";
import Landing from "../components/faml/Landing";
import Dashboard from "../components/faml/Dashboard";
import "./faml.css";

// FAMAL : page d'entrée protégée, puis le tableau de bord personnel.
// Même compte (Supabase de JamsPlans) pour tout : JamsPlans, Langue, Permis.
export default function Home() {
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = vérification en cours
  const [error, setError] = useState("");

  useEffect(() => {
    const { hash, search } = window.location;
    const google = new URLSearchParams(search).has("google");
    const suite = nextPath(); // page demandée avant la connexion (JamsPlans, Langue, Permis, Journal)
    const back = new URLSearchParams(hash.slice(1));
    if (google) window.history.replaceState(null, "", window.location.pathname + (suite ? "?suite=" + encodeURIComponent(suite) : ""));
    const access_token = google ? back.get("access_token") : null;
    const refresh_token = google ? back.get("refresh_token") : null;
    if (google && !(access_token && refresh_token)) setError(back.get("error_description") || "La connexion Google n'a pas abouti. Réessaie.");
    // Liens de Supabase (mot de passe oublié, confirmation) : JamsPlans sait les traiter.
    if (!google && (/access_token|type=recovery|error_description|error_code/.test(hash) || /[?&]code=/.test(search))) {
      window.location.replace((/type=recovery|error_code|error_description/.test(hash) ? "/nouveau-mot-de-passe" : "/jamsplans") + search + hash);
      return;
    }
    const c = sb();
    if (!c) { setUser(null); return; }
    let alive = true;
    const s = access_token && refresh_token ? c.auth.setSession({ access_token, refresh_token }) : c.auth.getSession();
    const go = (u: User | null) => { const n = nextPath(); if (u && n) { window.location.replace(n); return true; } return false; };
    s.then(({ data, error: err }) => {
      if (!alive) return;
      if (go(data.session?.user ?? null)) return;
      setUser(data.session?.user ?? null);
      if (google && err) setError("La connexion Google n'a pas abouti. Réessaie.");
    });
    const { data: sub } = c.auth.onAuthStateChange((_e, session) => { if (!alive || go(session?.user ?? null)) return; setUser(session?.user ?? null); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  if (user) return <Dashboard user={user} />;
  return <Landing initialError={error} checking={user === undefined} />;
}
