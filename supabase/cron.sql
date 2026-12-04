-- Jalankan SEKALI di SQL Editor Supabase (produksi), bukan sebagai migrasi.
-- Memanggil endpoint publisher backend setiap menit melalui Supabase Cron + pg_net.
--
-- 1. Aktifkan extension pg_cron dan pg_net (Dashboard > Database > Extensions).
-- 2. Simpan URL API dan CRON_SECRET di Vault:
-- Di Vercel (satu domain), URL API = domain + /api, contoh: https://ezypromo30.vercel.app/api
select vault.create_secret('https://ezypromo30.vercel.app/api', 'ezypromo_api_url');
select vault.create_secret('GANTI_DENGAN_CRON_SECRET', 'ezypromo_cron_secret');

-- 3. Jadwalkan job:
select cron.schedule(
  'ezypromo-run-due',
  '* * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'ezypromo_api_url') || '/internal/run-due',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'ezypromo_cron_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
  $$
);

-- Hapus job: select cron.unschedule('ezypromo-run-due');
