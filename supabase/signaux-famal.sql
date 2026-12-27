-- =========================================================
-- Notifications de FAMAL : une fonction de LECTURE SEULE à créer dans la base de chaque SaaS.
-- Elle ne renvoie que des nombres et des heures, jamais un nom, un message ou une adresse.
-- __HASH__ = empreinte SHA-256 de la clé (la clé elle-même est rangée dans faml_site, jamais ici).
-- Couper l'accès : drop function public.famal_signaux(text);
-- evt  = heures des événements des 30 derniers jours ; etat = nombre en cours à cet instant.
-- Chaque bloc « @slug » est à exécuter dans la base du SaaS du même nom.
-- =========================================================

-- @commun (SaaS sans autre source que les inscriptions)
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;
  return jsonb_build_object('evt', jsonb_build_object(
    'comptes', (select coalesce(jsonb_agg(created_at), '[]') from auth.users where created_at > now() - interval '30 days')), 'etat', '{}'::jsonb);
end $$;

-- @rokia
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;
  return jsonb_build_object('evt', jsonb_build_object(
    'commandes', (select coalesce(jsonb_agg(cree_le), '[]') from public.commandes where cree_le > now() - interval '30 days' and statut <> 'Annulée')),
    'etat', jsonb_build_object('sav', (select count(*) from public.sav where statut = 'Ouvert')));
end $$;

-- @fosta
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;
  return jsonb_build_object('evt', jsonb_build_object(
    'comptes', (select coalesce(jsonb_agg(created_at), '[]') from auth.users where created_at > now() - interval '30 days'),
    'messages', (select coalesce(jsonb_agg(cree_le), '[]') from public.messages where not de_fosta and cree_le > now() - interval '30 days')), 'etat', '{}'::jsonb);
end $$;

-- @felor
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;
  return jsonb_build_object('evt', jsonb_build_object(
    'comptes', (select coalesce(jsonb_agg(created_at), '[]') from auth.users where created_at > now() - interval '30 days'),
    'commandes', (select coalesce(jsonb_agg(created_at), '[]') from public.orders where created_at > now() - interval '30 days')), 'etat', '{}'::jsonb);
end $$;

-- @fabrico
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;
  return jsonb_build_object('evt', jsonb_build_object(
    'comptes', (select coalesce(jsonb_agg(created_at), '[]') from auth.users where created_at > now() - interval '30 days'),
    'commandes', (select coalesce(jsonb_agg(created_at), '[]') from public.missions where created_at > now() - interval '30 days' and not coalesce(is_test, false))),
    'etat', jsonb_build_object(
      'sav', (select count(*) from public.support_requests where status = 'open'),
      'bloques', (select count(*) from public.users where blocked_at is not null)));
end $$;

-- @figo
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;
  return jsonb_build_object('evt', jsonb_build_object(
    'comptes', (select coalesce(jsonb_agg(created_at), '[]') from auth.users where created_at > now() - interval '30 days'),
    'commandes', (select coalesce(jsonb_agg(created_at), '[]') from public.transactions where created_at > now() - interval '30 days' and not coalesce(is_test, false) and status::text <> 'pending')),
    'etat', jsonb_build_object(
      'signalements', (select count(*) from public.reports where status = 'open'),
      'bloques', (select count(*) from public.users where is_banned)));
end $$;

-- @falco
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;
  return jsonb_build_object('evt', jsonb_build_object(
    'comptes', (select coalesce(jsonb_agg(created_at), '[]') from auth.users where created_at > now() - interval '30 days')),
    'etat', jsonb_build_object('paiements', (select count(*) from public.subscriptions where paiement_echoue_le is not null)));
end $$;

