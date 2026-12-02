// The promises section: flags ranked by GDP -> one country's scorecard -> its promises one at a time.
import { NAMES, SHORT, ABBR, flagSrc, RESULT, VERDICT, resultSentence, promiseSentence, showTip, hideTip } from "./util.js";
import { createMap } from "./map.js";
import { createPromiseChart, resultBadge } from "./promise.js";
const d3 = window.d3;

// Rules every country shares, then each country's own exceptions (shown under its scorecard)
const RULES = "Kept = met, already reached, or on pace (within 1 point of the target). A country passes if it keeps at least 2 of every 3 promises we can score. Hydro power counts as renewable unless a promise says otherwise.";
const EXCEPTIONS = {
  USA: "Its two Paris pledges cover the whole economy's emissions, which our data doesn't track. They count as failed: the US pulled out of the Paris Agreement in 2025, and the policy database lists both pledges as Ended.",
  CHN: "Our data and China's official statistics convert clean electricity into energy units slightly differently. The difference is under half a point (15.6% vs. 15.9% non-fossil in 2020) and changes no result.",
  JPN: "\"New energy\" is Japan's own category; we use non-hydro renewables.",
  DEU: "The 80% goal is a share of electricity used; we use electricity generated. One target measured in \"final energy\" (the EU's measure) is left out because our data only has primary energy.",
  IND: "India's official figures leave out large dams; we count all hydro, like every other country. Its 2008 goal was already met when it was made.",
  GBR: "The 95% clean-power goal covers Great Britain; we use the whole UK. One \"final energy\" target is left out.",
  FRA: "Coal cuts are measured against 2012, the plan's reference year.",
  ITA: "Only 1 promise could be scored. Italy's 2020 energy targets use the EU's \"final energy\" measure, which our data doesn't have.",
  BRA: "Two promises were already met when they were made, though Brazil dipped to 73% renewable power in the 2014 drought.",
  KOR: "Korea's own figures also count waste and fuel cells as renewable; ours don't. One target that is probably about capacity is left out.",
};


