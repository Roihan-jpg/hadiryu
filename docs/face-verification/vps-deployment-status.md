# VPS pilot - 16 Oktober 2026

## Scope dan status

**AKTIF: https://178.83.188.117/login**. Deployment frontend, Express dan inference ke VPS selesai pada16Oktober2026. Public /health200, APIhealthy, modelready; smoke browser mobile/laptop dan security deployment lulus. Acceptance kamera/GPS manusia serta kapasitas serentak tetap terbuka.

Permintaan pengguna: frontend Angular, Express dan inference sederhana di VPS KVM2 Ubuntu22.04, IP178.83.188.117, memakai Supabase online existing Workers. Tidak memindahkan database ke PostgreSQL mandiri. HTTPS IP bootstrap dikonfirmasi pengguna. Paket dibangun pada laptop agar VPS1CPU/2GiB tidak perlu kompilasi. Aktivasi VPS dilakukan agent atas instruksi eksplisit pengguna, memakai SSH key dan passphrase dari file yang ditunjuk pengguna. Pengguna mengonfirmasi passwordsudo sama. Passphrase/key tidak dicetak atau dimasukkan ke argumen command; hostkey existing wajib cocok. Konfigurasi Supabase ditransfer melalui stdinSSH dan ditulis permission600/UID1000. Smoke browser otomatis dilakukan; kamera/GPS manusia belum diuji diVPS.

Runtime VPS opt-in eksplisit mempertahankan guard lokal default. Frontend dan API pada satu origin HTTPS. Caddy memakai volume sertifikat publik existing. Hanya gateway mempublish80/443; Express berbagi network namespace inference dan memakai HTTPS127.0.0.1:9443 dengan mTLS serta pinned client. Model dimuat sekali/warm-up. Inference tidak memperoleh Supabase credential atau key template. API menolak startup jika schema, key aktif, metadata model atau readiness tidak sesuai. Registry insert-only; ketidakcocokan tidak ditimpa.

## Model dan resource

YuNet2023mar/SFace2021dec, pipeline local-simple-sface2021dec-yunet2023mar-v2-7d769bd5e91cf5aa; cosine0.363 unchanged. Python3.12, OpenCV contrib4.13.0.92, NumPy2.5.3, Pillow12.3.0 terpin/hash, image baru hanya memasang runtime sederhana. Tidak memuat PAD, FaceLandmarker, ONNX Runtime. Registry tetap EVALUATION: pilot ini tidak menyatakan model lulus evaluasi sekolah. Foto/video dapat menipu.

Batas inference768MiB/0.8CPU, API512MiB/heap256MiB, gateway128MiB; jumlah batasRAM1408MiB menyisakanOS/Docker diVPS2GiB, bukan bukti kapasitas. Log driver lokal3x5MiB/service. Sertifikat mTLS365hari perlu rotasi terkoordinasi; AES key disimpan sekali dan harus dibackup aman. Persiapan ulang mempertahankan key/identitas, menolak symlink dan state parsial.

## Database hosted

Target linked ref dibandingkan dengan SUPABASE_URL existing sebelum CLI. Dry-run tepat delapan migration, tanpa seed/role changes. Berhasil diterapkan melalui db push --linked --yes:

- 20261005165228_fv_p3_enrollment_foundation.sql
- 20261005174612_fv_p3_enrollment_runtime.sql
- 20261005181655_fv_p3_model_manifest.sql
- 20261006062739_fv_p3_lifecycle_hardening.sql
- 20261006065159_fv_p3_preserve_account_auth_behavior.sql
- 20261012010000_simple_face_local.sql
- 20261012011000_simple_face_atomic_response.sql
- 20261012144040_face_enrollment_reference_portraits.sql

Tidak ada reset/seed/copy database lokal atau manipulasi timestamp. Hitungan sebelum/sesudah:3profiles,3app_accounts,0attendance. Tidak membaca password hash/foto/embedding hosted. Ketujuh tabel wajah RLStrue, SELECT browser/anonfalse, backendtrue; browser write grants0. Seluruh face RPC/triggers security invoker, browser execute0. Data API schema availability diperiksa read-only dan lulus.

