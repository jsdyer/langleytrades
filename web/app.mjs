import {
  boundsFor, phoneLink, communityOptions, compareLicences, formatAddress, formatWhen, searchLicences,
  outOfTownCounts,
} from "./model.mjs";

const queryInput = document.querySelector("#query");
const exact = document.querySelector("#exact");
const communitySelect = document.querySelector("#community");
const changeSelect = document.querySelector("#change");
const trades = document.querySelector("#trades");
const finding = document.querySelector("#finding");
const map = document.querySelector("#map");
const mapNote = document.querySelector("#map-note");
const rows = document.querySelector("#rows");
const caption = document.querySelector("#table-caption");
const more = document.querySelector("#more");
const share = document.querySelector("#share");
const params = new URLSearchParams(location.search);
const linked = params.has("q");
const PAGE = 40;
const state = { config: { query: "", trades: [] }, index: null, captures: new Map(), shown: PAGE, pending: [] };

function text(node, value) {
  node.textContent = value;
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not read ${url}`);
  return response.json();
}

function remember(key, value) {
  try { localStorage.setItem(`coolcode:langleytrades:${key}`, value); } catch { /* private mode */ }
}

function recall(key) {
  try { return localStorage.getItem(`coolcode:langleytrades:${key}`) || ""; } catch { return ""; }
}

function communityName(row) {
  return row.community?.trim() || "Community not listed";
}

function selectedCapture() {
  const listed = state.index?.captures || [];
  return state.captures.get(listed[0]?.id) || null;
}

function previousCapture() {
  const listed = state.index?.captures || [];
  return listed[1] ? state.captures.get(listed[1].id) || null : null;
}

function matchingRows(diff) {
  const current = selectedCapture();
  if (!current) return [];
  let pool = current.licences || [];
  if (changeSelect.value === "appeared") pool = diff.reliable ? diff.appeared : [];
  if (changeSelect.value === "left") pool = diff.reliable ? diff.left : [];
  let matched = searchLicences(pool, queryInput.value, exact.checked);
  const community = communitySelect.value;
  if (community) matched = matched.filter((row) => communityName(row) === community);
  return matched;
}

function phoneNode(number) {
  const value = String(number || "").trim();
  const href = phoneLink(value);
  const node = document.createElement(href ? "a" : "span");
  if (href) node.href = href;
  node.textContent = value || "No phone listed";
  return node;
}

function licencePopup(licences) {
  const panel = document.createElement("div");
  const details = document.createElement("div");
  details.setAttribute("aria-live", "polite");
  function select(row) {
    const title = document.createElement("strong");
    title.textContent = row.name;
    const address = document.createElement("div");
    address.textContent = [formatAddress(row), row.community].filter(Boolean).join(", ");
    const phone = document.createElement("div");
    phone.append(phoneNode(row.phone));
    details.replaceChildren(title, address, phone);
  }
  if (licences.length > 1) {
    const label = document.createElement("label");
    label.textContent = `${licences.length} licences here`;
    const picker = document.createElement("select");
    licences.forEach((row, index) => {
      picker.add(new Option([row.name, row.unit, row.trade].filter(Boolean).join(" · "), String(index)));
    });
    picker.addEventListener("change", () => select(licences[picker.selectedIndex]));
    label.append(picker);
    panel.append(label);
  }
  panel.append(details);
  select(licences[0]);
  return panel;
}

function placeFeatures(rows) {
  const gone = changeSelect.value === "left" ? 1 : 0;
  state.locations = new Map();
  for (const row of rows) {
    if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon)) continue;
    const key = `${row.lon},${row.lat}`;
    if (!state.locations.has(key)) state.locations.set(key, []);
    state.locations.get(key).push(row);
  }
  return {
    type: "FeatureCollection",
    features: [...state.locations].map(([key, [row]]) => ({
      type: "Feature",
      properties: { key, gone },
      geometry: { type: "Point", coordinates: [row.lon, row.lat] },
    })),
  };
}

function showPopup(streets, coordinates, content) {
  state.popup?.remove();
  // Leave room above the selected point even at the edge of a phone screen.
  streets.easeTo({ center: coordinates, offset: [0, map.clientHeight / 2 - 34], duration: 0 });
  const maxWidth = `${Math.min(280, map.clientWidth - 24)}px`;
  state.popup = new window.maplibregl.Popup({ anchor: "bottom", offset: 9, maxWidth })
    .setLngLat(coordinates)
    .setDOMContent(content)
    .addTo(streets);
}

function openSingleLocation() {
  if (state.locations?.size !== 1) return;
  const licences = state.locations.values().next().value;
  showPopup(state.map, [licences[0].lon, licences[0].lat], licencePopup(licences));
}

function paintMap() {
  state.popup?.remove();
  const placed = state.pending.filter((row) => Number.isFinite(row.lat) && Number.isFinite(row.lon));
  text(mapNote, placed.length
    ? `${placed.length.toLocaleString("en-CA")} of ${state.pending.length.toLocaleString("en-CA")} have a published location. Select a dot for the address and published phone number. If several licences share a dot, choose one from its list.`
    : "None of these licences have a published location.");
  if (!state.map || !state.mapReady) return;
  state.map.getSource("places").setData(placeFeatures(state.pending));
  state.map.resize();
  const bounds = boundsFor(placed);
  if (!bounds) return;
  state.map.fitBounds([[bounds.minLon, bounds.minLat], [bounds.maxLon, bounds.maxLat]], { padding: 36, animate: false, maxZoom: 14 });
}

function ensureMap() {
  if (state.map || state.mapFailed) return;
  if (!window.maplibregl) {
    state.mapFailed = true;
    map.textContent = "The street map did not load.";
    return;
  }
  try {
    const streets = new window.maplibregl.Map({
      container: map,
      style: state.config.mapStyle || "https://tiles.openfreemap.org/styles/positron",
      center: [-122.62, 49.1],
      zoom: 11,
      scrollZoom: false,
      cooperativeGestures: false,
      attributionControl: true,
    });
    streets.addControl(new window.maplibregl.NavigationControl({ showCompass: false }), "top-right");
    streets.on("load", () => {
      streets.addSource("places", { type: "geojson", data: placeFeatures([]) });
      streets.addLayer({
        id: "places",
        type: "circle",
        source: "places",
        paint: {
          "circle-radius": 6,
          "circle-color": ["case", ["==", ["get", "gone"], 1], "#ca6c1b", "#1f6b45"],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#faf9ed",
        },
      });
      streets.on("click", "places", (event) => {
        const feature = event.features && event.features[0];
        if (!feature) return;
        const licences = state.locations.get(feature.properties.key);
        if (licences) showPopup(streets, feature.geometry.coordinates, licencePopup(licences));
      });
      streets.on("mouseenter", "places", () => { streets.getCanvas().style.cursor = "pointer"; });
      streets.on("mouseleave", "places", () => { streets.getCanvas().style.cursor = ""; });
      state.mapReady = true;
      paintMap();
      if (state.openLinkedMap) openSingleLocation();
    });
    state.map = streets;
  } catch {
    state.mapFailed = true;
    map.textContent = "The street map did not start in this browser.";
  }
}

function drawMap(matched) {
  state.pending = matched;
  ensureMap();
  paintMap();
}

function drawTable(matched) {
  clear(rows);
  const visible = matched.slice(0, state.shown);
  for (const row of visible) {
    const tr = document.createElement("tr");
    for (const value of [row.name, row.trade || row.naics || "Licence description not published", formatAddress(row), communityName(row)]) {
      const td = document.createElement("td");
      td.textContent = value;
      tr.append(td);
    }
    const phone = document.createElement("td");
    phone.append(phoneNode(row.phone));
    tr.append(phone);
    rows.append(tr);
  }
  more.hidden = visible.length >= matched.length;
  text(more, `Show more (${(matched.length - visible.length).toLocaleString("en-CA")} left)`);
  text(caption, `${matched.length.toLocaleString("en-CA")} matching licences`);
}

function render(initial = false) {
  const current = selectedCapture();
  if (!current) {
    text(finding, "The licence file is not in this copy of the page.");
    return;
  }
  const previous = previousCapture();
  const diff = compareLicences(previous, current);
  const matched = matchingRows(diff);
  const viewing = changeSelect.value === "left" && diff.reliable ? previous : current;
  const asked = queryInput.value.trim();
  const match = asked ? ` · ${exact.checked ? "Exact trade" : "Search"} “${asked}”` : "";
  const coverage = viewing.coverage === "full" ? "File" : "Partial file";
  const when = `${coverage} saved ${formatWhen(viewing.retrieved)} PT.`;
  const count = `${matched.length.toLocaleString("en-CA")} licence ${matched.length === 1 ? "listing" : "listings"}`;
  const away = outOfTownCounts(matched);
  const note = away.total
    ? ` ${away.total.toLocaleString("en-CA")} marked OUT OF TOWN. Of those, ${away.noPhone.toLocaleString("en-CA")} ${away.noPhone === 1 ? "has" : "have"} no phone listed.`
    : "";
  let comparison = "Comparisons require two full files.";
  if (diff.reliable) {
    comparison = `Across all trades, ${diff.appeared.length.toLocaleString("en-CA")} listings appear only in the file saved ${formatWhen(current.retrieved)} PT and ${diff.left.length.toLocaleString("en-CA")} only in the file saved ${formatWhen(previous.retrieved)} PT.`;
  } else if (previous && previous.coverage !== "full") {
    comparison += ` The file saved ${formatWhen(previous.retrieved)} PT is partial.`;
  }
  text(document.querySelector("#comparison"), comparison);
  const unavailable = changeSelect.value !== "all" && !diff.reliable;
  text(finding, unavailable ? `${when} ${comparison}` : `${count}${match}. ${when}${note}`);
  for (const button of trades.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", !exact.checked && button.dataset.query === asked.toLowerCase() ? "true" : "false");
  }
  const filters = new URLSearchParams({ q: asked });
  if (exact.checked) filters.set("exact", "1");
  if (communitySelect.value) filters.set("community", communitySelect.value);
  if (changeSelect.value !== "all") filters.set("change", changeSelect.value);
  share.href = `?${filters}#map`;
  share.hidden = false;
  state.openLinkedMap = initial && linked && location.hash === "#map";
  drawMap(matched);
  drawTable(matched);
  if (unavailable) {
    text(caption, "Comparison unavailable");
    text(mapNote, "Choose everything in the current file to see published locations.");
  }
  if (state.openLinkedMap) map.scrollIntoView({ block: "center" });
  if (initial && linked) return;
  remember("query", queryInput.value);
  remember("exact", exact.checked ? "1" : "0");
  remember("community", communitySelect.value);
  remember("change", changeSelect.value);
}

