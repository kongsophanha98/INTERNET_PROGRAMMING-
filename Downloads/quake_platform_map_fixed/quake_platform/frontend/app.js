/* Japan Earthquake Explorer dashboard. Vanilla JS; vendor dependencies are pinned locally. */
const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const API_MAP_LIMIT = 5000;
const EVENT_PAGE_SIZE = 50;
const DEFAULT_FILTERS = Object.freeze({
  timeframe: "7d",
  start_time: "",
  end_time: "",
  min_magnitude: "4",
  max_magnitude: "",
  min_depth: "0",
  max_depth: "",
  region: "All of Japan",
  source: "All sources",
  search: "",
  include_archive: true,
  offset: 0,
});
const DEPTH_COLORS = [[30, "#f5bd54"], [70, "#f38b55"], [300, "#d46bab"], [Infinity, "#8b82f6"]];
const requests = new Map();
let requestSequence = 0;
let dashboardSequence = 0;
let meta = null;
let statusSnapshot = null;
let filters = { ...DEFAULT_FILTERS };
let mapQuakes = [];
let pageQuakes = [];
let total = 0;
let summaryData = null;
let timelineIndex = 0;
let selectedId = null;
let playbackTimer = null;
let searchTimer = null;
let currentMapKey = "";
let mapFitPending = true;
let renderedTimelineCount = 0;
let refreshTimer = null;
let statusTimer = null;

const mapElement = $("#map");
if (!mapElement || typeof L === "undefined" || typeof L.markerClusterGroup !== "function") {
  throw new Error("The map container or pinned Leaflet libraries could not be loaded.");
}

const map = L.map(mapElement, { preferCanvas: true, zoomControl: true, maxZoom: 19 }).setView([37.5, 137.5], 5);
let tileLayer = null;
let tileErrors = 0;
let usingFallback = false;
function useOsmTiles(note) {
  if (tileLayer) map.removeLayer(tileLayer);
  tileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "© OpenStreetMap contributors",
  });
  tileLayer.on("tileerror", handleTileError);
  mapElement.classList.remove("map-tiles-dark");
  tileLayer.addTo(map);
  usingFallback = true;
  tileErrors = 0;
  const tileNote = $("#tile-note");
  tileNote.textContent = note;
  tileNote.hidden = false;
}

function handleTileError() {
  tileErrors += 1;
  if (usingFallback) {
    if (tileErrors >= 3) {
      $("#tile-note").textContent = "OpenStreetMap tiles are unavailable. Check your network connection.";
      $("#tile-note").hidden = false;
    }
    return;
  }
  if (meta?.map?.provider === "maptiler") {
    useOsmTiles("MapTiler tiles failed to load; showing OpenStreetMap instead. Check MAPTILER_KEY if this persists.");
  } else if (tileErrors >= 3) {
    $("#tile-note").textContent = "OpenStreetMap tiles are failing to load. Check your network connection.";
    $("#tile-note").hidden = false;
  }
}

function configureTileLayer() {
  const config = meta?.map || {
    provider: "osm",
    url_template: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "© OpenStreetMap contributors",
  };
  const useMapTiler = config.provider === "maptiler";
  tileLayer = L.tileLayer(config.url_template, {
    maxZoom: 19,
    attribution: config.attribution,
  });
  if (useMapTiler) mapElement.classList.add("map-tiles-dark");
  tileLayer.on("tileerror", handleTileError);
  tileLayer.addTo(map);
}
const quakeLayer = L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 44 });
map.addLayer(quakeLayer);

function refreshMapSize() {
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
}
if ("ResizeObserver" in window) {
  const mapResizeObserver = new ResizeObserver(refreshMapSize);
  mapResizeObserver.observe($(".map-wrap"));
  mapResizeObserver.observe($("#filter-panel"));
  mapResizeObserver.observe($("#detail-panel"));
} else {
  window.addEventListener("resize", refreshMapSize);
}
$("#filter-panel").addEventListener("toggle", refreshMapSize);
window.addEventListener("orientationchange", refreshMapSize);

function isLatest(channel, requestId, dashboardId) {
  const active = requests.get(channel);
  return Boolean(active && active.id === requestId
    && (dashboardId === undefined || dashboardId === dashboardSequence));
}

async function api(channel, path, params = {}, dashboardId) {
  const previous = requests.get(channel);
  if (previous) previous.controller.abort();
  const controller = new AbortController();
  const requestId = ++requestSequence;
  requests.set(channel, { id: requestId, controller });
  const url = new URL(path, location.origin);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  });
  const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      if (body.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch (error) {
      if (error.name !== "SyntaxError") throw error;
    }
    throw new Error(detail);
  }
  const data = await response.json();
  return { data, latest: isLatest(channel, requestId, dashboardId) };
}

function dateToUtcInput(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 19);
}

