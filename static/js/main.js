import { getStates } from "./states.js";
import { initializePreferences } from "./features.js";
import { formatCountyStats } from "./county-stats.js";
import { initializeCountyExplorer } from "./county-explorer.js";

let gMap;
let mapZoom;
let countyHighlight;
let highlightedCounty;
let cityMarkers;
let exploreMode = false;
let countyExplorer;
let rankedStates;
const countyInfoBox = document.getElementById("countyInfoBox");

const selectedStates = new Set();

window.onload = function () {
  if (countyInfoBox) initializeCountyInfo(countyInfoBox);

  const form = document.getElementById("preferencesForm");
  if (!form) return;
  initializePreferences(
    document.getElementById("featurePicker"),
    document.getElementById("featuresContainer")
  );
  initializeStatePicker();
  form.addEventListener("submit", getResults);
  initializeMapModes(form);
};

function initializeMapModes(form) {
  const explorerPanel = document.getElementById("countyExplorer");
  if (!explorerPanel) return;
  const modes = document.querySelectorAll("[data-county-mode]");
  const rankedList = document.getElementById("top10");
  const footer = document.querySelector(".sidebar-footer");
  countyExplorer = initializeCountyExplorer({
    countyName: (id) => {
      const { county, state } = getCountyNames({ fipscode: id });
      return state ? `${county}, ${state}` : county;
    },
    highlight: (id) => id ? highlightCountyBorder(id) : clearCountyHover(),
    renderDetails: renderCountyDetails,
    showMessage: showCountyMessage,
  });

  modes.forEach((button) => button.addEventListener("click", () => {
    const explore = button.dataset.countyMode === "explore";
    if (exploreMode === explore) return;
    exploreMode = explore;
    modes.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    form.hidden = explore;
    footer.hidden = explore;
    explorerPanel.hidden = !explore;
    rankedList.hidden = explore || !currentTop10Data.length;
    clearCountySelection();
    updateMap();
    countyExplorer.setEnabled(explore);
    updateStateHighlights(rankedStates ? "result" : "select", rankedStates ?? selectedStates);
  }));
}

function initializeStatePicker() {
  const options = document.getElementById("stateOptions");
  const chips = document.getElementById("selectedStates");
  const search = document.getElementById("stateSearch");
  const names = new Map(getStates().slice(1).map((state) =>
    [state, state.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase()).replace(" Of ", " of ")]
  ));
  options.innerHTML = Array.from(names, ([state, name]) =>
    `<label><input type="checkbox" value="${state}"> ${name}</label>`
  ).join("");

  function renderStates() {
    rankedStates = null;
    chips.innerHTML = selectedStates.size
      ? Array.from(selectedStates, (state) =>
          `<button class="state-chip" type="button" data-remove-state="${state}" aria-label="Remove ${names.get(state)}">${names.get(state)} <span aria-hidden="true">×</span></button>`
        ).join("")
      : '<span class="all-states">All states</span>';
    updateStateHighlights("select");
  }

  options.addEventListener("change", ({ target }) => {
    if (target.checked) selectedStates.add(target.value);
    else selectedStates.delete(target.value);
    renderStates();
  });

  chips.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-state]");
    if (!button) return;
    const state = button.dataset.removeState;
    selectedStates.delete(state);
    options.querySelector(`input[value="${state}"]`).checked = false;
    renderStates();
    chips.querySelector("button")?.focus();
    if (!selectedStates.size) chips.nextElementSibling.querySelector("summary").focus();
  });

  search.addEventListener("input", () => {
    const term = search.value.trim().toLowerCase();
    Array.from(options.children).forEach((label) => {
      label.hidden = !label.textContent.toLowerCase().includes(term);
    });
    document.getElementById("noMatchingStates").hidden = Boolean(options.querySelector("label:not([hidden])"));
  });
  renderStates();
}

/*  D3.JS MAP CODE */
var margin = 20;
var width = 1200;
var height = 800;
var path = d3.geoPath();
const closeZoomThreshold = 8;
const maximumMapZoom = 4096;

/* ───────── Gradient for ranks 1‥10 ───────── */
const rankColor = d3
  .scaleLinear()
  .domain([1, 5, 10]) // 1 → green, 5 → yellow, 10 → red
  .range(["#2ecc71", "#f1c40f", "#e74c3c"])
  .clamp(true);
/* ─────────────────────────────────────────── */

