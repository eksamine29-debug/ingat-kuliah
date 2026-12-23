-- 1. JALANKAN BAGIAN INI DI SUPABASE > SQL EDITOR
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  remind_hour int not null default 7,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  title text not null,
  course text,
  due_date date not null,
  quick_url text,
  remind_days int[] not null default '{3,1,0}',
  is_done boolean not null default false,
  last_notified_date date,
  created_at timestamptz not null default now()
);

-- Catatan keamanan:
-- Untuk uji coba pribadi awal, pastikan RLS/policy mengizinkan insert dari aplikasi.
-- Sebelum link web dibagikan luas ke banyak mahasiswa, aktifkan RLS + Supabase Auth (login Google)
-- supaya data tugas antar pengguna tetap terpisah dan aman.

/*
-- 2. JALANKAN BAGIAN INI HANYA SETELAH:
--    a) Ekstensi pg_cron dan pg_net diaktifkan di Database > Extensions
--    b) Edge Function send-reminders sudah di-deploy
--    c) CRON_SECRET_YANG_SAMA sudah diganti

select cron.schedule(
  'ingat-kuliah-hourly-check',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://psntadqzzigxuvigatdi.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', 'CRON_SECRET_YANG_SAMA'
    ),
    body := '{}'::jsonb
  );
  $$
);
*/
