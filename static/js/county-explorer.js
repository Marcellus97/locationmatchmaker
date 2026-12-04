import { formatCountyStats } from "./county-stats.js";

const comparisonLimit = 3;
const hoverDelay = 160;

export function initializeCountyExplorer({ countyName, highlight, renderDetails, showMessage }) {
  const tooltip = document.getElementById("countyHoverName");
  const compareButton = document.getElementById("toggleCountyComparison");
  const showComparison = document.getElementById("showComparison");
  const compareList = document.getElementById("comparisonCounties");
  const status = document.getElementById("comparisonStatus");
  const stats = document.getElementById("countyInfoStats");
  const close = document.getElementById("closeCountyInfo");

  const cache = new Map();
  const comparison = new Map();
  let enabled = false;
  let hovered = null;
  let hoverTimer;
  let pinned = null;
  let preview = null;
  let comparing = false;

  function fetchDetails(id) {
    if (!cache.has(id)) {
      const request = fetch(`/api/counties/${id}`).then(async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`County lookup failed (${response.status})`);
        return (await response.json()).county;
      }).catch((error) => {
        cache.delete(id);
        throw error;
      });
      cache.set(id, request);
    }
    return cache.get(id);
  }

  function updateOutline() {
    highlight(hovered ?? pinned);
  }

  function move(event) {
    if (tooltip.hidden) return;
    tooltip.style.left = `${Math.max(4, Math.min(event.clientX + 12, innerWidth - tooltip.offsetWidth - 4))}px`;
    tooltip.style.top = `${Math.max(4, Math.min(event.clientY + 12, innerHeight - tooltip.offsetHeight - 4))}px`;
  }

  function showCounty(data) {
    preview = data;
    renderDetails(data);
    updateComparison();
  }

  async function displayCounty(id, isPinned) {
    const isCurrent = () => enabled && !comparing && (isPinned ? pinned === id : !pinned && hovered === id);
    try {
      const data = await fetchDetails(id);
      if (!isCurrent()) return;
      if (data) {
        showCounty(data);
      } else {
        preview = null;
        showMessage("No data available for this county.", countyName(id), isPinned);
        updateComparison();
      }
    } catch (error) {
      if (!isCurrent()) return;
      preview = null;
      showMessage("Could not load county details. Try again.", countyName(id), isPinned);
      updateComparison();
    }
  }

  function hover(id, event) {
    hovered = id;
    tooltip.textContent = countyName(id);
    tooltip.hidden = false;
    move(event);
    updateOutline();
    clearTimeout(hoverTimer);

    if (!pinned && !comparing) hoverTimer = setTimeout(() => displayCounty(id, false), hoverDelay);
  }

  function leave() {
    clearTimeout(hoverTimer);
    hovered = null;
    tooltip.hidden = true;
    updateOutline();
  }

  function select(id) {
    if (pinned === id && !comparing) {
      clear();
      return;
    }
    clearTimeout(hoverTimer);
    comparing = false;
    pinned = id;
    updateOutline();
    if (preview?.fipscode === id) {
      showCounty(preview);
      return;
    }
    preview = null;
    showMessage("Loading county details…", countyName(id), true);
    updateComparison();
    displayCounty(id, true);
  }

  function clear() {
    pinned = null;
    preview = null;
    comparing = false;
    leave();
    showMessage("Hover or click a county to view its data.");
    updateComparison();
  }

  function setEnabled(value) {
    enabled = value;
    if (enabled) {
      clear();
    } else {
      pinned = null;
      preview = null;
      comparing = false;
      leave();
      updateComparison();
    }
  }

  function updateComparison() {
    for (const id of comparison.keys()) {
      document.getElementById(`county-${id}`)?.classList.toggle("county-compared", enabled);
    }
    const alreadySelected = preview && comparison.has(preview.fipscode);
    compareButton.hidden = !enabled || comparing || !preview;
    compareButton.textContent = alreadySelected ? "Remove from comparison" : "Add to comparison";
    compareButton.disabled = !alreadySelected && comparison.size >= comparisonLimit;
    showComparison.disabled = comparison.size < 2;
    close.hidden = !enabled || (!pinned && !preview && !comparing);
  }

  function renderComparisonList() {
    compareList.replaceChildren(...Array.from(comparison, ([id]) => {
      const item = document.createElement("li");
      item.textContent = countyName(id);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn-close";
      remove.setAttribute("aria-label", `Remove ${countyName(id)} from comparison`);
      remove.addEventListener("click", () => {
        removeCounty(id);
        (compareList.querySelector("button") ?? showComparison.closest("section").querySelector("h2")).focus();
      });
      item.append(remove);
      return item;
    }));
    status.textContent = comparison.size === 0
      ? "Add up to three counties from their details."
      : `${comparison.size} of ${comparisonLimit} counties selected.`;
  }

  function removeCounty(id) {
    comparison.delete(id);
    document.getElementById(`county-${id}`)?.classList.remove("county-compared");
    renderComparisonList();
    if (comparing && comparison.size >= 2) {
      renderComparison();
    } else if (comparing) {
      clear();
    } else {
      updateComparison();
    }
  }

  compareButton.addEventListener("click", () => {
    if (!preview) return;
    if (comparison.has(preview.fipscode)) {
      removeCounty(preview.fipscode);
    } else if (comparison.size < comparisonLimit) {
      comparison.set(preview.fipscode, preview);
      renderComparisonList();
      updateComparison();
    }
  });

  showComparison.addEventListener("click", renderComparison);

  function renderComparison() {
    if (comparison.size < 2) return;
    comparing = true;
    clearTimeout(hoverTimer);
    showMessage("", "County comparison", true);
    const table = document.createElement("table");
    table.className = "county-comparison";
    const heading = table.createTHead().insertRow();
    appendHeading(heading, "Measure", "col");
    for (const id of comparison.keys()) appendHeading(heading, countyName(id), "col");

    const categories = new Map();
    const counties = Array.from(comparison.values());
    counties.forEach((data, index) => {
      for (const [category, rows] of formatCountyStats(data)) {
        if (!categories.has(category)) categories.set(category, new Map());
        const measures = categories.get(category);
        for (const { label, value } of rows) {
          if (!measures.has(label)) measures.set(label, Array(counties.length).fill("—"));
          measures.get(label)[index] = value;
        }
      }
    });

    for (const [category, measures] of categories) {
      const group = table.createTBody();
      const label = appendHeading(group.insertRow(), category, "rowgroup");
      label.colSpan = counties.length + 1;
      label.className = "comparison-category";
      for (const [measure, values] of measures) {
        const row = group.insertRow();
        appendHeading(row, measure, "row");
        values.forEach((value) => { row.insertCell().textContent = value; });
      }
    }
    stats.replaceChildren(table);
    stats.classList.add("is-comparison");
    stats.hidden = false;
    updateComparison();
  }

  return { setEnabled, hover, move, leave, select, clear };
}

function appendHeading(row, text, scope) {
  const heading = document.createElement("th");
  heading.textContent = text;
  heading.scope = scope;
  row.append(heading);
  return heading;
}