-- @folo (Folopivot : ses comptes, son crédit d'IA, et la boutique SMEDE qu'il suit)
-- Le SAV suit la règle de Folopivot (lib/sav/model.ts) : demandes privées dont le dernier message vient du client,
-- ni traitées, ni démarchage, ni simple réaction.
create or replace function public.famal_signaux(p_key text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare st jsonb; v_sav int; v_com jsonb; v_lu timestamptz; v_solde jsonb; v_suivi jsonb; v_reste numeric; v_jours numeric; v_credit int;
begin
  if encode(sha256(convert_to(coalesce(p_key,''),'UTF8')),'hex') <> '__HASH__' then raise exception 'Clé invalide'; end if;

  select state into st from public.automation_state where business_id = 'smede' order by updated_at desc limit 1;
  if jsonb_typeof(st->'modules'->'inbox') = 'array' then
    with m as (
      select x->>'reseau' || ':' || coalesce(x->>'canal','dm') || ':' || (x->>'auteurId') cle, coalesce(x->>'canal','dm') canal,
             coalesce((x->>'entrant')::boolean, false) entrant, coalesce(x->>'texte','') texte, (x->>'at') collate "C" quand, x->>'commentId' commentaire, ord
      from jsonb_array_elements(st->'modules'->'inbox') with ordinality t(x, ord)
    ), r as (
      select m.*, row_number() over (partition by cle order by quand desc, ord desc) rang,
             max(case when not entrant then quand end) over (partition by cle) dernier_envoi
      from m
    ), c as (
      select cle, min(canal) canal,
        bool_or(rang = 1 and entrant) attente,
        max(case when entrant then quand end) dernier_client,
        string_agg(texte, ' ' order by quand, ord) filter (where entrant) textes,
        bool_and(btrim(regexp_replace(lower(regexp_replace(texte, '@[[:alnum:]_.]+', ' ', 'g')), '[^[:alnum:]?]+', ' ', 'g'))
          ~ '^$|^(top|bravo|super|cool|nice|wow|ok|okay|merci|thanks|thank you|lol|mdr|love|great|good|beau|belle|magnifique|incroyable|waouh|masha ?allah|amazing|fire|force|courage|respect|champion|yes|oui|hey|salut|hello|hi)( (top|bravo|super|cool|nice|wow|frere|frère|bro|brother|champion|beaucoup|tres|très))*$')
          filter (where entrant and (dernier_envoi is null or quand > dernier_envoi)) reaction
      from r group by cle
    )
    select count(*) into v_sav from c
    where attente and not coalesce(reaction, true)
      and (canal <> 'commentaire' or textes ~* '(o[uù] est|suivi|colis|livr|re[çc]u|exp[ée]di|commande|retour|rembours|[ée]change|cass|ab[îi]m|d[ée]fectu)')
      and textes !~* '(manufactur|business with your|cooperat|bulk order|your brand|our products|sialkot|custom (logo|gloves|gear)|fabricant|fabrication|factory|supplier|fournisseur|oem|private label|wholesale|grossiste|moq|catalog(ue)? of our|we (can )?(make|produce|offer)|our company|agence|agency|seo services|marketing services|collaboration paid|promote your|grow your (page|account|followers)|partenariat rémunéré|sponsoring)'
      and not coalesce(st->'modules'->'savSuivi'->cle->>'etat' is not null and (st->'modules'->'savSuivi'->cle->>'etatLe') collate "C" >= dernier_client, false);
  end if;

  -- Commandes par jour, telles que lues par Folopivot dans la boutique (hier et aujourd'hui).
  select fetched_at, (select coalesce(jsonb_agg(jsonb_build_object('jour', j, 'n', n)), '[]') from (
      select l->>'jour' j, sum((l->>'orders')::numeric)::int n from jsonb_array_elements(payload->'lignes') l
      where l->>'jour' >= to_char((now() at time zone 'Europe/Paris')::date - 1, 'YYYY-MM-DD') group by 1) z where n > 0)
    into v_lu, v_com from public.metrics_cache where cache_key like '%:shopify:finance:detail:%' order by fetched_at desc limit 1;

  -- Crédit Anthropic : même calcul que Folopivot. 2 = presque épuisé, 1 = bas, 0 = suffisant.
  select payload into v_solde from public.metrics_cache where cache_key = 'ia:solde';
  if v_solde is not null then
    v_suivi := to_jsonb(public.ia_suivi((v_solde->>'le')::timestamptz));
    v_reste := round((v_solde->>'montant')::numeric - coalesce((v_suivi->>'depuis')::numeric, 0) / 100, 2);
    v_jours := case when coalesce((v_suivi->>'semaine')::numeric, 0) > 0 then greatest(0, floor(v_reste / ((v_suivi->>'semaine')::numeric / 700))) end;
    v_credit := case when v_reste <= 5 or v_jours <= 2 then 2 when v_reste <= 10 or v_jours <= 7 then 1 else 0 end;
  end if;

  return jsonb_build_object(
    'evt', jsonb_build_object('comptes', (select coalesce(jsonb_agg(created_at), '[]') from auth.users where created_at > now() - interval '30 days')),
    'etat', jsonb_strip_nulls(jsonb_build_object('credit', v_credit)), 'reste', v_reste,
    'boutique', jsonb_build_object('sav', v_sav, 'commandes', coalesce(v_com, '[]'::jsonb), 'lu', v_lu));
end $$;
