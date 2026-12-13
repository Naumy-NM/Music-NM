> STATUS: RANCANGAN MASA DEPAN — TIDAK AKTIF PADA RELEASE GITHUB PAGES V7 TANPA LOGIN.
> Dokumen ini hanya untuk opsi arsip bukti server-side pada fase terpisah. Aplikasi V7 saat ini menyimpan Production Proof secara lokal di browser dan tidak memanggil endpoint di bawah.

# Kontrak API server-signed Production Proof (rancangan, belum aktif)

Frontend v1 menyimpan bukti lokal. Setelah akun Cloudflare baru dibuat, Worker/D1 perlu mengimplementasikan API berikut:

## POST /proofs
Headers: `Authorization: Bearer <Firebase ID token>` (atau header standar yang disepakati)
Body: manifest yang telah dibersihkan dari rahasia.

Worker wajib:
- memverifikasi Firebase ID token: signature, issuer, audience, expiry, email_verified;
- membaca status user aktif/role di D1 pada setiap request;
- menetapkan `owner_uid` dari token terverifikasi (bukan body klien);
- menghitung SHA-256 manifest canonicalized di server;
- menyimpan `server_received_at` dari waktu server;
- membuat HMAC-SHA256 dari `proof_id|owner_uid|server_received_at|manifest_sha256` menggunakan `SONGNMFY_PROOF_HMAC_SECRET`;
- menyimpan record dan mengembalikan receipt yang memuat proof ID, hash, server timestamp, key version dan signature.

## GET /proofs/:id
Kembalikan bukti hanya jika owner_uid sama dengan UID token terverifikasi atau pemilik/admin yang berwenang.

## POST /proofs/:id/events
Terima peristiwa koreksi/penambahan, jangan izinkan anggota mengubah atau menghapus event lama. Simpan sebagai event baru dengan server timestamp, previous hash, event hash, dan tanda tangan server.

## POST /proofs/:id/attachments
Terima metadata dan SHA-256 lampiran; bila file disimpan di object storage, gunakan signed upload URL berumur pendek, validasi ukuran/MIME, dan cek hash setelah upload.

## Kunci dan larangan
- Jangan menaruh HMAC secret, Firebase service-account private key, API keys musik, atau token di frontend/repository publik.
- Jangan menggunakan CORS sebagai kontrol otorisasi; CORS bukan autentikasi.
- Jangan mengembalikan kunci rahasia kepada browser.
- Jangan memberi label "verified" jika tanda tangan server belum diverifikasi.