function utcInputToIso(value, name) {
  if (!value) throw new Error(`Choose a ${name} time in UTC.`);
  const date = new Date(`${value}Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`${name} time is invalid.`);
  return date.toISOString();
}

function safeNumber(value, fallback = "") {
  if (value === "" || value === null || value === undefined) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? String(number) : fallback;
}

function readUrlFilters() {
  const params = new URLSearchParams(location.search);
  if (!params.has("timeframe")) return { ...DEFAULT_FILTERS };
  const candidate = {
    ...DEFAULT_FILTERS,
    timeframe: params.get("timeframe") || DEFAULT_FILTERS.timeframe,
    start_time: params.get("start_time") || "",
    end_time: params.get("end_time") || "",
    min_magnitude: safeNumber(params.get("min_magnitude"), DEFAULT_FILTERS.min_magnitude),
    max_magnitude: safeNumber(params.get("max_magnitude")),
    min_depth: safeNumber(params.get("min_depth"), DEFAULT_FILTERS.min_depth),
    max_depth: safeNumber(params.get("max_depth")),
    region: params.get("region") || DEFAULT_FILTERS.region,
    source: params.get("source") || DEFAULT_FILTERS.source,
    search: params.get("search") || "",
    include_archive: params.get("include_archive") !== "false",
    offset: Math.max(0, Math.floor(Number(params.get("offset")) || 0)),
  };
  if (meta && !meta.timeframes.includes(candidate.timeframe)) candidate.timeframe = DEFAULT_FILTERS.timeframe;
  if (meta && !meta.regions.includes(candidate.region)) candidate.region = DEFAULT_FILTERS.region;
  if (meta && !meta.sources.includes(candidate.source)) candidate.source = DEFAULT_FILTERS.source;
  return candidate;
}

function serializeFilters() {
  const params = new URLSearchParams();
  params.set("timeframe", filters.timeframe);
  if (filters.timeframe === "custom") {
    params.set("start_time", filters.start_time);
    params.set("end_time", filters.end_time);
  }
  for (const key of ["min_magnitude", "max_magnitude", "min_depth", "max_depth"]) {
    if (filters[key] !== "") params.set(key, filters[key]);
  }
  params.set("region", filters.region);
  params.set("source", filters.source);
  if (filters.search) params.set("search", filters.search);
  params.set("include_archive", String(filters.include_archive));
  if (filters.offset) params.set("offset", String(filters.offset));
  history.replaceState(null, "", `${location.pathname}?${params.toString()}`);
}

function appendOptions(select, values, selected, labels = {}) {
  select.replaceChildren(...values.map((value) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = labels[value] || value;
    option.selected = value === selected;
    return option;
  }));
}

function populateFilters() {
  const timeLabels = {
    "24h": "Last 24 hours",
    "7d": "Last 7 days",
    "30d": "Last 30 days",
    "90d": "Last 90 days",
    "12m": "Last 12 calendar months",
    custom: "Custom range",
  };
  appendOptions($("#f-timeframe"), meta.timeframes, filters.timeframe, timeLabels);
  appendOptions($("#f-region"), meta.regions, filters.region);
  appendOptions($("#f-source"), meta.sources, filters.source);
  syncFilterForm();
}

function syncFilterForm() {
  $("#f-timeframe").value = filters.timeframe;
  $("#f-start").value = dateToUtcInput(filters.start_time);
  $("#f-end").value = dateToUtcInput(filters.end_time);
  $("#f-min-mag").value = filters.min_magnitude;
  $("#f-max-mag").value = filters.max_magnitude;
  $("#f-min-depth").value = filters.min_depth;
  $("#f-max-depth").value = filters.max_depth;
  $("#f-region").value = filters.region;
  $("#f-source").value = filters.source;
  $("#f-search").value = filters.search;
  $("#f-archive").checked = filters.include_archive;
  $("#custom-range").hidden = filters.timeframe !== "custom";
}

function filtersFromForm() {
  const timeframe = $("#f-timeframe").value;
  return {
    timeframe,
    start_time: timeframe === "custom" ? utcInputToIso($("#f-start").value, "start") : "",
    end_time: timeframe === "custom" ? utcInputToIso($("#f-end").value, "end") : "",
    min_magnitude: safeNumber($("#f-min-mag").value, "4"),
    max_magnitude: safeNumber($("#f-max-mag").value),
    min_depth: safeNumber($("#f-min-depth").value, "0"),
    max_depth: safeNumber($("#f-max-depth").value),
    region: $("#f-region").value,
    source: $("#f-source").value,
    search: $("#f-search").value.trim(),
    include_archive: $("#f-archive").checked,
    offset: 0,
  };
}

function queryFilters() {
  const params = {
    timeframe: filters.timeframe,
    min_magnitude: filters.min_magnitude,
    min_depth: filters.min_depth,
    region: filters.region,
    source: filters.source,
    search: filters.search,
    include_archive: filters.include_archive,
  };
  if (filters.timeframe === "custom") {
    params.start_time = filters.start_time;
    params.end_time = filters.end_time;
  }
  if (filters.max_magnitude !== "") params.max_magnitude = filters.max_magnitude;
  if (filters.max_depth !== "") params.max_depth = filters.max_depth;
  return params;
}

function showRequestErrors(messages) {
  const banner = $("#request-error");
  if (!messages.length) {
    banner.hidden = true;
    banner.textContent = "";
    return;
  }
  banner.hidden = false;
  banner.textContent = `Some dashboard data could not be updated. Previously loaded data is still shown. ${messages.join(" · ")}`;
}

function prettyError(error) {
  return error && error.message ? error.message : "Unexpected request failure";
}

function fmtUtc(value, includeDate = true) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown time · UTC";
  const datePart = date.toISOString().slice(0, 10);
  const timePart = date.toISOString().slice(11, 16);
  return `${includeDate ? `${datePart} ` : ""}${timePart} UTC`;
}

function timeframeName(value) {
  return ({
    "24h": "Last 24 hours",
    "7d": "Last 7 days",
    "30d": "Last 30 days",
    "90d": "Last 90 days",
    "12m": "Last 12 calendar months",
    custom: "Custom range",
  })[value] || value;
}

async function loadMeta() {
  const result = await api("meta", "/api/meta");
  if (!result.latest) return false;
  meta = result.data;
  configureTileLayer();
  filters = readUrlFilters();
  populateFilters();
  return true;
}

function depthColor(depth) {
  return DEPTH_COLORS.find(([maximum]) => depth < maximum)[1];
}

function magnitudeColor(magnitude) {
  if (magnitude < 3) return "#55c8a9";
  if (magnitude < 4) return "#91cf74";
  if (magnitude < 5) return "#f0c65c";
  if (magnitude < 6) return "#f18b58";
  return "#ee6680";
}

function markerRadius(magnitude) {
  return Math.max(7, Math.min(24, 7 + (magnitude - 2.5) * 4));
}

function markerColor(quake) {
  return $("#colour-mode").value === "depth" ? depthColor(quake.depth) : magnitudeColor(quake.mag);
}

function quakeKey(quakes) {
  return quakes.map((quake) => `${quake.id}:${quake.lat}:${quake.lon}`).sort().join("|");
}

function mapPopup(quake) {
  return `<div><strong>M ${Number(quake.mag).toFixed(1)} · ${escapeHtml(quake.place)}</strong>` +
    `<p>${escapeHtml(quake.region)} · ${Number(quake.depth).toFixed(1)} km depth</p>` +
    `<p>${escapeHtml(fmtUtc(quake.time))}</p></div>`;
}

function updateMapCount(showing = mapQuakes.length) {
  $("#map-count").textContent = `Showing ${showing.toLocaleString()} of ${total.toLocaleString()} earthquakes`;
  const capped = total > API_MAP_LIMIT;
  $("#map-cap-note").hidden = !capped;
  $("#map-cap-note").textContent = capped
    ? `The map is capped at ${API_MAP_LIMIT.toLocaleString()} events. Narrow the filters to see fewer results.`
    : "";
  $("#map-message").hidden = showing > 0;
  $("#map-message").textContent = showing
    ? "No events are visible at this position in the timeline."
    : "No earthquakes match these filters. Adjust the time window or filters.";
  $("#map").dataset.mapCount = String(showing);
}

function renderLegend() {
  const legend = $("#map-legend");
  if ($("#colour-mode").value === "depth") {
    legend.innerHTML = [
      ["< 30 km", DEPTH_COLORS[0][1]],
      ["30–70 km", DEPTH_COLORS[1][1]],
      ["70–300 km", DEPTH_COLORS[2][1]],
      ["> 300 km", DEPTH_COLORS[3][1]],
    ].map(([label, color]) => `<span class="legend-item"><i class="legend-dot legend-depth" style="background:${color}"></i>${label}</span>`).join("");
    legend.insertAdjacentHTML("beforeend", '<span class="legend-item">Circle size represents magnitude</span>');
    return;
  }
  legend.innerHTML = [
    ["M 2.5–2.9", "#55c8a9", 8],
    ["M 3.0–3.9", "#91cf74", 11],
    ["M 4.0–4.9", "#f0c65c", 14],
    ["M 5.0–5.9", "#f18b58", 18],
    ["M 6+", "#ee6680", 22],
  ].map(([label, color, size]) => `<span class="legend-item"><i class="legend-dot" style="width:${size}px;height:${size}px;background:${color}"></i>${label}</span>`).join("");
}

function fitMapToQuakes(quakes) {
  if (!quakes.length) return;
  const bounds = L.latLngBounds(quakes.map((quake) => [quake.lat, quake.lon]));
  if (bounds.isValid()) {
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 7, animate: false });
  }
}

function createMarker(quake) {
  const size = markerRadius(quake.mag);
  const color = markerColor(quake);
  const isSelected = quake.id === selectedId;
  const icon = L.divIcon({
    className: `quake-marker-icon${isSelected ? " quake-marker-selected" : ""}`,
    html: `<span class="quake-dot" data-event-id="${escapeHtml(quake.id)}" title="M ${Number(quake.mag).toFixed(1)} · ${escapeHtml(quake.place)}" style="width:${size}px;height:${size}px;background:${color}"></span>`,
    iconSize: [size + 8, size + 8],
    iconAnchor: [(size + 8) / 2, (size + 8) / 2],
  });
  const marker = L.marker([quake.lat, quake.lon], {
    icon,
    title: `Magnitude ${Number(quake.mag).toFixed(1)}, ${quake.place}`,
    alt: `Earthquake M ${Number(quake.mag).toFixed(1)} in ${quake.region}`,
  });
  marker.bindPopup(mapPopup(quake));
  marker.on("click", () => selectQuake(quake));
  return marker;
}

function renderMap({ fitBounds = false, events = mapQuakes } = {}) {
  quakeLayer.clearLayers();
  renderedTimelineCount = events.length;
  quakeLayer.addLayers(events.map(createMarker));
  updateMapCount(events.length);
  $("#map-message").hidden = events.length > 0;
  $("#map-message").textContent = mapQuakes.length
    ? "No events are visible at this position in the timeline."
    : "No earthquakes match these filters. Adjust the time window or filters.";
  const key = quakeKey(mapQuakes);
  const changed = key !== currentMapKey;
  currentMapKey = key;
  if (fitBounds && changed) fitMapToQuakes(mapQuakes);
  mapFitPending = false;
  refreshMapSize();
}

function renderSummary(data) {
  summaryData = data;
  $("#summary-total").textContent = Number(data.count).toLocaleString();
  $("#summary-strongest").textContent = data.max_mag === null ? "—" : `M ${Number(data.max_mag).toFixed(1)}`;
  $("#summary-average").textContent = data.avg_mag === null ? "—" : `M ${Number(data.avg_mag).toFixed(2)}`;
  $("#summary-strongest-place").textContent = data.latest && Number(data.latest.mag) === Number(data.max_mag)
    ? data.latest.place : "Largest magnitude in current filters";
  const latest = data.latest;
  $("#summary-latest-time").textContent = latest ? fmtUtc(latest.time) : "—";
  $("#summary-latest-place").textContent = latest ? latest.place : "No matching events";
  $("#summary-window").textContent = `${timeframeName(filters.timeframe)} · ${data.count.toLocaleString()} matching`;
  renderChart(data);
}

function renderChart(data) {
  const chart = $("#activity-chart");
  const buckets = data.buckets || [];
  $("#chart-caption").textContent = `${data.bucket_size === "hour" ? "Hourly" : data.bucket_size === "week" ? "Weekly" : "Daily"} event counts · UTC`;
  chart.dataset.count = String(buckets.reduce((sum, bucket) => sum + bucket.count, 0));
  if (!buckets.length) {
    chart.innerHTML = '<div class="chart-empty">No activity for the current filters.</div>';
    chart.setAttribute("aria-label", "No earthquake activity for current filters");
    return;
  }
  const width = Math.max(520, buckets.length * 38);
  const height = 132;
  const margin = { top: 8, right: 6, bottom: 30, left: 28 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maximum = Math.max(1, ...buckets.map((bucket) => bucket.count));
  const step = plotWidth / buckets.length;
  const barWidth = Math.max(2, Math.min(22, step * 0.62));
  const bars = buckets.map((bucket, index) => {
    const barHeight = (bucket.count / maximum) * plotHeight;
    const x = margin.left + index * step + (step - barWidth) / 2;
    const y = margin.top + plotHeight - barHeight;
    const label = String(bucket.t).replace("T", " ");
    const dateLabel = data.bucket_size === "hour" ? label.slice(5, 16) : label.slice(5, 10);
    return `<g><title>${escapeHtml(label)} UTC · ${bucket.count} events · max M ${Number(bucket.max_mag).toFixed(1)}</title>` +
      `<rect class="chart-bar" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barWidth.toFixed(2)}" height="${barHeight.toFixed(2)}" rx="2"></rect>` +
      `${buckets.length <= 12 || index % Math.ceil(buckets.length / 8) === 0 ? `<text class="chart-label" x="${(x + barWidth / 2).toFixed(2)}" y="${height - 8}" text-anchor="middle">${escapeHtml(dateLabel)}</text>` : ""}</g>`;
  }).join("");
  chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${data.count} earthquakes in ${buckets.length} UTC time buckets">` +
    `<line class="chart-grid" x1="${margin.left}" x2="${width - margin.right}" y1="${margin.top + plotHeight}" y2="${margin.top + plotHeight}"></line>` +
    `<text class="chart-label" x="1" y="${margin.top + 5}">${maximum}</text>${bars}</svg>`;
  chart.setAttribute("aria-label", `${data.count} earthquakes grouped into ${data.bucket_size} UTC buckets`);
}

