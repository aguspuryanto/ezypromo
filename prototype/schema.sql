-- EzyPromo 30: initial PostgreSQL schema (Supabase)
create extension if not exists pgcrypto;

create table campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  property_title text not null,
  location text,
  price_text text,
  contact_text text,
  description text,
  status text not null default 'draft' check (status in ('draft','active','paused','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table media_assets (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references campaigns(id) on delete cascade,
  storage_path text not null,
  media_type text not null check (media_type in ('image','video')),
  alt_text text,
  created_at timestamptz not null default now()
);

create table platform_accounts (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('facebook','instagram','olx','rumah123')),
  account_label text,
  external_account_id text,
  connection_mode text not null default 'manual' check (connection_mode in ('api','manual')),
  token_secret_ref text, -- reference to server-side secret; never store raw token here
  status text not null default 'not_connected' check (status in ('not_connected','connected','expired','error')),
  created_at timestamptz not null default now()
);

create table scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  platform_account_id uuid references platform_accounts(id) on delete set null,
  platform text not null check (platform in ('facebook','instagram','olx','rumah123')),
  media_asset_id uuid references media_assets(id) on delete set null,
  caption text not null,
  scheduled_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('draft','scheduled','processing','manual_required','published','failed','cancelled')),
  external_post_id text,
  published_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create index scheduled_posts_due_idx on scheduled_posts(status, scheduled_at);
create index scheduled_posts_campaign_idx on scheduled_posts(campaign_id, scheduled_at);

create table publication_logs (
  id uuid primary key default gen_random_uuid(),
  scheduled_post_id uuid not null references scheduled_posts(id) on delete cascade,
  event_type text not null,
  message text,
  response_json jsonb,
  created_at timestamptz not null default now()
);
