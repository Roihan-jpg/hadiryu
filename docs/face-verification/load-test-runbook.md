# Uji beban lokal konservatif

Runner menguji aplikasi existing pada satu cgroup Docker berisi frontend statis, Express, inference YuNet/SFace, PostgreSQL dan PostgREST. Batas gabungan: **2 CPU / 3 GiB, tanpa swap untuk kelompok tersebut**. Generator berjalan di Windows di luar kelompok. Ini bukan benchmark VPS, kamera, GPS perangkat, akurasi lintas wajah, atau backend PostgreSQL langsung yang belum dimigrasikan.

## Menjalankan

1. Docker Desktop dan Supabase lokal harus sudah aktif. Runner tidak mengubah alokasi Docker maupun menjalankan ulang project utama.
2. Model/checksum, sertifikat privat, key template lokal dan satu foto pendaftaran terenkripsi yang sudah diizinkan harus tersedia. Jangan menghapus key atau reset database manual.
3. Jalankan `npm run face:load`. Masukkan username/NIP akun yang diizinkan ketika diminta, tanpa password. Flag `-- --nip <username>` tersedia untuk otomasi. Foto akun lain tidak diakses.
4. Semua setup/build dilakukan sebelum pengukuran. Jeda 61 detik antarburst mempertahankan rate limit; pengujian lengkap membutuhkan beberapa belas menit.

`--prepare-only` hanya memverifikasi lingkungan dan pemrosesan foto. `--security-only` menjalankan transaksi/race tanpa baseline dan burst. Keduanya tidak menghasilkan rekomendasi kapasitas. `--reuse-test-image` untuk diagnosis memakai image test yang sudah dibangun; pastikan aplikasi hasil build image masih sama. Pemakaian normal selalu membangun ulang.

## Isolasi dan privasi

- Setiap resource diberi UUID dan label kepemilikan. Cleanup hanya menghapus container/volume anonim milik UUID tersebut.
- Controller CPU/memori induk diverifikasi, seluruh service menggunakan parent yang sama, dan alokasi 64 MiB pada child harus tercermin pada puncak memori induk sebelum load dimulai. Tidak memakai batas terpisah 3 GiB per container.
- Source hanya dibaca: schema PostgreSQL tanpa data, nama role/atribut tanpa password, dan foto tepat satu akun yang diizinkan. Password akun existing tidak digunakan; kredensial uji dibuat acak.
- Database terpisah dibuat dari schema existing. Tidak menjalankan migration/reset/seed terhadap database manual atau hosted, tidak mengubah RLS/grant aplikasi agar uji lolos.
- Foto diproses di memori; tidak dimasukkan image, repository, output, atau fixture file. Akun beban memakai template terenkripsi dari wajah yang sama, sehingga hasil bukan pengujian 60 identitas berbeda.
- Sertifikat mTLS/model existing di-mount read-only. Key enkripsi template untuk fixture berbeda dari key akun pengguna.
- Port generator dipublish hanya pada IPv4 loopback. Port model/database/control tidak dipublish.
- Gateway generator memakai HTTP loopback; model tetap mTLS. Cookie sesi fixture disediakan di memori untuk menguji autentikasi/otorisasi existing. Login interaktif, cookie browser dan biaya TLS publik tidak diukur.

## Beban dan penilaian

- Warm 20 pemeriksaan model nyata, baseline 20 absensi berurutan, lalu burst 5/10/20 akun dengan satu IP sebanyak tiga putaran.
- Sesi login fixture disiapkan sebelum pengukuran; login/password/enrollment kamera tidak menjadi beban yang diukur. Fixture kalender/geofence dinyatakan sintetis. Waktu server tidak diubah.
- Pemeriksaan transaksi meliputi request paralel pada sesi sama, respons body dibuang lalu replay, expiry, ownership, lokasi fixture di luar zona, rollback audit, dan check-in/checkout pada batas waktu server nyata.
- Rate limit 30 request/menit/IP, TTL, mTLS, satu worker inference, deadline, dan aturan domain dipertahankan. Tidak memasang antrean/retry baru atau memperbaiki aplikasi dalam runner.
- JSON dan Markdown di `.cache/face-load/<UUID>/report.json` dan `report.md` hanya berisi metadata. Latency sukses dipisah dari error; statistik error cepat tidak memperbaiki p95 sukses. Kelengkapan run berbeda dari kelulusan acceptance.
- Exit 0: lolos; exit 2: run selesai tetapi acceptance gagal; exit 1: setup/runner gagal. `complete=false` tidak dapat dipakai sebagai bukti kapasitas.
- `peakMemoryBytes` adalah memori cgroup termasuk page cache, bukan RSS inference saja. CPU dihitung dari counter cgroup; observasi berkala tidak mengukur puncak CPU seketika.

Saat membaca laporan, periksa jumlah sampel sukses: p95/p99 dari sedikit keberhasilan burst tidak cukup untuk menyatakan UX semua pengguna baik. Tidak ada jaminan performa hardware VPS, SSD/jaringan provider, atau beban ekspor Excel bersamaan.

Metode pembatasan mengikuti controller cgroup v2: [Docker resource constraints](https://docs.docker.com/engine/containers/resource_constraints/) dan [kernel cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html). Runner menghentikan pengujian bila keanggotaan atau limit gabungan tidak dapat dibuktikan pada Docker host yang digunakan.