function renderEventRows() {
  const body = $("#event-rows");
  const page = Math.floor(filters.offset / EVENT_PAGE_SIZE) + 1;
  const pageCount = Math.max(1, Math.ceil(total / EVENT_PAGE_SIZE));
  $("#events-count").textContent = `${total.toLocaleString()} events match the current filters`;
  $("#page-label").textContent = `Page ${page} of ${pageCount}`;
  $("#previous-page").disabled = filters.offset <= 0;
  $("#next-page").disabled = filters.offset + EVENT_PAGE_SIZE >= total;
  if (!pageQuakes.length) {
    body.innerHTML = '<tr><td colspan="5" class="empty-row">No events match these filters.</td></tr>';
    return;
  }
  body.innerHTML = pageQuakes.map((quake) => `
    <tr data-event-id="${escapeHtml(quake.id)}" class="${quake.id === selectedId ? "selected" : ""}" tabindex="0" aria-selected="${quake.id === selectedId}">
      <td class="magnitude">M ${Number(quake.mag).toFixed(1)}</td>
      <td><span class="event-place">${escapeHtml(quake.place)}</span><span class="event-region">${escapeHtml(quake.region)}</span></td>
      <td>${Number(quake.depth).toFixed(1)} km</td>
      <td class="time-cell">${escapeHtml(fmtUtc(quake.time))}</td>
      <td class="source-cell">${escapeHtml(quake.source)}</td>
    </tr>`).join("");
  body.querySelectorAll("tr[data-event-id]").forEach((row) => {
    const activate = () => {
      const quake = pageQuakes.find((event) => event.id === row.dataset.eventId);
      if (quake) selectQuake(quake);
    };
    row.addEventListener("click", activate);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });
  });
}

