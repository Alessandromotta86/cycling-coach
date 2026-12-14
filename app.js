// CONFIGURAZIONE: inserisci qui Project URL e Publishable key di Supabase.
const SUPABASE_URL = "https://rdjjlnsodfitzfoxmifg.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_6baqHcACoElrRniWkkqiQA_ge0tSfAW";

const LOCAL_KEY = "cycling-coach-activities-v1";
const TRAINING_START_DATE = "2026-12-01"; // Inizio monitoraggio preparazione Maratona 2027
let currentFTP = 267;
let ftpHistory = [];
let coachCheckin = null;
const RIDER_WEIGHT_KG = 69;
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


let progressPeriod = "week";
function periodBuckets(items, period) {
  const now = new Date();
  const buckets = [];
  if (period === "week") {
    const monday = new Date(now);
    monday.setHours(0,0,0,0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    for (let i = 7; i >= 0; i--) {
      const start = new Date(monday);
      start.setDate(start.getDate() - i * 7);
      const end = new Date(start); end.setDate(end.getDate() + 7);
      buckets.push({ key: start.toISOString().slice(0,10), label: `${String(start.getDate()).padStart(2,"0")}/${String(start.getMonth()+1).padStart(2,"0")}`, start, end, km:0, climb:0, powerSum:0, powerCount:0 });
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
      buckets.push({ key: `${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,"0")}`, label: start.toLocaleDateString("it-IT",{month:"short"}), start, end, km:0, climb:0, powerSum:0, powerCount:0 });
    }
  }
  items.forEach(item => {
    if (!item.date) return;
    const d = new Date(`${item.date}T12:00:00`);
    const b = buckets.find(x => d >= x.start && d < x.end);
    if (b) {
      b.km += Number(item.km)||0;
      b.climb += Number(item.climb)||0;
      const p = Number(item.power)||0;
      if (p > 0) { b.powerSum += p; b.powerCount += 1; }
    }
  });
  return buckets;
}
function drawBars(targetId, buckets, key, unit) {
  const target = q(`#${targetId}`);
  if (!target) return;
  target.replaceChildren();
  const max = Math.max(1, ...buckets.map(b => key === "power" ? (b.powerCount ? b.powerSum / b.powerCount : 0) : b[key]));
  buckets.forEach(bucket => {
    const item = document.createElement("div"); item.className = "bar-item";
    const value = document.createElement("span"); value.className = "bar-value";
    const chartValue = key === "power" ? (bucket.powerCount ? bucket.powerSum / bucket.powerCount : 0) : bucket[key];
    value.textContent = chartValue > 0 ? (key === "km" ? chartValue.toFixed(0) : Math.round(chartValue)) : "·";
    const track = document.createElement("div"); track.className = "bar-track";
    const fill = document.createElement("div"); fill.className = "bar-fill";
    fill.style.height = `${chartValue > 0 ? Math.max(5, chartValue / max * 100) : 0}%`;
    fill.title = `${bucket.label}: ${key === "km" ? chartValue.toFixed(1) + " km" : key === "power" ? Math.round(chartValue) + " W" : Math.round(chartValue) + " m"}`;
    track.append(fill);
    const label = document.createElement("span"); label.className = "bar-label"; label.textContent = bucket.label;
    item.append(value, track, label); target.append(item);
  });
}

function ftpZones(ftp) {
  const ranges = [
    ["Z1", 0, 0.55],
    ["Z2", 0.55, 0.75],
    ["Z3", 0.75, 0.90],
    ["Z4", 0.90, 1.05],
    ["Z5", 1.05, 1.20],
    ["Z6", 1.20, 1.50]
  ];
  return ranges.map(([name, low, high], index) => {
    const min = index === 0 ? 0 : Math.round(ftp * low) + 1;
    const max = Math.round(ftp * high);
    return `${name}: ${min}–${max} W`;
  });
}

function renderTrainingFTP() {
  const z = ftpZones(currentFTP);
  const range = (low, high) => `${Math.round(currentFTP * low)}–${Math.round(currentFTP * high)} W`;
  const setText = (selector, value) => { const el = q(selector); if (el) el.textContent = value; };
  setText("#training-ftp", `${currentFTP} W`);
  setText("#training-zones-ftp", currentFTP);
  setText("#sweetspot-range", `${range(0.90, 0.94)} · 90–94% FTP`);
  setText("#sweetspot-detail", range(0.90, 0.94));
  setText("#vo2-range", `${range(1.07, 1.12)} · 107–112% FTP`);
  setText("#vo2-detail", range(1.07, 1.12));
  setText("#endurance-range", `${z[1].replace("Z2: ", "")} · ritmo controllato`);
  const zoneContainer = q("#training-zones");
  if (zoneContainer) {
    const descriptions = ["recupero", "endurance", "tempo", "soglia", "VO₂max", "anaerobico"];
    zoneContainer.replaceChildren();
    z.forEach((zone, index) => {
      const item = document.createElement("div");
      const label = document.createElement("b");
      label.textContent = `Z${index + 1}`;
      item.append(label, document.createTextNode(zone.replace(/^Z\d: /, "") + ` · ${descriptions[index]}`));
      zoneContainer.append(item);
    });
  }
}
function renderFTP() {
  const ftpInput = q('#ftp-form [name="ftp"]');
  if (ftpInput && !ftpInput.matches(":focus")) ftpInput.value = currentFTP;
  const dateInput = q('#ftp-form [name="date"]');
  if (dateInput && !dateInput.value) dateInput.value = new Date().toISOString().slice(0,10);
  renderTrainingFTP();
  q("#ftp-current").textContent = currentFTP;
  q("#ftp-wkg").textContent = (currentFTP / RIDER_WEIGHT_KG).toFixed(2).replace(".", ",");
  q("#ftp-description").textContent = `Calcolo basato su FTP ${currentFTP} W e peso ${RIDER_WEIGHT_KG} kg.`;
  const zones = q("#ftp-zones");
  if (zones) {
    zones.replaceChildren();
    ftpZones(currentFTP).forEach(label => {
      const item = document.createElement("li");
      item.textContent = label;
      zones.append(item);
    });
  }
  const history = q("#ftp-history");
  if (history) {
    history.replaceChildren();
    if (!ftpHistory.length) {
      const empty = document.createElement("p");
      empty.className = "hint";
      empty.textContent = "Nessun test FTP registrato ancora.";
      history.append(empty);
    } else {
      [...ftpHistory].sort((a,b) => b.date.localeCompare(a.date)).forEach(entry => {
        const row = document.createElement("div");
        row.className = "comparison-row";
        const date = document.createElement("span");
        date.textContent = new Date(`${entry.date}T12:00:00`).toLocaleDateString("it-IT");
        const value = document.createElement("strong");
        value.textContent = `${entry.ftp} W`;
        row.append(date, value);
        history.append(row);
      });
    }
  }
}
async function saveFTPSettings(nextFTP, testDate, recordTest) {
  if (!db || !activeUserId) throw new Error("Accedi prima al tuo account.");
  const nextHistory = [...ftpHistory];
  if (recordTest) {
    nextHistory.push({ date: testDate, ftp: nextFTP });
  }
  const cleanHistory = nextHistory
    .filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && Number.isFinite(Number(x.ftp)))
    .slice(-100);
  const { data, error } = await db.auth.updateUser({
    data: { cycling_coach_ftp: nextFTP, cycling_coach_ftp_history: cleanHistory }
  });
  if (error) throw error;
  currentFTP = nextFTP;
  ftpHistory = cleanHistory;
  if (data?.user?.user_metadata) {
    currentFTP = Number(data.user.user_metadata.cycling_coach_ftp) || nextFTP;
    ftpHistory = Array.isArray(data.user.user_metadata.cycling_coach_ftp_history)
      ? data.user.user_metadata.cycling_coach_ftp_history : cleanHistory;
  }
  renderFTP();
  renderProgress(activities.filter(item => item.date >= TRAINING_START_DATE));
}
q("#ftp-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const nextFTP = Math.round(Number(form.get("ftp")));
  const testDate = String(form.get("date") || "");
  const recordTest = q("#ftp-record-test").checked;
  const message = q("#ftp-message");
  if (!Number.isFinite(nextFTP) || nextFTP < 50 || nextFTP > 600) {
    message.textContent = "Inserisci una FTP valida, tra 50 e 600 W.";
    return;
  }
  if (recordTest && !testDate) {
    message.textContent = "Inserisci la data del test FTP.";
    return;
  }
  const button = q("#ftp-save");
  button.disabled = true;
  message.textContent = "Salvataggio in corso…";
  try {
    await saveFTPSettings(nextFTP, testDate || new Date().toISOString().slice(0,10), recordTest);
    message.textContent = "FTP salvata correttamente sul tuo account.";
  } catch (error) {
    message.textContent = `Non sono riuscito a salvare la FTP: ${error.message || error}`;
  } finally {
    button.disabled = false;
  }
});

