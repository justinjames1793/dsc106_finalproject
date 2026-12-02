// Shared colors, labels, tooltip and text helpers.
const d3 = window.d3;

// ---------- the ten countries ----------
export const FOCUS = ["USA", "CHN", "JPN", "DEU", "IND", "GBR", "FRA", "ITA", "BRA", "KOR"];
export const NAMES = {
  USA: "United States", CHN: "China", JPN: "Japan", DEU: "Germany", IND: "India",
  GBR: "United Kingdom", FRA: "France", ITA: "Italy", BRA: "Brazil", KOR: "South Korea",
};
// country name as it reads inside a sentence
export const inSentence = (iso) => ({ USA: "the United States", GBR: "the United Kingdom" }[iso] ?? NAMES[iso]);
// "In 2010, Germany promised 35% renewable power by 2020." / "...promised to cut energy use 20%..."
export function promiseSentence(r) {
  const label = r.short_label.startsWith("Cut ") ? `to ${r.short_label.charAt(0).toLowerCase()}${r.short_label.slice(1)}`
    : r.short_label.charAt(0).toLowerCase() + r.short_label.slice(1);
  return `In ${r.year_made}, ${inSentence(r.iso3)} promised ${label}.`;
}
export const SHORT = {
  USA: "US", CHN: "China", JPN: "Japan", DEU: "Germany", IND: "India",
  GBR: "UK", FRA: "France", ITA: "Italy", BRA: "Brazil", KOR: "S. Korea",
};
const FLAG_CODE = { USA: "us", CHN: "cn", JPN: "jp", DEU: "de", IND: "in", GBR: "gb", FRA: "fr", ITA: "it", BRA: "br", KOR: "kr" };

export const ABBR = Object.fromEntries(
  Object.entries(FLAG_CODE).map(([iso, c]) => [iso, iso === "GBR" ? "UK" : c.toUpperCase()])
);
export const flagSrc = (iso) => `assets/flags/${FLAG_CODE[iso]}.svg`;

// ---------- color roles ----------
// Fossil share of electricity: one hue, light -> dark, fixed bins (identical every year).
export const FOSSIL_BINS = [20, 40, 60, 80];
export const FOSSIL_COLORS = ["#f3e3d3", "#e0b58f", "#c98755", "#a35a2c", "#6b3415"];
export const fossilColor = d3.scaleThreshold().domain(FOSSIL_BINS).range(FOSSIL_COLORS);
export const NO_DATA = "#e7e7e7";

// Main clean source: 4 hues validated for colorblind separation, gray for the rest.
export const SOURCES = ["hydro", "solar", "wind", "nuclear", "bio_other"];
export const SOURCE_COLORS = { hydro: "#257de0", solar: "#f2a600", wind: "#008a17", nuclear: "#ee7fac", bio_other: "#9c9c9c" };
export const SOURCE_LABELS = { hydro: "Hydro", solar: "Solar", wind: "Wind", nuclear: "Nuclear", bio_other: "Bioenergy & other" };
export const MIX = [
  { key: "coal", label: "Coal", color: "#6b3415" },
  { key: "oil", label: "Oil", color: "#a35a2c" },
  { key: "gas", label: "Gas", color: "#c98755" },
  ...SOURCES.map((k) => ({ key: k, label: SOURCE_LABELS[k], color: SOURCE_COLORS[k] })),
];

// Results always ship as color + icon + words, never color alone.
export const RESULT = {
  "met":        { color: "#0aac23", icon: "✓", label: "Met", kept: true },
  "ahead":      { color: "#0aac23", icon: "✓", label: "Already reached", kept: true },
  "on pace":    { color: "#0aac23", icon: "↗", label: "On pace", kept: true },
  "off pace":   { color: "#f18a59", icon: "↘", label: "Off pace", kept: false },
  "missed":     { color: "#dc3c3d", icon: "✗", label: "Missed", kept: false },
  "withdrawn":  { color: "#666666", icon: "⊘", label: "Withdrawn", kept: false },
  "not scored": { color: "#9c9c9c", icon: "–", label: "Not scored", kept: null },
};
export const VERDICT = {
  pass: { color: "#0aac23", label: "PASS" },
  fail: { color: "#dc3c3d", label: "FAIL" },
};

