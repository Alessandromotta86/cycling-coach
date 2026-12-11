// CONFIGURAZIONE: inserisci qui Project URL e Publishable key di Supabase.
const SUPABASE_URL = "https://rdjjlnsodfitzfoxmifg.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_6baqHcACoElrRniWkkqiQA_ge0tSfAW";

const LOCAL_KEY = "cycling-coach-activities-v1";
const q = (selector) => document.querySelector(selector);
const authPanel = q("#auth-panel");
const appShell = q("#app-shell");
const authMessage = q("#auth-message");
const syncMessage = q("#sync-message");

let db = null;
let activities = [];
let activeUserId = null;
let loadingUser = false;

function setAuthMessage(message) {
  authMessage.textContent = message || "";
}
function setSyncMessage(message) {
  syncMessage.textContent = message || "";
}
function showApp(show) {
  authPanel.hidden = show;
  appShell.hidden = !show;
}

if (!window.supabase || SUPABASE_URL.startsWith("INSERISCI_") || SUPABASE_PUBLISHABLE_KEY.startsWith("INSERISCI_")) {
  setAuthMessage("Configurazione Supabase da completare in app.js: Project URL e Publishable key.");
} else {
  db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
}

function tab(id) {
  document.querySelectorAll(".view").forEach((el) => el.classList.toggle("active", el.id === id));
  document.querySelectorAll(".tab").forEach((el) => el.classList.toggle("active", el.dataset.tab === id));
}
document.querySelectorAll("[data-tab]").forEach((el) => el.addEventListener("click", () => tab(el.dataset.tab)));
document.querySelectorAll("[data-goto]").forEach((el) => el.addEventListener("click", () => tab(el.dataset.goto)));

function rowToActivity(row) {
  const raw = row.raw_data || {};
  return {
    id: row.id,
    garmin_activity_id: row.garmin_activity_id,
    date: row.activity_date ? String(row.activity_date).slice(0, 10) : "",
    type: row.sport || row.name || "Attività",
    km: Number(row.distance_m || 0) / 1000,
    minutes: Number(row.duration_s || 0) / 60,
    climb: Number(row.elevation_gain_m || 0),
    power: Number(row.avg_power || 0),
    notes: raw.notes || (row.garmin_activity_id ? row.name || "Attività Garmin" : "")
  };
}

function render() {
  let km = 0, minutes = 0, climb = 0;
  activities.forEach((item) => {
    km += Number(item.km) || 0;
    minutes += Number(item.minutes) || 0;
    climb += Number(item.climb) || 0;
  });
  q("#count").textContent = activities.length;
  q("#km").textContent = km.toFixed(1);
  q("#hours").textContent = (minutes / 60).toFixed(1);
  q("#climb").textContent = climb.toLocaleString("it-IT") + " m";

  const box = q("#activities");
  box.replaceChildren();
  if (!activities.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Ancora nessuna attività registrata.";
    box.append(empty);
    return;
  }

  [...activities].sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach((item) => {
    const el = document.createElement("div");
    el.className = "activity";
    const del = document.createElement("button");
    del.className = "delete";
    del.type = "button";
    del.textContent = "Elimina";
    del.addEventListener("click", async () => {
      if (!confirm("Eliminare attività?")) return;
      const { error } = await db.from("activities").delete().eq("id", item.id);
      if (error) {
        alert("Non è stato possibile eliminare l'attività: " + error.message);
        return;
      }
      await loadActivities();
    });
    const title = document.createElement("b");
    title.textContent = `${item.date} · ${item.type}`;
    const details = document.createElement("small");
    details.textContent = `${Number(item.km).toFixed(1)} km · ${Math.round(item.minutes)} min · ${Math.round(item.climb || 0)} m D+${item.power ? " · " + Math.round(item.power) + " W medi" : ""}${item.notes ? " · " + item.notes : ""}`;
    el.append(del, title, details);
    box.append(el);
  });
}

async function loadActivities() {
  const { data, error } = await db.from("activities").select("*").order("activity_date", { ascending: false });
  if (error) {
    setSyncMessage("Errore nel caricamento del diario: " + error.message);
    return;
  }
  activities = (data || []).map(rowToActivity);
  render();
}

function legacyToRow(item) {
  const date = item.date ? new Date(`${item.date}T12:00:00`).toISOString() : new Date().toISOString();
  return {
    user_id: activeUserId,
    garmin_activity_id: null,
    activity_date: date,
    name: item.notes || item.type || "Allenamento manuale",
    sport: item.type || "Altro",
    distance_m: (Number(item.km) || 0) * 1000,
    duration_s: (Number(item.minutes) || 0) * 60,
    elevation_gain_m: Number(item.climb) || 0,
    avg_power: Number(item.power) || null,
    raw_data: { source: "manuale", notes: item.notes || "", legacy_id: item.id || null }
  };
}

async function migrateLocalActivities() {
  let local = [];
  try {
    local = JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
  } catch {
    local = [];
  }
  if (!Array.isArray(local) || !local.length) return;

  const rows = local.map(legacyToRow);
  const { error } = await db.from("activities").insert(rows);
  if (error) {
    setSyncMessage("Le vecchie attività sono ancora sul dispositivo: migrazione non completata (" + error.message + ").");
    return;
  }
  localStorage.removeItem(LOCAL_KEY);
  setSyncMessage(`Importate nel diario condiviso ${rows.length} attività già presenti su questo dispositivo.`);
}

