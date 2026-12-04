import { getStates } from "./states.js";
import {
  updateSliderValue,
  addFeature,
  feature,
  featuresArray,
  featuresObjects,
  generateFeatureCheckboxes,
} from "./features.js";

let gMap;
let mapZoom;
let countyHighlight;
let highlightedCounty;
let cityMarkers;
const countyInfoBox = document.getElementById("countyInfoBox");

window.updateSliderValue = updateSliderValue;

// keep track of what we have displayed
let currentDisplayedFeaturesMap = new Map();
let stateChoices; // will be created later
// Set initial display values
window.onload = function () {
  if (countyInfoBox) initializeCountyInfo(countyInfoBox);

  document.getElementById("checkbox-container").innerHTML +=
    generateFeatureCheckboxes();
  document.querySelectorAll(".form-check-input").forEach((input) => {
    input.addEventListener("change", hideShowSlider);
  });

  // buttonEventListener
  document
    .getElementById("resultsButton")
    .addEventListener("click", getResults);

  featuresArray().forEach((feature) => {
    addFeature(feature);
  });
  // add default feature sliders
  // defaultFeaturesArray().forEach((feature) => {
  // check the box and trigger the 'change' event
  // document.getElementById(`${feature.id}Checkbox`).click();
  // });

  //default featureIds
  // let featureIds = defaultFeaturesArray().map((feature) => feature.id);
  // let prefIds = defaultFeaturesArray().map((feature) => feature.id + "-weight");
  // const ids = featureIds
  // .concat(prefIds);
  // .concat(["housing-price", "housing-price-weight"]);
  // console.log(ids);
  // const ids = [
  // "walkability",
  // "density",
  // "warm-weather",
  // "rain",
  // "housing-price",
  // "housing-weight",
  // "job-prospects",
  // ];
  // ids.forEach((id) => updateSliderValue(id));
  const dropDown = document.getElementById("stateDropdown");
  let updatedDropDownHtml = "";
  getStates().forEach((s) => {
    let value = s == "--- ALL STATES ---" ? "" : s;
    updatedDropDownHtml += `<option value="${value}">${s}</option>`;
  });
  // let dropDown = document.getElementById("stateDropdown");
  dropDown.innerHTML = updatedDropDownHtml;
  dropDown.selectedIndex = 0;

  stateChoices = new Choices(dropDown, {
    removeItemButton: true,
    searchEnabled: true,
    searchResultLimit: 50, // all 50 states → nothing trimmed
    shouldSort: false,
    placeholder: true,
    placeholderValue: "Search or scroll…",
  });

  dropDown.addEventListener("change", () => updateStateHighlights("select"));
};

/*  D3.JS MAP CODE */
var margin = 20;
var width = 1200;
var height = 800;
var path = d3.geoPath();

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
  /* ------------------------------------------------------------- *
   * Zoom + pan                                                    *
   * ------------------------------------------------------------- */
  mapZoom = d3
    .zoom()
    .scaleExtent([1, 8]) // 1× … 8×
    .translateExtent([
      [0, 0],
      [width, height],
    ]) // stay inside canvas
    .on("zoom", zoomed);

  svg
    .call(mapZoom) // wheel / pinch / dbl‑click
    .on("dblclick.zoom", null); // disable dbl‑click to zoom
  new ResizeObserver(() => {
    updateCountyHighlightWidth();
    updateCityMarkers();
  }).observe(svg.node());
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

    // adjust all stroke widths so they stay 1–2px on screen
    gMap.selectAll(".county, .states path").attr("stroke-width", function () {
      const base = +this.dataset.baseStrokeWidth || 1;
      return base / t.k;
    });
    updateCountyHighlightWidth();
    updateCityMarkers();
  }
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
  const [minScale, maxScale] = mapZoom.scaleExtent();
  const fitScale = 0.6 / Math.max(bounds.width / width, bounds.height / height);
  const scale = Math.max(minScale, Math.min(maxScale, fitScale));
  const transform = d3.zoomIdentity
    .translate(width / 2, height / 2)
    .scale(scale)
    .translate(-bounds.x - bounds.width / 2, -bounds.y - bounds.height / 2);
  const viewport = mapZoom.extent().call(svg.node());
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
    .on("mouseenter", (d) => hoverCounty(d.id))
    .on("mouseleave", clearCountyHover)
    .on("click", (d) => showCountyStats(d.id));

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

