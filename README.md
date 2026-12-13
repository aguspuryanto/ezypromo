# EzyPromo 30 — Property Campaign Manager

Aplikasi untuk mengelola kampanye promosi properti 30 hari: kampanye dan materi, jadwal otomatis lintas kanal, publikasi otomatis ke Facebook dan Instagram lewat API resmi Meta, serta antrean manual untuk OLX dan Rumah123.

Prototype HTML lama ada di [prototype/](prototype/) sebagai referensi.

## Arsitektur

| Lapisan | Teknologi | Lokasi |
|---|---|---|
| Frontend | Nuxt 4 (SPA), Supabase Auth | [apps/web](apps/web) |
| Backend | Hono di Node.js | [apps/api](apps/api) |
| Database & Storage | Supabase PostgreSQL + Storage | [supabase/migrations](supabase/migrations) |
| Scheduler | Supabase Cron + pg_net → `POST /internal/run-due`, atau worker Node | [supabase/cron.sql](supabase/cron.sql), [apps/api/src/worker.ts](apps/api/src/worker.ts) |
| Tipe & label bersama | TypeScript | [packages/shared](packages/shared) |

```
Browser (Nuxt) ──JWT Supabase──▶ API Hono ──service role──▶ Supabase Postgres/Storage
      │                              │
      └─upload via signed URL──▶ Storage    └──▶ Meta Graph API (FB Page, IG Content Publishing)
Supabase Cron ──x-cron-secret──▶ /internal/run-due ──▶ publisher
```

Prinsip keamanan:
- Frontend hanya memegang anon key dan JWT pengguna. Semua data diakses lewat API.
- Tabel berada di schema `ezypromo`. Hanya `service_role` yang diberi akses ke schema ini; `anon`/`authenticated` ditolak (`permission denied for schema ezypromo`), dan RLS tetap aktif sebagai lapisan kedua.
- Token Meta dienkripsi dengan AES-256-GCM (`TOKEN_ENCRYPTION_KEY`) di tabel `platform_credentials` dan tidak pernah dikirim ke frontend.
- State OAuth ditandatangani dengan HMAC dan punya masa berlaku 10 menit.
- OLX dan Rumah123 tidak punya API publikasi resmi, jadi aplikasi tidak melakukan login, scraping, atau submit otomatis ke sana.

## Alur publikasi

1. **Buat jadwal 30 hari** (`POST /campaigns/:id/schedule`): kanal dirotasi tiap 4 hari, dengan jam 09:00, 12:30, atau 19:00 WIB. Jadwal yang belum terbit akan diganti; yang sudah terbit tetap. Gambar kampanye dipakai bergiliran.
2. **Scheduler** setiap menit memanggil `claim_due_posts()`. Fungsi ini mengklaim jadwal yang jatuh tempo secara atomik (`FOR UPDATE SKIP LOCKED`) dan hanya untuk kampanye berstatus Aktif.
3. **Publisher** memproses setiap jadwal yang diklaim:
   - **Facebook**: `/{page-id}/photos` jika ada gambar, atau `/{page-id}/feed` jika tidak.
   - **Instagram**: `/{ig-id}/media` lalu `/{ig-id}/media_publish`. Wajib ada gambar dengan URL publik.
   - **Profil Facebook / Instagram pribadi** (tidak ada API publikasi dari Meta), **OLX / Rumah123**, atau akun Meta yang belum terhubung: status menjadi `manual_required` sebagai pengingat.
   - Jika gagal: dicoba ulang hingga 3 kali dengan jeda 10, lalu 20 menit, kemudian berstatus `failed`. Semua kejadian dicatat di `publication_logs`.