async function onSignedIn(session) {
  if (!session?.user || loadingUser || activeUserId === session.user.id) return;
  loadingUser = true;
  activeUserId = session.user.id;
  q("#account-email").textContent = session.user.email || "Account collegato";
  showApp(true);
  await migrateLocalActivities();
  await loadActivities();
  loadingUser = false;
}

q("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!db) {
    setAuthMessage("Completa prima la configurazione Supabase in app.js.");
    return;
  }
  const form = new FormData(event.currentTarget);
  setAuthMessage("Accesso in corso…");
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email") || "").trim(),
    password: String(form.get("password") || "")
  });
  if (error) setAuthMessage("Accesso non riuscito: " + error.message);
  else setAuthMessage("");
});

q("#logout-button").addEventListener("click", async () => {
  await db.auth.signOut();
  activeUserId = null;
  activities = [];
  showApp(false);
  setAuthMessage("Sei uscito dal diario.");
});

q("#activity-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const date = String(form.get("date") || "");
  const type = String(form.get("type") || "Altro");
  const notes = String(form.get("notes") || "");
  const row = {
    user_id: activeUserId,
    garmin_activity_id: null,
    activity_date: new Date(`${date}T12:00:00`).toISOString(),
    name: notes || type,
    sport: type,
    distance_m: (Number(form.get("km")) || 0) * 1000,
    duration_s: (Number(form.get("minutes")) || 0) * 60,
    elevation_gain_m: Number(form.get("climb")) || 0,
    avg_power: Number(form.get("power")) || null,
    raw_data: { source: "manuale", notes }
  };
  const { error } = await db.from("activities").insert(row);
  if (error) {
    alert("Salvataggio non riuscito: " + error.message);
    return;
  }
  event.currentTarget.reset();
  q('[name="date"]').value = new Date().toISOString().slice(0, 10);
  await loadActivities();
});

q("#file-import").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const xml = new DOMParser().parseFromString(await file.text(), "application/xml");
    if (xml.querySelector("parsererror")) throw new Error("XML non valido");
    let meters = 0, seconds = 0;
    const distances = [...xml.querySelectorAll("DistanceMeters")].map((node) => Number(node.textContent)).filter(Number.isFinite);
    const times = [...xml.querySelectorAll("TotalTimeSeconds")].map((node) => Number(node.textContent)).filter(Number.isFinite);
    if (distances.length) meters = Math.max(...distances);
    if (times.length) seconds = Math.max(...times);
    if (!meters) {
      const points = xml.querySelectorAll("trkpt");
      const rad = (value) => value * Math.PI / 180;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        const lat1 = rad(Number(a.getAttribute("lat")));
        const lat2 = rad(Number(b.getAttribute("lat")));
        const dLat = lat2 - lat1;
        const dLon = rad(Number(b.getAttribute("lon")) - Number(a.getAttribute("lon")));
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
        meters += 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
      }
    }
    if (!meters) throw new Error("Distanza non trovata");
    const row = {
      user_id: activeUserId,
      garmin_activity_id: null,
      activity_date: new Date().toISOString(),
      name: file.name,
      sport: "Importata",
      distance_m: meters,
      duration_s: seconds,
      elevation_gain_m: 0,
      avg_power: null,
      raw_data: { source: "file", notes: file.name }
    };
    const { error } = await db.from("activities").insert(row);
    if (error) {
  let detail = error.message || "Errore sconosciuto";
  if (error.context) {
    try {
      const response = await error.context.json();
      detail += " - " + JSON.stringify(response);
    } catch {}
  }
  throw new Error(detail);
}
    await loadActivities();
    alert("Attività importata. Verifica i dati.");
  } catch (error) {
    alert("Importazione non riuscita: " + error.message);
  } finally {
    event.target.value = "";
  }
});

q("#garmin-sync").addEventListener("click", async () => {
  const button = q("#garmin-sync");
  button.disabled = true;
  setSyncMessage("Collegamento a Garmin in corso…");

  try {
    const { data, error } = await db.functions.invoke("garmin-sync", { body: {} });

    if (error) {
      let details = "";
      try {
        details = await error.context?.text();
      } catch (_) {}

      throw new Error(
        details || error.message || "Errore durante la sincronizzazione"
      );
    }

    if (!data?.ok) {
      throw new Error(data?.message || "Risposta Garmin non valida");
    }

    await loadActivities();
    setSyncMessage(`Sincronizzazione completata: ${data.fetched ?? 0} attività lette, ${data.saved ?? 0} nuove o aggiornate.`);

  } catch (error) {
    setSyncMessage("Sincronizzazione non riuscita: " + (error.message || "errore sconosciuto"));
  } finally {
    button.disabled = false;
  }
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}

if (db) {
  db.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      void onSignedIn(session);
    } else {
      activeUserId = null;
      activities = [];
      showApp(false);
    }
  });
  db.auth.getSession().then(({ data }) => {
    if (data.session?.user) void onSignedIn(data.session);
    else showApp(false);
  });
} else {
  showApp(false);
}
