-- Intégration YouCan : connexion OAuth d'une boutique par workspace, import des commandes YouCan
-- vers les commandes LandPro (idempotent via youcan_orders), et correspondance des produits.
-- Les jetons sont stockés chiffrés (colonnes *_enc). Lu et écrit seulement par le serveur.
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller > Run.

create table if not exists public.youcan_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references public.workspaces (id) on delete cascade,
  store_id text,
  store_slug text,
  access_token_enc text,                    -- jeton d'accès chiffré
  refresh_token_enc text,                   -- jeton de rafraîchissement chiffré
  token_expires_at timestamptz,
  scopes text[],
  hook_ids jsonb not null default '[]',     -- webhooks (REST hooks) enregistrés côté YouCan
  status text not null default 'connected'
    check (status in ('connected', 'importing', 'needs_reconnect', 'disconnected')),
  backfill_since timestamptz,
  backfill_page int not null default 1,
  last_synced_at timestamptz,
  last_error text,
  imported_count int not null default 0,
  skipped_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists youcan_connections_status_idx on public.youcan_connections (status);

create table if not exists public.youcan_orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  connection_id uuid not null references public.youcan_connections (id) on delete cascade,
  youcan_order_id text not null,
  youcan_ref text,
  lead_id uuid,
  order_ids uuid[] not null default '{}',
  status text not null
    check (status in ('imported', 'skipped', 'cancelled')),
  reason text,
  youcan_updated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, youcan_order_id)
);
create index if not exists youcan_orders_connection_idx on public.youcan_orders (connection_id);

create table if not exists public.youcan_products (
  workspace_id uuid not null,
  youcan_product_id text not null,
  product_id uuid not null references public.products (id) on delete cascade,
  primary key (workspace_id, youcan_product_id)
);

-- Lus et écrits seulement par le serveur (clé secrète)
alter table public.youcan_connections enable row level security;
alter table public.youcan_orders enable row level security;
alter table public.youcan_products enable row level security;

notify pgrst, 'reload schema';
