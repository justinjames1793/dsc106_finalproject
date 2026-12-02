// Entry point: load data/, then build each section in story order.
import { FOCUS } from "./util.js";
import { createMap } from "./map.js";
import { createPicks } from "./picks.js";
import { createCountries } from "./countries.js";
import { createGuess } from "./guess.js";
import { createVerdict } from "./verdict.js";
import { createGrowth } from "./wealth.js";

const d3 = window.d3;
const num = (v) => (v === "" || v == null ? null : +v);

const [energyRows, gdpRows, policyRows, scoreRows, countryRows, seriesRows, world] = await Promise.all([
  d3.csv("data/review/energy_world.csv", (d) => {
    const row = { iso3: d.iso3, country: d.country, year: +d.year, main_clean_source: d.main_clean_source || null };
    for (const [k, v] of Object.entries(d)) if (k.endsWith("_share_elec") || k === "fossil_consumption_twh") row[k] = num(v);
    return row;
  }),
  d3.csv("data/gdp.csv", (d) => ({ iso3: d.iso3, year: +d.year, gdp_usd_2015: num(d.gdp_usd_2015) })),
  d3.csv("data/policies.csv", (d) => ({ ...d, year: +d.year })),
  d3.csv("data/scorecard.csv", (d) => {
    const r = { ...d };
    for (const k of ["year_made", "target", "target_year", "base_year", "value_when_made", "actual_at_deadline", "value_2024",
      "pace_19_24", "projected_at_deadline", "proj_low", "proj_high", "gap_pts"]) r[k] = num(d[k]);
    r.deadline_passed = d.deadline_passed === "True";
    return r;
  }),
  d3.csv("data/country_scores.csv", (d) => ({ ...d, scored: +d.scored, kept: +d.kept, gdp_rank: +d.gdp_rank,
    deadline_passed: +d.deadline_passed, deadline_passed_met: +d.deadline_passed_met })),
  d3.csv("data/promise_series.csv", (d) => ({ promise_id: d.promise_id, year: +d.year, value: +d.value })),
  d3.json("data/world-110m.json"),
]);

const energy = d3.group(energyRows, (d) => d.iso3);
for (const [iso, rows] of energy) energy.set(iso, new Map(rows.map((r) => [r.year, r])));
const gdp = d3.group(gdpRows, (d) => d.iso3);
for (const [iso, rows] of gdp) gdp.set(iso, new Map(rows.map((r) => [r.year, r])));
const seriesById = d3.group(seriesRows, (d) => d.promise_id);
const countryScores = countryRows.sort((a, b) => a.gdp_rank - b.gdp_rank);
const order = countryScores.map((c) => c.iso3); // ranked by GDP

// 0. opening question
let verdict = null;
createPicks({ order, onLock: (picks) => verdict?.showPicks(picks) });

// 1. world map driven by the scroll steps (whole world, no zoom)
const worldMap = createMap({
  el: "#map", legendEl: "#map-legend", world, energy, focus: FOCUS,
  onSelect: (iso) => countries.open(iso, { scroll: true }),
});
const steps = d3.selectAll(".step");
function activate(el) {
  steps.classed("is-active", function () { return this === el; });
  worldMap.goTo(+el.dataset.year, { highlight: el.dataset.highlight ? el.dataset.highlight.split(",") : [] });
}
const observer = new IntersectionObserver(
  (entries) => entries.forEach((e) => { if (e.isIntersecting) activate(e.target); }),
  { rootMargin: "-45% 0px -45% 0px" },
);
steps.each(function () { observer.observe(this); });
activate(steps.node());
d3.selectAll(".toggle button").on("click", function () {
  d3.selectAll(".toggle button").classed("active", false);
  d3.select(this).classed("active", true);
  worldMap.setMode(this.dataset.mode);
});

const scored = scoreRows.filter((r) => r.result !== "not scored");
d3.selectAll(".promise-total").text(scored.length);
// 2. guess (before the scorecards, so nothing is spoiled)
createGuess({ scorecard: scoreRows, seriesById, order });

// 3. promises: flag picker + scorecards
const countries = createCountries({ world, energy, scorecard: scoreRows, countryScores, seriesById, policies: policyRows });

// 4. verdict, 5. growth
verdict = createVerdict({ scorecard: scoreRows, countryScores });
verdict.showPicks(null);
createGrowth({ energy, gdp, order });

// ---------- each screen fades in as it arrives ----------
const reveal = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add("in"); reveal.unobserve(e.target); }
}), { threshold: 0.12 });
document.querySelectorAll(".screen").forEach((s) => reveal.observe(s));