function localDateOffset(daysAgo) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return d;
}
function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function getAdaptiveMetrics() {
  const today = new Date();
  const todayKey = dateKey(today);
  const startKey = dateKey(localDateOffset(6));
  const previousStartKey = dateKey(localDateOffset(13));
  const recent = activities.filter(x => x.date && x.date >= startKey && x.date <= todayKey);
  const previous = activities.filter(x => x.date && x.date >= previousStartKey && x.date < startKey);
  const sum = (list, key) => list.reduce((total, x) => total + (Number(x[key]) || 0), 0);
  return {
    recentCount: recent.length,
    recentHours: sum(recent, "minutes") / 60,
    recentKm: sum(recent, "km"),
    recentClimb: sum(recent, "climb"),
    previousCount: previous.length,
    previousHours: sum(previous, "minutes") / 60,
    powerCount: recent.filter(x => Number(x.power) > 0).length
  };
}
function makeAdaptivePlan(checkin) {
  const m = getAdaptiveMetrics();
  const fresh = Number(checkin?.freshness || 3);
  const fatigue = Number(checkin?.fatigue || 3);
  const sleep = Number(checkin?.sleep || 3);
  const soreness = Number(checkin?.soreness || 3);
  let level = "maintain";
  let title = "Settimana di continuità";
  let reason = "Le sensazioni non indicano un bisogno evidente di scarico. Manteniamo il programma senza aumentare il carico in modo automatico.";
  let sessions = [
    ["Martedì · Zwift · 60′", "Sweet Spot 3×10′ a 90–94% FTP, solo se le gambe sono buone; recupero facile tra le ripetute."],
    ["Giovedì · Zwift · 50–60′", "Endurance Z2 con 2×8′ a tempo controllato. Evita il VO₂max se non hai recuperato completamente."],
    ["Weekend · 3–4 ore", "Uscita Z2 regolare, preferibilmente con salita gestita. Alimentazione 60–80 g carboidrati/ora secondo tolleranza."]
  ];
  const volumeJump = m.previousHours >= 2 && m.recentHours > m.previousHours * 1.35;
  if (checkin?.pain) {
    level = "recovery"; title = "Priorità a salute e recupero";
    reason = "Hai segnalato dolore insolito o sintomi. Sospendi gli allenamenti intensi; se i sintomi persistono, peggiorano o sono importanti, chiedi una valutazione sanitaria.";
    sessions = [
      ["Allenamenti intensi", "Non eseguire Sweet Spot, soglia o VO₂max finché dolore o malessere non sono risolti."],
      ["Attività leggera", "Riposo; solo movimento facile se ti senti bene e non aumenta i sintomi."],
      ["Ripresa", "Riprendi gradualmente dopo il recupero, senza recuperare le sedute perse."]
    ];
  } else if (fresh <= 2 || fatigue >= 4 || sleep <= 2 || soreness >= 4 || volumeJump) {
    level = "easy"; title = "Settimana alleggerita";
    reason = volumeJump
      ? `Nell'ultima settimana hai accumulato ${m.recentHours.toFixed(1)} ore contro ${m.previousHours.toFixed(1)} nella precedente. Per prudenza riduciamo intensità e volume.`
      : "Le sensazioni segnalano recupero non ottimale. Riduciamo il carico per qualche giorno e rivalutiamo prima di riprendere il lavoro intenso.";
    sessions = [
      ["Martedì · 40–50′", "Pedalata facile in Z1–Z2, senza intervalli."],
      ["Giovedì · 40–50′", "Endurance molto controllata in Z2; interrompi se la stanchezza aumenta."],
      ["Weekend · 2–3 ore", "Uscita facile e accorciabile. Niente ripetute in salita o obiettivi di potenza."]
    ];
  } else if (m.recentCount < 2) {
    level = "caution"; title = "Prima consolidiamo la regolarità";
    reason = "Ci sono meno di due attività registrate negli ultimi sette giorni. I dati non bastano per proporre un aumento: manteniamo sedute semplici e registra anche gli allenamenti mancanti.";
    sessions = [
      ["Martedì · 45–60′", "Endurance Z2 regolare, senza forzare."],
      ["Giovedì · 45–60′", "Sweet Spot leggero 2×8′ solo se ti senti recuperato; altrimenti Z2."],
      ["Weekend · 2–3 ore", "Uscita Z2 facile, senza cercare un incremento di distanza o dislivello."]
    ];
  }
  return { level, title, reason, sessions, metrics: m };
}
function renderAdaptiveCoach() {
  const form = q("#coach-checkin-form");
  if (form && coachCheckin) {
    ["freshness", "fatigue", "sleep", "soreness"].forEach(name => {
      const field = form.elements[name];
      if (field && document.activeElement !== field) field.value = String(coachCheckin[name] || 3);
    });
    if (form.elements.pain) form.elements.pain.checked = Boolean(coachCheckin.pain);
  }
  const result = makeAdaptivePlan(coachCheckin || {});
  const status = q("#coach-status");
  if (!status) return;
  status.textContent = coachCheckin ? result.title : "Check-in non ancora compilato";
  const tag = q("#coach-status-tag");
  const labels = { recovery: "RECUPERO", easy: "SCARICO", caution: "PRUDENZA", maintain: "MANTENIMENTO" };
  tag.textContent = coachCheckin ? labels[result.level] : "DA VALUTARE";
  tag.className = `coach-tag ${coachCheckin ? result.level : ""}`;
  q("#coach-reason").textContent = coachCheckin ? result.reason : "Compila il check-in settimanale per attivare la proposta personalizzata.";
  const plan = q("#coach-plan");
  plan.replaceChildren();
  if (!coachCheckin) {
    const p = document.createElement("p"); p.className = "hint"; p.textContent = "La proposta comparirà qui dopo il check-in."; plan.append(p);
  } else {
    result.sessions.forEach(([heading, detail]) => {
      const item = document.createElement("article"); item.className = "coach-session";
      const h = document.createElement("strong"); h.textContent = heading;
      const p = document.createElement("p"); p.textContent = detail;
      item.append(h, p); plan.append(item);
    });
  }
  const m = result.metrics;
  q("#coach-data-note").textContent = `Dati ultimi 7 giorni: ${m.recentCount} attività · ${m.recentHours.toFixed(1)} ore · ${m.recentKm.toFixed(1)} km · ${m.recentClimb.toFixed(0)} m D+. Potenza disponibile in ${m.powerCount} attività. ${m.powerCount ? "La potenza media non equivale alla potenza normalizzata." : "Senza dati di potenza la valutazione del carico è meno precisa."}`;
}
q("#coach-checkin-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const next = {
    date: new Date().toISOString().slice(0, 10),
    freshness: Number(form.get("freshness")),
    fatigue: Number(form.get("fatigue")),
    sleep: Number(form.get("sleep")),
    soreness: Number(form.get("soreness")),
    pain: form.get("pain") === "yes"
  };
  const button = q("#coach-checkin-save");
  const message = q("#coach-checkin-message");
  button.disabled = true; message.textContent = "Salvataggio del check-in…";
  try {
    if (!db || !activeUserId) throw new Error("Accedi prima al tuo account.");
    const { error } = await db.auth.updateUser({ data: { cycling_coach_checkin: next } });
    if (error) throw error;
    coachCheckin = next;
    renderAdaptiveCoach();
    message.textContent = "Check-in salvato. La proposta settimanale è aggiornata sul tuo account.";
  } catch (error) {
    message.textContent = `Non sono riuscito a salvare il check-in: ${error.message || error}`;
  } finally { button.disabled = false; }
});