function updateSelectionStyles() {
  $("#event-rows").querySelectorAll("tr[data-event-id]").forEach((row) => {
    const selected = row.dataset.eventId === selectedId;
    row.classList.toggle("selected", selected);
    row.setAttribute("aria-selected", String(selected));
  });
  document.querySelectorAll(".quake-dot").forEach((dot) => {
    const selected = dot.dataset.eventId === selectedId;
    dot.closest(".quake-marker-icon")?.classList.toggle("quake-marker-selected", selected);
  });
}

function setDetailError(message) {
  const radar = $("#p-radar");
  radar.innerHTML = `<h3>NISAR radar products</h3><p class="notice-error">${escapeHtml(message)}</p>`;
}

async function selectQuake(quake) {
  selectedId = quake.id;
  updateSelectionStyles();
  $("#detail-empty").hidden = true;
  $("#detail-content").hidden = false;
  $("#p-title").textContent = `M ${Number(quake.mag).toFixed(1)} · ${quake.place}`;
  $("#p-facts").innerHTML = [
    ["Time", fmtUtc(quake.time)],
    ["Depth", `${Number(quake.depth).toFixed(1)} km`],
    ["Region", quake.region],
    ["Source", quake.source],
    ["Coordinates", `${Number(quake.lat).toFixed(3)}, ${Number(quake.lon).toFixed(3)}`],
  ].map(([name, value]) => `<dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd>`).join("");
  $("#p-radar").innerHTML = '<h3>NISAR radar products</h3><p class="muted">Loading attached products…</p>';
  try {
    const result = await api("detail", `/api/events/${encodeURIComponent(quake.id)}/nisar`);
    if (!result.latest || selectedId !== quake.id) return;
    renderRadarProducts(result.data.products || [], quake);
  } catch (error) {
    if (error.name === "AbortError" || selectedId !== quake.id) return;
    setDetailError(`Could not load radar products: ${prettyError(error)}`);
  }
}

