// =========================================================================
// Global State
// =========================================================================
let currentRawData = [];     // Raw parsed or scenario rows
let currentData = [];        // Processed + dynamically calibrated rows
let isUploaded = false;
let activeScenario = "normal";
let rescueTimer = null;

// Chart hover hit-test storage
const chartHitData = {
  glucoseCanvas: [],
  sensorCanvas: []
};

// =========================================================================
// Tab Navigation
// =========================================================================
function switchTab(tabId, btnEl) {
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
  document.getElementById(tabId).classList.add("active");
  if (btnEl) btnEl.classList.add("active");

  if (tabId === "tab-ds" && currentData.length > 0) {
    requestAnimationFrame(() => renderDashboard());
  }
  if (tabId === "tab-bt" && currentData.length > 0) {
    syncPatchWithDashboard();
  }
}

function jumpToRescueTab() {
  const btBtn = document.querySelector('.tab-btn[data-tab="tab-bt"]');
  switchTab("tab-bt", btBtn);
}

// =========================================================================
// Demo Scenarios (Matching app.py + Smart Rescue Scenarios)
// =========================================================================
function randn(mean = 0, std = 1) {
  const u = 1 - Math.random();
  const v = Math.random();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return mean + z * std;
}

function formatLocalTimestamp(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  const hh = String(dateObj.getHours()).padStart(2, "0");
  const mm = String(dateObj.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d} ${hh}:${mm}:00`;
}

function generateScenarioData(type) {
  const periods = type === "shock" ? 24 : 48;
  const intervalMs = 5 * 60 * 1000;
  const now = new Date();
  now.setSeconds(0, 0);

  const rows = [];
  let g = type === "shock" ? 114 : (type === "caution" ? 112 : 106);

  for (let i = periods - 1; i >= 0; i--) {
    const progress = (periods - 1 - i) / (periods - 1);
    const t = new Date(now.getTime() - i * intervalMs);

    let hr = 73 + randn(0, 2.2);
    let skin = 34.5 + randn(0, 1.1);

    if (type === "normal") {
      g += randn(0, 1.1);
      g = Math.max(88, Math.min(130, g));
    } else if (type === "caution") {
      g -= 0.75 + randn(0, 0.45);
      hr += progress * 6;
      skin += progress * 3.5;
    } else if (type === "shock") {
      const dropStep = 0.7 + progress * 3.1 + randn(0, 0.25);
      g -= dropStep;
      hr += progress * 24;
      skin += progress * 14;
    }

    rows.push({
      timestamp: formatLocalTimestamp(t),
      glucose_mg_dl: parseFloat(Math.max(42, g).toFixed(1)),
      heart_rate_bpm: parseFloat(hr.toFixed(1)),
      skin_conductance: parseFloat(skin.toFixed(1))
    });
  }
  return rows;
}

function loadScenario(type) {
  activeScenario = type;
  isUploaded = false;
  document.getElementById("file-input").value = "";
  document.getElementById("file-status").textContent = "";

  document.querySelectorAll(".btn-group .btn").forEach(b => b.classList.remove("active-scenario"));
  const activeBtn = document.getElementById(`btn-sc-${type}`);
  if (activeBtn) activeBtn.classList.add("active-scenario");

  const rows = generateScenarioData(type);
  processData(rows);
}

// =========================================================================
// CSV Parsing & Validation
// =========================================================================
function parseDateSafe(str) {
  if (!str) return null;
  const clean = str.trim();
  let d = new Date(clean.replace(" ", "T"));
  if (!isNaN(d.getTime())) return d;
  d = new Date(clean);
  return isNaN(d.getTime()) ? null : d;
}

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map(h => h.trim().replace(/^["']|["']$/g, ""));
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const vals = lines[i].split(",").map(v => v.trim().replace(/^["']|["']$/g, ""));
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx];
    });
    rows.push(obj);
  }
  return rows;
}

function processData(rows) {
  const errorBox = document.getElementById("error-box");
  errorBox.style.display = "none";

  if (!rows || rows.length === 0) {
    errorBox.textContent = "표시할 유효 데이터가 없습니다.";
    errorBox.style.display = "block";
    return;
  }

  const first = rows[0];
  const missing = [];
  if (!("timestamp" in first)) missing.push("timestamp");
  if (!("glucose_mg_dl" in first)) missing.push("glucose_mg_dl");

  if (missing.length > 0) {
    errorBox.textContent = "CSV 필수 열이 없습니다: " + missing.join(", ");
    errorBox.style.display = "block";
    return;
  }

  const valid = [];
  for (const r of rows) {
    const dateObj = parseDateSafe(r.timestamp);
    const gluc = parseFloat(r.glucose_mg_dl);
    if (dateObj && !isNaN(gluc)) {
      const hr = r.heart_rate_bpm !== undefined && r.heart_rate_bpm !== "" ? parseFloat(r.heart_rate_bpm) : undefined;
      const sc = r.skin_conductance !== undefined && r.skin_conductance !== "" ? parseFloat(r.skin_conductance) : undefined;
      valid.push({
        timestamp: r.timestamp.trim(),
        dateObj,
        raw_glucose: gluc,
        heart_rate_bpm: isNaN(hr) ? undefined : hr,
        skin_conductance: isNaN(sc) ? undefined : sc
      });
    }
  }

  valid.sort((a, b) => a.dateObj - b.dateObj);

  const uniqueRows = [];
  const seen = new Set();
  for (const r of valid) {
    const key = r.dateObj.getTime();
    if (!seen.has(key)) {
      seen.add(key);
      uniqueRows.push(r);
    }
  }

  if (uniqueRows.length === 0) {
    errorBox.textContent = "표시할 유효 데이터가 없습니다.";
    errorBox.style.display = "block";
    return;
  }

  currentRawData = uniqueRows;
  renderDashboard();
}

// =========================================================================
// Dynamic Calibration + Slope + 15-min Prediction (Educational Simulation)
// =========================================================================
function onCalibrationChange() {
  const thickness = parseFloat(document.getElementById("slider-thickness").value);
  const temp = parseFloat(document.getElementById("slider-temp").value);
  const sweatWeight = parseFloat(document.getElementById("slider-sweat").value);

  document.getElementById("val-thickness").textContent = `${thickness.toFixed(1)} mm`;
  document.getElementById("val-temp").textContent = `${temp.toFixed(1)} °C`;
  document.getElementById("val-sweat").textContent = `${sweatWeight.toFixed(2)}×`;

  if (currentRawData.length > 0) {
    renderDashboard();
  }
}

function computeCalibratedAndForecast() {
  const applyCal = document.getElementById("chk-calibration").checked;
  const thickness = parseFloat(document.getElementById("slider-thickness").value);
  const temp = parseFloat(document.getElementById("slider-temp").value);
  const sweatWeight = parseFloat(document.getElementById("slider-sweat").value);

  currentData = currentRawData.map(r => {
    const scVal = r.skin_conductance !== undefined ? r.skin_conductance : 35;
    const thicknessDrift = (thickness - 1.2) * 5.5;
    const tempDrift = (temp - 36.5) * 2.8;
    const sweatDrift = ((scVal - 35) * 0.25) * (sweatWeight - 1.0);

    const uncalibratedVal = parseFloat((r.raw_glucose + thicknessDrift + tempDrift + sweatDrift).toFixed(1));
    const activeVal = applyCal ? r.raw_glucose : uncalibratedVal;

    return {
      ...r,
      uncalibrated_glucose: uncalibratedVal,
      glucose_mg_dl: activeVal
    };
  });

  for (let i = 0; i < currentData.length; i++) {
    if (i === 0) {
      currentData[i].glucose_slope_mg_dl_min = 0.00;
    } else {
      const prev = currentData[i - 1];
      const curr = currentData[i];
      const diffMin = (curr.dateObj - prev.dateObj) / 60000;
      if (diffMin !== 0) {
        curr.glucose_slope_mg_dl_min = parseFloat(((curr.glucose_mg_dl - prev.glucose_mg_dl) / diffMin).toFixed(2));
      } else {
        curr.glucose_slope_mg_dl_min = 0.00;
      }
    }
  }

  const n = currentData.length;
  const last = currentData[n - 1];
  let recentSlope = last.glucose_slope_mg_dl_min;
  let accel = 0;

  if (n >= 4) {
    const s1 = currentData[n - 1].glucose_slope_mg_dl_min;
    const s2 = currentData[n - 2].glucose_slope_mg_dl_min;
    const s3 = currentData[n - 3].glucose_slope_mg_dl_min;
    recentSlope = s1 * 0.55 + s2 * 0.30 + s3 * 0.15;
    accel = (s1 - s3) * 0.15;
  }

  let stressFactor = 0;
  if (recentSlope < -0.25 && last.skin_conductance !== undefined && last.skin_conductance > 40) {
    stressFactor = -0.12;
  }

  const forecast = [5, 10, 15].map(mins => {
    const pred = last.glucose_mg_dl + (recentSlope + stressFactor) * mins + 0.5 * accel * (mins / 5);
    const clamped = parseFloat(Math.max(30, Math.min(300, pred)).toFixed(1));
    const t = new Date(last.dateObj.getTime() + mins * 60000);
    const hh = String(t.getHours()).padStart(2, "0");
    const mm = String(t.getMinutes()).padStart(2, "0");
    return {
      mins,
      label: `+${mins}분 (${hh}:${mm})`,
      shortLabel: `${hh}:${mm}`,
      glucose: clamped
    };
  });

  return forecast;
}

// =========================================================================
// Render Dashboard
// =========================================================================
function renderDashboard() {
  const forecast = computeCalibratedAndForecast();
  const lastRow = currentData[currentData.length - 1];
  const pred15 = forecast[forecast.length - 1].glucose;
  const slope = lastRow.glucose_slope_mg_dl_min;

  document.getElementById("metric-glucose").textContent = `${lastRow.glucose_mg_dl.toFixed(1)} mg/dL`;
  document.getElementById("metric-glucose-raw").textContent = `미보정 센서값: ${lastRow.uncalibrated_glucose.toFixed(1)} mg/dL`;

  const slopeEl = document.getElementById("metric-slope");
  slopeEl.textContent = `${slope > 0 ? "+" : ""}${slope.toFixed(2)} mg/dL/min`;
  slopeEl.style.color = slope <= -0.5 ? "#e11d48" : (slope < 0 ? "#d97706" : "#059669");

  const predEl = document.getElementById("metric-pred15");
  predEl.textContent = `${pred15.toFixed(1)} mg/dL`;
  predEl.style.color = pred15 <= 60 ? "#e11d48" : (pred15 <= 75 ? "#d97706" : "#059669");

  document.getElementById("metric-count").textContent = `${currentData.length.toLocaleString()} 건`;
  document.getElementById("metric-data-source").textContent = isUploaded
    ? "업로드된 CSV 데이터"
    : (activeScenario === "shock" ? "쇼크 위험 시나리오" : (activeScenario === "caution" ? "완만 하강 시나리오" : "정상 안정 시나리오"));

  const alertBox = document.getElementById("risk-alert-box");
  const alertTitle = document.getElementById("risk-alert-title");
  const alertDesc = document.getElementById("risk-alert-desc");
  const jumpBtn = document.getElementById("btn-jump-rescue");
  const heroText = document.getElementById("hero-status-text");
  const heroSub = document.getElementById("hero-status-sub");

  alertBox.classList.remove("alert-safe", "alert-warn", "alert-danger");

  if (lastRow.glucose_mg_dl <= 65 || pred15 <= 58) {
    alertBox.classList.add("alert-danger");
    alertTitle.textContent = "🚨 [긴급] 15분 내 급성 저혈당 쇼크 위험 예측!";
    alertDesc.textContent = `현재 ${lastRow.glucose_mg_dl.toFixed(1)} mg/dL → +15분 후 ${pred15.toFixed(1)} mg/dL 도달 예상. 보호자(최윤서 님)에게 긴급 알람이 발송되었으며 오토-레스큐 패치 대기를 권장합니다.`;
    jumpBtn.style.display = "inline-flex";
    heroText.textContent = "🚨 쇼크 위험 예측";
    heroSub.textContent = `+15분 예상 ${pred15.toFixed(1)} mg/dL · 응급 대응 필요`;
  } else if (lastRow.glucose_mg_dl <= 80 || pred15 <= 75 || slope <= -0.45) {
    alertBox.classList.add("alert-warn");
    alertTitle.textContent = "🟡 [주의] 혈당 하강 추세 감지";
    alertDesc.textContent = `현재 ${lastRow.glucose_mg_dl.toFixed(1)} mg/dL (변화율 ${slope.toFixed(2)} mg/dL/min), +15분 후 ${pred15.toFixed(1)} mg/dL 예상. 보충 탄수화물 섭취 또는 모니터링이 필요합니다.`;
    jumpBtn.style.display = "inline-flex";
    heroText.textContent = "🟡 하강 주의";
    heroSub.textContent = `+15분 예상 ${pred15.toFixed(1)} mg/dL · 모니터링 중`;
  } else {
    alertBox.classList.add("alert-safe");
    alertTitle.textContent = "🟢 현재 혈당 및 +15분 예측 추세가 안정적입니다.";
    alertDesc.textContent = `현재 ${lastRow.glucose_mg_dl.toFixed(1)} mg/dL → +15분 후 ${pred15.toFixed(1)} mg/dL 예상 (쇼크 위험 낮음).`;
    jumpBtn.style.display = "none";
    heroText.textContent = "🟢 정상 안정";
    heroSub.textContent = `+15분 예상 ${pred15.toFixed(1)} mg/dL · 안전 범위`;
  }

  drawGlucoseChart(forecast);

  const hasHeart = currentData.some(d => d.heart_rate_bpm !== undefined && !isNaN(d.heart_rate_bpm));
  const hasSkin = currentData.some(d => d.skin_conductance !== undefined && !isNaN(d.skin_conductance));
  const sensorDiv = document.getElementById("sensor-container");

  if (hasHeart || hasSkin) {
    sensorDiv.style.display = "block";
    const series = [];
    if (hasHeart) series.push({ key: "heart_rate_bpm", color: "#2563eb", label: "심박수 (bpm)" });
    if (hasSkin) series.push({ key: "skin_conductance", color: "#10b981", label: "피부전도도 (μS)" });
    drawMultiSeriesChart("sensorCanvas", series);
  } else {
    sensorDiv.style.display = "none";
  }

  renderTable();

  document.getElementById("status-caption").textContent = isUploaded
    ? "업로드한 CSV 데이터를 표시 중입니다. (교육·시연용이며 의료 판단에 사용되지 않습니다)"
    : "가상 시나리오 데이터를 표시 중입니다.";
}

// =========================================================================
// Canvas Chart Renderers (Zero External Dependencies)
// =========================================================================
function setupCanvas(canvasId) {
  const canvas = document.getElementById(canvasId);
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const width = rect.width || 800;
  const height = 270;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);
  return { canvas, ctx, width, height };
}

function drawGlucoseChart(forecast) {
  const { ctx, width, height } = setupCanvas("glucoseCanvas");
  const padLeft = 48, padRight = 24, padTop = 20, padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = [50, 70];
  currentData.forEach(d => {
    allVals.push(d.glucose_mg_dl, d.uncalibrated_glucose);
  });
  forecast.forEach(f => allVals.push(f.glucose));

  let minVal = Math.min(...allVals);
  let maxVal = Math.max(...allVals);
  const margin = Math.max(8, (maxVal - minVal) * 0.12);
  minVal = Math.floor(minVal - margin);
  maxVal = Math.ceil(maxVal + margin);

  const totalSteps = currentData.length + forecast.length;
  const xAt = idx => padLeft + (idx / Math.max(1, totalSteps - 1)) * plotW;
  const yAt = val => padTop + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

  ctx.strokeStyle = "#e2e8f0";
  ctx.fillStyle = "#64748b";
  ctx.font = "11px sans-serif";
  ctx.textAlign = "right";
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i++) {
    const y = padTop + (plotH / 4) * i;
    const val = maxVal - ((maxVal - minVal) / 4) * i;
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    ctx.moveTo(padLeft, y);
    ctx.lineTo(width - padRight, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillText(val.toFixed(0), padLeft - 8, y + 4);
  }

  const thresholds = [
    { val: 70, color: "#f59e0b", label: "주의 70" },
    { val: 55, color: "#dc2626", label: "쇼크 위험 55" }
  ];
  thresholds.forEach(th => {
    if (th.val >= minVal && th.val <= maxVal) {
      const y = yAt(th.val);
      ctx.strokeStyle = th.color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = th.color;
      ctx.textAlign = "left";
      ctx.fillText(th.label, padLeft + 6, y - 4);
    }
  });

  const splitX = xAt(currentData.length - 1);
  ctx.fillStyle = "rgba(79, 70, 229, 0.06)";
  ctx.fillRect(splitX, padTop, width - padRight - splitX, plotH);

  ctx.fillStyle = "#64748b";
  ctx.textAlign = "center";
  const combinedLabels = [
    ...currentData.map(d => d.timestamp.substring(11, 16)),
    ...forecast.map(f => f.shortLabel)
  ];
  const xTickCount = Math.min(6, combinedLabels.length - 1);
  for (let i = 0; i <= xTickCount; i++) {
    const idx = Math.floor((combinedLabels.length - 1) * (i / Math.max(1, xTickCount)));
    ctx.fillText(combinedLabels[idx], xAt(idx), height - 10);
  }

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  currentData.forEach((d, idx) => {
    const x = xAt(idx);
    const y = yAt(d.uncalibrated_glucose);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  const pts = currentData.map((d, idx) => ({
    x: xAt(idx),
    y: yAt(d.glucose_mg_dl),
    title: d.timestamp.substring(11, 16),
    lines: [
      `보정 혈당: ${d.glucose_mg_dl.toFixed(1)} mg/dL`,
      `원시 센서: ${d.uncalibrated_glucose.toFixed(1)} mg/dL`,
      `변화율: ${d.glucose_slope_mg_dl_min > 0 ? "+" : ""}${d.glucose_slope_mg_dl_min.toFixed(2)} mg/dL/min`
    ]
  }));

  if (pts.length >= 2) {
    ctx.fillStyle = "rgba(225, 29, 72, 0.1)";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, padTop + plotH);
    pts.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(pts[pts.length - 1].x, padTop + plotH);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#e11d48";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  }

  const lastPt = pts[pts.length - 1];
  const fPts = forecast.map((f, idx) => ({
    x: xAt(currentData.length + idx),
    y: yAt(f.glucose),
    title: f.label,
    lines: [`AI 예측 혈당: ${f.glucose.toFixed(1)} mg/dL`]
  }));

  ctx.strokeStyle = "#4f46e5";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(lastPt.x, lastPt.y);
  fPts.forEach(p => ctx.lineTo(p.x, p.y));
  ctx.stroke();
  ctx.setLineDash([]);

  fPts.forEach(p => {
    ctx.fillStyle = "#4f46e5";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  chartHitData.glucoseCanvas = [...pts, ...fPts];
}

function drawMultiSeriesChart(canvasId, seriesList) {
  const { ctx, width, height } = setupCanvas(canvasId);
  const padLeft = 48, padRight = 24, padTop = 20, padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = [];
  seriesList.forEach(s => {
    currentData.forEach(d => {
      if (d[s.key] !== undefined && !isNaN(d[s.key])) allVals.push(d[s.key]);
    });
  });
  if (allVals.length === 0) return;

  let minVal = Math.min(...allVals);
  let maxVal = Math.max(...allVals);
  if (minVal === maxVal) { minVal -= 5; maxVal += 5; }
  const margin = (maxVal - minVal) * 0.12;
  minVal -= margin;
  maxVal += margin;

  const xAt = idx => padLeft + (idx / Math.max(1, currentData.length - 1)) * plotW;
  const yAt = val => padTop + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

  ctx.strokeStyle = "#e2e8f0";
  ctx.fillStyle = "#64748b";
  ctx.font = "11px sans-serif";
  ctx.textAlign = "right";
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i++) {
    const y = padTop + (plotH / 4) * i;
    const val = maxVal - ((maxVal - minVal) / 4) * i;
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    ctx.moveTo(padLeft, y);
    ctx.lineTo(width - padRight, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillText(val.toFixed(1), padLeft - 8, y + 4);
  }

  ctx.textAlign = "center";
  const xTicks = Math.min(6, currentData.length - 1);
  for (let i = 0; i <= xTicks; i++) {
    const idx = Math.floor((currentData.length - 1) * (i / Math.max(1, xTicks)));
    ctx.fillText(currentData[idx].timestamp.substring(11, 16), xAt(idx), height - 10);
  }

  const hits = [];
  seriesList.forEach(s => {
    const pts = [];
    currentData.forEach((d, idx) => {
      const val = d[s.key];
      if (val === undefined || isNaN(val)) return;
      const x = xAt(idx);
      const y = yAt(val);
      pts.push({ x, y });
      if (s === seriesList[0]) {
        const lines = seriesList
          .filter(sr => d[sr.key] !== undefined)
          .map(sr => `${sr.label}: ${d[sr.key].toFixed(1)}`);
        hits.push({ x, y, title: d.timestamp.substring(11, 16), lines });
      }
    });
    if (pts.length < 2) return;

    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
  });

  chartHitData[canvasId] = hits;
}

function attachChartTooltip(canvasId, tooltipId) {
  const canvas = document.getElementById(canvasId);
  const tooltip = document.getElementById(tooltipId);
  if (!canvas || !tooltip) return;

  canvas.addEventListener("mousemove", e => {
    const pts = chartHitData[canvasId];
    if (!pts || pts.length === 0) return;

    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    let closest = null;
    let minDist = Infinity;

    pts.forEach(p => {
      const dist = Math.abs(p.x - mx);
      if (dist < minDist) {
        minDist = dist;
        closest = p;
      }
    });

    if (closest && minDist < 28) {
      tooltip.innerHTML = `<strong>${closest.title}</strong><br>` + closest.lines.join("<br>");
      tooltip.style.display = "block";
      const left = Math.min(rect.width - 175, Math.max(8, closest.x + 12));
      const top = Math.max(8, closest.y - 28);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    } else {
      tooltip.style.display = "none";
    }
  });

  canvas.addEventListener("mouseleave", () => {
    tooltip.style.display = "none";
  });
}

// =========================================================================
// Table & CSV Download
// =========================================================================
function renderTable() {
  const head = document.getElementById("table-head");
  const body = document.getElementById("table-body");
  head.innerHTML = "";
  body.innerHTML = "";

  const sample = currentData[0];
  const cols = ["timestamp", "glucose_mg_dl", "uncalibrated_glucose"];
  if (sample.heart_rate_bpm !== undefined) cols.push("heart_rate_bpm");
  if (sample.skin_conductance !== undefined) cols.push("skin_conductance");
  cols.push("glucose_slope_mg_dl_min");

  const trH = document.createElement("tr");
  cols.forEach(c => {
    const th = document.createElement("th");
    th.textContent = c;
    trH.appendChild(th);
  });
  head.appendChild(trH);

  const tail = currentData.slice(-20).reverse();
  tail.forEach(r => {
    const tr = document.createElement("tr");
    cols.forEach(c => {
      const td = document.createElement("td");
      td.textContent = r[c] !== undefined ? r[c] : "-";
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

function downloadProcessedCSV() {
  if (!currentData || currentData.length === 0) return;
  const sample = currentData[0];
  const cols = ["timestamp", "glucose_mg_dl", "uncalibrated_glucose"];
  if (sample.heart_rate_bpm !== undefined) cols.push("heart_rate_bpm");
  if (sample.skin_conductance !== undefined) cols.push("skin_conductance");
  cols.push("glucose_slope_mg_dl_min");

  let csvContent = "\uFEFF" + cols.join(",") + "\n";
  currentData.forEach(row => {
    csvContent += cols.map(c => (row[c] !== undefined ? row[c] : "")).join(",") + "\n";
  });

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "smart_rescue_processed_data.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// =========================================================================
// BT Hydrogel Patch & Auto-Rescue Simulator
// =========================================================================
function updatePatchVisual(val) {
  const g = parseFloat(val);
  const core = document.getElementById("hydrogel-core");
  const outer = document.getElementById("patch-outer");
  const gText = document.getElementById("patch-glucose-text");
  const label = document.getElementById("patch-state-label");
  const sliderVal = document.getElementById("patch-slider-val");
  const guardMsg = document.getElementById("guardian-alert-msg");

  gText.textContent = g.toFixed(0);
  sliderVal.textContent = `${g.toFixed(0)} mg/dL`;

  const size = Math.round(90 + (g - 40) * 0.25);
  core.style.width = `${size}px`;
  core.style.height = `${size}px`;

  if (g <= 55) {
    core.style.background = "linear-gradient(135deg, #e11d48, #9f1239)";
    outer.style.borderColor = "#fb7185";
    label.textContent = "🚨 쇼크 위험 (수축 · 적색 경보)";
    guardMsg.textContent = `[긴급 푸시] 환아 혈당 ${g.toFixed(0)} mg/dL! 저혈당 쇼크 위험 구간입니다. 주변인은 오토-레스큐 패치 버튼을 눌러주세요.`;
  } else if (g <= 75) {
    core.style.background = "linear-gradient(135deg, #f59e0b, #b45309)";
    outer.style.borderColor = "#fcd34d";
    label.textContent = "🟡 저혈당 주의 (완만 수축 · 황색)";
    guardMsg.textContent = `[주의 알림] 환아 혈당 ${g.toFixed(0)} mg/dL로 하강 중입니다. 상태를 확인해 주세요.`;
  } else if (g <= 140) {
    core.style.background = "linear-gradient(135deg, #10b981, #047857)";
    outer.style.borderColor = "#6ee7b7";
    label.textContent = "🟢 정상 범위 (안정 팽창 · 에메랄드)";
    guardMsg.textContent = "현재 환아 상태가 정상 범위입니다. 이상 하강 감지 시 15분 전 자동 푸시 알람이 전송됩니다.";
  } else {
    core.style.background = "linear-gradient(135deg, #6366f1, #4338ca)";
    outer.style.borderColor = "#a5b4fc";
    label.textContent = "🔵 고혈당 팽창 (최대 팽창 · 인디고)";
    guardMsg.textContent = `[고혈당 안내] 현재 혈당 ${g.toFixed(0)} mg/dL로 높은 상태입니다.`;
  }
}

function syncPatchWithDashboard() {
  if (currentData.length === 0) return;
  const lastG = Math.round(currentData[currentData.length - 1].glucose_mg_dl);
  const clamped = Math.max(40, Math.min(200, lastG));
  document.getElementById("patch-glucose-slider").value = clamped;
  updatePatchVisual(clamped);
}

function triggerAutoRescue() {
  if (rescueTimer) return;
  const btn = document.getElementById("btn-auto-rescue");
  const badge = document.getElementById("rescue-badge");
  const fill = document.getElementById("rescue-progress-fill");
  const pctText = document.getElementById("rescue-progress-text");
  const log = document.getElementById("rescue-log");

  btn.disabled = true;
  badge.textContent = "투여 중...";
  badge.style.background = "#be123c";
  log.textContent = "⏱️ 무침 마이크로니들이 표피층에 건조 분말 글루카곤을 3초간 전달 중입니다...";

  let elapsed = 0;
  const duration = 3000;
  const step = 100;

  rescueTimer = setInterval(() => {
    elapsed += step;
    const pct = Math.min(100, Math.round((elapsed / duration) * 100));
    fill.style.width = `${pct}%`;
    pctText.textContent = `${pct}%`;

    if (elapsed >= duration) {
      clearInterval(rescueTimer);
      rescueTimer = null;
      btn.disabled = false;
      badge.textContent = "응급 투여 완료";
      badge.style.background = "#059669";
      log.textContent = "✅ 시뮬레이션 완료: 글루카곤 투여 및 보호자·119 위치 전송 완료! (혈당 회복 추세로 전환)";

      const curVal = parseFloat(document.getElementById("patch-glucose-slider").value);
      const recovered = Math.min(130, Math.max(98, curVal + 42));
      document.getElementById("patch-glucose-slider").value = recovered;
      updatePatchVisual(recovered);
    }
  }, step);
}

// =========================================================================
// File Upload & Initialization
// =========================================================================
document.getElementById("file-input").addEventListener("change", function(e) {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const rows = parseCSV(evt.target.result);
      isUploaded = true;
      document.querySelectorAll(".btn-group .btn").forEach(b => b.classList.remove("active-scenario"));
      processData(rows);
      document.getElementById("file-status").textContent = `✅ "${file.name}" 로드 완료 (${currentData.length}개 행)`;
    } catch (err) {
      const errorBox = document.getElementById("error-box");
      errorBox.textContent = "파일을 읽거나 처리하지 못했습니다: " + err.message;
      errorBox.style.display = "block";
    }
  };
  reader.readAsText(file, "UTF-8");
});

window.addEventListener("resize", () => {
  if (currentData.length > 0 && document.getElementById("tab-ds").classList.contains("active")) {
    renderDashboard();
  }
});

window.onload = () => {
  attachChartTooltip("glucoseCanvas", "glucoseTooltip");
  attachChartTooltip("sensorCanvas", "sensorTooltip");
  loadScenario("normal");
  updatePatchVisual(105);
};
