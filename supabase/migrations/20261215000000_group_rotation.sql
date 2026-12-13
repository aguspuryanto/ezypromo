-- EzyPromo 30: rotasi grup Facebook (Tahap 2).
--
-- Kanal baru 'facebook_group': satu tugas per hari berisi sebagian grup (target_group_ids), dipilih
-- bergiliran dengan batas harian lintas kampanye dan jeda minimal per grup per kampanye.
-- Tetap berbantuan: aplikasi tidak login/otomasi ke Facebook; pengguna memposting lalu menandai.

alter table ezypromo.scheduled_posts drop constraint if exists scheduled_posts_platform_check;
alter table ezypromo.scheduled_posts add constraint scheduled_posts_platform_check
  check (platform in ('facebook', 'instagram', 'facebook_personal', 'instagram_personal', 'facebook_group', 'olx', 'rumah123'));

-- Grup yang dijadwalkan untuk tugas 'facebook_group' ini. Null = jadwal lama (semua grup aktif).
alter table ezypromo.scheduled_posts add column if not exists target_group_ids uuid[];

-- Label grup, mis. {Gresik,Tanah}. Dicocokkan tanpa membedakan huruf besar/kecil.
alter table ezypromo.facebook_groups
  add column if not exists tags text[] not null default '{}'
    check (cardinality(tags) <= 10);

-- Label grup sasaran kampanye. Kosong = semua grup aktif.
alter table ezypromo.campaigns
  add column if not exists group_tags text[] not null default '{}'
    check (cardinality(group_tags) <= 10);

-- Pengaturan per pengguna.
create table if not exists ezypromo.user_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  group_daily_limit int not null default 10 check (group_daily_limit between 1 and 50),
  group_repeat_days int not null default 7 check (group_repeat_days between 1 and 30),
  updated_at timestamptz not null default now()
);
drop trigger if exists user_settings_updated_at on ezypromo.user_settings;
create trigger user_settings_updated_at before update on ezypromo.user_settings
  for each row execute function ezypromo.set_updated_at();

alter table ezypromo.user_settings enable row level security;
grant all on ezypromo.user_settings to service_role;
