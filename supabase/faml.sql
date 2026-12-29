-- =========================================================
-- FAML — tableau de bord personnel (à exécuter une fois sur la base jamsplans)
-- Toutes les tables ont le RLS actif SANS politique : seul le serveur
-- (clé service_role, routes /api/faml/*) les lit et les écrit.
-- Les données personnelles (adresses, liens) ne sont jamais dans ce dépôt :
-- elles sont saisies dans la base ou depuis le tableau de bord.
-- =========================================================

-- Le ou les comptes qui voient le tableau de bord complet.
create table if not exists public.faml_owner (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Empreintes SHA-256 des clés d'envoi (la routine du matin poste ici).
create table if not exists public.faml_keys (
  hash text primary key,
  label text not null default '',
  created_at timestamptz not null default now()
);

-- Un rapport par jour et par sorte (commodities…), contenu structuré en JSON.
create table if not exists public.faml_reports (
  id bigserial primary key,
  kind text not null default 'commodities',
  report_date date not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  unique (kind, report_date)
);

-- Boîtes mail affichées le matin : libellé, lien d'ouverture, non-lus.
create table if not exists public.faml_inbox (
  id text primary key,
  label text not null,
  address text not null default '',
  url text not null,
  unread integer,
  pos integer not null default 0,
  updated_at timestamptz not null default now()
);

-- Applications des slides (business, outils, upgrade) par compte.
create table if not exists public.faml_apps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  slide text not null check (slide in ('business','outils','upgrade')),
  name text not null,
  url text not null,
  pos integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists faml_apps_user on public.faml_apps(user_id, slide, pos);

alter table public.faml_owner   enable row level security;
alter table public.faml_keys    enable row level security;
alter table public.faml_reports enable row level security;
alter table public.faml_inbox   enable row level security;
alter table public.faml_apps    enable row level security;

-- Identité publique de la page d'entrée (groupe, nom, fonction, ville météo) : en base, jamais dans le code.
create table if not exists public.faml_site (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.faml_site enable row level security;

-- Icône officielle d'une application (image en data URL ou lien https) et son cadrage :
-- icon_fill = l'image occupe toute la tuile ; sinon elle est posée au centre avec une marge.
alter table public.faml_apps add column if not exists icon text;
alter table public.faml_apps add column if not exists icon_fill boolean not null default false;

-- Visual board : une image privée par compte, servie seulement à son propriétaire par /api/faml/visual.
create table if not exists public.faml_visuals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data text not null,
  width integer not null,
  height integer not null,
  updated_at timestamptz not null default now()
);
alter table public.faml_visuals enable row level security;

-- Catégorie d'une application (Marques, SaaS, Création…), modifiable depuis le tableau de bord.
alter table public.faml_apps add column if not exists cat text;

-- Réglages d'un compte : applications d'origine retirées ou modifiées, vision. Gardés ici, pas seulement dans le navigateur.
create table if not exists public.faml_prefs (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.faml_prefs enable row level security;

-- Notifications du Board : une ligne par sujet. Elle reste ouverte jusqu'à « Ignorer » ou « Traiter ».
create table if not exists public.faml_notifs (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  detail text not null default '',
  level text not null default 'info' check (level in ('info','attention','critique')),
  url text,
  n integer not null default 0,
  since timestamptz not null default now(),
  state text not null default 'open' check (state in ('open','ignore','traite')),
  resolved boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.faml_notifs enable row level security;

-- Accès aux services reliés (Outlook), chiffrés par le serveur. Aucune règle d'accès : seul le serveur lit cette table.
create table if not exists public.faml_secrets (
  key text primary key,
  value text not null,
  etat jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.faml_secrets enable row level security;
revoke all on public.faml_secrets from anon, authenticated;
