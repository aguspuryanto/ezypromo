-- EzyPromo 30: skema produksi (Supabase PostgreSQL)
-- Semua objek aplikasi berada di schema `ezypromo` (terpisah dari `public`).
--
-- Akses data hanya lewat backend Hono (service role). Role anon/authenticated
-- tidak diberi akses ke schema ini, dan RLS tetap diaktifkan sebagai lapisan kedua.
--
-- Setelah migrasi: tambahkan `ezypromo` ke Exposed schemas
-- (Dashboard > Project Settings > Data API), agar backend bisa mengaksesnya via REST.

create schema if not exists ezypromo;

create or replace function ezypromo.set_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Kampanye ------------------------------------------------------------------
create table ezypromo.campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  property_title text not null,
  location text,
  price_text text,
  contact_text text,
  description text,
  highlights text,          -- poin unggulan, satu per baris
  hashtags text,            -- dipisah spasi, contoh: #PropertiGresik #TanahDijual
  status text not null default 'draft' check (status in ('draft','active','paused','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index campaigns_owner_idx on ezypromo.campaigns(owner_id, created_at desc);
create trigger campaigns_updated_at before update on ezypromo.campaigns
  for each row execute function ezypromo.set_updated_at();

-- Materi ----------------------------------------------------------------------
create table ezypromo.media_assets (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references ezypromo.campaigns(id) on delete cascade,
  storage_path text not null unique,
  public_url text not null,
  media_type text not null check (media_type in ('image','video')),
  alt_text text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index media_assets_campaign_idx on ezypromo.media_assets(campaign_id, sort_order);

-- Koneksi platform ------------------------------------------------------------
create table ezypromo.platform_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('facebook','instagram','olx','rumah123')),
  account_label text,
  external_account_id text,
  connection_mode text not null default 'manual' check (connection_mode in ('api','manual')),
  status text not null default 'not_connected' check (status in ('not_connected','connected','expired','error')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, platform, external_account_id)
);
create trigger platform_accounts_updated_at before update on ezypromo.platform_accounts
  for each row execute function ezypromo.set_updated_at();

-- Token terenkripsi (AES-256-GCM di backend). Tidak pernah dikirim ke frontend.
create table ezypromo.platform_credentials (
  platform_account_id uuid primary key references ezypromo.platform_accounts(id) on delete cascade,
  access_token_encrypted text not null,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);
create trigger platform_credentials_updated_at before update on ezypromo.platform_credentials
  for each row execute function ezypromo.set_updated_at();

-- Jadwal ----------------------------------------------------------------------
create table ezypromo.scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references ezypromo.campaigns(id) on delete cascade,
  platform_account_id uuid references ezypromo.platform_accounts(id) on delete set null,
  platform text not null check (platform in ('facebook','instagram','olx','rumah123')),
  media_asset_id uuid references ezypromo.media_assets(id) on delete set null,
  caption text not null,
  scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('draft','scheduled','processing','manual_required','published','failed','cancelled')),
  attempts int not null default 0,
  processing_started_at timestamptz,
  external_post_id text,
  published_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index scheduled_posts_due_idx on ezypromo.scheduled_posts(status, scheduled_at);
create index scheduled_posts_campaign_idx on ezypromo.scheduled_posts(campaign_id, scheduled_at);

create table ezypromo.publication_logs (
  id uuid primary key default gen_random_uuid(),
  scheduled_post_id uuid not null references ezypromo.scheduled_posts(id) on delete cascade,
  event_type text not null,
  message text,
  response_json jsonb,
  created_at timestamptz not null default now()
);
create index publication_logs_post_idx on ezypromo.publication_logs(scheduled_post_id, created_at);

-- Klaim jadwal jatuh tempo secara atomik (aman dijalankan paralel).
-- Hanya kampanye 'active'. Posting 'processing' yang macet > 15 menit ikut diklaim ulang.
create or replace function ezypromo.claim_due_posts(p_limit int default 20)
returns setof ezypromo.scheduled_posts
language sql
set search_path = ''
as $$
  update ezypromo.scheduled_posts sp
     set status = 'processing',
         attempts = sp.attempts + 1,
         processing_started_at = now()
   where sp.id in (
     select p.id
       from ezypromo.scheduled_posts p
       join ezypromo.campaigns c on c.id = p.campaign_id and c.status = 'active'
      where (p.status = 'scheduled' and p.scheduled_at <= now())
         or (p.status = 'processing' and p.processing_started_at < now() - interval '15 minutes')
      order by p.scheduled_at
      limit p_limit
      for update of p skip locked
   )
  returning sp.*;
$$;

-- RLS: lapisan pertahanan kedua (tanpa policy = klien tidak bisa apa-apa).
alter table ezypromo.campaigns enable row level security;
alter table ezypromo.media_assets enable row level security;
alter table ezypromo.platform_accounts enable row level security;
alter table ezypromo.platform_credentials enable row level security;
alter table ezypromo.scheduled_posts enable row level security;
alter table ezypromo.publication_logs enable row level security;

-- Hak akses: hanya service_role (backend). anon/authenticated tidak diberi akses.
revoke all on schema ezypromo from public, anon, authenticated;
revoke execute on all functions in schema ezypromo from public, anon, authenticated;
grant usage on schema ezypromo to service_role;
grant all on all tables in schema ezypromo to service_role;
grant all on all sequences in schema ezypromo to service_role;
grant execute on all functions in schema ezypromo to service_role;
alter default privileges in schema ezypromo grant all on tables to service_role;
alter default privileges in schema ezypromo grant all on sequences to service_role;
alter default privileges in schema ezypromo grant execute on functions to service_role;
alter default privileges in schema ezypromo revoke execute on functions from public;

-- Storage: bucket publik untuk materi promosi (Instagram mensyaratkan URL publik).
-- Upload hanya lewat signed upload URL dari backend.
insert into storage.buckets (id, name, public)
values ('campaign-media', 'campaign-media', true)
on conflict (id) do nothing;
