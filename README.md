# MUSIC NM V7 — GitHub Pages / Tanpa Login

Aplikasi statis MUSIC NM. Login Firebase dihapus; pengguna memasukkan API Key provider miliknya sendiri (BYOK) melalui Pengaturan. Jangan commit API Key atau rahasia.

## Upload ke GitHub Pages

Catatan kompatibilitas: folder internal `songnmfy/` dan sejumlah identifier teknis lama tetap dipertahankan agar URL, proxy unggah, pengaturan, serta Library di browser tidak terputus. Nama yang tampil kepada pengguna adalah MUSIC NM.

1. Ekstrak ZIP.
2. Upload seluruh isi folder hasil ekstrak ke root repository sehingga `index.html` dan folder `songnmfy/` berada di root.
3. Commit ke branch `main`.
4. Buka **Settings → Pages**, pilih **Deploy from a branch**, branch `main`, folder `/(root)`, lalu Save.

Panduan lengkap dan catatan Worker ada di [README-UTAMA-ID.txt](README-UTAMA-ID.txt).
