-- Sécurité : RLS activé sur TOUTES les tables du schéma public.
--
-- Pourquoi : la clé « anon » de Supabase est publique (elle est envoyée aux navigateurs). Sur une table
-- sans RLS, n'importe qui pourrait lire ou modifier les données avec cette clé, en appelant directement
-- l'API REST de Supabase. LandPro lit et écrit uniquement depuis le serveur avec la clé secrète, qui
-- n'est pas concernée par RLS : activer RLS ne change rien pour l'application.
--
-- Les règles (policies) déjà créées sont gardées telles quelles. Une table avec RLS et sans règle
-- n'est accessible qu'au serveur.
--
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.
-- Peut être relancée sans risque.

do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')          -- tables et tables partitionnées
      and not c.relrowsecurity
  loop
    execute format('alter table public.%I enable row level security', t.relname);
    raise notice 'RLS activé : %', t.relname;
  end loop;
end $$;

-- Contrôle : doit renvoyer 0 ligne (aucune table publique sans RLS).
select c.relname as table_sans_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity;

-- Contrôle : règles qui ouvrent une table aux visiteurs (anon) ou à tous (public).
-- À relire : chacune doit être voulue ; sinon, la supprimer.
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and (roles && array['anon', 'public']::name[]);