// What each promise is measured on (y-axis titles)
export function measureLabel(r) {
  const k = `${r.metric}|${r.calc}`;
  const L = {
    "renewables_share_elec|level": "Renewable share of electricity",
    "renewables_share_elec|nonhydro": "Non-hydro renewable share of electricity",
    "low_carbon_share_elec|level": "Clean (renewable + nuclear) share of electricity",
    "coal_share_elec|level": "Coal share of electricity",
    "nuclear_share_elec|level": "Nuclear share of electricity",
    "renewables_share_energy|level": "Renewable share of all energy",
    "renewables_share_energy|nonhydro_energy": "Non-hydro renewable share of all energy",
    "low_carbon_share_energy|level": "Non-fossil share of all energy",
    "coal_share_energy|level": "Coal share of all energy",
    "primary_energy_consumption|change_pct": `Energy use, change since ${r.base_year}`,
    "coal_consumption|change_pct": `Coal use, change since ${r.base_year}`,
    "greenhouse_gas_emissions|change_pct": `Power-plant emissions, change since ${r.base_year}`,
  };
  return L[k] ?? r.metric;
}

export const isChange = (r) => r.calc === "change_pct";
// Share axes always start at 0; the top shrinks for small shares so the line isn't flat (never below 30%).
export function shareTop(values) {
  const m = Math.max(...values.filter((v) => v != null && !Number.isNaN(v)));
  return Math.min(100, Math.max(30, Math.ceil((m * 1.3) / 10) * 10));
}
export function fmtVal(v, r) {
  if (v == null || Number.isNaN(v)) return "n/a";
  if (r && isChange(r)) return `${v > 0 ? "+" : v < 0 ? "−" : ""}${d3.format(".0f")(Math.abs(v))}%`;
  return `${d3.format(".0f")(v)}%`;
}
export const fmt = (v) => (v == null || Number.isNaN(v) ? "n/a" : `${d3.format(".1f")(v)}%`);

// One plain sentence per result
export function resultSentence(r) {
  const pts = (g) => `${d3.format(".0f")(Math.abs(g))} point${Math.round(Math.abs(g)) === 1 ? "" : "s"}`;
  switch (r.result) {
    case "met": return `Reached ${fmtVal(r.actual_at_deadline, r)} by ${r.target_year}. Kept.`;
    case "missed": return `Reached ${fmtVal(r.actual_at_deadline, r)} by ${r.target_year}, missing by ${pts(r.gap_pts)}.`;
    case "ahead": return `Already at ${fmtVal(r.value_2024, r)} in 2024, before the ${r.target_year} deadline.`;
    case "on pace": return `At ${fmtVal(r.value_2024, r)} in 2024. At its recent pace it reaches about ${fmtVal(r.projected_at_deadline, r)} by ${r.target_year}.`;
    case "off pace": return `At ${fmtVal(r.value_2024, r)} in 2024. At its recent pace it reaches only about ${fmtVal(r.projected_at_deadline, r)} by ${r.target_year}.`;
    case "withdrawn": return `The US pulled out of the Paris Agreement in 2025, and the policy database lists this pledge as Ended, years before its ${r.target_year} deadline.`;
    default: return "Not scored: our data doesn't use the same measure.";
  }
}

// ---------- tooltip ----------
const tip = d3.select("#tooltip");
export function showTip(event, html) {
  tip.attr("hidden", null).html(html);
  const node = tip.node();
  const w = node.offsetWidth, h = node.offsetHeight;
  let x = event.clientX + 16, y = event.clientY + 14;
  if (x + w > window.innerWidth - 8) x = event.clientX - w - 16;
  if (y + h > window.innerHeight - 8) y = event.clientY - h - 14;
  tip.style("left", `${x}px`).style("top", `${y}px`);
}
export function hideTip() { tip.attr("hidden", true); }

export function mixBarHTML(row) {
  if (!row) return "";
  const parts = MIX.map((m) => ({ ...m, v: row[`${m.key}_share_elec`] ?? 0 })).filter((m) => m.v > 0.5);
  const bar = parts.map((m) => `<span style="width:${m.v}%;background:${m.color}"></span>`).join("");
  const key = parts.sort((a, b) => b.v - a.v).slice(0, 5)
    .map((m) => `<i style="background:${m.color}"></i><span>${m.label}</span><span>${fmt(m.v)}</span>`).join("");
  return `<div class="mixbar">${bar}</div><div class="mixkey">${key}</div>`;
}