function renderProgress(items) {
  const km = items.reduce((sum,x)=>sum+(Number(x.km)||0),0);
  const climb = items.reduce((sum,x)=>sum+(Number(x.climb)||0),0);
  const minutes = items.reduce((sum,x)=>sum+(Number(x.minutes)||0),0);
  const powerValues = items.map(x=>Number(x.power)||0).filter(x=>x>0);
  q("#progress-km").textContent = km.toFixed(1);
  q("#progress-climb").textContent = Math.round(climb).toLocaleString("it-IT");
  q("#progress-hours").textContent = (minutes/60).toFixed(1);
  q("#progress-power").textContent = powerValues.length ? Math.round(powerValues.reduce((a,b)=>a+b,0)/powerValues.length) : "—";
  q("#ftp-current").textContent = currentFTP;
  q("#ftp-wkg").textContent = (currentFTP / RIDER_WEIGHT_KG).toFixed(2).replace(".", ",");
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const previousMonday = new Date(monday); previousMonday.setDate(previousMonday.getDate() - 7);
  const nextMonday = new Date(monday); nextMonday.setDate(nextMonday.getDate() + 7);
  const inRange = (item, start, end) => {
    if (!item.date) return false;
    const d = new Date(`${item.date}T12:00:00`);
    return d >= start && d < end;
  };
  const currentWeek = items.filter(x => inRange(x, monday, nextMonday));
  const previousWeek = items.filter(x => inRange(x, previousMonday, monday));
  const sumKm = list => list.reduce((s,x)=>s+(Number(x.km)||0),0);
  const currentKm = sumKm(currentWeek), previousKm = sumKm(previousWeek);
  q("#week-current-km").textContent = `${currentKm.toFixed(1)} km`;
  q("#week-previous-km").textContent = `${previousKm.toFixed(1)} km`;
  const delta = q("#week-delta");
  if (previousKm > 0) {
    const pct = ((currentKm - previousKm) / previousKm) * 100;
    delta.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(0)}% rispetto alla settimana precedente`;
    delta.className = "comparison-delta " + (pct > 0 ? "positive" : pct < 0 ? "negative" : "");
  } else {
    delta.textContent = currentKm > 0 ? "Prima settimana di confronto: storico precedente non disponibile." : "Registra altre uscite per attivare il confronto.";
    delta.className = "comparison-delta";
  }
  // Stima semplificata: durata in ore × (potenza media / FTP)^2 × 100.
  // Non equivale a TSS perché usa la potenza media, non la potenza normalizzata.
  const loadActivities = currentWeek.filter(x => Number(x.minutes) > 0 && Number(x.power) > 0);
  const estimatedLoad = loadActivities.reduce((s,x) => {
    const intensity = Number(x.power) / currentFTP;
    return s + (Number(x.minutes) / 60) * intensity * intensity * 100;
  }, 0);
  q("#training-load").textContent = loadActivities.length ? Math.round(estimatedLoad) : "—";
  q("#training-load-note").textContent = loadActivities.length
    ? "Stima semplificata da durata e potenza media; non è TSS e può sottostimare o sovrastimare il carico reale."
    : "Per stimarlo servono attività con durata e potenza media disponibili.";
  const buckets = periodBuckets(items, progressPeriod);
  drawBars("distance-chart", buckets, "km", "km");
  drawBars("climb-chart", buckets, "climb", "m");
  q("#distance-total").textContent = `${buckets.reduce((s,b)=>s+b.km,0).toFixed(1)} km`;
  q("#climb-total").textContent = `${Math.round(buckets.reduce((s,b)=>s+b.climb,0)).toLocaleString("it-IT")} m`;
  drawBars("power-chart", buckets, "power", "W");
  const powerBucketValues = buckets.filter(b => b.powerCount > 0).map(b => b.powerSum / b.powerCount);
  q("#power-period-average").textContent = powerBucketValues.length
    ? `${Math.round(powerBucketValues.reduce((a,b)=>a+b,0)/powerBucketValues.length)} W`
    : "— W";
  renderAdaptiveCoach();
}
document.querySelectorAll("[data-progress-period]").forEach(button => button.addEventListener("click", () => {
  progressPeriod = button.dataset.progressPeriod;
  document.querySelectorAll("[data-progress-period]").forEach(b => b.classList.toggle("active", b === button));
  render();
}));

function render() {
  // Lo storico precedente resta nel database, ma non entra nel diario/statistiche della preparazione.
  const trackedActivities = activities.filter((item) => item.date >= TRAINING_START_DATE);
  let km = 0, minutes = 0, climb = 0;
  trackedActivities.forEach((item) => {
    km += Number(item.km) || 0;
    minutes += Number(item.minutes) || 0;
    climb += Number(item.climb) || 0;
  });
  q("#count").textContent = trackedActivities.length;
  q("#km").textContent = km.toFixed(1);
  q("#hours").textContent = (minutes / 60).toFixed(1);
  q("#climb").textContent = climb.toLocaleString("it-IT") + " m";
  renderProgress(trackedActivities);

  const box = q("#activities");
  box.replaceChildren();
  if (!trackedActivities.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "Ancora nessuna attività registrata.";
    box.append(empty);
    return;
  }

  [...trackedActivities].sort((a, b) => String(b.date).localeCompare(String(a.date))).forEach((item) => {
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
  const metadata = session.user.user_metadata || {};
  currentFTP = Number(metadata.cycling_coach_ftp) || 267;
  ftpHistory = Array.isArray(metadata.cycling_coach_ftp_history) ? metadata.cycling_coach_ftp_history : [];
  coachCheckin = metadata.cycling_coach_checkin && typeof metadata.cycling_coach_checkin === "object" ? metadata.cycling_coach_checkin : null;
  renderFTP();
  await migrateLocalActivities();
  await loadActivities();
  renderFTP();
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

function localNameValues(root, names) {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  return [...root.getElementsByTagName("*")]
    .filter((node) => wanted.has(String(node.localName || node.nodeName).toLowerCase()))
    .map((node) => Number(node.textContent))
    .filter((value) => Number.isFinite(value));
}

function fitTimestamp(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds >= 0xffffffff) return null;
  return new Date(Date.UTC(1989, 11, 31) + seconds * 1000);
}

function fitReadNumber(view, offset, size, baseType, littleEndian) {
  const type = baseType & 0x1f;
  if (size === 1) {
    if (type === 0x01) return view.getInt8(offset);
    if (type === 0x0a && view.getUint8(offset) === 0) return null;
    return view.getUint8(offset);
  }
  if (size === 2) {
    if (type === 0x83) return view.getInt16(offset, littleEndian);
    return view.getUint16(offset, littleEndian);
  }
  if (size === 4) {
    if (type === 0x85) return view.getInt32(offset, littleEndian);
    if (type === 0x88) return view.getFloat32(offset, littleEndian);
    return view.getUint32(offset, littleEndian);
  }
  return null;
}

async function parseFitFile(file) {
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  if (view.byteLength < 12 || String.fromCharCode(...new Uint8Array(buffer, 8, 4)) !== ".FIT") {
    throw new Error("Il file non sembra un FIT valido.");
  }
  const headerSize = view.getUint8(0);
  const dataSize = view.getUint32(4, true);
  const dataEnd = Math.min(headerSize + dataSize, view.byteLength);
  const definitions = new Map();
  const sessions = [];
  const records = [];
  let offset = headerSize;
  while (offset < dataEnd) {
    const header = view.getUint8(offset++);
    const compressed = (header & 0x80) !== 0;
    const isDefinition = !compressed && (header & 0x40) !== 0;
    const localType = compressed ? (header & 0x03) : (header & 0x0f);
    if (isDefinition) {
      if (offset + 5 > dataEnd) break;
      offset += 1; // reserved
      const architecture = view.getUint8(offset++);
      const littleEndian = architecture === 0;
      const globalNumber = view.getUint16(offset, littleEndian); offset += 2;
      const fieldCount = view.getUint8(offset++);
      const fields = [];
      for (let i = 0; i < fieldCount; i++) {
        if (offset + 3 > dataEnd) throw new Error("Definizione FIT incompleta.");
        fields.push({ number: view.getUint8(offset), size: view.getUint8(offset + 1), baseType: view.getUint8(offset + 2) });
        offset += 3;
      }
      const developerFields = [];
      if ((header & 0x20) !== 0) {
        if (offset >= dataEnd) throw new Error("Definizione FIT incompleta.");
        const developerCount = view.getUint8(offset++);
        for (let i = 0; i < developerCount; i++) {
          if (offset + 3 > dataEnd) throw new Error("Definizione FIT incompleta.");
          developerFields.push({ size: view.getUint8(offset + 1) });
          offset += 3;
        }
      }
      definitions.set(localType, { globalNumber, fields, developerFields, littleEndian });
      continue;
    }
    const definition = definitions.get(localType);
    if (!definition) throw new Error("Il file FIT contiene dati non riconosciuti.");
    const values = {};
    for (const field of definition.fields) {
      if (offset + field.size > dataEnd) throw new Error("Dati FIT incompleti.");
      const value = fitReadNumber(view, offset, field.size, field.baseType, definition.littleEndian);
      if (value !== null && Number.isFinite(value)) values[field.number] = value;
      offset += field.size;
    }
    for (const field of (definition.developerFields || [])) {
      if (offset + field.size > dataEnd) throw new Error("Dati FIT incompleti.");
      offset += field.size;
    }
    if (definition.globalNumber === 18) sessions.push(values);
    if (definition.globalNumber === 20) records.push(values);
  }

  const session = sessions[sessions.length - 1] || {};
  const firstRecord = records[0] || {};
  const lastRecord = records[records.length - 1] || {};
  const avg = (field) => {
    const values = records.map((record) => record[field]).filter((value) => Number.isFinite(value) && value > 0);
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  };
  const start = fitTimestamp(session[2]) || fitTimestamp(firstRecord[253]);
  const distance = Number.isFinite(session[9]) ? session[9] / 100 : (Number(lastRecord[5]) || 0) / 100;
  const elapsed = Number.isFinite(session[7]) ? session[7] / 1000 : (firstRecord[253] && lastRecord[253] ? lastRecord[253] - firstRecord[253] : 0);
  let ascent = Number(session[22]) || 0;
  if (!ascent && records.length > 1) {
    let previous = null;
    for (const record of records) {
      const altitudeValue = Number.isFinite(record[78]) ? record[78] : record[2];
      const altitude = Number.isFinite(altitudeValue) ? altitudeValue / 5 - 500 : null;
      if (altitude !== null && previous !== null && altitude > previous) ascent += altitude - previous;
      if (altitude !== null) previous = altitude;
    }
  }
  if (!distance && !elapsed) throw new Error("Nel file FIT non ho trovato distanza o durata.");
  return {
    date: start || new Date(),
    distance_m: distance,
    duration_s: elapsed,
    elevation_gain_m: ascent,
    avg_hr: session[16] || avg(3),
    max_hr: session[17] || (records.length ? Math.max(...records.map((r) => r[3] || 0)) : null),
    avg_power: session[20] || avg(7),
    max_power: session[21] || (records.length ? Math.max(...records.map((r) => r[7] || 0)) : null),
    avg_cadence: session[18] || avg(4),
    calories: session[11] || null,
    activity_name: "Allenamento Zwift"
  };
}

async function parseXmlActivity(file) {
  const xml = new DOMParser().parseFromString(await file.text(), "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("Il file XML non è valido.");
  const isTcx = /\.tcx$/i.test(file.name);
  let meters = 0, seconds = 0, climb = 0, date = null;
  let avgHr = null, maxHr = null, avgPower = null, avgCadence = null, calories = null;
  if (isTcx) {
    const laps = [...xml.getElementsByTagName("Lap")];
    for (const lap of laps) {
      const get = (tag) => {
        const node = [...lap.getElementsByTagName("*")].find((item) => item.localName === tag);
        return node ? Number(node.textContent) : 0;
      };
      meters += get("DistanceMeters");
      seconds += get("TotalTimeSeconds");
      calories += get("Calories");
      const start = lap.getAttribute("StartTime");
      if (!date && start) date = new Date(start);
    }
    if (!calories) calories = null;
    const activityId = [...xml.getElementsByTagName("*")].find((node) => node.localName === "Id");
    if (!date && activityId) date = new Date(activityId.textContent);
    const trackpoints = [...xml.getElementsByTagName("*")].filter((node) => node.localName === "Trackpoint");
    const elevations = [];
    const hrs = [], powers = [], cadences = [];
    for (const point of trackpoints) {
      const descendants = [...point.getElementsByTagName("*")];
      const valueFor = (name) => {
        const node = descendants.find((item) => item.localName.toLowerCase() === name.toLowerCase());
        return node ? Number(node.textContent) : null;
      };
      const elevation = valueFor("AltitudeMeters");
      if (Number.isFinite(elevation)) elevations.push(elevation);
      const hr = valueFor("Value");
      const hrNode = descendants.find((node) => node.localName === "HeartRateBpm");
      if (hrNode && Number.isFinite(hr)) hrs.push(hr);
      const power = valueFor("Watts"); if (Number.isFinite(power)) powers.push(power);
      const cadence = valueFor("Cadence"); if (Number.isFinite(cadence)) cadences.push(cadence);
    }
    for (let i = 1; i < elevations.length; i++) if (elevations[i] > elevations[i - 1]) climb += elevations[i] - elevations[i - 1];
    const mean = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    avgHr = mean(hrs); maxHr = hrs.length ? Math.max(...hrs) : null; avgPower = mean(powers); avgCadence = mean(cadences);
  } else {
    const points = [...xml.getElementsByTagName("*")].filter((node) => node.localName === "trkpt");
    const rad = (value) => value * Math.PI / 180;
    let previous = null;
    const times = [], elevations = [], hrs = [], powers = [], cadences = [];
    for (const point of points) {
      const lat = Number(point.getAttribute("lat")), lon = Number(point.getAttribute("lon"));
      if (Number.isFinite(lat) && Number.isFinite(lon) && previous) {
        const lat1 = rad(previous.lat), lat2 = rad(lat), dLat = lat2 - lat1, dLon = rad(lon - previous.lon);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
        meters += 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
      }
      if (Number.isFinite(lat) && Number.isFinite(lon)) previous = { lat, lon };
      const descendants = [...point.getElementsByTagName("*")];
      for (const node of descendants) {
        const tag = String(node.localName).toLowerCase(), value = Number(node.textContent);
        if (tag === "time" && !Number.isNaN(Date.parse(node.textContent))) times.push(new Date(node.textContent));
        if (tag === "ele" && Number.isFinite(value)) elevations.push(value);
        if ((tag === "hr" || tag === "heartratebpm") && Number.isFinite(value)) hrs.push(value);
        if ((tag === "power" || tag === "watts") && Number.isFinite(value)) powers.push(value);
        if ((tag === "cad" || tag === "cadence") && Number.isFinite(value)) cadences.push(value);
      }
    }
    if (times.length) { date = times[0]; seconds = Math.max(0, (times[times.length - 1] - times[0]) / 1000); }
    for (let i = 1; i < elevations.length; i++) if (elevations[i] > elevations[i - 1]) climb += elevations[i] - elevations[i - 1];
    const mean = (values) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    avgHr = mean(hrs); maxHr = hrs.length ? Math.max(...hrs) : null; avgPower = mean(powers); avgCadence = mean(cadences);
    const nameNode = [...xml.getElementsByTagName("*")].find((node) => node.localName === "name");
    if (nameNode?.textContent) file.activityName = nameNode.textContent.trim();
  }
  if (!meters) throw new Error("Distanza non trovata nel file.");
  return {
    date: date && !Number.isNaN(date.getTime()) ? date : new Date(),
    distance_m: meters, duration_s: seconds, elevation_gain_m: climb,
    avg_hr: avgHr, max_hr: maxHr, avg_power: avgPower, avg_cadence: avgCadence,
    calories, activity_name: file.activityName || "Allenamento Zwift"
  };
}

async function fingerprintFile(file) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isAlreadyInDiary(parsed) {
  const dateKey = parsed.date.toISOString().slice(0, 10);
  return activities.some((existing) => {
    if (existing.date !== dateKey) return false;
    const sameDistance = Math.abs((Number(existing.km) * 1000) - parsed.distance_m) <= 80;
    const sameDuration = Math.abs((Number(existing.minutes) * 60) - parsed.duration_s) <= 60;
    return sameDistance && sameDuration;
  });
}

q("#file-import").addEventListener("change", async (event) => {
  const files = [...(event.target.files || [])];
  if (!files.length) return;
  let imported = 0, duplicates = 0, failed = [];
  const button = q("#file-import");
  button.disabled = true;
  try {
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      setSyncMessage(`Lettura file ${index + 1} di ${files.length}: ${file.name}`);
      try {
        const isFit = /\.fit$/i.test(file.name);
        const parsed = isFit ? await parseFitFile(file) : await parseXmlActivity(file);
        if (isAlreadyInDiary(parsed)) { duplicates++; continue; }
        const hash = await fingerprintFile(file);
        const row = {
          user_id: activeUserId,
          garmin_activity_id: `file-${hash}`,
          activity_date: parsed.date.toISOString(),
          name: parsed.activity_name || `Zwift · ${file.name}`,
          sport: "Zwift",
          distance_m: parsed.distance_m || 0,
          duration_s: parsed.duration_s || 0,
          elevation_gain_m: parsed.elevation_gain_m || 0,
          avg_hr: parsed.avg_hr || null,
          max_hr: parsed.max_hr || null,
          avg_power: parsed.avg_power || null,
          max_power: parsed.max_power || null,
          avg_cadence: parsed.avg_cadence || null,
          calories: parsed.calories || null,
          raw_data: { source: "zwift-file", filename: file.name, file_hash: hash, notes: `Importato da file Zwift (${file.name})` }
        };
        const { error } = await db.from("activities").upsert(row, { onConflict: "user_id,garmin_activity_id" });
        if (error) throw new Error(error.message);
        imported++;
      } catch (error) {
        failed.push(`${file.name}: ${error.message || "errore di lettura"}`);
      }
    }
    await loadActivities();
    const summary = `${imported} importati, ${duplicates} già presenti`;
    setSyncMessage(failed.length ? `Importazione terminata: ${summary}. Problemi: ${failed.join(" | ")}` : `Importazione completata: ${summary}.`);
  } finally {
    button.disabled = false;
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