var svg = d3
  .select("#choropleth")
  .attr("viewBox", [0, 0, width, height]);

var countyStatesPromise = d3.json("/static/data/counties-albers-10m.json");
// var ranksPromise = d3.csv("/static/data/gold/final_data_rank.csv");

Promise.all([countyStatesPromise]).then(ready);

function ready(values) {
  var countryStates = values[0];
  createMap(countryStates);
  updateStateHighlights();
  const [left, top, right, bottom] = countryStates.bbox;
  /* ------------------------------------------------------------- *
   * Zoom + pan                                                    *
   * ------------------------------------------------------------- */
  mapZoom = d3
    .zoom()
    .extent(mapViewport)
    .scaleExtent([1, maximumMapZoom])
    .translateExtent([
      [Math.min(0, left), Math.min(0, top)],
      [Math.max(width, right), Math.max(height, bottom)],
    ]) // stay inside canvas
    .on("zoom", zoomed);

  svg
    .call(mapZoom) // wheel / pinch / dbl‑click
    .on("dblclick.zoom", null); // disable dbl‑click to zoom
  new ResizeObserver(updateCityMarkers).observe(svg.node());
  loadCities();
  d3.select("#zoomIn").on("click", () =>
    svg.transition().call(mapZoom.scaleBy, 1.4)
  );
  d3.select("#zoomOut").on("click", () =>
    svg.transition().call(mapZoom.scaleBy, 1 / 1.4)
  );
  d3.select("#zoomReset").on("click", () =>
    svg.transition().call(mapZoom.transform, d3.zoomIdentity)
  );

  function zoomed() {
    // get the new transform
    const t = d3.event.transform;
    // apply it to our map‑layer
    gMap.attr("transform", t);

    gMap.classed("close-zoom", t.k >= closeZoomThreshold);
    updateCountyHighlightWidth();
    updateCityMarkers();
  }
}

function mapViewport() {
  const node = svg.node();
  const rect = node.getBoundingClientRect();
  const matrix = node.getScreenCTM();
  return [
    [(rect.left - matrix.e) / matrix.a, (rect.top - matrix.f) / matrix.d],
    [(rect.right - matrix.e) / matrix.a, (rect.bottom - matrix.f) / matrix.d],
  ];
}

function loadCities() {
  // Match the projection already applied to the U.S. Atlas county boundaries.
  const project = d3.geoAlbersUsa().scale(1300).translate([487.5, 305]);
  // Natural Earth 1:10m Populated Places, version 5.1.2, filtered to ADM0_A3 = USA.
  d3.csv("/static/data/us-cities.csv", (row) => {
    const coordinates = project([+row.longitude, +row.latitude]);
    if (!coordinates) return null;
    const [x, y] = coordinates;
    return { name: row.name.replace(/\s+/g, " "), rank: +row.scale_rank, x, y };
  }).then((cities) => {
    cityMarkers = gMap.append("g")
      .attr("class", "map-cities")
      .attr("aria-hidden", "true")
      .attr("pointer-events", "none")
      .selectAll("g")
      .data(cities)
      .enter().append("g");

    cityMarkers.append("circle").attr("r", 2);
    cityMarkers.append("text").attr("x", 5).text((d) => d.name)
      .each(function (d) {
        d.labelWidth = this.getComputedTextLength();
      });
    updateCityMarkers();
  }).catch((error) => console.warn("Could not load city markers", error));
}

const cityRanksByZoom = [[7, 8], [6, 7], [5, 6], [4, 4], [2, 3]];

function updateCityMarkers() {
  if (!cityMarkers) return;
  const zoom = d3.zoomTransform(svg.node());
  const matrix = gMap.node().getScreenCTM();
  const scale = Math.hypot(matrix.a, matrix.b);
  if (!scale) return;
  const maxRank = cityRanksByZoom.find(([minZoom]) => zoom.k >= minZoom)?.[1] ?? 2;
  const [minX, minY] = zoom.invert([0, 0]);
  const [maxX, maxY] = zoom.invert([width, height]);
  const visible = cityMarkers.attr("display", ({ rank, x, y }) => {
    const inView = x >= minX && x <= maxX && y >= minY && y <= maxY;
    return inView && rank <= maxRank ? null : "none";
  }).filter(function () {
    return !this.hasAttribute("display");
  })
    .attr("transform", (d) => `translate(${d.x},${d.y}) scale(${1 / scale})`);

  // The CSV puts prominent places first so their labels win when space is tight.
  const labels = [];
  visible.select("text").attr("display", (d) => {
    const left = d.x * scale + 3;
    const right = left + d.labelWidth + 4;
    const top = d.y * scale - 7;
    const bottom = top + 14;
    const overlaps = labels.some((label) => left < label.right && right > label.left
      && top < label.bottom && bottom > label.top);
    if (overlaps) return "none";
    labels.push({ left, right, top, bottom });
    return null;
  });
}

