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

function normalizeTimeHHMM(val) {
  if (typeof val !== "string") return null;
  const m = val.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/);
  if (!m) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

function extractTimeFromArrays(arrays, matchTitle, matchDate) {
  const directKeys = ["dueTime", "due_time", "time", "deadlineTime", "deadline_time", "jam"];
  for (const list of arrays) {
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const values = Object.values(item).filter((v) => typeof v === "string");
      const hasTitle =
        !matchTitle || values.some((v) => v.trim() === matchTitle.trim());
      const hasDate =
        !matchDate || values.some((v) => v.includes(matchDate));
      if (!hasTitle || !hasDate) continue;

      for (const v of values) {
        const iso = v.match(/(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)/);
        if (iso && (!matchDate || iso[1] === matchDate)) {
          return `${iso[2]}:${iso[3]}`;
        }
      }
      for (const k of directKeys) {
        const t = normalizeTimeHHMM(item[k]);
        if (t) return t;
      }
      for (const v of values) {
        const t = normalizeTimeHHMM(v);
        if (t) return t;
      }
    }
  }
  return null;
}

function findTimeInLocalStorage(matchTitle, matchDate) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key === SUB_ID_KEY || key === REMIND_HOUR_KEY) continue;
      const raw = localStorage.getItem(key);
      if (!raw || (raw[0] !== "[" && raw[0] !== "{")) continue;
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      const arrays = Array.isArray(parsed)
        ? [parsed]
        : Object.values(parsed || {}).filter(Array.isArray);
      const found = extractTimeFromArrays(arrays, matchTitle, matchDate);
      if (found) return found;
    }
  } catch {
    return null;
  }
  return null;
}

function buildDueFields(obj, allowDomFallback = false) {
  const rawDate =
    obj.dueDate || obj.due_date || obj.deadline || obj.dueAt || obj.due_at || null;
  let datePart = null;
  let timePart = null;

  if (typeof rawDate === "string") {
    const iso = rawDate
      .trim()
      .match(/^(\d{4}-\d{2}-\d{2})[T\s]([01]?\d|2[0-3]):([0-5]\d)/);
    if (iso) {
      datePart = iso[1];
      timePart = `${iso[2].padStart(2, "0")}:${iso[3]}`;
    } else {
      const d = rawDate.trim().match(/^(\d{4}-\d{2}-\d{2})/);
      if (d) datePart = d[1];
    }
  }

  if (!timePart) {
    const candidates = [
      obj.dueTime,
      obj.due_time,
      obj.time,
      obj.deadlineTime,
      obj.deadline_time,
      obj.jam,
    ];
    for (const c of candidates) {
      const t = normalizeTimeHHMM(c);
      if (t) {
        timePart = t;
        break;
      }
    }
  }

  if (!timePart && allowDomFallback) {
    try {
      const inputs = document.querySelectorAll(
        'input[type="time"], input[type="datetime-local"]'
      );
      for (const el of inputs) {
        if (!el.value || el.offsetParent === null) continue;
        const iso = el.value.match(/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)/);
        if (iso) {
          if (!datePart) datePart = iso[1];
          timePart = `${iso[2]}:${iso[3]}`;
          break;
        }
        const t = normalizeTimeHHMM(el.value);
        if (t) {
          timePart = t;
          break;
        }
      }
    } catch {}
  }

  if (!timePart && (datePart || obj.title)) {
    timePart = findTimeInLocalStorage(obj.title || "", datePart || "");
  }

  const dueAt = datePart && timePart ? `${datePart}T${timePart}:00+07:00` : null;
  return { dueDate: datePart, dueAt };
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

async function saveTaskToServer(task) {
  ensureSupabaseConfigured();
  const subscriptionId = getSubscriptionId();
  if (!subscriptionId) return null;

  const { dueDate, dueAt } = buildDueFields(task, true);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/tasks`, {
    method: "POST",
    headers: getHeaders({ Prefer: "return=representation" }),
    body: JSON.stringify({
      subscription_id: subscriptionId,
      title: task.title,
      course: task.course || null,
      due_date: dueDate || task.dueDate,
      due_at: dueAt,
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

async function updateTaskOnServer(serverId, patch) {
  ensureSupabaseConfigured();
  if (!serverId) return null;

  const safePatch = { ...patch };
  const hasDueInput =
    "due_date" in patch ||
    "dueDate" in patch ||
    "due_at" in patch ||
    "dueAt" in patch ||
    "due_time" in patch ||
    "dueTime" in patch ||
    "time" in patch ||
    "deadline" in patch;

  if (hasDueInput) {
    const { dueDate, dueAt } = buildDueFields(patch, true);
    if (dueDate) safePatch.due_date = dueDate;
    if (dueAt) safePatch.due_at = dueAt;
    safePatch.notified_1h_at = null;
    safePatch.notified_15m_at = null;
    safePatch.notified_due_at = null;
    safePatch.last_notified_date = null;
  }

  delete safePatch.dueDate;
  delete safePatch.dueAt;
  delete safePatch.dueTime;
  delete safePatch.due_time;
  delete safePatch.time;
  delete safePatch.deadline;
  delete safePatch.deadlineTime;
  delete safePatch.deadline_time;
  delete safePatch.jam;

  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/tasks?id=eq.${encodeURIComponent(serverId)}`,
    {
      method: "PATCH",
      headers: getHeaders({ Prefer: "return=representation" }),
      body: JSON.stringify(safePatch),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal memperbarui tugas di server: ${errText}`);
  }

  return res.json();
}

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
