-- EzyPromo 30: posting grup Facebook berbantuan.
-- Meta tidak menyediakan API untuk posting ke grup, jadi aplikasi hanya menyimpan daftar grup
-- milik pengguna dan mencatat grup mana yang sudah diposting manual untuk setiap jadwal.

create table if not exists ezypromo.facebook_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  url text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, url)
);
create index if not exists facebook_groups_owner_idx on ezypromo.facebook_groups(owner_id, created_at);
create trigger facebook_groups_updated_at before update on ezypromo.facebook_groups
  for each row execute function ezypromo.set_updated_at();

-- Satu baris = posting ini sudah dibagikan (manual) ke grup tersebut.
create table if not exists ezypromo.group_post_shares (
  id uuid primary key default gen_random_uuid(),
  scheduled_post_id uuid not null references ezypromo.scheduled_posts(id) on delete cascade,
  group_id uuid not null references ezypromo.facebook_groups(id) on delete cascade,
  posted_at timestamptz not null default now(),
  unique (scheduled_post_id, group_id)
);
create index if not exists group_post_shares_group_idx on ezypromo.group_post_shares(group_id);

alter table ezypromo.facebook_groups enable row level security;
alter table ezypromo.group_post_shares enable row level security;

grant all on ezypromo.facebook_groups to service_role;
grant all on ezypromo.group_post_shares to service_role;
