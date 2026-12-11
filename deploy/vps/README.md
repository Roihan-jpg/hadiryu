# HadirYu VPS pilot

Frontend statis + Express + inference YuNet/SFace pada VPS KVM2; Supabase online existing tetap database. Pipeline/model/threshold existing dipertahankan. Ini pilot, bukan kelulusan kapasitas sekolah. Satu worker dan batas IP30request/menit tetap; beban serentak masih dapat ditolak. Tidak ada liveness/PAD, foto/video dapat menipu.

## Transfer dari laptop

Build lewat `npm run vps:bundle` di repository laptop, dengan Docker Desktop aktif. Build tidak menjalankan project utama. Upload arsip hasil menggunakan `scp -i "$env:USERPROFILE\.ssh\hadiryu-vps" <arsip> deploy@178.83.188.117:~/hadiryu/`. Private key tetap di laptop.

Di VPS ekstrak ke direktori release baru, bukan folder `proxy` bootstrap. Jangan menimpa `.env` atau direktori `secrets` deployment sebelumnya.

### Prasyarat khusus VPS baru (tanpa container bootstrap sebelumnya)

Pada VPS baru yang belum pernah menjalankan `hadiryu-proxy`, buat external volume Caddy dan buka port firewall `80`/`443` sebelum menjalankan Compose:

```bash
sudo docker volume create hadiryu_caddy_data
sudo docker volume create hadiryu_caddy_config
```

`Caddyfile` memakai sertifikat ACME `shortlived` untuk IP publik (`https://{$PUBLIC_IP}`). Jika VPS baru memakai nama domain alih-alih IP publik, sesuaikan `Caddyfile` terlebih dahulu (hapus blok `default_sni` dan `issuer acme { profile shortlived }` atau ganti dengan host domain target).

### Contoh untuk release pertama:

```bash
mkdir -p ~/hadiryu/app
tar -xzf ~/hadiryu/pilot-RELEASE.tar.gz -C ~/hadiryu/app
cd ~/hadiryu/app
sudo docker load -i images.tar
umask 077
cp -n .env.example .env
chmod 600 .env
nano .env
```

Isi URL, publishable key dan secret key Supabase online yang sama dengan Workers. Jangan menyalin key ke chat atau memakai Supabase lokal laptop. Placeholder `REPLACE_ME` wajib diganti. Tidak ada credential pada arsip build.

## Schema dan data existing

Pada 16 Oktober 2026, delapan migration hosted sampai `20261012144040_face_enrollment_reference_portraits.sql` sudah diterapkan melalui CLI linked setelah project ref dan dry-run diverifikasi. Akun dan jumlah absensi tetap; RLS/grants backend-only diperiksa kembali. Tidak perlu menjalankan migration lagi untuk paket pertama ini. Tidak ada migration/reset/seed otomatis pada container. Untuk perubahan berikutnya, verifikasi target serta dry-run, tinjau SQL dan siapkan backup; jangan memakai `--include-seed`, `db reset` atau menyalin database lokal. Bila metadata migration berbeda, hentikan dan evaluasi; jangan memaksa baseline.

Startup memeriksa tabel wajah, kesesuaian key template ACTIVE/DISABLED, registry versi model, dan readiness mTLS. Metadata model baru boleh diinsert; model existing tidak ditimpa. Jika `FACE_TEMPLATE_KEY_MISMATCH`, pulihkan key yang benar dari deployment asal melalui jalur aman. Jangan menghapus template, membuat key baru berulang, atau menyalin key lokal ke database hosted tanpa verifikasi provenance. Berhenti sebelum melayani request bila schema/key/model tidak cocok.

## Siapkan rahasia privat pada VPS

```bash
mkdir -p secrets
sudo docker run --rm --user 0 --mount "type=bind,source=$PWD/secrets,target=/output" hadiryu-inference:vps python prepare.py
```

