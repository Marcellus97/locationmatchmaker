const featuredPreferences = {
  monthlyHousing: "Housing cost",
  averageTemperatureF: "Average temperature",
  accessToParks: "Access to parks",
  broadbandAccess: "Broadband access",
};

const importancePresets = { Low: 25, Medium: 50, High: 100 };
const percentagePreferences = new Set(["accessToParks", "accessToExerciseOpportunities", "broadbandAccess", "homeownership"]);

export function initializePreferences(picker, container) {
  const features = featuresObjects();
  const categories = new Map();
  Object.values(features).forEach((feature) => {
    if (!categories.has(feature.category)) categories.set(feature.category, []);
    categories.get(feature.category).push(feature);
  });

  const featureButton = (id, label) =>
    `<button class="feature-option" type="button" data-feature="${id}" aria-pressed="false">${label}</button>`;

  picker.innerHTML = `
    <div class="selection-chips">${Object.entries(featuredPreferences)
      .map(([id, label]) => featureButton(id, label)).join("")}</div>
    <details class="sidebar-disclosure">
      <summary>Browse all features</summary>
      <div class="feature-catalog">${Array.from(categories, ([category, options]) => `
        <section>
          <h3>${category}</h3>
          <div class="selection-chips">${options
            .map(({ id, name }) => featureButton(id, featuredPreferences[id] ?? name)).join("")}</div>
        </section>`).join("")}</div>
    </details>`;

  function setSelected(id, selected) {
    let card = container.querySelector(`[data-preference="${id}"]`);
    if (selected && !card) {
      container.insertAdjacentHTML("beforeend", preferenceCard(features[id]));
      card = container.lastElementChild;
    }
    card.hidden = !selected;
    card.disabled = !selected;
    picker.querySelectorAll(`[data-feature="${id}"]`).forEach((button) => {
      button.setAttribute("aria-pressed", String(selected));
    });
    return card;
  }

  picker.addEventListener("click", (event) => {
    const button = event.target.closest("[data-feature]");
    if (!button) return;
    const selected = button.getAttribute("aria-pressed") === "false";
    const card = setSelected(button.dataset.feature, selected);
    const catalog = button.closest("details");
    if (selected && catalog) {
      catalog.open = false;
      card.querySelector("input").focus();
    }
  });

  container.addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-feature]");
    if (remove) {
      const id = remove.dataset.removeFeature;
      setSelected(id, false);
      const option = Array.from(picker.querySelectorAll(`[data-feature="${id}"]`))
        .find((button) => button.getClientRects().length);
      (option ?? picker.querySelector("summary")).focus();
    }

    const endpoint = event.target.closest("[data-value-endpoint]");
    if (endpoint) {
      const input = document.getElementById(endpoint.dataset.valueFor);
      input.value = input[endpoint.dataset.valueEndpoint];
    }

    const preset = event.target.closest("[data-importance]");
    if (preset) {
      const input = preset.closest("fieldset").querySelector(".importance-input");
      input.value = preset.dataset.importance;
      updateImportancePresets(input);
    }
  });

  container.addEventListener("input", (event) => {
    if (event.target.matches(".importance-input")) updateImportancePresets(event.target);
  });
}

function updateImportancePresets(input) {
  input.closest("fieldset").querySelectorAll("[data-importance]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.importance === input.value));
  });
}

