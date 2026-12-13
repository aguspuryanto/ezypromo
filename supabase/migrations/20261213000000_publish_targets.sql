-- EzyPromo 30: publikasi multi-Page yang aman dari posting ganda.
--
-- published_targets mencatat akun yang SUDAH berhasil diposting untuk satu jadwal:
--   { "<platform_account_id>": "<external_post_id>", ... }
-- Publisher menulisnya segera setelah tiap akun berhasil, dan melewati akun yang sudah ada di sini
-- saat retry, sehingga kegagalan di Page ke-2 tidak membuat Page ke-1 diposting ulang.
alter table ezypromo.scheduled_posts
  add column if not exists published_targets jsonb not null default '{}'::jsonb;

-- Jadwal lama yang belum terbit sempat diikat ke akun pertama saja. Lepaskan ikatannya agar
-- publisher memposting ke semua akun terhubung milik pemilik kampanye.
update ezypromo.scheduled_posts
   set platform_account_id = null
 where platform_account_id is not null
   and status in ('draft', 'scheduled', 'manual_required', 'failed');