4. **Antrean Publikasi**: salin caption, buka platform, tandai selesai, batalkan, coba lagi, atau ekspor CSV.
5. **Kit Bagikan** (profil Facebook, Instagram pribadi, dan FB/IG yang belum terhubung): di HP, foto kampanye + caption dikirim ke share sheet bawaan (Web Share API) lalu pengguna memilih aplikasi Facebook/Instagram; caption otomatis disalin karena aplikasi Meta mengabaikan teks dari share sheet. Di komputer: unduh foto, salin caption, buka platform.
6. **Rotasi grup Facebook** (kanal `facebook_group`, berbantuan karena Meta tidak punya API grup): satu tugas per hari berisi sebagian grup. Grup dipilih bergiliran ([groupRotation.ts](apps/api/src/lib/groupRotation.ts)) dengan aturan: hanya grup aktif yang labelnya cocok dengan **label sasaran kampanye** (kosong = semua grup), ± jumlah grup ÷ jeda per hari, jeda minimal sebelum grup yang sama menerima kampanye yang sama lagi, dan batas grup per hari lintas kampanye (keduanya diatur di Integrasi Platform). Di antrean, **Grup FB** menyalin caption dengan judul & kalimat pembuka berbeda tiap grup, opsional dengan link listing; tugas selesai otomatis setelah semua grup sasaran ditandai. Dashboard menampilkan pengingat tugas grup hari ini.
7. **Halaman listing publik** `/p/<slug>` (opt-in per kampanye): foto, spesifikasi, harga, tombol WhatsApp, dan tag Open Graph agar link tampil sebagai kartu bergambar saat dibagikan ke profil, grup, atau WhatsApp. Dirender server oleh API; di Vercel, `/p/*` di-rewrite ke service `api`.

## Menjalankan secara lokal

Prasyarat: Node.js 22.21+ atau 24.11+ (versi yang diminta Nuxt 4), pnpm, dan Docker untuk Supabase lokal.

```bash
pnpm install

# 1. Supabase lokal (menerapkan migrasi di supabase/migrations)
npx supabase init        # sekali saja; jangan timpa folder migrations
npx supabase start       # catat API URL, anon key, service_role key

# 2. Environment
cp apps/api/.env.example apps/api/.env      # isi SUPABASE_SERVICE_ROLE_KEY, TOKEN_ENCRYPTION_KEY, CRON_SECRET
cp apps/web/.env.example apps/web/.env      # isi NUXT_PUBLIC_SUPABASE_ANON_KEY

# Buat TOKEN_ENCRYPTION_KEY:
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 3. Jalankan API (:8787) + web (:3000)
pnpm dev

# 4. Scheduler lokal (terminal terpisah)
pnpm worker
```

Buka http://localhost:3000, daftar akun, lalu buat kampanye. Di Supabase lokal, email konfirmasi dapat dilihat di Inbucket/Mailpit (URL-nya ditampilkan oleh `supabase start`).

## Menghubungkan Meta (Facebook & Instagram)

1. Buat Meta App (tipe Business) di developers.facebook.com, lalu tambahkan produk **Facebook Login for Business**.
2. Daftarkan Valid OAuth Redirect URI: `{API_PUBLIC_URL}/platforms/meta/callback`.
3. Isi `META_APP_ID`, `META_APP_SECRET`, dan `META_REDIRECT_URI` di `apps/api/.env`.
4. Permission yang diminta: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `business_management`, `instagram_basic`, `instagram_content_publish`. Untuk akun di luar role app, permission ini perlu **App Review** dari Meta.
5. Akun Instagram harus Professional (Business/Creator) dan terhubung ke Facebook Page.
6. Di aplikasi, buka **Integrasi Platform** lalu klik **Hubungkan akun Meta**. Semua Page beserta akun IG yang terhubung akan tersimpan.

Instagram mengambil gambar dari URL publik. Karena itu bucket `campaign-media` dibuat publik, dan saat development lokal publikasi IG baru berfungsi jika Storage dapat diakses dari internet.

## Deploy produksi

- **Database**: semua tabel ada di schema Postgres `ezypromo` (bukan `public`).
  1. Jalankan migrasi: `npx supabase link --project-ref <ref>` lalu `npx supabase db push`, atau tempel isi [migrasi](supabase/migrations/20261204000000_init.sql) di SQL Editor.
  2. Dashboard > Project Settings > **Data API** > Exposed schemas: tambahkan `ezypromo`.
  3. Pastikan `SUPABASE_DB_SCHEMA=ezypromo` di `apps/api/.env`.
### Vercel (disarankan)

