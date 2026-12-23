// Sudah terisi otomatis sesuai proyek Supabase ingatkuliah.id
const SUPABASE_URL = "https://psntadqzzigxuvigatdi.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_r-6bp3fR6Rm_5azkJ_UdLA_y76TGclH";

// Public Key baru (sudah tervalidasi P-256).
// Pastikan Private Key pasangannya disimpan di Supabase Secrets (jangan taruh di sini).
const VAPID_PUBLIC_KEY = "BBQpsbP0jf_5aBaozYBjuEfm-GIMCxyjP6sMN27KefJnCXc8AJSVmw_7IXpUQcYPwsKF3rRs6B4EqJX3CmXCcS0";

const SUB_ID_KEY = "ingat_kuliah_sub_id";
const REMIND_HOUR_KEY = "ingat_kuliah_remind_hour";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

function isSupabaseConfigured() {
  return (
    Boolean(SUPABASE_URL) &&
    Boolean(SUPABASE_ANON_KEY) &&
    SUPABASE_URL.startsWith("https://") &&
    !SUPABASE_URL.includes("PROJECT_REF_KAMU") &&
    !SUPABASE_ANON_KEY.includes("ANON_KEY_DARI_DASHBOARD_SUPABASE")
  );
}

function ensureSupabaseConfigured() {
  if (!isSupabaseConfigured()) {
    const err = new Error(
      "SUPABASE_URL dan SUPABASE_ANON_KEY di push-client.js belum diisi."
    );
    err.code = "SUPABASE_NOT_CONFIGURED";
    throw err;
  }
}

function getHeaders(extra = {}) {
  const headers = {
    apikey: SUPABASE_ANON_KEY,
    "Content-Type": "application/json",
    ...extra,
  };
  // Kunci format baru (sb_publishable_...) cukup dikirim lewat header apikey.
  // Header Authorization Bearer hanya dipakai jika memakai kunci JWT legacy (eyJ...).
  if (SUPABASE_ANON_KEY.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  return headers;
}

function isIosDevice() {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function isStandaloneMode() {
  return (
    window.navigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches
  );
}

function getSubscriptionId() {
  try {
    return localStorage.getItem(SUB_ID_KEY);
  } catch {
    return null;
  }
}

function getSavedRemindHour() {
  try {
    const raw = localStorage.getItem(REMIND_HOUR_KEY);
    if (raw === null) return 7;
    const h = Number(raw);
    return Number.isInteger(h) && h >= 0 && h <= 23 ? h : 7;
  } catch {
    return 7;
  }
}

function registerServiceWorkerSilently() {
  if (!("serviceWorker" in navigator)) return;
  const isSecureContextLocal =
    window.location.protocol === "https:" ||
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  if (!isSecureContextLocal) return;

  navigator.serviceWorker.register("./sw.js").catch((err) => {
    console.warn("Service worker belum terdaftar:", err);
  });
}

// Panggil fungsi ini saat user klik tombol "Aktifkan Notif HP"
async function subscribeUserToPush(remindHour = 7) {
  ensureSupabaseConfigured();

  const safeHour =
    Number.isInteger(Number(remindHour)) &&
    Number(remindHour) >= 0 &&
    Number(remindHour) <= 23
      ? Number(remindHour)
      : 7;

  if (isIosDevice() && !isStandaloneMode()) {
    const err = new Error(
      "Di iPhone, buka di Safari, tekan Share lalu pilih 'Tambahkan ke Layar Utama' dulu, baru aktifkan notifikasi dari ikon aplikasinya."
    );
    err.code = "IOS_NEEDS_HOME_SCREEN";
    throw err;
  }

  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    const err = new Error("Browser ini belum mendukung Web Push Notification.");
    err.code = "PUSH_UNSUPPORTED";
    throw err;
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    const err = new Error("Izin notifikasi belum diberikan.");
    err.code = "PERMISSION_DENIED";
    throw err;
  }

  const registration = await navigator.serviceWorker.register("./sw.js");
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  } else {
    // Jika kunci VAPID pernah diganti, coba perbarui langganan saat diperlukan
    try {
      const appKey = subscription.options && subscription.options.applicationServerKey;
      if (appKey) {
        const expected = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
        const actual = new Uint8Array(appKey);
        const same =
          actual.length === expected.length &&
          actual.every((byte, idx) => byte === expected[idx]);
        if (!same) {
          await subscription.unsubscribe();
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: expected,
          });
        }
      }
    } catch (err) {
      console.warn("Pengecekan kunci VAPID lama dilewati:", err);
    }
  }

  const subJson = subscription.toJSON();
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/push_subscriptions?on_conflict=endpoint`,
    {
      method: "POST",
      headers: getHeaders({
        Prefer: "resolution=merge-duplicates,return=representation",
      }),
      body: JSON.stringify({
        endpoint: subJson.endpoint,
        p256dh: subJson.keys.p256dh,
        auth: subJson.keys.auth,
        remind_hour: safeHour,
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal menyimpan langganan notifikasi ke server: ${errText}`);
  }

  const [saved] = await res.json();
  localStorage.setItem(SUB_ID_KEY, saved.id);
  localStorage.setItem(REMIND_HOUR_KEY, String(safeHour));
  return saved.id;
}

