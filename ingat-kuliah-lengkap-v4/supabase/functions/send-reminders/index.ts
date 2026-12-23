import { createClient } from "npm:@supabase/supabase-js";
import webpush from "npm:web-push";

function getWibTodayAndHour() {
  const now = new Date();
  const todayStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const hourStr = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hour12: false,
  }).format(now);
  return { todayStr, hourWib: Number(hourStr) % 24 };
}

function diffInDays(dueDateStr: string, todayStr: string) {
  const due = new Date(`${dueDateStr}T00:00:00Z`).getTime();
  const today = new Date(`${todayStr}T00:00:00Z`).getTime();
  return Math.round((due - today) / (1000 * 60 * 60 * 24));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200 });
  }

  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret) {
    return Response.json(
      { ok: false, error: "Secret CRON_SECRET belum ditambahkan di Supabase." },
      { status: 500 }
    );
  }
  if (req.headers.get("x-cron-secret") !== cronSecret) {
    return new Response("Unauthorized", { status: 401 });
  }

  const vapidSubject = Deno.env.get("VAPID_SUBJECT");
  const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  const missing = [
    !vapidSubject && "VAPID_SUBJECT",
    !vapidPublicKey && "VAPID_PUBLIC_KEY",
    !vapidPrivateKey && "VAPID_PRIVATE_KEY",
    !supabaseUrl && "SUPABASE_URL",
    !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
  ].filter(Boolean);

  if (missing.length > 0) {
    return Response.json(
      { ok: false, error: `Secret belum lengkap: ${missing.join(", ")}` },
      { status: 500 }
    );
  }

  webpush.setVapidDetails(vapidSubject!, vapidPublicKey!, vapidPrivateKey!);
  const supabase = createClient(supabaseUrl!, serviceRoleKey!);

  const { todayStr, hourWib } = getWibTodayAndHour();
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select(
      "id, title, course, due_date, quick_url, remind_days, last_notified_date, push_subscriptions(id, endpoint, p256dh, auth, remind_hour)"
    )
    .eq("is_done", false)
    .gte("due_date", todayStr);

  if (error) {
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  let sent = 0;

  for (const task of tasks ?? []) {
    const rawSub = task.push_subscriptions;
    const sub = Array.isArray(rawSub) ? rawSub[0] : rawSub;
    if (!sub || sub.remind_hour !== hourWib) continue;
    if (task.last_notified_date === todayStr) continue;

    const diffDays = diffInDays(task.due_date, todayStr);
    const remindDays = task.remind_days ?? [3, 1, 0];
    if (!remindDays.includes(diffDays)) continue;

    const label = diffDays === 0 ? "HARI INI" : `H-${diffDays}`;

    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify({
          title: `${label} • ${task.course || "IngatKuliah"}`,
          body: task.title,
          url: task.quick_url || "/",
          tag: `task-${task.id}-${todayStr}`,
        })
      );

      await supabase
        .from("tasks")
        .update({ last_notified_date: todayStr })
        .eq("id", task.id);

      sent++;
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", sub.id);
      }
    }
  }

  return Response.json({ ok: true, todayStr, hourWib, sent });
});
