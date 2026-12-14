# MUSIC NM Production Proof V2 - Satu Kali Unduh, Satu Paket Lengkap

## Perubahan utama
Pada daftar Bukti Produksi dan halaman detail setiap lagu kini tersedia satu tombol: **Unduh satu paket lengkap (ZIP)**. Satu klik akan mengemas laporan yang mudah dibaca, manifest JSON, riwayat kejadian, audio asli bila tersedia, seluruh lampiran yang tersimpan, dan daftar checksum. Tidak perlu mengunduh PDF/JSON/audio satu per satu.

## Isi paket unduhan per lagu
- `00-BACA-DULU.txt`: penjelasan isi paket, cara membaca, dan batasan bukti.
- `01-LAPORAN-BUKTI.html`: laporan lengkap yang dapat dibuka offline. Untuk PDF, buka berkas ini lalu tekan `Ctrl+P` dan pilih `Save as PDF`.
- `02-MANIFEST.json`: metadata track, provider, model, jenis proses, sumber kredit, deklarasi kontribusi, hash audio, daftar lampiran, dan batasan bukti.
- `03-RIWAYAT-KEJADIAN.json`: riwayat pencatatan dan hash event lokal.
- `03-AUDIO/`: audio asli jika tersedia di cache Library atau lampiran bukti.
- `04-LAMPIRAN/`: draft lirik, project DAW, stems, invoice, lisensi, izin, dan file pendukung yang tersimpan di browser.
- `CHECKSUMS.sha256`: checksum berkas dalam paket.

## Cara menggunakan
1. Buka MUSIC NM pada browser/perangkat tempat Library dan catatan bukti dibuat.
2. Klik tombol **Bukti Produksi**.
3. Pilih lagu, klik **Lengkapi bukti**, isi kontribusi dan sumber kredit dengan jujur, tambahkan lampiran, lalu tekan **Simpan catatan**.
4. Klik **Unduh satu paket lengkap (ZIP)**.
5. Simpan ZIP tanpa mengubah isinya dan buat minimal dua salinan cadangan.
6. Buka `01-LAPORAN-BUKTI.html` untuk membaca laporan. Cetak ke PDF jika diperlukan.

## Penting: apa yang otomatis dan apa yang perlu dilengkapi
Aplikasi mengambil metadata yang memang tersedia di Library, termasuk track/task ID, judul, provider, style, status, durasi, prompt metadata yang diizinkan, serta audio cache bila ada. Kontribusi manusia, sumber kredit, bukti lisensi, lirik draft, project DAW, invoice, email izin, dan informasi klaim YouTube perlu diisi/dilampirkan oleh pengguna. Jika audio tidak ditemukan di cache/lampiran, ZIP akan mencatat dengan jelas bahwa audio tidak disertakan.

## Batas kekuatan bukti V2
Versi ini masih menyimpan data bukti secara lokal di browser/IndexedDB. Waktu pencatatan berasal dari perangkat. Hash SHA-256 hanya mengidentifikasi file, bukan membuktikan pencipta, pemilik hak, tanggal penciptaan, lisensi, atau keaslian pernyataan. Log perubahan lokal bisa dimodifikasi oleh orang yang menguasai perangkat. V2 belum memberikan cap waktu independen, tanda tangan server, atau audit log anti-perubahan. Jangan menyebut paket ini sertifikat hak cipta atau jaminan menang banding.

Hak komersial bergantung pada syarat provider/model/jenis kredit dan hak atas materi pihak ketiga. Untuk Cover/adaptasi, izin atas karya sumber tetap diperlukan. Untuk karya original, simpan bukti kontribusi kreatif manusia, draft, rekaman ide, project DAW, stems, dan dokumen lain.

## Keamanan
Jangan melampirkan API Key provider, password, token rahasia, service-account key, recovery code, atau data pribadi sensitif. File lampiran disimpan di browser/perangkat ini; gunakan perangkat yang sama untuk membuat paket.

## Status integrasi pada release GitHub Pages tanpa login
Modul Production Proof V2 adalah fitur sisi-klien yang menyimpan catatan dan lampiran di browser/IndexedDB. Fitur ini tidak memakai login, tidak menyinkronkan arsip ke server, dan tidak memberikan verifikasi independen atas pemilik atau waktu penciptaan. Pengguna yang memakai browser/perangkat yang sama dapat mengakses data lokal tersebut. Jangan memasukkan API Key provider, password, token rahasia, atau data pribadi ke catatan maupun lampiran.

Dokumen `PRODUCTION-PROOF-WORKER-API-CONTRACT.md` dan `PRODUCTION-PROOF-D1-SCHEMA.sql` merupakan rancangan server-side masa depan yang terpisah dan belum aktif pada release publik tanpa login ini. Tidak ada endpoint bukti server yang digunakan oleh aplikasi V7 saat ini.