function preferenceCard({ id, name, min, max, step, dataFrameKey }) {
  const label = featuredPreferences[id] ?? name;
  const household = id === "numAdults" || id === "numChildren";
  const defaultValue = Number((min + Math.floor((max - min) / step / 2) * step).toFixed(8));
  const valueScale = percentagePreferences.has(id) ? 100 : 1;
  const displayValue = (value) => Number((value * valueScale).toFixed(8));
  const valueLabels = {
    monthlyHousing: "Preferred monthly cost (USD)",
    averageTemperatureF: "Preferred annual average (°F)",
    accessToParks: "Preferred parks access (%)",
    broadbandAccess: "Preferred broadband access (%)",
    homeownership: "Preferred homeownership (%)",
  };
  const valueLabel = valueLabels[id] ?? (household ? "Household count" : valueScale === 100 ? "Preferred value (%)" : "Preferred value");

  return `<fieldset class="preference-card" data-preference="${id}" aria-labelledby="${id}-title">
    <div class="preference-card-heading">
      <h3 id="${id}-title">${label}</h3>
      <button type="button" class="btn-close" data-remove-feature="${id}" aria-label="Remove ${label}"></button>
    </div>
    <label for="${id}">${valueLabel}</label>
    <div class="input-group input-group-sm">
      <input class="form-control" type="number" id="${id}" name="${dataFrameKey}"
        min="${displayValue(min)}" max="${displayValue(max)}" step="${displayValue(step)}"
        value="${displayValue(defaultValue)}" data-value-scale="${valueScale}" required>
      <button class="btn btn-outline-secondary" type="button" data-value-for="${id}"
        data-value-endpoint="min" aria-label="Set ${label} to minimum">Min</button>
      <button class="btn btn-outline-secondary" type="button" data-value-for="${id}"
        data-value-endpoint="max" aria-label="Set ${label} to maximum">Max</button>
    </div>
    ${household ? "" : `
      <div class="importance-controls">
        <label for="${id}-weight">Importance</label>
        <div class="importance-row">
          <div class="importance-presets" role="group" aria-label="Importance presets">
            ${Object.entries(importancePresets).map(([preset, value]) => `
              <button type="button" data-importance="${value}" aria-pressed="${value === 50}">${preset}</button>`).join("")}
          </div>
          <input class="form-control form-control-sm importance-input" type="number" id="${id}-weight"
            name="${dataFrameKey}_weight" min="0" max="100" step="1" value="50" required
            aria-describedby="importanceHelp">
        </div>
      </div>`}
  </fieldset>`;
}