function clearOverlays() {
  if (window.activeOverlays) window.activeOverlays.forEach((overlay) => map.removeLayer(overlay.layer));
  window.activeOverlays = [];
}

function renderRadarProducts(products, quake) {
  const panel = $("#p-radar");
  clearOverlays();
  if (!products.length) {
    panel.innerHTML = '<h3>NISAR radar products</h3><p class="muted">No radar image is attached to this earthquake yet.</p>';
    return;
  }
  const maximum = Number(products[0].vmax_cm) || 50;
  panel.innerHTML = `<h3>NISAR radar products</h3><div class="radar-products">` +
    products.map((product, index) => `
      ${product.product_type === "DEMO" ? '<div class="demo">Synthetic demo image. This is not NISAR data.</div>' : ""}
      <label class="radar-product"><input type="checkbox" data-product="${index}" ${index === 0 ? "checked" : ""}>
        <span>${escapeHtml(product.title)}<small>${escapeHtml(product.product_type)}${product.pass_direction ? ` · ${escapeHtml(product.pass_direction)}` : ""}${product.ref_date ? ` · ${escapeHtml(product.ref_date)} to ${escapeHtml(product.sec_date || "")}` : ""}</small></span>
      </label>`).join("") +
    `</div><label class="radar-opacity">Image opacity <input id="opacity" type="range" min="0" max="100" value="80"></label>` +
    `<div class="radar-ramp"></div><div class="ramp-labels"><span>−${maximum} cm</span><span>0</span><span>+${maximum} cm</span></div>` +
    `<p class="muted">Colour shows displacement along the satellite's line of sight between dates.</p>`;
  const overlays = [];
  const setOverlay = (index, enabled) => {
    const existing = overlays.find((overlay) => overlay.index === index);
    if (existing) {
      map.removeLayer(existing.layer);
      overlays.splice(overlays.indexOf(existing), 1);
    }
    if (enabled) {
      const product = products[index];
      const layer = L.imageOverlay(product.image_url, product.bounds, {
        opacity: Number($("#opacity").value) / 100,
      }).addTo(map);
      overlays.push({ index, layer });
    }
  };
  panel.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.addEventListener("change", () => setOverlay(Number(checkbox.dataset.product), checkbox.checked));
  });
  $("#opacity").addEventListener("input", (event) => {
    overlays.forEach((overlay) => overlay.layer.setOpacity(Number(event.target.value) / 100));
  });
  setOverlay(0, true);
  if (products[0].bounds) map.flyToBounds(products[0].bounds, { maxZoom: 9, duration: 0.5 });
  window.activeOverlays = overlays;
  $("#p-title").dataset.eventId = quake.id;
}

