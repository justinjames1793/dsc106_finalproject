// Shared colors, labels, tooltip and the promise-scoring rule.
const d3 = window.d3;

// ---------- color roles ----------
// Fossil share of electricity: one hue, light -> dark, fixed bins (identical every year so colors are comparable).
export const FOSSIL_BINS = [20, 40, 60, 80];
export const FOSSIL_COLORS = ["#f3e3d3", "#e0b58f", "#c98755", "#a35a2c", "#6b3415"];
export const fossilColor = d3.scaleThreshold().domain(FOSSIL_BINS).range(FOSSIL_COLORS);
export const NO_DATA = "#e7e7e7";

// Main clean source: 4 hues that pass the colorblind check together, gray for the rest.
export const SOURCES = ["hydro", "solar", "wind", "nuclear", "bio_other"];
export const SOURCE_COLORS = {
  hydro: "#257de0", solar: "#f2a600", wind: "#008a17", nuclear: "#ee7fac", bio_other: "#9c9c9c",
};
export const SOURCE_LABELS = {
  hydro: "Hydro", solar: "Solar", wind: "Wind", nuclear: "Nuclear", bio_other: "Bioenergy & other",
};
// Fossil fuels in the mix bar reuse the fossil ramp (darkest = coal).
export const MIX = [
  { key: "coal", label: "Coal", color: "#6b3415" },
  { key: "oil", label: "Oil", color: "#a35a2c" },
  { key: "gas", label: "Gas", color: "#c98755" },
  ...SOURCES.map((k) => ({ key: k, label: SOURCE_LABELS[k], color: SOURCE_COLORS[k] })),
];

export const METRIC_LABELS = {
  renewables_share_elec: "Renewables share of electricity",
  low_carbon_share_elec: "Low-carbon share of electricity",
  coal_share_elec: "Coal share of electricity",
  fossil_share_elec: "Fossil share of electricity",
  ghg: "Greenhouse gas emissions",
};

// Status always ships as color + icon + words, never color alone.
export const STATUS = {
  met:       { color: "#0aac23", icon: "✓", label: "Met" },
  ahead:     { color: "#0aac23", icon: "✓", label: "Already reached" },
  on_pace:   { color: "#0aac23", icon: "↗", label: "On pace" },
  off_pace:  { color: "#f18a59", icon: "!", label: "Off pace" },
  missed:    { color: "#dc3c3d", icon: "✗", label: "Missed" },
  withdrawn: { color: "#666666", icon: "⊘", label: "Withdrawn" },
  pending:   { color: "#191919", icon: "•", label: "Promised" },
  unscored:  { color: "#666666", icon: "?", label: "Not measurable" },
};

export const LAST_YEAR = 2024;
const TOLERANCE = 1; // within 1 percentage point counts as met / on pace

/**
 * Score a promise as of a given year.
 * energy: Map iso3 -> Map year -> row ; pace: Map `${iso}|${metric}` -> row
 */
export function scorePromise(p, energy, pace, asOf) {
  if (p.withdrawn_year && asOf >= p.withdrawn_year) return "withdrawn";
  if (p.measurable !== "yes") return asOf >= LAST_YEAR ? "unscored" : "pending";
  const series = energy.get(p.iso3);
  const better = (v) => (p.direction === "at_most" ? v <= p.target_value + TOLERANCE : v >= p.target_value - TOLERANCE);

  if (p.target_year <= Math.min(asOf, LAST_YEAR)) {
    const v = series?.get(p.target_year)?.[p.metric];
    if (v == null) return "unscored";
    return better(v) ? "met" : "missed";
  }
  if (asOf < LAST_YEAR) return "pending";

  const now = series?.get(LAST_YEAR)?.[p.metric];
  if (now == null) return "unscored";
  const reached = p.direction === "at_most" ? now <= p.target_value + TOLERANCE : now >= p.target_value;
  if (reached) return "ahead";
  const pr = pace.get(`${p.iso3}|${p.metric}`);
  if (!pr) return "unscored";
  const projected = Math.max(0, Math.min(100, now + pr.pace_19_24 * (p.target_year - LAST_YEAR)));
  return better(projected) ? "on_pace" : "off_pace";
}

export function projectedAt(p, energy, pace, year) {
  const now = energy.get(p.iso3)?.get(LAST_YEAR)?.[p.metric];
  const pr = pace.get(`${p.iso3}|${p.metric}`);
  if (now == null || !pr) return null;
  return Math.max(0, Math.min(100, now + pr.pace_19_24 * (year - LAST_YEAR)));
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

export const fmt = (v) => (v == null || Number.isNaN(v) ? "n/a" : `${d3.format(".1f")(v)}%`);

export function mixBarHTML(row) {
  if (!row) return "";
  const parts = MIX.map((m) => ({ ...m, v: row[`${m.key}_share_elec`] ?? 0 })).filter((m) => m.v > 0.5);
  const bar = parts.map((m) => `<span style="width:${m.v}%;background:${m.color}"></span>`).join("");
  const key = parts
    .sort((a, b) => b.v - a.v)
    .slice(0, 5)
    .map((m) => `<i style="background:${m.color}"></i><span>${m.label}</span><span>${fmt(m.v)}</span>`)
    .join("");
  return `<div class="mixbar">${bar}</div><div class="mixkey">${key}</div>`;
}
