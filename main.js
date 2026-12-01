// Entry point: load the data/ files (see the data contract), then build each section.
import { createMap } from "./map.js";
import { createGuess } from "./guess.js";
import { createPromiseChart } from "./promise.js";
import { createWealth } from "./wealth.js";

const d3 = window.d3;
const FOCUS = ["USA", "CHN", "JPN", "DEU", "IND", "GBR", "FRA", "ITA", "BRA", "KOR"];

const num = (v) => (v === "" || v == null ? null : +v);

const [energyRows, gdpRows, policyRows, paceRows, promiseRows, world] = await Promise.all([
  d3.csv("data/energy.csv", (d) => {
    const row = { iso3: d.iso3, country: d.country, year: +d.year, main_clean_source: d.main_clean_source || null };
    for (const [k, v] of Object.entries(d)) if (k.endsWith("_share_elec") || k === "fossil_consumption_twh") row[k] = num(v);
    return row;
  }),
  d3.csv("data/gdp.csv", (d) => ({ iso3: d.iso3, year: +d.year, gdp_usd_2015: num(d.gdp_usd_2015), gdp_per_capita: num(d.gdp_per_capita) })),
  d3.csv("data/policies.csv", (d) => ({ ...d, year: +d.year, policy_id: d.policy_id })),
  d3.csv("data/pace.csv", (d) => {
    const row = { iso3: d.iso3, metric: d.metric };
    for (const k of Object.keys(d)) if (k !== "iso3" && k !== "metric") row[k] = num(d[k]);
    return row;
  }),
  d3.csv("data/promises.csv", (d) => ({
    ...d, year_made: +d.year_made, target_value: num(d.target_value), target_year: num(d.target_year),
    withdrawn_year: num(d.withdrawn_year),
  })),
  d3.json("data/world-110m.json"),
]);

// lookups: energy.get(iso).get(year) -> row
const energy = d3.group(energyRows, (d) => d.iso3);
for (const [iso, rows] of energy) energy.set(iso, new Map(rows.map((r) => [r.year, r])));
const gdp = d3.group(gdpRows, (d) => d.iso3);
for (const [iso, rows] of gdp) gdp.set(iso, new Map(rows.map((r) => [r.year, r])));
const pace = new Map(paceRows.map((d) => [`${d.iso3}|${d.metric}`, d]));
const names = new Map(energyRows.map((d) => [d.iso3, d.country]));
const promises = promiseRows.sort((a, b) => a.year_made - b.year_made);

// ---------- hook number comes from the data, not typed in ----------
d3.select("#hook-count").text(policyRows.filter((d) => d.year >= 2000).length);

// ---------- sections ----------
const promiseChart = createPromiseChart({ energy, pace, promises, policies: policyRows, names });

const map = createMap({
  world, energy, pace, promises, focus: FOCUS,
  onSelect: (iso) => {
    if (promiseChart.select(iso)) document.querySelector("#promise-section").scrollIntoView({ behavior: "smooth" });
  },
});

const germany = promises.find((p) => p.iso3 === "DEU" && p.target_year <= 2024);
createGuess({ energy, promise: germany });
createWealth({ energy, gdp, focus: FOCUS, names });

// ---------- scroll-driven steps ----------
const steps = d3.selectAll(".step");
function activate(el) {
  steps.classed("is-active", function () { return this === el; });
  const ds = el.dataset;
  map.goTo(+ds.year, { highlight: ds.highlight ? ds.highlight.split(",") : [], asOf: +ds.asof, zoom: ds.zoom === "1" });
}
const observer = new IntersectionObserver(
  (entries) => entries.forEach((e) => { if (e.isIntersecting) activate(e.target); }),
  { rootMargin: "-45% 0px -45% 0px" }, // a step is "active" when it crosses the middle of the screen
);
steps.each(function () { observer.observe(this); });
activate(steps.node());

// ---------- map color toggle (Encode interaction) ----------
d3.selectAll(".toggle button").on("click", function () {
  d3.selectAll(".toggle button").classed("active", false);
  d3.select(this).classed("active", true);
  map.setMode(this.dataset.mode);
});
