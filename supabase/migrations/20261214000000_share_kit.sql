-- EzyPromo 30: Kit Bagikan untuk akun pribadi + halaman listing publik.

-- Kanal berbantuan baru: profil Facebook dan Instagram pribadi.
-- Meta tidak menyediakan API publikasi untuk keduanya, jadi publisher menjadikannya tugas manual
-- dan pengguna memposting lewat Kit Bagikan (share sheet HP / salin caption + foto).
alter table ezypromo.scheduled_posts drop constraint if exists scheduled_posts_platform_check;
alter table ezypromo.scheduled_posts add constraint scheduled_posts_platform_check
  check (platform in ('facebook', 'instagram', 'facebook_personal', 'instagram_personal', 'olx', 'rumah123'));

-- Halaman listing publik /p/<public_slug>. Null = halaman nonaktif (opt-in per kampanye).
alter table ezypromo.campaigns
  add column if not exists public_slug text unique
    check (public_slug is null or public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(public_slug) between 3 and 100);