function zoomToCounty(countyId) {
  const county = document.getElementById(`county-${countyId}`);
  if (!county) return;

  const bounds = county.getBBox();
  if (!bounds.width && !bounds.height) return;
  const viewport = mapViewport();
  const [[left, top], [right, bottom]] = viewport;
  const [minScale, maxScale] = mapZoom.scaleExtent();
  const fitScale = 0.5 * Math.min((right - left) / bounds.width, (bottom - top) / bounds.height);
  const scale = Math.max(minScale, Math.min(maxScale, fitScale));
  const transform = d3.zoomIdentity
    .translate((left + right) / 2, (top + bottom) / 2)
    .scale(scale)
    .translate(-bounds.x - bounds.width / 2, -bounds.y - bounds.height / 2);
  const target = mapZoom.constrain()(transform, viewport, mapZoom.translateExtent());

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    svg.call(mapZoom.transform, target);
  } else {
    svg.transition().duration(1000).call(mapZoom.transform, target);
  }
}

function createMap(countryStates) {
  let countyFeatures = topojson.feature(
    countryStates,
    countryStates.objects.counties
  ).features;
  let stateFeatures = topojson.feature(
    countryStates,
    countryStates.objects.states
  ).features;

  /* single container that we’ll transform on zoom */
  gMap = svg.append("g").attr("class", "map-layer");

  /* --- counties --- */
  gMap
    .append("g")
    .attr("class", "counties")
    .selectAll("path")
    .data(countyFeatures)
    .enter()
    .append("path")
    .attr("id", (d) => "county-" + d.id)
    .attr("data-county-name", (d) => d.properties.name)
    .attr("class", "county county-blank")
    .attr("d", path)
    .attr("fill", "white")
    .attr("stroke", "#ddd")
    .on("mouseenter", (d) => exploreMode ? countyExplorer.hover(d.id, d3.event) : hoverCounty(d.id))
    .on("mousemove", () => { if (exploreMode) countyExplorer.move(d3.event); })
    .on("mouseleave", () => exploreMode ? countyExplorer.leave() : clearCountyHover())
    .on("click", (d) => exploreMode ? countyExplorer.select(d.id) : showCountyStats(d.id));

  // Keep the highlight out of the pointer hit area.
  countyHighlight = gMap
    .append("path")
    .attr("class", "county-hover")
    .attr("vector-effect", "non-scaling-stroke")
    .attr("pointer-events", "none")
    .attr("display", "none");

  /* --- states --- */
  gMap
    .append("g")
    .attr("class", "states")
    .selectAll("path")
    .data(stateFeatures)
    .enter()
    .append("path")
    .attr("id", (d) => "state-" + d.id)
    .attr("data-name", (d) => d.properties.name.toUpperCase())
    .attr("data-state-name", (d) => d.properties.name)
    .attr("d", path)
    .attr("fill", "none")
    .attr("stroke", "black");
}

function getUserInput(form) {
  const input = { states: Array.from(selectedStates) };
  const weights = [];
  for (const [key, rawValue] of new FormData(form)) {
    const value = Number(rawValue);
    if (!key.endsWith("_weight")) input[key] = value / Number(form.elements.namedItem(key).dataset.valueScale);
    else if (value > 0) weights.push([key, value]);
  }

  const totalWeight = d3.sum(weights, ([, weight]) => weight);
  weights.forEach(([key, weight]) => {
    input[key] = weight / totalWeight;
  });
  return input;
}

let currentTop10Data = [];
let activeCountyId = null;