Security advisors tidak menghasilkan WARNING/ERROR. INFO RLS enabled no policy pada12tabel termasuk tabel wajah disengaja: seluruh jalur browser ditutup dan hanya backend privileged yang mengakses. [Penjelasan advisor Supabase](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy).

## Verifikasi

- API30tests pada7file PASS: runtime guard, registry/key/drift, safe readiness, simple face HTTP/domain/session/race, enrollment, cipher, inference client.
- SQL lokal5file/64pgTAPtests PASS, tanpa reset database manual; mencakup enrollment, runtime, simple attendance, portraits dan audit.
- Compose/secret-exclusion2tests dan release-config10tests PASS.
- Lint, typecheck, build PASS. Warning existing RouterLink unused, Angular budget, direct eval dan CommonJS tidak diubah.
- Caddy image resmi: config validate PASS; tidak menerbitkan sertifikat baru pada laptop.
- UI18tests/2files (pendaftaran dan editGuru) PASS; jsdom MediaElement.pause warning existing.
- Image final smoke PASS: Python3.12.15, cv2API4.13.0/package4.13.0.92, NumPy2.5.3/Pillow12.3.0; tidak ada MediaPipe/ONNX Runtime terpasang. Model/checksum/load/warm-up/ready nyata cocok dengan modelVersion. No-cert caller ditolak, modelVersion berbeda ditolak, corrupted frame ditolak; packaged API health200 dan report-template tersedia.
- Dua unittest provisioner PASS dalam image final: repeat mempertahankan key/identitas dan owner/mode benar; symlink serta state parsial ditolak. Smoke volume/container dibersihkan, no published ports, OOMfalse. Warm idle inference186.3MiB/768MiB dan CPU0.07% sesaat; bukan peak load atau benchmark VPS.
- Build unduhan native pertama lambat; bundle memakai ulang hanya9direktori NumPy/OpenCV/Pillow dari image lokal, setelah exact lock SHA256 dan versi distribusi diverifikasi. Build fresh dari requirements tetap tersedia bila cache tidak ada; tidak mengubah source pipeline/weights. Dockerfile allowlist tetap menutup credential. Build image final dan export berhasil.
- Arsip .cache/vps-releases/pilot-1585b04e.tar.gz,375296568bytes,111entries; allowlist path/no env/key/pem/secrets PASS. release.json mencatat image IDs, model/checksum/runtime. SHA256 d267b64c6e8589bc53af2c402e5dda19dfd0441c07d565b22e533e09840987f7.
- HTTPS bootstrap actual read-only request200 dengan sertifikat valid. SSH BatchMode awal denied; pada deployment berikutnya agent memakai ASKPASS dengan passphrase dibaca dari file atas izin pengguna, tanpa menampilkan credential.

Tidak menjalankan default E2E yang mereset database manual. Tidak mengklaim smoke kamera/GPS/enrollment/absensi pada VPS telah lulus. Main project laptop tidak dinyalakan. Test container terisolasi dibersihkan sesudah smoke.

## Known limitations dan langkah berikutnya

Satu worker inference dan IP limit30request/menit belum diperbaiki; pilot bukan siap burst sekolah. Hasil evaluasi sebelumnya: docs/face-verification/load-test-2026-10-16.md. Pipeline/threshold/domain tidak diubah pada deployment ini.

Worker existing tidak dideploy ulang/dinonaktifkan. URL Worker masih dapat melakukan absensi tanpa wajib wajah; cutover operasional perlu menutup jalur lama secara terkoordinasi. Tidak menganggap wajib wajah global hanya karena VPS aktif. Pulang Awal dan Satpam tetap existing.