function renderStatus(status) {
  statusSnapshot = status;
  const sources = status.sources || {};
  const values = Object.entries(sources);
  const hasFailedSource = values.some(([, source]) => source.ok === false);
  const isStale = Boolean(status.stale);
  const connection = $("#connection-pill");
  connection.className = `status-pill ${isStale || hasFailedSource ? "status-stale" : "status-ok"}`;
  connection.textContent = isStale || hasFailedSource ? "Feed update needed" : "Feeds responding";
  const lastSuccess = status.last_success;
  const updated = $("#last-updated");
  if (lastSuccess) {
    updated.textContent = fmtUtc(lastSuccess, false);
    $("#updated-pill").title = `Last successful feed sync: ${fmtUtc(lastSuccess)}`;
  } else {
    updated.textContent = "Not available · UTC";
    $("#updated-pill").title = "No successful feed sync has been recorded.";
  }
  $("#health").innerHTML = values.map(([name, source]) => {
    const statusClass = source.ok === true ? "ok" : source.ok === false ? "bad" : "wait";
    const description = source.error || (source.last_success
      ? `Last successful sync ${fmtUtc(source.last_success)}`
      : "No successful sync recorded");
    return `<li class="${statusClass}" title="${escapeHtml(description)}">${escapeHtml(name)}</li>`;
  }).join("");
  const banner = $("#stale-banner");
  if (isStale) {
    const last = lastSuccess ? ` Last successful update: ${fmtUtc(lastSuccess)}.` : " No successful update is recorded.";
    const errors = values.filter(([, source]) => source.error).map(([name, source]) => `${name}: ${source.error}`);
    banner.textContent = `Earthquake feeds are stale. New data is not confirmed.${last}${errors.length ? ` ${errors.join(" · ")}` : ""}`;
    banner.hidden = false;
  } else if (hasFailedSource) {
    const errors = values.filter(([, source]) => source.error).map(([name, source]) => `${name}: ${source.error}`);
    banner.textContent = `At least one feed failed. Displayed data is retained; the last successful sync time is unchanged. ${errors.join(" · ")}`;
    banner.hidden = false;
  } else {
    banner.hidden = true;
    banner.textContent = "";
  }
  const totalEvents = Object.values(sources).reduce((sum, source) => sum + (Number(source.count) || 0), 0);
  $("#coverage-note").textContent = `Stored live-feed events: ${totalEvents.toLocaleString()}. Archive coverage is separately available when enabled.`;
}

async function loadStatus() {
  try {
    const result = await api("status", "/api/status");
    if (result.latest) renderStatus(result.data);
  } catch (error) {
    if (error.name === "AbortError") return;
    const connection = $("#connection-pill");
    connection.className = "status-pill status-error";
    connection.textContent = "Status unavailable";
    $("#stale-banner").textContent = `Could not verify feed freshness: ${prettyError(error)}. Previous status remains visible.`;
    $("#stale-banner").hidden = false;
  }
}