export function featuresObjects() {
  return {
    numAdults: {
      id: "numAdults",
      name: "Number of Adults / Household (COL)",
      category: "Other",
      min: 0,
      max: 4,
      step: 1,
      dataFrameKey: "num_adults"
    },
    numChildren: {
      id: "numChildren",
      name: "Num Children / Household (COL)",
      category: "Other",
      min: 0,
      max: 4,
      step: 1,
      dataFrameKey: "num_children"
    },
    // riskValue: {
    //   id: "riskValue",
    //   name: "Risk Value (RAW)",
    //   category: "Natural Disasters",
    //   min: 35741.265923,
    //   max: 5326193000,
    //   step: 1,
    //   dataFrameKey: "RISK_VALUE"
    // },
    riskScore: {
      id: "riskScore",
      name: "Risk Score (0 Lowest, 100 Highest)",
      category: "Natural Disasters",
      min: 0.0,
      // min: 0.031817,
      max: 100,
      step: 0.5,
      dataFrameKey: "RISK_SCORE"
    },
    // riskSpctl: {
    //   id: "riskSpctl",
    //   name: "Risk Spctl",
    //   category: "Natural Disasters",
    //   min: 0.393701,
    //   max: 100,
    //   step: 1,
    //   dataFrameKey: "RISK_SPCTL"
    // },
    // riskRatng: {
    //   id: "riskRatng",
    //   name: "Risk Ratng (From Lower Risk to Higher Risk)",
    //   category: "Natural Disasters",
    //   min: 1.0,
    //   max: 5.0,
    //   step: 0.5,
    //   dataFrameKey: "RISK_RATNG"
    // },
    // reslValue: {
    //   id: "reslValue",
    //   name: "Resl Value",
    //   category: "Natural Disasters",
    //   min: 1.810037,
    //   max: 3.013601,
    //   step: 0.5,
    //   dataFrameKey: "RESL_VALUE"
    // },
    // reslScore: {
    //   id: "reslScore",
    //   name: "Resl Score",
    //   category: "Natural Disasters",
    //   min: 0.0,
    //   max: 100,
    //   step: 1,
    //   dataFrameKey: "RESL_SCORE"
    // },
    // reslSpctl: {
    //   id: "reslSpctl",
    //   name: "Resl Spctl",
    //   category: "Natural Disasters",
    //   min: 0.003937,
    //   max: 1.0,
    //   step: 0.5,
    //   dataFrameKey: "RESL_SPCTL"
    // },
    // reslRatng: {
    //   id: "reslRatng",
    //   name: "Resl Ratng",
    //   category: "Natural Disasters",
    //   min: 1.0,
    //   max: 5.0,
    //   step: 0.5,
    //   dataFrameKey: "RESL_RATNG"
    // },
    monthlyChildcare: {
      id: "monthlyChildcare",
      name: "Monthly Childcare Costs",
      category: "Expenses",
      min: 0.0,
      max: 5500,
      // min: 0.0,
      // max: 5060.284167,
      step: 0.5,
      dataFrameKey: "Monthly_Childcare"
    },
    monthlyFood: {
      id: "monthlyFood",
      name: "Monthly Food Costs",
      category: "Expenses",
      min: 250, 
      max: 3500,
      // min: 470.497883,
      // max: 1359.791,
      step: 1,
      dataFrameKey: "Monthly_Food"
    },
    monthlyHealthcare: {
      id: "monthlyHealthcare",
      name: "Monthly Healthcare Costs",
      category: "Expenses",
      min: 250,
      max: 4000,
      // min: 641.685592,
      // max: 1629.243,
      step: 1,
      dataFrameKey: "Monthly_Healthcare"
    },
    monthlyHousing: {
      id: "monthlyHousing",
      name: "Monthly Housing Costs",
      category: "Housing",
      min: 250,
      max: 5000,
      // min: 432.094033,
      // max: 3135.993,
      step: 1,
      dataFrameKey: "Monthly_Housing"
    },
    monthlyOtherNecessities: {
      id: "monthlyOtherNecessities",
      name: "Monthly Other Necessities Costs",
      category: "Expenses",
      min: 100,
      max: 2500,
      // min: 326.877425,
      // max: 1324.181,
      step: 1,
      step: 1,
      dataFrameKey: "Monthly_Other Necessities"
    },
    monthlyTaxes: {
      id: "monthlyTaxes",
      name: "Monthly Taxes Paid",
      category: "Expenses",
      // min: 448.52425,
      // max: 1562.971,
      min: 250,
      max: 6000,
      step: 1,
      dataFrameKey: "Monthly_Taxes"
    },
    monthlyTotal: {
      id: "monthlyTotal",
      name: "Monthly Total Costs",
      category: "Expenses",
      min: 2500,
      max: 25000,
      // min: 4121.942083,
      // max: 9408.988,
      step: 1,
      dataFrameKey: "Monthly_Total"
    },
    monthlyTransportation: {
      id: "monthlyTransportation",
      name: "Monthly Transportation Costs",
      category: "Expenses",
      // min: 557.01355,
      // max: 1788.996,
      min: 250,
      max: 2500,
      step: 1,
      dataFrameKey: "Monthly_Transportation"
    },
    accessToExerciseOpportunities: {
      id: "accessToExerciseOpportunities",
      name: "Access To Exercise Opportunities Index",
      category: "Amenities",
      min: 0.0,
      max: 1.0,
      step: 0.01,
      dataFrameKey: "Access to Exercise Opportunities"
    },
    foodEnvironmentIndex: {
      id: "foodEnvironmentIndex",
      name: "Food Environment Index",
      category: "Amenities",
      min: 0.0,
      max: 10.0,
      step: 0.1,
      dataFrameKey: "Food Environment Index"
    },
    primaryCarePhysicians: {
      id: "primaryCarePhysicians",
      name: "Primary Care Physicians (per Resident)",
      category: "Amenities",
      min: 0.0,
      max: 0.006,
      step: 0.00001,
      dataFrameKey: "Primary Care Physicians"
    },
    airPollutionParticulateMatter: {
      id: "airPollutionParticulateMatter",
      name: "Fine particulate matter (µg/m³)",
      category: "Weather",
      min: 0,
      max: 40,
      step: 0.05,
      dataFrameKey: "Air Pollution: Particulate Matter"
    },
    broadbandAccess: {
      id: "broadbandAccess",
      name: "Broadband Access Percentage",
      category: "Amenities",
      min: 0.45,
      max: 1.0,
      step: 0.01,
      dataFrameKey: "Broadband Access"
    },
    lifeExpectancy: {
      id: "lifeExpectancy",
      name: "Life Expectancy (Years)",
      category: "Other",
      min: 50,
      max: 95,
      step: 0.05,
      dataFrameKey: "Life Expectancy"
    },
    trafficVolume: {
      id: "trafficVolume",
      name: "Traffic volume per meter of roadway",
      category: "Other",
      min: 0,
      max: 1800,
      step: 1,
      dataFrameKey: "Traffic Volume"
    },
    homeownership: {
      id: "homeownership",
      name: "Homeownership Percentage",
      category: "Housing",
      min: 0.0,
      max: 1,
      step: 0.5,
      dataFrameKey: "Homeownership"
    },
    accessToParks: {
      id: "accessToParks",
      name: "Access To Parks (Index)",
      category: "Amenities",
      min: 0.0,
      max: 1.0,
      step: 0.5,
      dataFrameKey: "Access to Parks"
    },
    averageTemperatureF: {
      id: "averageTemperatureF",
      name: "Average Temperature F",
      category: "Weather",
      min: 15,
      max: 75,
      step: 0.5,
      dataFrameKey: "Average Temperature F"
    },
    maximumTemperatureF: {
      id: "maximumTemperatureF",
      name: "Maximum Temperature F",
      category: "Weather",
      min: 25.0,
      max: 90,
      step: 0.5,
      dataFrameKey: "Maximum Temperature F"
    },
    minimumTemperatureF: {
      id: "minimumTemperatureF",
      name: "Minimum Temperature F",
      category: "Weather",
      min: 10,
      max: 75,
      step: 0.5,
      dataFrameKey: "Minimum Temperature F"
    },
    precipitationInches: {
      id: "precipitationInches",
      name: "Precipitation Inches",
      category: "Weather",
      min: 0,
      max: 250,
      step: 0.1,
      dataFrameKey: "Precipitation_inches"
    },
    medianSalePrice: {
      id: "medianSalePrice",
      name: "Median Sale Price",
      category: "Housing",
      min: 8000,
      max: 400000,
      step: 1,
      dataFrameKey: "median_sale_price"
    },
    medianListPrice: {
      id: "medianListPrice",
      name: "Median List Price",
      category: "Housing",
      min: 10000,
      max: 50000,
      step: 1,
      dataFrameKey: "median_list_price"
    },
    medianPpsf: {
      id: "medianPpsf",
      name: "Median Price per SqFt",
      category: "Housing",
      min: 1,
      max: 7000,
      step: 1,
      dataFrameKey: "median_ppsf"
    },
    homesSold: {
      id: "homesSold",
      name: "Homes Sold (per Year)",
      category: "Housing",
      min: 0,
      max: 60000,
      step: 1,
      dataFrameKey: "homes_sold"
    },
    newListings: {
      id: "newListings",
      name: "New Listings (per Year)",
      category: "Housing",
      min: 0.0,
      max: 75000,
      step: 1,
      dataFrameKey: "new_listings"
    },
    inventory: {
      id: "inventory",
      name: "Inventory (per Year)",
      category: "Housing",
      min: 0.0,
      max: 200000,
      step: 1,
      dataFrameKey: "inventory"
    },
    monthsOfSupply: {
      id: "monthsOfSupply",
      name: "Months Of Supply",
      category: "Housing",
      min: 0.0,
      max: 99.0,
      step: 0.5,
      dataFrameKey: "months_of_supply"
    },
    medianDomMonths: {
      id: "medianDomMonths",
      name: "Median Dom Months",
      category: "Housing",
      min: 0,
      max: 50,
      step: 0.5,
      dataFrameKey: "median_dom_months"
    },
    unemploymentRate: {
      id: "unemploymentRate",
      name: "Unemployment Rate %",
      category: "Other",
      min: 0,
      max: 20,
      step: 0.01,
      dataFrameKey: "Unemployment_Rate"
    },
    crimeRatePer100000: {
      id: "crimeRatePer100000",
      name: "Crime Rate (Per 100k People)",
      category: "Crime",
      min: 0,
      max: 1800,
      step: 0.5,
      dataFrameKey: "crime_rate_per_100000"
    },
    natWalkInd: {
      id: "natWalkInd",
      name: "Walkability Index",
      category: "Other",
      min: 0,
      max: 20,
      step: 0.1,
      dataFrameKey: "NatWalkInd"
    }
  };
}