async function updateRemindHourOnServer(remindHour) {
  ensureSupabaseConfigured();
  const subscriptionId = getSubscriptionId();
  const safeHour =
    Number.isInteger(Number(remindHour)) &&
    Number(remindHour) >= 0 &&
    Number(remindHour) <= 23
      ? Number(remindHour)
      : 7;
  localStorage.setItem(REMIND_HOUR_KEY, String(safeHour));
  if (!subscriptionId) return false;

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/push_subscriptions?id=eq.${encodeURIComponent(subscriptionId)}`,
    {
      method: "PATCH",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify({ remind_hour: safeHour }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal memperbarui jam pengingat: ${errText}`);
  }
  return true;
}

// Panggil setiap kali user menambah tugas baru di form
async function saveTaskToServer(task) {
  ensureSupabaseConfigured();
  const subscriptionId = getSubscriptionId();
  if (!subscriptionId) return null;

  const res = await fetch(`${SUPABASE_URL}/rest/v1/tasks`, {
    method: "POST",
    headers: getHeaders({ Prefer: "return=representation" }),
    body: JSON.stringify({
      subscription_id: subscriptionId,
      title: task.title,
      course: task.course || null,
      due_date: task.dueDate, // format: "YYYY-MM-DD"
      quick_url: task.quickUrl || null,
      remind_days: Array.isArray(task.remindDays) ? task.remindDays : [3, 1, 0],
      is_done: Boolean(task.isDone),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    if (errText.includes("23503")) {
      localStorage.removeItem(SUB_ID_KEY);
      const err = new Error("Langganan perangkat tidak ditemukan di server.");
      err.code = "SUBSCRIPTION_NOT_FOUND";
      throw err;
    }
    throw new Error(`Gagal menyimpan tugas ke server: ${errText}`);
  }

  return res.json();
}

// Perbarui tugas (edit jadwal atau ubah status selesai) di Supabase
async function updateTaskOnServer(serverId, patch) {
  ensureSupabaseConfigured();
  if (!serverId) return null;

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/tasks?id=eq.${encodeURIComponent(serverId)}`,
    {
      method: "PATCH",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(patch),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal memperbarui tugas di server: ${errText}`);
  }

  return res.json();
}

// Hapus tugas dari Supabase saat user menghapus kartu
async function deleteTaskOnServer(serverId) {
  ensureSupabaseConfigured();
  if (!serverId) return false;

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/tasks?id=eq.${encodeURIComponent(serverId)}`,
    {
      method: "DELETE",
      headers: getHeaders(),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal menghapus tugas di server: ${errText}`);
  }

  return true;
}

window.IngatKuliahPush = {
  subscribeUserToPush,
  saveTaskToServer,
  updateTaskOnServer,
  deleteTaskOnServer,
  updateRemindHourOnServer,
  registerServiceWorkerSilently,
  isSupabaseConfigured,
  getSubscriptionId,
  getSavedRemindHour,
  isIosDevice,
  isStandaloneMode,
};