async function loadDashboard({ fitBounds = false } = {}) {
  const dashboardId = ++dashboardSequence;
  $("#refresh").disabled = true;
  const query = queryFilters();
  const listQuery = { ...query, limit: EVENT_PAGE_SIZE, offset: filters.offset };
  const mapQuery = { ...query, limit: API_MAP_LIMIT, offset: 0, order: "time_desc" };
  const summaryQuery = { ...query };
  const results = await Promise.allSettled([
    api("map", "/api/quakes", mapQuery, dashboardId),
    api("list", "/api/quakes", listQuery, dashboardId),
    api("summary", "/api/summary", summaryQuery, dashboardId),
  ]);
  if (dashboardId !== dashboardSequence) return;
  $("#refresh").disabled = false;
  const failures = [];
  const [mapResult, listResult, summaryResult] = results;
  if (mapResult.status === "fulfilled" && mapResult.value.latest) {
    mapQuakes = [...mapResult.value.data.quakes].sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    total = mapResult.value.data.total;
    timelineIndex = mapQuakes.length;
    renderMap({ fitBounds });
    updatePlayback();
    const coverage = mapResult.value.data.coverage;
    $("#coverage-summary").textContent = coverage
      ? `Coverage: ${coverage.days_with_data} of ${coverage.days_in_window} UTC days contain matching events · ${coverage.gaps.length} gap days${coverage.complete ? " · complete for days with events" : ""}.`
      : "Coverage information is unavailable.";
  } else if (mapResult.status === "rejected" && mapResult.reason.name !== "AbortError") {
    failures.push(`Map: ${prettyError(mapResult.reason)}`);
    $("#map-error").textContent = `Map data was not updated: ${prettyError(mapResult.reason)}`;
    $("#map-error").hidden = false;
  }
  if (listResult.status === "fulfilled" && listResult.value.latest) {
    pageQuakes = listResult.value.data.quakes;
    total = listResult.value.data.total;
    renderEventRows();
    updateMapCount(renderedTimelineCount);
  } else if (listResult.status === "rejected" && listResult.reason.name !== "AbortError") {
    failures.push(`Event list: ${prettyError(listResult.reason)}`);
    $("#event-rows").querySelector(".empty-row")?.replaceChildren(document.createTextNode(`List not updated: ${prettyError(listResult.reason)}`));
  }
  if (summaryResult.status === "fulfilled" && summaryResult.value.latest) {
    renderSummary(summaryResult.value.data);
  } else if (summaryResult.status === "rejected" && summaryResult.reason.name !== "AbortError") {
    failures.push(`Summary: ${prettyError(summaryResult.reason)}`);
  }
  if (selectedId && !mapQuakes.some((quake) => quake.id === selectedId)
      && !pageQuakes.some((quake) => quake.id === selectedId)) {
    selectedId = null;
    $("#detail-content").hidden = true;
    $("#detail-empty").hidden = false;
  }
  updateSelectionStyles();
  showRequestErrors(failures);
  if (!failures.length) $("#map-error").hidden = true;
}

async function loadEventPage() {
  const dashboardId = dashboardSequence;
  try {
    const result = await api("list", "/api/quakes", {
      ...queryFilters(), limit: EVENT_PAGE_SIZE, offset: filters.offset,
    }, dashboardId);
    if (!result.latest) return;
    pageQuakes = result.data.quakes;
    total = result.data.total;
    renderEventRows();
    updateMapCount(renderedTimelineCount);
    serializeFilters();
  } catch (error) {
    if (error.name === "AbortError") return;
    showRequestErrors([`Event list: ${prettyError(error)}`]);
  }
}

function updatePlayback() {
  timelineIndex = Math.max(0, Math.min(timelineIndex, mapQuakes.length));
  const strip = $("#strip");
  strip.setAttribute("aria-valuemax", String(mapQuakes.length));
  strip.setAttribute("aria-valuenow", String(timelineIndex));
  strip.setAttribute("aria-valuetext", `${timelineIndex} of ${mapQuakes.length} filtered earthquakes`);
  $("#readout").textContent = mapQuakes.length
    ? `Showing ${timelineIndex} of ${mapQuakes.length} filtered map events in chronological order. All event times are UTC.`
    : "No earthquakes match these filters.";
  drawTimeline();
}

function drawTimeline() {
  const strip = $("#strip");
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(1, strip.clientWidth);
  const height = Math.max(1, strip.clientHeight);
  strip.width = Math.floor(width * ratio);
  strip.height = Math.floor(height * ratio);
  const context = strip.getContext("2d");
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const css = getComputedStyle(document.documentElement);
  if (!mapQuakes.length) return;
  const step = width / mapQuakes.length;
  context.lineWidth = Math.max(1, Math.min(3, step * 0.8));
  mapQuakes.forEach((quake, index) => {
    const x = (index + 0.5) * step;
    const tickHeight = Math.min(height - 6, 4 + Math.max(0, quake.mag - 2) * 7);
    context.strokeStyle = index < timelineIndex
      ? css.getPropertyValue("--tick") : css.getPropertyValue("--line");
    context.beginPath();
    context.moveTo(x, height / 2 - tickHeight / 2);
    context.lineTo(x, height / 2 + tickHeight / 2);
    context.stroke();
  });
  context.strokeStyle = css.getPropertyValue("--warning");
  context.lineWidth = 2;
  const cursorX = Math.min(width - 1, timelineIndex * step);
  context.beginPath();
  context.moveTo(cursorX, 0);
  context.lineTo(cursorX, height);
  context.stroke();
}

function renderTimelineMarkers() {
  if (timelineIndex < renderedTimelineCount) {
    quakeLayer.clearLayers();
    renderedTimelineCount = 0;
  }
  const markers = mapQuakes
    .slice(renderedTimelineCount, timelineIndex)
    .map(createMarker);
  if (markers.length) quakeLayer.addLayers(markers);
  renderedTimelineCount = timelineIndex;
  updateMapCount(renderedTimelineCount);
  $("#map-message").hidden = renderedTimelineCount > 0;
  $("#map-message").textContent = mapQuakes.length
    ? "No events are visible at this position in the timeline."
    : "No earthquakes match these filters. Adjust the time window or filters.";
}