async function getResults(event) {
  event.preventDefault();
  const userInput = getUserInput(event.currentTarget);
  const button = document.getElementById("resultsButton");
  const status = document.getElementById("rankingStatus");
  button.disabled = true;
  status.textContent = "Ranking counties…";
  status.hidden = false;
  try {
    const apiPromise = fetch("/api/ranking", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(userInput),
    });
    const [, response] = await Promise.all([countyStatesPromise, apiPromise]);
    const { results: ranks, error } = await response.json();
    if (!response.ok) {
      status.textContent = error ?? "Could not get results. Try again.";
      return;
    }
    ranks.forEach((r) => {
      r.fipscode = String(r.fipscode);
    });

    currentTop10Data = ranks;
    rankedStates = userInput.states;
    updateMap();
    updateList(ranks);
    if (!exploreMode) {
      clearCountySelection();
      updateStateHighlights("result", rankedStates);
      const results = document.getElementById("top10");
      results.hidden = false;
      results.scrollIntoView({ block: "start" });
    }
    status.hidden = true;
  } catch (error) {
    console.error("Could not rank counties", error);
    status.textContent = "Could not get results. Try again.";
  } finally {
    button.disabled = false;
  }
}

function updateMap() {
  resetMapCounties();
  if (!exploreMode) highlightMapCounties(currentTop10Data);
}

function highlightMapCounties(ranks) {
  ranks.forEach((r, i) => {
    const countySvg = document.querySelector(`#county-${r.fipscode}`);
    if (!countySvg) return;

    const delay = i * 50;
    const strokeCol = rankColor(r.rank); // green → yellow → red

    /* build a semi‑transparent fill */
    const fillCol = d3.color(strokeCol);
    if (fillCol) fillCol.opacity = 0.25; // 25 % alpha

    /* delayed entrance */
    setTimeout(() => {
      if (exploreMode || ranks !== currentTop10Data) return;
      countySvg.setAttribute("stroke", strokeCol);
      countySvg.setAttribute("stroke-width", "2");
      countySvg.setAttribute("fill", fillCol + "");
      countySvg.classList.remove("county-blank");
      countySvg.classList.add("county-top10");
      if (highlightedCounty === countySvg) updateCountyHighlightWidth();
    }, delay);
  });
}

function resetMapCounties() {
  document.querySelectorAll(".county-top10").forEach((countySvg) => {
    countySvg.setAttribute("class", "county county-blank");
    countySvg.setAttribute("fill", "white");
    countySvg.setAttribute("stroke", "#ddd");
    countySvg.setAttribute("stroke-width", "1");
    if (highlightedCounty === countySvg) updateCountyHighlightWidth();
  });
}

function getCountyNames({ fipscode, COUNTY, STATE }) {
  return {
    county: document.getElementById(`county-${fipscode}`)?.dataset.countyName ?? COUNTY,
    state: document.getElementById(`state-${fipscode.slice(0, 2)}`)?.dataset.stateName ?? STATE,
  };
}

function updateList(ranks) {
  ranks.sort((a, b) => a.rank - b.rank);
  const list = d3.select("#top10List");
  list.selectAll("li").remove();
  const buttons = list.selectAll("li").data(ranks).enter().append("li")
    .attr("class", "top10Item")
    .attr("data-county-id", (d) => d.fipscode)
    .on("mouseenter", (d) => hoverCounty(d.fipscode))
    .on("mouseleave", clearCountyHover)
    .append("button")
    .attr("type", "button")
    .on("click", (d) => {
      showCountyStats(d.fipscode);
      if (activeCountyId === d.fipscode) zoomToCounty(d.fipscode);
    });

  buttons.append("span").attr("class", "result-rank").text((d) => d.rank);
  const names = buttons.append("span").datum(getCountyNames);
  names.append("strong").text((d) => d.county);
  names.append("span").attr("class", "result-state").text((d) => d.state);
}