Key AES256GCM dibuat sekali pada `secrets/template.key`, owner UID1000 mode600. Client TLS hanya pada API; server TLS hanya pada inference; CA private key tidak di-mount ke runtime. Persiapan ulang mempertahankan key dan identitas client; symlink atau state parsial ditolak. Backup `secrets` terenkripsi ke tempat terpisah dengan akses terbatas, jangan ke repository/chat/image. Kehilangan key membuat template dan foto existing tidak dapat didekripsi. Key material tidak masuk log.

Sertifikat mTLS privat berlaku365hari; catat expiry dan lakukan rotasi terkoordinasi sebelum habis, dengan mempertahankan template.key. Rotasi mTLS otomatis belum tersedia. Sertifikat publik IP dikelola Caddy dengan pembaruan otomatis; volume `hadiryu_caddy_data` dan `hadiryu_caddy_config` bootstrap dipakai kembali dan tidak boleh dihapus.

## Verifikasi sebelum mengganti halaman bootstrap

```bash
sudo docker compose config --quiet
sudo docker compose up -d inference api
sudo docker compose ps
sudo docker compose logs --tail 30 api
```

Tunggu API healthy. Jangan menghentikan halaman bootstrap bila API belum healthy. Log hanya metadata/error aman, tetapi jangan kirim `.env`, `docker inspect` environment atau `docker compose config` tanpa `--quiet` ke chat. Bila schema belum siap, perbaiki melalui alur migration terverifikasi; jangan melewati readiness.

## Aktifkan web aplikasi

Hanya setelah API healthy:

```bash
# Lewati perintah stop hadiryu-proxy jika ini VPS baru tanpa container bootstrap
sudo docker stop hadiryu-proxy
sudo docker compose up -d gateway
curl -I https://178.83.188.117
curl https://178.83.188.117/health
```

Bootstrap container sengaja tetap ada dalam keadaan stopped untuk rollback. Hanya gateway mempublish80/443; API dan inference tidak mempublish port. API berbagi namespace jaringan inference sehingga client mTLS tetap HTTPS127.0.0.1. Gateway mencapai API melalui private Docker bridge. Inference tidak menerima Supabase credential dan tidak punya mount client key/template key.

Uji login Guru, enrollment/photo admin, wajah+GPS check-in/checkout, wajah berbeda, expired/replay dan error model dengan akun uji yang disepakati. Lokasi/jadwal/waktu server tetap aturan existing. Jangan mengarang GPS atau mengubah timestamp pengguna untuk meluluskan smoke. Model harus lulus kamera manusia dan load test aktual sebelum dipakai serentak sekolah. Worker deployment lama tidak diubah dan URL lamanya masih dapat melayani absensi tanpa enforce wajah. Sebelum pemakaian operasional sekolah, perlu cutover yang menutup jalur lama; jangan menganggap wajib wajah berlaku di seluruh URL hanya karena VPS aktif. Untuk pilot, gunakan hanya alamat VPS yang diuji.

## Rollback dan pembaruan

Jika gateway aplikasi bermasalah:

```bash
sudo docker compose stop gateway
sudo docker start hadiryu-proxy
```

Ini mengembalikan halaman HTTPS bootstrap, tidak membatalkan transaksi absensi yang sudah tersimpan. Jangan melakukan rollback database dengan reset. Untuk upgrade aplikasi berikutnya, backup env/secrets dan identitas image, pertahankan model+key serta lakukan compatibility preflight. Bundle ini tidak menyediakan migrasi otomatis antardirektori release atau rollback image aplikasi yang sudah melayani produksi.

Limit awal: inference768MiB, API512MiB (heap256MiB), gateway128MiB, log lokal3x5MiB per service. Total batas container1408MiB bukan jaminan RSS gabungan/throughput. OS dan Docker memerlukan sisa memori VPS2GB; kapasitas tetap harus diukur. Tidak ada build aplikasi di VPS atau database tambahan di VPS pada pilot ini.
