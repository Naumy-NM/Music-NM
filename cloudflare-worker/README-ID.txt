CLOUDFLARE WORKER MUSIC NM — MODE BYOK TANPA LOGIN

Worker ini hanya menjadi bridge/proxy untuk upload dan request Apiframe. Tidak ada login Firebase, admin UID, atau token admin.

API Key provider wajib dikirim per request dari browser pengguna masing-masing. Worker tidak boleh menyimpan API Key. Jangan menaruh API Key pemilik di source code atau konfigurasi publik.

Konfigurasi:
- Deploy worker.js ke Cloudflare Workers.
- Default origin GitHub Pages https://kampung-ombak.github.io sudah diizinkan.
- Bila domain berbeda, tambahkan SONGNMFY_ALLOWED_ORIGINS (Text), berisi daftar origin dipisahkan koma.
- Atur URL Worker pada songnmfy/upload-proxy-config.js.
- Uji GET /health; respons harus menyebut MUSIC NM BYOK proxy.

PENTING: CORS dan Origin allowlist bukan autentikasi. Worker ini menerima API Key yang disediakan tiap pengguna. Jangan mengirim API Key rahasia pemilik ke aplikasi publik. Aktifkan rate limiting/monitoring Cloudflare untuk penggunaan publik.