export function createCountries({ world, energy, scorecard, countryScores, seriesById, policies }) {
  const ranked = countryScores; // sorted by GDP
  const policyById = new Map(policies.map((p) => [String(p.policy_id), p]));
  const opened = new Set();
  let iso = null, steps = [], stepIdx = 0, showAll = false;

  const strip = d3.select("#flag-strip").selectAll("button").data(ranked).join("button")
    .attr("type", "button").attr("class", "flag-btn").attr("title", (c) => `${NAMES[c.iso3]} · #${c.gdp_rank} economy by GDP`)
    .html((c) => `<span class="rank">#${c.gdp_rank}</span><img src="${flagSrc(c.iso3)}" alt=""><span class="fname full">${SHORT[c.iso3]}</span><span class="fname abbr">${ABBR[c.iso3]}</span><span class="fbadge">?</span>`)
    .on("click", (e, c) => open(c.iso3));

  const miniMap = createMap({ el: "#country-map", world, energy, focus: Object.keys(NAMES), width: 360, height: 220, isolate: true });
  const chart = createPromiseChart("#country-chart");

  const promisesOf = (code) => scorecard.filter((r) => r.iso3 === code && r.result !== "not scored")
    .sort((a, b) => d3.ascending(a.year_made, b.year_made) || d3.ascending(a.target_year, b.target_year));
  const policiesOf = (r) => [String(r.policy_id), ...String(r.also_in || "").split(";").filter(Boolean)]
    .map((id) => policyById.get(id)).filter(Boolean).sort((a, b) => a.year - b.year);
  const isBinding = (r) => policiesOf(r).some((p) => p.binding === "binding");

  function open(code) {
    iso = code;
    opened.add(code);
    d3.select("#opened-count").text(`Opened ${opened.size} of 10`);
    const all = promisesOf(code);
    steps = showAll ? all : all.filter((r) => r.main === "yes");
    stepIdx = 0;

    strip.classed("active", (c) => c.iso3 === iso).select(".fbadge")
      .text((c) => (opened.has(c.iso3) ? VERDICT[c.verdict].label : "?"))
      .style("background", (c) => (opened.has(c.iso3) ? VERDICT[c.verdict].color : null))
      .classed("revealed", (c) => opened.has(c.iso3));

    const c = ranked.find((d) => d.iso3 === code);
    const v = VERDICT[c.verdict];
    d3.select("#card-head").html(
      `<img src="${flagSrc(code)}" alt="" class="card-flag">` +
      `<div><h3>${NAMES[code]}</h3><p class="t-muted">#${c.gdp_rank} economy by GDP</p></div>` +
      `<div class="verdict-badge" style="background:${v.color}">${v.label}</div>`);
    d3.select("#card-count").html(`Kept <strong>${c.kept} of ${c.scored}</strong> promises we can score`);
    d3.select("#card-note").html(`<summary>How we score ⓘ</summary><p>${RULES}</p><p><strong>${NAMES[code]}:</strong> ${EXCEPTIONS[code]}</p>`);
    d3.select("#show-all").text(showAll ? "Show main promises only" : `Show all ${all.length} promises`);

    miniMap.zoomTo([code], { maxScale: 30, pad: 0.9, duration: 700 });
    renderList();
    renderStep();
  }

  function renderList() {
    d3.select("#promise-list").selectAll("li").data(steps, (r) => r.promise_id).join("li")
      .html((r) => {
        const s = RESULT[r.result];
        return `<span class="icon" style="background:${s.color}">${s.icon}</span>` +
          `<span class="plabel">${r.short_label}<span class="t-muted"> · ${r.year_made}</span>` +
          `${isBinding(r) ? `<span class="tag">Legally binding</span>` : ""}</span>` +
          `<span class="pres" style="color:${s.color}">${s.label}</span>`;
      })
      .on("click", (e, r) => { stepIdx = steps.indexOf(r); renderStep(); });
  }

  function renderStep() {
    const r = steps[stepIdx];
    d3.selectAll("#promise-list li").classed("active", (d, i) => i === stepIdx);
    d3.select("#step-count").text(`${stepIdx + 1} of ${steps.length}`);
    d3.select("#step-prev").property("disabled", stepIdx === 0);
    d3.select("#step-next").property("disabled", stepIdx === steps.length - 1);

    // the promise is written once, here, as the chart's title
    d3.select("#promise-title").html(promiseSentence(r));
    d3.select("#promise-result").html(`${resultBadge(r.result)} ${resultSentence(r)}` +
      (r.already_met_when_made === "yes" ? ` <span class="t-muted">It was already above the target when it promised.</span>` : ""));

    // which policies made (and repeated) this promise, one entry per year; hover a year for its policies
    const byYear = d3.groups(policiesOf(r), (p) => p.year);
    const yearSpan = ([year, ps]) => `<span class="pol-year" data-ids="${ps.map((p) => p.policy_id).join(",")}">${year}</span>`;
    const pols = byYear;
    const first = pols[0], rest = pols.slice(1);
    d3.select("#promise-policies").html(pols.length
      ? `First promised in ${yearSpan(first)}${rest.length ? `, repeated in ${rest.map(yearSpan).join(rest.length > 1 ? ", " : "")}` : ""}` +
        `${isBinding(r) ? ` · <span class="tag">Legally binding</span>` : ""} <span class="t-muted">(hover a year for the policy)</span>`
      : "");
    d3.selectAll("#promise-policies .pol-year")
      .on("mousemove", function (event) {
        const ps = this.dataset.ids.split(",").map((id) => policyById.get(id));
        showTip(event, ps.map((p) => `<div class="t-title">${p.title} (${p.year})</div>` +
          `<div class="t-muted">${p.binding === "binding" ? "Legally binding · " : ""}status: ${p.status}</div>` +
          `<div>${p.description}${p.description.length >= 280 ? "…" : ""}</div>`).join("<hr>"));
      })
      .on("mouseleave", hideTip);

    // zoom story: the country's map runs from the promise year to its deadline (or 2024)
    miniMap.goTo(Math.min(r.year_made, 2024), { instant: true, highlight: [r.iso3] });
    miniMap.goTo(Math.min(r.target_year, 2024), { highlight: [r.iso3], stepMs: 140 });

    const data = seriesById.get(r.promise_id);
    d3.select("#country-chart").classed("hidden", !data);
    d3.select("#chart-missing").classed("hidden", !!data)
      .text("This pledge covered emissions from the whole economy. Our data only tracks power plants, so there is no line to draw.");
    if (data) chart.show(r, data);
  }

  d3.select("#step-prev").on("click", () => { if (stepIdx > 0) { stepIdx--; renderStep(); } });
  d3.select("#step-next").on("click", () => { if (stepIdx < steps.length - 1) { stepIdx++; renderStep(); } });
  d3.select("#show-all").on("click", () => { showAll = !showAll; open(iso); });

  open(ranked[0].iso3);
  return {
    open(code, { scroll = false } = {}) {
      open(code);
      if (scroll) document.querySelector("#countries").scrollIntoView({ behavior: "smooth" });
    },
  };
}