const test_data = {
  num_adults: 2,
  num_children: 0,
  "Average Temperature F": 70,
  "Life Expectancy": 80,
  Unemployment_Rate: 4.0,
};

function getUserInput() {
  // const input = { ...test_data };
  let input = {};

  // This handles features
  document
    .querySelectorAll("div.slider-group:not(.d-none) input.featureSlider")
    .forEach((elm) => {
      let value = parseInt(elm.value);
      let dataFrameKey = elm.getAttribute("dataFrameKey");
      input[dataFrameKey] = value;
    });

  // This handles features weights, and normalizing all values down to floats, making sure it adds to one
  let weights = {};
  let total = 0;
  document
    .querySelectorAll("div.slider-group:not(.d-none) input.featureWeightSlider")
    .forEach((elm) => {
      let value = parseInt(elm.value);
      if (value === 0) return;
      let dataFrameKey = elm.getAttribute("dataFrameKey");
      weights[dataFrameKey] = value;
      total += value;
    });

  // divide by total so all the values are floats that add up to 1
  Object.entries(weights).forEach(([key, value]) => {
    input[key] = value / total;
  });
  const states = stateChoices.getValue(true); // ["FLORIDA", "TEXAS"]
  // if (states.length) {
  //   input.states = states; // multi-state or single state as a list
  // } else {
  //   const allOpt = document.getElementById("stateDropdown").selectedOptions[0];
  //   const singleState = allOpt ? allOpt.value : ""; // empty string means ALL
  //   input.states = singleState ? [singleState] : []; // Treat single state as a list
  // }

  input.states = stateChoices.getValue(true);
  // input.median_sale_price = +document.getElementById("housing-price").value;
  return input;
}

let currentTop10Data = [];
let activeCountyId = null;

function getResults() {
  console.log("current features");
  console.log(currentDisplayedFeaturesMap);
  let userInput = getUserInput();
  console.log("getting results for user input", userInput);

  const apiPromise = fetch("/api/ranking", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(userInput),
  }).then((body) => body.json());

  Promise.all([countyStatesPromise, apiPromise]).then(([, { results: ranks }]) => {
    ranks.forEach((r) => {
      r.fipscode = String(r.fipscode);
    });

    currentTop10Data = ranks; // all the stats
    updateMap();
    updateList(ranks);
    clearCountySelection();

    updateStateHighlights("result");
  });
}

function updateMap() {
  resetMapCounties();
  highlightMapCounties(currentTop10Data);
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
      if (ranks !== currentTop10Data) return;
      countySvg.setAttribute("stroke", strokeCol);
      countySvg.setAttribute("stroke-width", "2");
      countySvg.setAttribute("fill", fillCol + "");
      countySvg.classList.remove("county-blank");
      countySvg.classList.add("county-top10");
      countySvg.dataset.baseStrokeWidth = 2;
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
    delete countySvg.dataset.baseStrokeWidth;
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
  const matrix = highlightedCounty.getScreenCTM();
  const scale = Math.hypot(matrix.a, matrix.b);
  const countyStroke = parseFloat(getComputedStyle(highlightedCounty).strokeWidth);
  countyHighlight.attr("stroke-width", countyStroke * scale + 1);
}

function hoverCounty(countyId) {
  if (activeCountyId || !currentTop10Data.length) return;
  highlightListItem(countyId);
  highlightCountyBorder(countyId);
}

function clearCountyHover() {
  if (activeCountyId) return;
  highlightedCounty = null;
  countyHighlight.attr("display", "none");
  highlightListItem(null);
}

function clearCountySelection() {
  activeCountyId = null;
  clearCountyHover();
  if (!countyInfoBox) return;

  document.getElementById("countyInfoTitle").textContent = "County details";
  document.getElementById("countyInfoRank").textContent = "";
  document.getElementById("closeCountyInfo").hidden = true;
  const stats = document.getElementById("countyInfoStats");
  stats.hidden = true;
  stats.replaceChildren();

  const message = document.getElementById("countyInfoMessage");
  message.textContent = currentTop10Data.length
    ? "Select a county on the map or in the Top 10 list to see its ranking and feature data."
    : "Get results to see the top 10 counties.";
  message.hidden = false;
}