function highlightListItem(countyId) {
  document.querySelectorAll(".top10Item").forEach((item) => {
    if (item.dataset.countyId === countyId) {
      item.classList.add("highlighted");

      // Scroll the item into view if it's not already visible
      const container = document.getElementById("top10List");
      if (container.scrollHeight > container.clientHeight) {
        item.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    } else {
      item.classList.remove("highlighted");
    }
  });
}

function highlightCountyBorder(countyId) {
  highlightedCounty = document.getElementById(`county-${countyId}`);
  countyHighlight
    .attr("d", highlightedCounty?.getAttribute("d") ?? null)
    .attr("display", highlightedCounty ? null : "none");
  updateCountyHighlightWidth();
}

function updateCountyHighlightWidth() {
  if (!highlightedCounty) return;
  const countyStroke = parseFloat(getComputedStyle(highlightedCounty).strokeWidth);
  countyHighlight.attr("stroke-width", countyStroke + 1);
}

function hoverCounty(countyId) {
  if (activeCountyId || !currentTop10Data.length) return;
  highlightListItem(countyId);
  highlightCountyBorder(countyId);
}

function clearCountyHover() {
  if (activeCountyId) return;
  highlightedCounty = null;
  countyHighlight?.attr("display", "none");
  highlightListItem(null);
}

function clearCountySelection() {
  activeCountyId = null;
  clearCountyHover();
  showCountyMessage(currentTop10Data.length
    ? "Select a county on the map or in the Top 10 list to see its ranking and feature data."
    : "Get results to see the top 10 counties.");
}

function showCountyMessage(text, title = "County details", showClose = false) {
  if (!countyInfoBox) return;
  document.getElementById("countyInfoTitle").textContent = title;
  document.getElementById("countyInfoRank").textContent = "";
  document.getElementById("closeCountyInfo").hidden = !showClose;
  const stats = document.getElementById("countyInfoStats");
  stats.classList.remove("is-comparison");
  stats.hidden = true;
  stats.replaceChildren();

  const message = document.getElementById("countyInfoMessage");
  message.textContent = text;
  message.hidden = !text;
}

function initializeCountyInfo(box) {
  box.setAttribute("role", "region");
  box.setAttribute("aria-labelledby", "countyInfoTitle");
  box.innerHTML = `
    <header class="county-info-header">
      <h2 id="countyInfoTitle">County details</h2>
      <span id="countyInfoRank" class="county-info-rank"></span>
      <button id="toggleCountyComparison" type="button" class="btn btn-outline-primary btn-sm" hidden>Add to comparison</button>
      <button id="closeCountyInfo" type="button" class="btn-close" aria-label="Clear county selection" hidden></button>
    </header>
    <p id="countyInfoMessage" class="county-info-message" role="status">Get results to see the top 10 counties.</p>
    <div id="countyInfoStats" class="county-info-stats" tabindex="0" role="group" aria-label="County statistics" hidden></div>`;
  box.querySelector("#closeCountyInfo").addEventListener("click", () => {
    if (exploreMode) countyExplorer.clear();
    else clearCountySelection();
  });
  box.style.removeProperty("display");
}

function showCountyStats(countyId) {
  if (!countyInfoBox) return;

  if (activeCountyId === countyId) {
    clearCountySelection();
    return;
  }

  const data = currentTop10Data.find((d) => d.fipscode === countyId);
  if (!data) return;
  activeCountyId = countyId;
  renderCountyDetails(data);
  highlightListItem(countyId);
  highlightCountyBorder(countyId);
}

function renderCountyDetails(data) {
  const { county, state } = getCountyNames(data);
  document.getElementById("countyInfoTitle").textContent = `${county}, ${state}`;
  document.getElementById("countyInfoRank").textContent = data.rank ? `Rank #${data.rank}` : "";

  const stats = d3.select("#countyInfoStats");
  stats.classed("is-comparison", false).node().replaceChildren();
  const sections = stats
    .selectAll("section")
    .data(formatCountyStats(data))
    .enter()
    .append("section");
  sections.append("h3").text(([category]) => category);

  const rows = sections
    .append("dl")
    .selectAll("div")
    .data(([, items]) => items)
    .enter()
    .append("div")
    .attr("class", "ci-row");
  rows.append("dt").attr("class", "ci-label").text(({ label }) => label);
  rows.append("dd").attr("class", "ci-value").text(({ value }) => value);

  document.getElementById("countyInfoMessage").hidden = true;
  document.getElementById("closeCountyInfo").hidden = false;
  stats.node().hidden = false;
  stats.node().scrollTop = 0;
}

function updateStateHighlights(phase = "select", states = selectedStates) {
  const selected = new Set(states);

  /* clear previous highlights */
  d3.selectAll(".state-selected, .state-result")
    .classed("state-selected", false)
    .classed("state-result", false);

  /* “all states” (empty list) → nothing to highlight */
  if (exploreMode || !selected.size) return;

  d3.selectAll("path[data-name]")
    .filter(function () {
      return selected.has(this.dataset.name);
    })
    .classed("state-selected", phase === "select")
    .classed("state-result", phase === "result");
}
