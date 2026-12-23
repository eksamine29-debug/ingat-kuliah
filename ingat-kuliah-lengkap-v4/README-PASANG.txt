LANGKAH LANJUTAN INGATKULIAH (v4 — Supabase URL & Key Sudah Terisi)
====================================================================

Sudah selesai:
- Tabel push_subscriptions & tasks sudah dibuat di Supabase.
- push-client.js sudah terisi:
  * SUPABASE_URL: https://psntadqzzigxuvigatdi.supabase.co
  * SUPABASE_ANON_KEY: sb_publishable_r-6bp3fR6Rm_5azkJ_UdLA_y76TGclH
  * VAPID_PUBLIC_KEY: BBQpsbP0jf_5aBaozYBjuEfm-GIMCxyjP6sMN27KefJnCXc8AJSVmw_7IXpUQcYPwsKF3rRs6B4EqJX3CmXCcS0
  (Sudah disesuaikan untuk kunci format baru sb_publishable_... agar tidak kena error 401 JWT.)

Yang tinggal dilakukan:
1. Ekstrak seluruh isi ZIP ini ke folder proyekmu (timpa file versi v3).
2. Di Supabase > Edge Functions > Deploy a new function > Via Editor:
   - Beri nama function: send-reminders
   - Tempel seluruh isi file: supabase/functions/send-reminders/index.ts
   - Di pengaturan function tersebut, matikan verifikasi JWT (Verify JWT = OFF)
     karena proteksi endpoint sudah memakai header x-cron-secret.
3. Di Supabase > Edge Functions > Secrets, tambahkan 4 secret ini:
   - VAPID_PUBLIC_KEY = BBQpsbP0jf_5aBaozYBjuEfm-GIMCxyjP6sMN27KefJnCXc8AJSVmw_7IXpUQcYPwsKF3rRs6B4EqJX3CmXCcS0
   - VAPID_PRIVATE_KEY = (pasangan baru dari PowerShell — JANGAN dibagikan)
   - VAPID_SUBJECT = mailto:emailkamu@gmail.com
   - CRON_SECRET = (teks acak rahasia buatanmu sendiri, simpan untuk langkah 4)
4. Di Supabase > Database > Extensions:
   - Aktifkan pg_cron dan pg_net.
   - Lalu buka SQL Editor dan jalankan bagian 2 (di luar komentar /* ... */)
     dari file supabase-setup.sql setelah mengganti CRON_SECRET_YANG_SAMA.
5. Buat repo baru di GitHub, upload seluruh isi folder ini (pastikan index.html,
   manifest.json, sw.js, push-client.js, dan folder icons ada di root repo),
   lalu import dan deploy ke Vercel.
6. Buka link HTTPS Vercel di HP, masuk ke Pengaturan Notif > Aktifkan Notif HP.