function initializeCountyInfo(box) {
  box.setAttribute("role", "region");
  box.setAttribute("aria-labelledby", "countyInfoTitle");
  box.innerHTML = `
    <header class="county-info-header">
      <h2 id="countyInfoTitle">County details</h2>
      <span id="countyInfoRank" class="county-info-rank"></span>
      <button id="closeCountyInfo" type="button" class="btn-close" aria-label="Clear county selection" hidden></button>
    </header>
    <p id="countyInfoMessage" class="county-info-message" role="status">Get results to see the top 10 counties.</p>
    <div id="countyInfoStats" class="county-info-stats" tabindex="0" role="group" aria-label="County statistics" hidden></div>`;
  box.querySelector("button").addEventListener("click", clearCountySelection);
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

  const ignore = ["fipscode", "COUNTY", "STATE", "rank"];

  // Group data by categories for better organization
  const categories = {
    Housing: [],
    Weather: [],
    Expenses: [],
    Amenities: [],
    "Natural Disasters": [],
    Other: [],
  };

  // Sort data into categories
  Object.entries(data).forEach(([k, v]) => {
    if (!ignore.includes(k)) {
      const label = k.replace(/_/g, " ");
      let category = "Other";

      // Simple categorization based on key names
      if (
        k.includes("Housing") ||
        k.includes("home") ||
        k.includes("sale") ||
        k.includes("list")
      ) {
        category = "Housing";
      } else if (
        k.includes("Temperature") ||
        k.includes("Precipitation") ||
        k.includes("Weather")
      ) {
        category = "Weather";
      } else if (
        k.includes("Monthly") ||
        k.includes("cost") ||
        k.includes("price")
      ) {
        category = "Expenses";
      } else if (
        k.includes("Access") ||
        k.includes("Food") ||
        k.includes("Physicians")
      ) {
        category = "Amenities";
      } else if (
        k.includes("risk") ||
        k.includes("Risk") ||
        k.includes("RISK") ||
        k.includes("RESL")
      ) {
        category = "Natural Disasters";
      }

      categories[category].push({
        label,
        value: v,
      });
    }
  });

  const { county, state } = getCountyNames(data);
  document.getElementById("countyInfoTitle").textContent = `${county}, ${state}`;
  document.getElementById("countyInfoRank").textContent = data.rank ? `Rank #${data.rank}` : "";

  const stats = d3.select("#countyInfoStats");
  stats.selectAll("section").remove();
  const sections = stats
    .selectAll("section")
    .data(Object.entries(categories).filter(([, items]) => items.length))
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
  rows.append("dd").attr("class", "ci-value").text(({ value }) => String(value));

  document.getElementById("countyInfoMessage").hidden = true;
  document.getElementById("closeCountyInfo").hidden = false;
  stats.node().hidden = false;
  stats.node().scrollTop = 0;
  highlightListItem(countyId);
  highlightCountyBorder(countyId);
}

function hideShowSlider(event) {
  // convert to feature id
  // let featureId = event.target.id.replace("Checkbox", "");
  let featureId = event.target.getAttribute("featureId");
  if (this.checked) {
    currentDisplayedFeaturesMap.set(featureId, featuresObjects()[featureId]);
    document
      .querySelector(`.slider-group:has(#${featureId})`)
      .classList.remove("d-none");
  } else {
    currentDisplayedFeaturesMap.delete(featureId);
    document
      .querySelector(`.slider-group:has(#${featureId})`)
      .classList.add("d-none");
  }
}

function updateStateHighlights(phase = "select") {
  /* phase: "select" → blue, "result" → green                         */
  const selected = new Set(
    stateChoices.getValue(true).map((s) => s.toUpperCase())
  );

  /* clear previous highlights */
  d3.selectAll(".state-selected, .state-result")
    .classed("state-selected", false)
    .classed("state-result", false);

  /* “all states” (empty list) → nothing to highlight */
  if (!selected.size) return;

  d3.selectAll("path[data-name]")
    .filter(function () {
      return selected.has(this.dataset.name);
    })
    .classed("state-selected", phase === "select")
    .classed("state-result", phase === "result");
}