function stopPlayback() {
  if (playbackTimer !== null) {
    clearInterval(playbackTimer);
    playbackTimer = null;
  }
  $("#play").textContent = "Play";
}

function scrubTimeline(event) {
  const bounds = $("#strip").getBoundingClientRect();
  if (!bounds.width) return;
  timelineIndex = Math.max(0, Math.min(mapQuakes.length,
    Math.round(((event.clientX - bounds.left) / bounds.width) * mapQuakes.length)));
  renderTimelineMarkers();
  updatePlayback();
}

$("#strip").addEventListener("pointerdown", (event) => {
  stopPlayback();
  $("#strip").setPointerCapture(event.pointerId);
  scrubTimeline(event);
});
$("#strip").addEventListener("pointermove", (event) => {
  if (event.buttons) scrubTimeline(event);
});
$("#strip").addEventListener("keydown", (event) => {
  const delta = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[event.key];
  if (delta === undefined) return;
  event.preventDefault();
  stopPlayback();
  timelineIndex = delta === Infinity ? mapQuakes.length
    : delta === -Infinity ? 0
      : Math.max(0, Math.min(mapQuakes.length, timelineIndex + delta));
  renderTimelineMarkers();
  updatePlayback();
});
$("#play").addEventListener("click", () => {
  if (playbackTimer !== null) {
    stopPlayback();
    return;
  }
  if (!mapQuakes.length) return;
  if (timelineIndex >= mapQuakes.length) timelineIndex = 0;
  $("#play").textContent = "Pause";
  const step = Math.max(1, Math.ceil(mapQuakes.length / 120));
  playbackTimer = window.setInterval(() => {
    timelineIndex = Math.min(mapQuakes.length, timelineIndex + step);
    renderTimelineMarkers();
    updatePlayback();
    if (timelineIndex >= mapQuakes.length) stopPlayback();
  }, 100);
});
window.addEventListener("resize", drawTimeline);

$("#filters").addEventListener("submit", (event) => {
  event.preventDefault();
  stopPlayback();
  try {
    filters = filtersFromForm();
    serializeFilters();
    showRequestErrors([]);
    loadDashboard({ fitBounds: true });
  } catch (error) {
    showRequestErrors([prettyError(error)]);
  }
});
$("#f-timeframe").addEventListener("change", () => {
  $("#custom-range").hidden = $("#f-timeframe").value !== "custom";
  refreshMapSize();
});
$("#f-search").addEventListener("input", () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    try {
      filters = filtersFromForm();
      serializeFilters();
      loadDashboard({ fitBounds: true });
    } catch (error) {
      showRequestErrors([prettyError(error)]);
    }
  }, 300);
});
$("#reset-filters").addEventListener("click", () => {
  stopPlayback();
  filters = { ...DEFAULT_FILTERS };
  syncFilterForm();
  serializeFilters();
  showRequestErrors([]);
  loadDashboard({ fitBounds: true });
});
$("#refresh").addEventListener("click", () => {
  loadStatus();
  loadDashboard({ fitBounds: false });
});
$("#colour-mode").addEventListener("change", () => {
  renderLegend();
  renderMap({ fitBounds: false, events: mapQuakes.slice(0, timelineIndex) });
});
$("#reset-view").addEventListener("click", () => map.setView([37.5, 137.5], 5));
$("#previous-page").addEventListener("click", () => {
  filters.offset = Math.max(0, filters.offset - EVENT_PAGE_SIZE);
  loadEventPage();
});
$("#next-page").addEventListener("click", () => {
  if (filters.offset + EVENT_PAGE_SIZE < total) {
    filters.offset += EVENT_PAGE_SIZE;
    loadEventPage();
  }
});

async function initialize() {
  renderLegend();
  try {
    const loaded = await loadMeta();
    if (!loaded) throw new Error("Filter options were superseded by a newer request.");
    serializeFilters();
    await Promise.all([loadDashboard({ fitBounds: true }), loadStatus()]);
    refreshMapSize();
    window.setTimeout(refreshMapSize, 250);
    const seconds = Number(meta.ingest_interval_sec) || 300;
    refreshTimer = window.setInterval(() => {
      loadDashboard({ fitBounds: false });
      loadStatus();
    }, Math.max(30, seconds) * 1000);
    statusTimer = window.setInterval(loadStatus, Math.max(30, Math.min(seconds, 60)) * 1000);
  } catch (error) {
    showRequestErrors([`Dashboard initialization: ${prettyError(error)}`]);
    $("#map-message").textContent = "Dashboard data is unavailable. Use Refresh data to retry.";
    $("#map-message").hidden = false;
    $("#refresh").disabled = false;
    $("#refresh").addEventListener("click", () => {
      loadMeta().then(() => loadDashboard({ fitBounds: false })).then(loadStatus)
        .catch((failure) => showRequestErrors([prettyError(failure)]));
    }, { once: true });
  }
}

initialize();