function fillCommunities() {
  const current = linked ? params.get("community") : recall("community");
  clear(communitySelect);
  const all = document.createElement("option");
  all.value = "";
  all.textContent = "All communities";
  communitySelect.append(all);
  const currentFile = selectedCapture();
  for (const [name, count] of communityOptions(currentFile?.licences || [])) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = `${name} (${count.toLocaleString("en-CA")})`;
    communitySelect.append(option);
  }
  if ([...communitySelect.options].some((option) => option.value === current)) communitySelect.value = current;
}

async function main() {
  try {
    state.config = await loadJson(new URL("./config.json", import.meta.url));
    state.index = await loadJson(new URL("./data/index.json", import.meta.url));
    for (const item of state.index.captures || []) {
      state.captures.set(item.id, await loadJson(new URL(`./data/${item.file}`, import.meta.url)));
    }
  } catch {
    text(finding, "The licence file could not be read. The last good copy was not replaced.");
    return;
  }
  const presets = Array.isArray(state.config.trades) ? state.config.trades : [];
  for (const trade of presets) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.query = String(trade).toLowerCase();
    button.textContent = trade;
    button.addEventListener("click", () => {
      queryInput.value = trade;
      exact.checked = false;
      state.shown = PAGE;
      render();
    });
    trades.append(button);
  }
  fillCommunities();
  exact.checked = (linked ? params.get("exact") : recall("exact")) === "1";
  queryInput.value = linked ? params.get("q") : (recall("query") || (exact.checked ? "" : state.config.query) || "");
  const savedChange = linked ? params.get("change") : recall("change");
  if ([...changeSelect.options].some((option) => option.value === savedChange)) changeSelect.value = savedChange;
  queryInput.addEventListener("input", () => { state.shown = PAGE; render(); });
  exact.addEventListener("change", () => { state.shown = PAGE; render(); });
  communitySelect.addEventListener("change", () => { state.shown = PAGE; render(); });
  changeSelect.addEventListener("change", () => { state.shown = PAGE; render(); });
  more.addEventListener("click", () => { state.shown += PAGE; render(); });
  window.addEventListener("resize", () => { if (state.map) state.map.resize(); });
  share.addEventListener("click", () => {
    if (new URL(share.href).search === location.search) {
      state.openLinkedMap = true;
      openSingleLocation();
    }
  });
  render(true);
}

main();
