const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const usd = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 0,
});
const usdCents = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD",
});
const percent = new Intl.NumberFormat("en-US", {
  style: "percent", maximumFractionDigits: 1,
});

const number = (value) => decimal.format(value);
const count = (value) => whole.format(value);
const dollars = (value) => usd.format(value);
const monthlyCost = (value) => usdCents.format(value);
const share = (value) => percent.format(value);
const withUnit = (unit) => (value) => `${number(value)} ${unit}`;

const fields = {
  "monthly housing": ["Housing", "Monthly housing", monthlyCost],
  "homes sold": ["Housing", "Homes sold", count],
  "median list price": ["Housing", "Median list price", dollars],
  "median sale price": ["Housing", "Median sale price", dollars],
  "new listings": ["Housing", "New listings", count],
  inventory: ["Housing", "Inventory", count],
  "median dom months": ["Housing", "Median time on market", withUnit("mo.")],
  "median ppsf": ["Housing", "Median price per sq. ft.", (value) => `${monthlyCost(value)}/sq. ft.`],
  "months of supply": ["Housing", "Housing supply", withUnit("mo.")],

  "average temperature f": ["Weather", "Average temperature", withUnit("°F")],
  "maximum temperature f": ["Weather", "Maximum temperature", withUnit("°F")],
  "minimum temperature f": ["Weather", "Minimum temperature", withUnit("°F")],
  "precipitation inches": ["Weather", "Precipitation", withUnit("in.")],
  "air pollution: particulate matter": ["Other", "Fine particulate matter", withUnit("µg/m³")],

  "monthly childcare": ["Expenses", "Monthly childcare", monthlyCost],
  "monthly food": ["Expenses", "Monthly food", monthlyCost],
  "monthly healthcare": ["Expenses", "Monthly healthcare", monthlyCost],
  "monthly other necessities": ["Expenses", "Monthly other necessities", monthlyCost],
  "monthly taxes": ["Expenses", "Monthly taxes", monthlyCost],
  "monthly total": ["Expenses", "Monthly total", monthlyCost],
  "monthly transportation": ["Expenses", "Monthly transportation", monthlyCost],

  "access to exercise opportunities": ["Amenities", "Access to exercise opportunities", share],
  "access to parks": ["Amenities", "Access to parks", share],
  "broadband access": ["Amenities", "Broadband access", share],
  "food environment index": ["Amenities", "Food environment index", number],
  "primary care physicians": ["Amenities", "Primary care physicians per 100,000 residents", (value) => count(value * 100000)],

  "resl score": ["Natural Disasters", "Community resilience score", number],
  "resl spctl": ["Natural Disasters", "Community resilience state percentile", (value) => number(value * 100)],
  "resl value": ["Natural Disasters", "Community resilience index", number],
  "resl ratng": ["Natural Disasters", "Community resilience rating", number],
  "risk score": ["Natural Disasters", "Disaster risk score", number],
  "risk spctl": ["Natural Disasters", "Disaster risk state percentile", number],
  "risk value": ["Natural Disasters", "Disaster risk value", dollars],
  "risk ratng": ["Natural Disasters", "Disaster risk rating", number],

  homeownership: ["Housing", "Homeownership", share],
  "life expectancy": ["Other", "Life expectancy", withUnit("years")],
  natwalkind: ["Other", "Walkability index", number],
  population: ["Other", "Population", count],
  "traffic volume": ["Other", "Traffic volume per meter of roadway", number],
  "unemployment rate": ["Other", "Unemployment rate", (value) => percent.format(value / 100)],
  "crime rate per 100000": ["Other", "Crime rate per 100,000 residents", number],
};

const hiddenFields = new Set(["fipscode", "county", "state", "stateabbrv", "county name", "rank"]);

export function formatCountyStats(data) {
  const categories = {
    Housing: [],
    Weather: [],
    Expenses: [],
    Amenities: [],
    "Natural Disasters": [],
    Other: [],
  };

  for (const [key, value] of Object.entries(data)) {
    const cleaned = key.replace(/[_\s]+/g, " ").trim();
    const normalized = cleaned.toLowerCase();
    if (hiddenFields.has(normalized)) continue;

    const fallback = ["Other", cleaned.charAt(0).toUpperCase() + cleaned.slice(1), number];
    const [category, label, format] = Object.hasOwn(fields, normalized) ? fields[normalized] : fallback;
    categories[category].push({ label, value: formatValue(value, format) });
  }
  return Object.entries(categories).filter(([, rows]) => rows.length);
}

function formatValue(value, format) {
  if (value == null) return "—";
  if (typeof value === "number") return Number.isFinite(value) ? format(value) : "—";
  const text = String(value).trim();
  if (!text || /^(?:nan|null|n\/a|[+-]?infinity)$/i.test(text)) return "—";
  const parsed = Number(text);
  return Number.isFinite(parsed) ? format(parsed) : text;
}
