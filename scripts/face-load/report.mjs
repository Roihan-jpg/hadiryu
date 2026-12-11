import {summarize} from './core.mjs';

const milliseconds=value=>Number.isFinite(value)?value.toFixed(1)+' ms':'—';
function cpuUsage(sample){return Number(sample.cpu?.match(/^usage_usec (\d+)/m)?.[1]??0);}
export function renderReport(report){
  if(!report.complete||report.securityOnly||report.preparationOnly)return `# Uji beban lokal konservatif\n\nBelum dapat menyimpulkan kapasitas: rangkaian uji kapasitas belum selesai. Cleanup: ${report.cleanup?'berhasil':'perlu diperiksa'}.\n`;
  const phases=report.phases??[],failures=phases.some(phase=>phase.success<phase.attempts),security=report.security??[];
  const baseline=phases.find(phase=>phase.kind==='sequential');
  const commit=summarize((report.metrics?.rpc??[]).filter(value=>value.name==='face_attendance_finish'));
  const samples=report.samples??[];
  const cpu=[];
  for(let i=1;i<samples.length;i++){
    const wall=(Date.parse(samples[i].at)-Date.parse(samples[i-1].at))*1000;
    if(wall>0)cpu.push((cpuUsage(samples[i])-cpuUsage(samples[i-1]))/wall);
  }
  const memory=(Number(report.finalResources?.peakMemoryBytes??0)/1024**2).toFixed(1);
  const date=report.startedAt?new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'long',year:'numeric'}).format(new Date(report.startedAt)):'tanggal laporan tidak tersedia';
  const rows=phases.map(phase=>`| ${phase.kind==='sequential'?'Berurutan':'Burst '+phase.concurrency} | ${phase.repeat??'—'} | ${phase.success}/${phase.attempts} | ${milliseconds(phase.p50Ms)} | ${milliseconds(phase.p95Ms)} | ${milliseconds(phase.p99Ms)} | ${Object.entries(phase.failures??{}).map(([code,count])=>code+': '+count).join(', ')||'—'} |`).join('\n');
  return `# Uji beban lokal konservatif — ${date}

Rangkaian selesai: **${report.complete?'ya':'tidak'}**. Acceptance kapasitas: **${report.passed?'LULUS':'BELUM LULUS'}**. Ini uji Docker lokal, bukan benchmark hardware VPS atau jaminan kapasitas KVM-3.

## Lingkungan dan batas uji

- Seluruh frontend statis, Express, model nyata YuNet/SFace, PostgreSQL dan PostgREST memakai satu parent cgroup: **2 CPU / 3 GiB**. Keanggotaan service dan pembatasan diverifikasi; probe alokasi child tercermin pada peak induk (${report.aggregateAllocationProbeBytes??0} bytes).
- Model: ${report.modelVersion??'tidak tersedia'}. Schema database existing disalin tanpa data pengguna, fingerprint ${report.schemaSha256??'tidak tersedia'}.
- Satu foto pendaftaran yang diizinkan digunakan berulang untuk akun sintetis. Ini bukan pengujian kamera langsung, GPS nyata, spoofing, atau akurasi lintas pengguna.
- Login/password fixture disiapkan sebelum load. Generator di luar cgroup; semua request memakai satu IP. Rate limit, TTL, satu worker inference, threshold, dan deadline existing dipertahankan. Jeda 61 detik memisahkan jendela rate limit.
- Gateway generator memakai HTTP loopback; koneksi model tetap mTLS. Sesi login sintetis disediakan sebelum load, sehingga login interaktif, cookie browser dan biaya TLS/jaringan publik tidak diukur.
- Frontend disajikan sebagai file statis; burst mengukur API absensi, bukan 60 browser yang mengunduh seluruh aset. Ekspor Excel, migrasi backend ke koneksi PostgreSQL langsung dan jaringan/SSD VPS tidak diukur.

## Hasil permintaan

| Skenario | Putaran | Berhasil | p50 sukses | p95 sukses | p99 sukses | Penolakan |
|---|---:|---:|---:|---:|---:|---|
${rows}

Persentil hanya memakai request sukses. Penolakan cepat tidak dimasukkan sebagai hasil performa sukses. Pada burst dengan sedikit sampel sukses, p95/p99 tidak cukup untuk menyimpulkan UX seluruh pengguna baik.

## Model, transaksi, dan sumber daya

- 20 warm pemeriksaan satu frame melalui model sungguhan: ${report.warmModel?.success??0}/${report.warmModel?.attempts??0} sukses; p50 ${milliseconds(report.warmModel?.p50Ms)}, p95 ${milliseconds(report.warmModel?.p95Ms)}, p99 ${milliseconds(report.warmModel?.p99Ms)}.
- Baseline 20 transaksi absensi berurutan melalui API: ${baseline?.success??0}/${baseline?.attempts??0}; p95 ${milliseconds(baseline?.p95Ms)}. Waktu ini mencakup issuance sesi dan submission; jeda rate limit tidak dihitung sebagai latency request.
- RPC commit sukses: ${commit.success} sampel; p50 ${milliseconds(commit.p50Ms)}, p95 ${milliseconds(commit.p95Ms)}. Ini termasuk transport lokal PostgREST, bukan waktu SQL murni.
- Peak memori seluruh cgroup: **${memory} MiB**, termasuk page cache dan persiapan, bukan RSS model saja. OOM: **${report.noOom?'tidak terdeteksi':'perlu diperiksa'}**.
- Perkiraan penggunaan CPU tertinggi antarsampel: **${cpu.length?Math.max(...cpu).toFixed(2):'—'} CPU**, dengan kuota terverifikasi 2 CPU. Timestamp diterima di host setelah pengambilan counter; variasi transport/scheduler dapat memberi angka interval sedikit di atas kuota. Ini bukan puncak CPU seketika; observasi sendiri sedikit menambah beban.

## Integritas dan privasi

${security.map(value=>'- '+(value.passed?'PASS':'FAIL')+' — '+value.name).join('\n')}

- Absensi ganda per akun/tanggal: ${report.records?.duplicateTeacherDates??'belum diperiksa'}.
- Record tidak sesuai hasil request pada aktor load: ${report.integrity?.unexpectedRecords??'belum diperiksa'}.
- Foto polos ditemukan pada log: ${report.privacy?report.privacy.rawPhotoDetected?'YA':'tidak':'belum diperiksa'}; credential terpilih ditemukan pada log: ${report.privacy?report.privacy.credentialDetected?'YA':'tidak':'belum diperiksa'}.
- Cleanup resource runtime dan volume database sementara: ${report.cleanup?'berhasil':'perlu diperiksa'}. Source akun/absensi tidak ditulis oleh runner. Build cache/image dan laporan metadata dapat dipertahankan untuk pengulangan.

## Rekomendasi

${failures?'**Perlu perbaikan aplikasi terlebih dahulu.** Keberhasilan berurutan tidak berarti burst siap digunakan. INFERENCE_BUSY menandai worker sedang dipakai; RATE_LIMITED berasal dari batas IP aplikasi. Menambah CPU/RAM saja tidak menghapus kedua kebijakan tersebut. Antrean/retry dan kebijakan rate limit perlu dirancang serta diuji sebagai perubahan terpisah; runner ini tidak mengubahnya.':'Tidak ditemukan penolakan kapasitas pada skenario yang selesai. KVM-3 layak diuji pada server nyata, dengan tetap memeriksa seluruh gate integritas, resource, dan privasi.'}

${security.some(value=>!value.passed)||!report.cleanup||!report.noOom||report.privacy?.rawPhotoDetected||report.privacy?.credentialDetected?'Ada gate integritas/resource/privasi/cleanup yang belum lulus; jangan memakai hasil ini sebagai persetujuan operasional.':'Gate integritas/resource yang tercatat tidak menunjukkan kebutuhan membeli paket lebih besar hanya untuk mengatasi penolakan burst. Kesesuaian KVM-3 tetap harus diverifikasi di VPS setelah perbaikan aplikasi.'}
`;
}