Satu project Vercel dengan [Services](https://vercel.com/docs/services) (Beta), dikonfigurasi di [vercel.json](vercel.json):
- service `web` (`apps/web`, Nuxt) melayani `/`;
- service `api` (`apps/api`, Hono, entry [src/vercel.ts](apps/api/src/vercel.ts)) melayani `/api/*` dan halaman listing publik `/p/*`.

Frontend dan API berada di satu domain, jadi tidak ada CORS, dan keduanya selalu ter-deploy bersama.

1. `vercel link` di root repo, lalu tambahkan Environment Variables (Production & Preview):

   | Variabel | Nilai |
   |---|---|
   | `NUXT_PUBLIC_API_BASE` | `/api` |
   | `NUXT_PUBLIC_SUPABASE_URL` | URL project Supabase |
   | `NUXT_PUBLIC_SUPABASE_ANON_KEY` | publishable key |
   | `SUPABASE_URL` | URL project Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | secret key (`sb_secret_…`), tandai **Sensitive** |
   | `SUPABASE_DB_SCHEMA` | `ezypromo` |
   | `TOKEN_ENCRYPTION_KEY` | 64 karakter hex, **sama** dengan yang dipakai saat token Meta dienkripsi |
   | `CRON_SECRET` | string acak ≥ 16 karakter |
   | `WEB_ORIGIN` / `API_PUBLIC_URL` | `https://<domain>` / `https://<domain>/api` |
   | `META_APP_ID`, `META_APP_SECRET` | dari Meta App (opsional) |
   | `META_REDIRECT_URI` | `https://<domain>/api/platforms/meta/callback` |

2. `vercel` (preview) lalu `vercel --prod`.
3. Supabase Dashboard > Authentication > URL Configuration: set **Site URL** ke `https://<domain>` dan tambahkan domain itu ke Redirect URLs (untuk link konfirmasi email).
4. **Scheduler**: fungsi Vercel tidak bisa menjalankan worker terus-menerus, jadi gunakan Supabase Cron. Jalankan [supabase/cron.sql](supabase/cron.sql) dengan URL `https://<domain>/api`. (Vercel Cron per menit hanya tersedia di paket Pro.)

### Self-hosted (alternatif)

- **API**: `pnpm --filter @ezypromo/api build:node`, lalu `node dist/main.js` (server) dan `node dist/worker.js` (scheduler) di Railway, Fly.io, Render, VPS, atau Docker.
- **Web**: `pnpm --filter @ezypromo/web generate`, lalu host `.output/public` sebagai static site. Set `NUXT_PUBLIC_*` saat build.
- Set `WEB_ORIGIN` ke domain frontend (untuk CORS) dan `API_PUBLIC_URL` ke domain API.

## Endpoint API

| Method | Path | Keterangan |
|---|---|---|
| GET/POST | `/campaigns` | Daftar / buat kampanye |
| GET/PATCH/DELETE | `/campaigns/:id` | Detail (beserta materi) / ubah / hapus |
| POST | `/campaigns/:id/schedule` | Buat ulang jadwal (`{ days?, startDate?, platforms? }`) |
| POST | `/campaigns/:id/media/upload-url` | Signed upload URL ke Storage |
| POST | `/campaigns/:id/media` | Daftarkan materi yang sudah diunggah |
| DELETE | `/media/:id` | Hapus materi |
| GET | `/posts` | Antrean (`campaign_id`, `status`, `from`, `to`) |
| GET | `/posts/export.csv` | Ekspor CSV |
| PATCH | `/posts/:id` | Tandai selesai / batal / jadwalkan ulang / ubah caption |
| GET | `/posts/:id/logs` | Riwayat publikasi |
| GET | `/platforms` | Akun terhubung + status konfigurasi Meta |
| GET | `/platforms/meta/connect` → `/platforms/meta/callback` | OAuth Meta |
| DELETE | `/platforms/:id` | Putuskan akun (token ikut terhapus) |
| POST | `/campaigns/:id/public-page` | Aktifkan/nonaktifkan halaman listing publik (`{ enabled }`) |
| GET | `/p/:slug` | Halaman listing publik (HTML, tanpa login) |
| GET/POST | `/groups`, `/groups/bulk` | Daftar / tambah / impor massal grup Facebook (dengan `tags`) |
| PATCH/DELETE | `/groups/:id` | Ubah nama, URL, label, aktif / hapus grup |
| GET/PUT | `/groups/settings` | Pengaturan rotasi: `group_daily_limit`, `group_repeat_days` |
| PUT/DELETE | `/posts/:id/groups/:groupId` | Tandai / batalkan tanda sudah diposting ke grup |
| POST | `/internal/run-due` | Untuk cron, memerlukan header `x-cron-secret` |

Semua endpoint, kecuali `/health`, callback OAuth, `/p/*`, dan `/internal/*`, memerlukan `Authorization: Bearer <Supabase JWT>`.
