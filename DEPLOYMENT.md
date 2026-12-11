# Deployment HadirYu

Dokumen ini menjelaskan deployment produksi HadirYu menggunakan **Docker Compose + Caddy HTTPS** pada VPS (`deploy/vps/`) yang menyajikan aset Angular, API Express, dan private inference service dari satu origin HTTPS yang sama, dengan database Supabase hosted.

## 1. Selesaikan setup database

Jalankan instalasi dan verifikasi terlebih dahulu:

```bash
npm ci
npm run setup
npm run setup:validate
```

Jangan deploy sebelum login SuperAdmin dan konfigurasi **Jadwal & Lokasi** selesai.

## 2. Bangun arsip rilis VPS

Dengan Docker Desktop aktif di mesin build:

```bash
npm run lint
npm run typecheck
npm run test:vps
npm run vps:bundle
node scripts/vps/smoke.mjs
```

`npm run vps:bundle` membangun image `hadiryu-api:vps` dan `hadiryu-inference:vps` (`linux/amd64`) serta mengemas arsip bebas credential di `.cache/vps-releases/pilot-*.tar.gz`.

## 3. Deploy ke VPS (`deploy/vps/`)

Ikuti panduan lengkap pada [deploy/vps/README.md](deploy/vps/README.md):

1. Siapkan user non-root `deploy`, Docker Engine + Compose v2, firewall (`22`, `80`, `443`), serta buat volume eksternal Caddy (`hadiryu_caddy_data` dan `hadiryu_caddy_config`) bila VPS baru.
2. Upload dan ekstrak arsip rilis ke `~/hadiryu/app`, lalu jalankan `sudo docker load -i images.tar`.
3. Isi `/home/deploy/hadiryu/app/.env` (`chmod 600`) dengan `PUBLIC_HOST` (domain target, atau `PUBLIC_IP` bila memakai IP publik), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, dan `SUPABASE_SECRET_KEY`. Jangan memasukkan secret ke image Docker atau repository.
4. Jalankan `prepare.py` untuk membuat `secrets/template.key` dan sertifikat mTLS internal, simpan backup terenkripsi ke tempat aman, lalu nyalakan stack:

```bash
sudo docker compose config --quiet
sudo docker compose up -d inference api
sudo docker compose up -d gateway
```

5. Arahkan DNS *A record* domain (DNS only / langsung ke IP VPS) dan pastikan `Caddyfile` menerbitkan sertifikat HTTPS otomatis.

Setelah aktif, verifikasi:
- login dan logout;
- cookie session beratribut `Secure`, `HttpOnly`, dan kebijakan SameSite yang benar;
- request dengan `Origin` asing ditolak (`403`);
- check-in/checkout meminta lokasi & kamera sesuai aturan aktif;
- upload lampiran dan foto profil;
- ekspor Excel dari salinan template;
- route Angular tetap kembali ke SPA pada refresh.

## Alternatif: Express terpisah

API juga dapat dijalankan sebagai process Node.js:

```bash
npm run build
npm run start --workspace @absensi/api
```

Sediakan variable runtime dari `.env.production.example` melalui secret manager platform. Untuk deployment lintas-origin, isi `CORS_ALLOWED_ORIGINS` dengan origin browser exact, aktifkan `SESSION_COOKIE_SECURE=true`, dan set `TRUST_PROXY_HOPS` sesuai jumlah reverse proxy yang benar-benar dipercaya.

## Migration release berikutnya

Untuk pembaruan schema database hosted, jalankan `npm ci` lalu `npm run setup` (atau `npm run db:link:hosted`, `npm run db:deploy:hosted`, `npm run db:advisors:hosted`). Script menurunkan project ref dari `SUPABASE_URL`, menjalankan dry-run sebelum apply, dan tidak menjalankan seed. Backup database sebelum upgrade production dan jangan memakai `supabase db reset` pada hosted project.

## Rollback

Migration database bersifat forward-only. Rollback release aplikasi dilakukan dengan memuat ulang image/arsip rilis sebelumnya hanya jika schema tetap kompatibel, sambil mempertahankan `.env` dan direktori `secrets/` VPS. Untuk perubahan schema yang memerlukan koreksi, buat migration baru; jangan mengedit migration lama atau melakukan reset production.
