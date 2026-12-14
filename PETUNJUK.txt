# MUSIC NM — Panduan rilis GitHub Pages

MUSIC NM adalah aplikasi web statis. Paket ini memakai folder aplikasi `music-nm/` dan halaman root `index.html` yang mengarahkan pengunjung ke aplikasi.

## Upload ke GitHub Pages

1. Ekstrak ZIP.
2. Upload **seluruh isi** hasil ekstrak ke root repository GitHub, bukan folder pembungkus ZIP.
3. Pastikan `index.html` dan folder `music-nm/` berada sejajar di root repository.
4. Commit ke branch utama, biasanya `main`.
5. Buka **Settings → Pages**.
6. Pilih **Deploy from a branch**, branch `main`, folder `/(root)`, lalu Save.
7. Buka alamat Pages repository. Halaman root akan mengarahkan ke folder `music-nm/`.

## API Key dan privasi

- Jangan menulis API Key ke file HTML, JavaScript, konfigurasi, atau repository publik.
- Masukkan API Key masing-masing provider melalui Pengaturan di aplikasi.
- API Key yang disimpan di browser hanya tersedia di browser/perangkat tersebut.
- GitHub Pages adalah hosting statis, bukan server rahasia atau proxy.
- Permintaan langsung ke provider bergantung pada izin CORS provider. Jika provider menolak origin GitHub Pages, browser akan memblokir permintaan tersebut.

## Cover dan upload audio

- Memilih file audio hanya membaca file lokal; upload dimulai setelah pengguna menekan tombol Cover.
- File lokal dapat dicoba melalui endpoint upload langsung Kie.ai atau SunoAPI.org. Keberhasilan dari GitHub Pages bergantung pada CORS provider.
- Apiframe Cover menggunakan track yang telah selesai dibuat oleh Apiframe dan tersedia di Library. Endpoint Cover Apiframe bukan pengganti upload file lokal sembarang.
- Jika status upload tidak pasti atau timeout, jangan menekan tombol berulang kali. Periksa riwayat provider terlebih dahulu.
- Pemeriksaan status task berbeda dari pembuatan task baru; jangan menganggap setiap polling membuat lagu baru.

## Nama dan lokasi aplikasi

- Nama tampilan: **MUSIC NM**.
- Folder aplikasi: `music-nm/`.
- Aset utama: `music-nm/assets/`.
- Halaman utama: `index.html`.

## Pengujian

Uji satu provider dan satu file audio kecil terlebih dahulu. Periksa Console/Network browser jika muncul error CORS, autentikasi, atau endpoint. Jangan menguji dengan menekan tombol berulang-ulang karena request pembuatan task dapat dikenakan kredit provider.
