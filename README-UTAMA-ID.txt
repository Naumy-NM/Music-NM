MUSIC NM — PRODUCTION RELEASE V7 (GITHUB PAGES / TANPA LOGIN)
=============================================================

PAKET INI
---------
- Aplikasi MUSIC NM V7 dengan penyempurnaan paired arrangement pada Generate dan Cover.
- Create, Vocal, Instrumental, Cover, Library, pengaturan provider, pemutar,
  unduhan, dan fitur lain yang disertakan dari basis V6/V7.
- Menu "Buat Lagu dari Judul" dan 23 pilihan negara/locale Language Match.
- Production Proof V2 untuk metadata lokal, SHA-256 saat tersedia, dan ekspor bukti.
- Halaman login Firebase sudah dihapus. Aplikasi langsung terbuka saat dibuka.
- Cloudflare Worker opsional telah disesuaikan menjadi proxy BYOK tanpa login.

PENTING: MODE PUBLIK BYOK
-------------------------
Aplikasi ini berjalan tanpa akun/login. Setiap pengguna harus memasukkan API Key
miliknya sendiri melalui menu Pengaturan. API Key disimpan di localStorage browser
pengguna masing-masing dan digunakan dari browser tersebut.

Artinya:
- Jangan memasukkan API Key pribadi pemilik ke file JavaScript, HTML, konfigurasi,
  atau ZIP yang akan diunggah ke GitHub.
- Jangan membagikan API Key melalui chat atau commit Git.
- Pengguna yang membuka aplikasi dapat melihat dan mengelola API Key miliknya sendiri
  melalui browser/perangkatnya. Jangan gunakan API Key admin/pemilik sebagai key umum.
- GitHub Pages adalah hosting statis publik; file aplikasi yang diterbitkan dapat
  dilihat dan diunduh pengunjung.
- Tanpa login, tidak ada pembatasan anggota, persetujuan admin, atau kontrol akun.

UPLOAD KE GITHUB PAGES
----------------------
Catatan kompatibilitas: folder internal `songnmfy/` dan sejumlah identifier teknis lama tetap dipertahankan agar URL, proxy unggah, pengaturan, serta Library di browser tidak terputus. Nama yang tampil kepada pengguna adalah MUSIC NM.

1. Ekstrak ZIP ini.
2. Buka folder hasil ekstrak. Di dalamnya harus terlihat index.html dan folder songnmfy.
3. Upload SELURUH ISI folder tersebut ke ROOT repository GitHub (bukan folder pembungkus ZIP).
4. Pastikan index.html berada di root repository dan folder songnmfy berada sejajar dengannya.
5. Commit/push ke branch utama (misalnya main).
6. Di repository GitHub, buka Settings > Pages.
7. Pada Build and deployment, pilih Source: Deploy from a branch.
8. Pilih branch main dan folder /(root), lalu Save.
9. Tunggu proses Pages selesai, lalu buka URL Pages yang ditampilkan GitHub.

GitHub Docs: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

Catatan: GitHub Pages dari repository publik tersedia pada GitHub Free. Situs Pages
bersifat publik di internet, jadi jangan simpan rahasia di repository.

API KEY DAN PROVIDER
--------------------
1. Buka aplikasi.
2. Masuk ke Pengaturan.
3. Pilih provider Kie.ai, SunoAPI.org, atau Apiframe.
4. Masukkan API Key sendiri, lalu simpan.
5. Periksa saldo/kredit sebelum melakukan Generate atau Cover karena pemanggilan API
   dapat memakai kredit berbayar/bonus.

CATATAN WORKER / APIFRAME
-------------------------
Kie.ai dan SunoAPI.org menggunakan jalur provider yang tersedia pada aplikasi. Untuk
jalur yang memerlukan proxy upload, aplikasi dapat diarahkan ke Worker Cloudflare.
Apiframe menggunakan proxy Worker pada /Metadata/api/apiframe-proxy.

Worker opsional ada di folder cloudflare-worker/worker.js. Untuk mengaktifkannya:
1. Deploy worker.js sebagai Cloudflare Worker milik Anda.
2. Pastikan origin website GitHub Pages diizinkan. Origin akun saat ini sudah
   dimasukkan ke daftar default: https://kampung-ombak.github.io.
3. Buka songnmfy/upload-proxy-config.js dan isi URL Worker, contoh:
   window.SONGNMFY_UPLOAD_PROXY_URL = "https://nama-worker.nama-akun.workers.dev";
4. Commit perubahan konfigurasi setelah mengganti placeholder dengan URL Worker Anda.
5. Tes GET /health pada URL Worker; hasil seharusnya menunjukkan service MUSIC NM BYOK proxy.

KEAMANAN WORKER TANPA LOGIN
---------------------------
Worker tidak menyimpan API Key provider dan menerima key dari request per pengguna.
Namun CORS/origin allowlist bukan sistem autentikasi: klien non-browser dapat meniru
header Origin. Karena itu proxy ini memang ditujukan untuk BYOK (setiap pengguna
memakai key sendiri), bukan untuk meneruskan API Key rahasia pemilik aplikasi.
Aktifkan Cloudflare rate limiting/monitoring bila Worker dipakai secara publik.
Jangan memasukkan key admin/pemilik ke frontend atau membagikannya ke semua pengunjung.

PENYEMPURNAAN GENERATE + COVER V7
---------------------------------
- Satu request Generate biasa tetap diminta menghasilkan dua variasi.
- Prompt menargetkan genre/lirik/melodi vokal yang sama dengan backing arrangement
  berbeda (groove, bass, voicing, fill, dan peran instrumen); jenis instrumen boleh sama.
- Cover diminta menghasilkan dua hasil, mempertahankan melodi sumber, dan mengikuti
  karakter suara pada prompt.
- Target perbedaan aransemen 30% bukan pengukuran otomatis atau jaminan provider.
- Generate biasa belum menjamin dua melodi vokal identik 100%; Cover tetap perlu diuji
  dan didengarkan karena model AI bersifat probabilistik.

BATAS PENGUJIAN
---------------
Paket statis dapat diperiksa untuk struktur dan sintaks, tetapi API live, saldo provider,
CORS Worker setelah deployment, dan seluruh proses end-to-end harus diuji di akun Anda.
Jangan menganggap Generate/Cover telah terbukti berhasil sebelum tes langsung.

LOCAL TEST
----------
Untuk Windows, jalankan START-MUSIC-NM.bat. Ini menjalankan server lokal untuk membuka
file melalui http://127.0.0.1:8000. Untuk menjalankan fitur Apiframe dari lokal, Worker
perlu dideploy dan URL-nya dimasukkan ke upload-proxy-config.js.