Transfer, konfigurasi, backup dan aktivasiHTTPS sudah selesai. Runbook rollback/maintenance: deploy/vps/README.md. Deployment teknis ditutup; FV-SIMPLE tetap unchecked sampai acceptance wajah/GPS manusia dan kapasitas terpenuhi.

## Files pada slice VPS

API: apps/api/src/face-runtime.ts dan spec, face-registry.ts dan spec, server.ts, app.ts, simple-face.ts, supabase-face-enrollment.ts. Packaging: deploy/vps/* dan scripts/vps/{bundle,config.test,smoke}.mjs, tiga npm scripts VPS. Dokumentasi: tasks/plan.md, tasks/todo.md, PRD.md, TechDesign.md, TASKS.md, MEMORY.md serta laporan ini. Perubahan README/load-test/simple-local-status/Workers-status preexisting dipertahankan; tidak diklaim sebagai implementasi baru slice ini. Tidak ada migration baru yang ditulis; delapan migration existing diterapkan terurut ke hosted.

Status akhir: frontend/API/private inference VPS aktif dan smoke deployment otomatis PASS. Latency20warm/server throughput tidak diukur ulang pada slice deployment. Kamera/GPS/enrollment/absensi manusia masih perlu dicoba; FV-SIMPLE keseluruhan tetap unchecked.

Pembersihan dua folder arsip parsial pilot-f0e4b565/pilot-f7b4fe52 ditolak pemeriksaan otomatis tanpa alasan rinci; tidak dicoba ulang melalui mekanisme lain. Keduanya dibiarkan di .cache/vps-releases dan hanya berisi model/public assets. Tidak mempengaruhi arsip final. Smoke container/volume sudah dibersihkan oleh runner.

## Bukti deployment VPS aktual

- Original archive375296568bytes/SHA256d267b64c6e8589bc53af2c402e5dda19dfd0441c07d565b22e533e09840987f7 diunggah melaluiSCP dan checksumremote cocok. Image API8e3d8cd7383c1b3ad915ab1af22bcf0e8745566937ae1937d4d7b50624359cb1 dan inference5e45e9dc138e55511a9403f22bdb67ee1c4c7ca8398d2490fc5a135fa32d7c9a cocok dengan manifest. Caddyexisting685ae3d7c34d9b5f8caeddc5d14051db7bbd88ff1f5a2fa0c16bd8ca328fb7af dipakai ulang.
- Startup Compose pertama gagal karena flow-sequenceYAML tmpfs tanpa tanda kutip membagi opsi menjadi beberapa mount. Reproduksi melalui regression test RED, string mount dikutip, test GREEN, lalu Compose nyata berhasil. Tidak melemahkan mount noexec/nosuid. Model/APIimage/domain tidak berubah. Source compose dan config.test diperbaiki; local archive r1 memperbaiki konfigurasi.
- Konfigurasi deployed revisionr1, composeSHA25623f5e1a97ad92dfb277f50a0c0a360981b60805c75532d746b2d71a32535e131. Canonical fixed bundle: .cache/vps-releases/pilot-1585b04e-r1.tar.gz,375296657bytes/SHA256b25cd5e66479ed00a0fd77f0024cb8cfa8fcff3114606fc71a8db47bcdeaf6e7. Archive awal diVPS tetap bukti transfer; jika reinstall gunakan r1/source terkoreksi, jangan menimpa compose dengan archive awal.
- Private key/mTLS baru diprovision padaVPS; tidak menyalin template/foto/key database lokal. AES32bytes mode600UID1000. Backup secrets terenkripsiDPAPICurrentUser pada .cache/vps-backups/pilot-1585b04e-secrets.dpapi (11254bytes) tersimpan di laptop. Restoretest proses terpisah membuktikan gzip/tar23entries, keyAES32bytes, privateCA/client/serverkey tersedia; plaintext hanya di memori, tidak ditulis ke disk. Backup terikat profilWindowsHP; bukan bukti pemulihan lintas komputer/profil.
- mTLSleaf client/server berakhir16Oktober2027 12:23:18UTC; rotasi belum otomatis. Public TLS valid/authorized sampai23Oktober2026 00:15:52UTC, renewal otomatisCaddy memakai volumeexisting. Tidak menonaktifkan validasi sertifikat.
- APIhealthy dan private modelready padaVPS. Koneksi tanpa clientcert, wrongmodelversion, corruptedframe ditolak melalui actual image; APIhealth200. Input uji corrupted buatan bukan wajah manusia dan tidak mencatat absensi.
- Bootstrap hadiryu-proxy stopped/exited tetapi dipertahankan. Gatewaypublik80/443; API/inference tidak publishport, privateruntime readonly/capdropALL, inference tidak menerima Supabase/templatekey. Public TCP3000/9443/2019 tidak dapat diakses. Restart0/OOMfalse ketigacontainer.
- Browser Chromium real HTTPS393x852 dan1365x900 PASS: login200, username/passwordfield terlihat, securecontexttrue, nohorizontaloverflow, pageerror0/HTTPfailedasset0, health200 dan anonymousenrollment401. Screenshot ditinjau, evidence .cache/vps-access/evidence/.
- Security HTTP aktual: HTTP->HTTPS308; authme/adminteachers/faceSessions/legacyCheckin tanpa sesi dengan headerCSRF yang benar menghasilkan401AUTH_REQUIRED. Originlain403CORS_ORIGIN_FORBIDDEN, missingXRequestedWith403CSRF_PROTECTION_REQUIRED. Permintaan .env tidak membocorkan publishable/secretkey. Smoke awal mengira anonymousPOST401 tanpa headerCSRF; setelah membaca interceptor/policy, probe diperbaiki meniru browser dan menguji missing-header secara terpisah. Policy produksi tidak diubah.
- Resource snapshot VPSidle: inference208.8MiB/768MiB, API141.5MiB/512MiB, gateway14.47MiB/128MiB; VMused646MiB/1963MiB, available1130MiB, swap38MiB, diskused8.3GiB/15GiBavailable. CPUidle kira-kira0.14persen gabungan sesaat. Bukan peak/load benchmark.
- Setelah smoke: profiles3/accounts3/template0/faceAttendanceSessions0/attendance0; modelregistrybertambah menjadi1 oleh startup insert-only. Tidak membuatakun, meresetpasswordaplikasi atau memalsukanGPS/waktu/absensi. Gunakan akunonlineWorkers existing untuk login; enrollmentlokal tidak dipindahkan.
- Final full lint, strengthenedtest:vps2tests dan diffcheck PASS. Typecheck/build/API30/UI18/SQL64 sebelumnya tetap berlaku untuk image tak berubah; default E2E/reset tidak dijalankan. Tidak mengklaim login valid/kamera/GPS manusia lulus otomatis.

Deployment teknis selesai; pengguna dapat menguji dariHP tanpa menyalakan laptop/serverlokal. Worker lama masih aktif dan bypassURLlama belum ditutup. Antrean/rateIP30request per menit dan kapasitas KVM2 memerlukan pekerjaan/evaluasi terpisah sebelum operasi serentak sekolah.


## Koreksi menu pendaftaran di VPS — 16 Oktober 2026

Penyebab terkonfirmasi: tiga kontrol UI memakai `isLocalEvaluationHost()` sehingga alamat publik VPS menyembunyikan tautan Profil Guru, izin daftar ulang dan foto enrollment admin. Akun yang dilaporkan dikonfirmasi Guru aktif melalui pembacaan role/status saja. Tidak ada template/foto/password aplikasi dibaca untuk diagnosis.

Kontrak `FaceCapabilitiesSchema` dan GET `/api/face/capabilities` kini mengumumkan `{enrollmentEnabled:boolean}` berdasarkan service yang dikonfigurasi Express, `Cache-Control:no-store`. Endpoint publik hanya metadata fitur; tidak memuat identitas, biometrik atau konfigurasi privat. Readiness sementara tidak menyembunyikan menu. Query Angular bersama memvalidasi respons; kontrol tetap dibatasi role. Helper hostname dihapus. Dialog admin bereaksi terhadap capability yang datang terlambat, memuat foto sekali dan mempertahankan pencabutan object URL.

Deploy patch `face-navigation-20261016-1320`: archive 480233 byte, SHA256 `8161d0ca870d844a1a9a74f5ca602a4e97c4e1b6b1da1d1473f6194d1701cd5f`. Overlay compiled API/contracts dibangun dari image VPS existing tanpa install dependency; image baru `hadiryu-api:face-navigation-20261016-1320`, ID `sha256:aa1693971fa0c9cab5982736fddb10275460d3250cf9bc7e9034a9c00b1483dc`. Compose SHA256 `aa983a87f09a7bc2bf1b14cbd68fa6369ac1edab5df07350e4be77a33d31fb82`. Hanya API dibuat ulang; inference ID/start time tidak berubah. Tiga puluh lima berkas web diperbarui; index dipublikasikan atomik terakhir, SHA256 `18ffc24aba43ddeb47cde52ec682a6b85bf9ca3496de11d6aa61d539f22c741f`. Aset lama serta backup Compose/index tersedia di `/home/deploy/hadiryu/face-navigation-20261016-1320/` untuk rollback. Model, threshold, key, Supabase hosted, aturan absensi dan Workers tidak diubah; tanpa migration.

Uji publik awal memperlihatkan unduhan aset besar tersendat/timeout meskipun API sehat dan pembacaan aset dari dalam VPS cepat. `encode zstd gzip` diaktifkan pada Caddy, divalidasi dan di-reload tanpa restart model; source `deploy/vps/Caddyfile` mengikuti. Sampel JS 344725 byte menjadi transfer terkompresi 121017 byte dari curl VPS; fetch eksternal gzip berhasil dalam 6769 ms pada satu sampel. Ini diagnosis pengiriman aset, bukan benchmark inference atau jaminan koneksi. Uji browser publik memakai allowance cold-download 120 detik/expect60, terpisah dari batas server inference yang tidak berubah.

Bukti pengujian:

- RED: dua API test mendapat404 sebelum route tersedia; tiga regresi UI gagal sebelum hostname gate diganti. GREEN: delapan API test capability/enforcement dan31 unit UI/service terkait lulus.
- Full frontend215/215 lulus; lint/typecheck/build lulus, warning Angular/budget/CommonJS existing tetap. VPS config2/2 dan diffcheck lulus pada verifikasi akhir.
- E2E navigasi lokal10/10 lulus; E2E kamera/submit/attendance existing10/10 lulus setelah dua fixture admin diperbarui agar mengumumkan capability, tanpa melemahkan assertion.
- Browser real HTTPS VPS: Guru berhasil melihat tombol dari Profil lalu membuka halaman enrollment pada mobile27,0 detik dan laptop32,5 detik, 2/2 lulus. Identitas login/status enrollment adalah fixture browser, sedangkan bundle dan capability berasal dari VPS aktual. Tidak membuat sesi aplikasi, mengunggah wajah atau mencatat absensi nyata. Screenshot fixture ditinjau di `.cache/vps-access/evidence/face-navigation-{mobile,laptop}.png`. Kontrol foto/reenrollment admin juga lulus pada satu skenario laptop publik setelah kompresi. Run publik awal10 skenario menghasilkan8 kegagalan terkait cold asset loading/waktu tunggu dan2 lulus; tidak diklaim sebagai full public E2E green. Role/feature-disabled coverage10/10 lokal tetap berlaku.
- `/health`200, capability aktualtrue, APIhealthy, semua container running, OOMfalse/restart0 pada API.
- **Suite `npm test` penuh belum hijau:** API372/377 lulus, lima kegagalan pada tiga file integrasi jadwal/geofence/check-in/checkout; satu hook cleanup konflik versi. Test lama mengasumsikan geofence circle100/akurasi50 dan konfigurasi seed; database lokal manual memakai polygon/akurasi15 dan versi2026-10-12. Pengujian dijalankan tanpa isolasi database terlebih dahulu; ini kekeliruan pelaksanaan verifikasi. Tidak mereset atau melemahkan test, tidak mengubah domain aplikasi demi fixture. Efek fixture schedule/geofence lokal dipulihkan secara transaksional dari before_data audit pertama dan dibandingkan persis untuk seluruh nilai/tanggal efektif (2schedule/1geofence), lalu3baris versi fixture, reporting row2099 dan akun/audit AdminT05 yang dibuat run ini dibersihkan. Pemulihan tidak mengubah timestamp absensi; timestamp updated_at konfigurasi tidak diklaim kembali identik sebelum uji. SQL pemulihan terlingkup disimpan di `.cache/vps-access/restore-local-test-fixtures.sql`. Database hosted VPS tidak disentuh oleh suite ini. Jangan ulang suite legacy pada database manual; gunakan database disposable terpisah untuk menutup gate tersebut.

Perbaikan navigasi sudah aktif dan diverifikasi; FV-SIMPLE keseluruhan tetap terbuka untuk acceptance manusia/kapasitas dan suite integrasi yang terisolasi. Pengguna dapat refresh Profil saya atau membuka https://178.83.188.117/guru/face-enrollment setelah login sebagai Guru.

Final probe publik berbatas8detik: /health200, /api/face/capabilities200 true, /api/face/enrollment/status tanpa cookie401AUTH_REQUIRED. Ulang broad security-smoke pascapatch tersendat tanpa deadline dan dihentikan; tidak diklaim lulus ulang. Bukti security baseline sebelumpatch tetap historis. Tidak ada serverdev4201 tersisa setelah E2E.


## Migrasi dan aktivasi pada VPS baru (`178.83.188.237`) — 9 Desember 2026

Pada device baru (`lenovoc34`), link workspace dipulihkan dengan `npm ci`, lalu `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:vps`, `npm run vps:bundle`, dan smoke test Docker lokal (`scripts/vps/smoke.mjs`) diverifikasi lulus penuh. Paket rilis terbaru `.cache/vps-releases/pilot-cb14d447.tar.gz` (`378647186` byte, SHA256 `d32a4dea146bb1cf4cdac1cd1b315a111efd42c125805a9d1eb2bc8b5eb3e117`) memuat build penuh terbaru termasuk perbaikan navigasi enrollment (`GET /api/face/capabilities`) dan kompresi `encode zstd gzip` di Caddy.

- **Provisioning & keamanan VPS baru (`178.83.188.237`):** Ubuntu 22.04.1 LTS (1 vCPU, 1975 MiB RAM, 1021 MiB Swap, 19 GB disk bebas awal), terpasang Docker Engine `29.10.1` dan Docker Compose `v5.8.1`. User `deploy` (UID 1000) disiapkan dengan pasangan SSH key Ed25519 baru di `C:\Users\lenovoc34\.ssh\hadiryu-vps`, host key dicatat (`SHA256:bdHzHlX0CWEMy7gVoviqKzxuRdIOJKd5DtwnxGb6Ass`), login SSH dikunci ke *public key only* (`PermitRootLogin no`, `PasswordAuthentication no`, `KbdInteractiveAuthentication no`), dan UFW diaktifkan hanya untuk `22/tcp`, `80/tcp`, dan `443/tcp`. External volume `hadiryu_caddy_data` dan `hadiryu_caddy_config` dibuat sebelum Compose berjalan; `deploy/vps/README.md` diperbarui untuk alur VPS baru.
- **Database hosted existing (`jlqzeytwwdnooepagknb.supabase.co`):** Atas konfirmasi pengguna untuk membersihkan data uji wajah lama sebelum deploy ke VPS baru, `3` baris `face_attendance_sessions` dan `2` baris `biometric_templates` (cascade `2` baris `face_enrollment_portraits`) dibersihkan tanpa menyentuh `attendance_records` (`1` baris tetap utuh), `profiles` (`5`), `app_accounts` (`5`), atau `face_model_versions` (`1` model `local-simple-sface2021dec-yunet2023mar-v2-7d769bd5e91cf5aa`).
- **Aktivasi & backup secrets:** Image `hadiryu-api:vps` (`c3dbb3928b11`) dan `hadiryu-inference:vps` (`3b104d340c5d`) dimuat, `/home/deploy/hadiryu/app/.env` ditulis `mode 0600` (UID 1000), `prepare.py` membuat key AES-256-GCM baru (`mode 600`, UID 1000, 32 byte) dan sertifikat mTLS (berlaku hingga `9 Dec 2027 GMT`), serta backup terenkripsi DPAPI `CurrentUser` (`lenovoc34`) disimpan di `.cache/vps-backups/vps-237-secrets.dpapi` dan diverifikasi `23` entri termasuk `secrets/template.key`.
- **Verifikasi runtime & publik:** Ketiga container (`inference`, `api` healthy, `gateway`) berjalan (`oom=false`, `restarts=0`, idle memory `inference 215.7MiB/768MiB`, `api 135.3MiB/512MiB`, `gateway 12.83MiB/128MiB`). Port `3000`/`9443`/`2019` tertutup dari publik. Probe privat mTLS lulus; HTTP `:80` redirect `308` ke HTTPS; sertifikat Let's Encrypt IP `178.83.188.237` (`authorized: true`, valid `9–16 Dec 2026 GMT` auto-renew Caddy); `GET /health` `200`; `GET /api/face/capabilities` `200 {"enrollmentEnabled":true}`; `/api/auth/me` & `/api/face/enrollment/status` tanpa sesi `401 AUTH_REQUIRED`; origin asing `403 CORS_ORIGIN_FORBIDDEN`; POST tanpa `X-Requested-With` `403 CSRF_PROTECTION_REQUIRED`; `/.env` tidak membocorkan secret. Browser Playwright Chromium (`393x852` mobile & `1365x900` desktop) pada `https://178.83.188.237/login` lulus dengan `isSecureContext: true`, `0` horizontal overflow, `0` page errors, dan `0` failed requests.
- **Aktivasi domain publik `https://hadiryu.my.id` (10 Desember 2026):**
  - Delegasi DNS dipindahkan ke Cloudflare (`roman.ns.cloudflare.com`, `sonia.ns.cloudflare.com`) dengan record `A` `hadiryu.my.id` → `178.83.188.237` dan `www.hadiryu.my.id` → `178.83.188.237` (keduanya *DNS only*).
  - [`deploy/vps/Caddyfile`](file:///d:/absensi-guru/deploy/vps/Caddyfile) dan [`deploy/vps/compose.yaml`](file:///d:/absensi-guru/deploy/vps/compose.yaml) diperbarui untuk memakai `PUBLIC_HOST` (`https://hadiryu.my.id`), dengan redirect `308` dari `www.hadiryu.my.id` ke `https://hadiryu.my.id`.
  - Sertifikat TLS Let's Encrypt 90 hari (`Dec 9 2026 – Mar 9 2027 GMT`) untuk `hadiryu.my.id` dan `www.hadiryu.my.id` terbit dan tervalidasi (`authorized: true`); `/health` `200`, `/api/face/capabilities` `200 {"enrollmentEnabled":true}` (`Access-Control-Allow-Origin: https://hadiryu.my.id`), unauth `401`, origin asing `403 CORS`, missing CSRF `403`, serta Playwright Chromium `393x852` & `1365x900` pada `https://hadiryu.my.id/login` lulus bersih.
- **Scope:** Cloudflare Workers lama dan VPS lama (`178.83.188.117`) tidak diubah. Acceptance kamera, GPS, dan enrollment manusia nyata untuk `FV-SIMPLE` tetap terbuka untuk diuji langsung oleh pengguna pada `https://hadiryu.my.id/login`.
