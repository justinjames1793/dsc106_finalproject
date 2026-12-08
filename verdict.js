// Section 4: the verdict. Every scored promise is one dot: how far it beat or missed its target.
import { NAMES, flagSrc, RESULT, VERDICT, resultSentence, showTip, hideTip } from "./util.js";

const d3 = window.d3;
const W = 860, ROW = 40, M = { top: 54, right: 24, bottom: 40, left: 230 };
const CLAMP = 30;

export function createVerdict({ scorecard, countryScores }) {
  const scored = scorecard.filter((r) => r.result !== "not scored");
  const passed = scored.filter((r) => r.deadline_passed);
  const met = passed.filter((r) => r.result === "met").length;
  const nPass = countryScores.filter((c) => c.verdict === "pass").length;

  const passing = countryScores.filter((c) => c.verdict === "pass").map((c) => NAMES[c.iso3]);
  d3.select("#verdict-title").text(`Overall result: only ${nPass} of 10 countries pass`);
  d3.select("#verdict-lede").html(
    `A country passes if it keeps at least 2 of every 3 promises we can score. ` +
    `Only <strong>${passing.slice(0, -1).join(", ")} and ${passing.at(-1)}</strong> do. ` +
    `Of the ${passed.length} promises whose deadline has already passed, only ${met} were met.`);

  const H = M.top + ROW * countryScores.length + M.bottom;
  const x = d3.scaleLinear().domain([-CLAMP - 6, CLAMP]).range([M.left, W - M.right]);
  const y = d3.scaleBand().domain(countryScores.map((c) => c.iso3)).range([M.top, H - M.bottom]).padding(0.2);
  const svg = d3.select("#verdict-chart").append("svg").attr("viewBox", [0, 0, W, H]);

  // kept side shading + target line
  svg.append("rect").attr("class", "quadrant").attr("x", x(0)).attr("y", M.top - 8).attr("width", x(CLAMP) - x(0)).attr("height", H - M.top - M.bottom + 8);
  svg.append("g").attr("class", "grid").attr("transform", `translate(0,${H - M.bottom})`)
    .call(d3.axisBottom(x).tickValues([-30, -20, -10, 0, 10, 20, 30]).tickSize(-(H - M.top - M.bottom)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.bottom})`)
    .call(d3.axisBottom(x).tickValues([-30, -20, -10, 0, 10, 20, 30]).tickFormat((d) => (d === 0 ? "target" : `${d > 0 ? "+" : ""}${d}`)));
  svg.append("line").attr("class", "zero-line").attr("x1", x(0)).attr("x2", x(0)).attr("y1", M.top - 8).attr("y2", H - M.bottom);
  svg.append("text").attr("class", "axis-title").attr("x", x(-1)).attr("y", M.top - 16).attr("text-anchor", "end").text("← missed by (points)");
  svg.append("text").attr("class", "axis-title").attr("x", x(1)).attr("y", M.top - 16).text("beat by (points) →");
  svg.append("text").attr("class", "axis-title").attr("x", x(-CLAMP - 3)).attr("y", M.top - 16).attr("text-anchor", "middle").text("withdrawn");

  // country rows: flag, name, verdict
  const rows = svg.append("g").selectAll("g").data(countryScores).join("g").attr("transform", (c) => `translate(0,${y(c.iso3)})`);
  rows.append("image").attr("href", (c) => flagSrc(c.iso3)).attr("x", 8).attr("y", y.bandwidth() / 2 - 9).attr("width", 24).attr("height", 18);
  rows.append("text").attr("class", "row-label").attr("x", 40).attr("y", y.bandwidth() / 2).attr("dy", "0.35em").text((c) => NAMES[c.iso3]);
  rows.append("text").attr("class", "row-verdict").attr("x", M.left - 12).attr("y", y.bandwidth() / 2).attr("dy", "0.35em")
    .attr("text-anchor", "end").attr("fill", (c) => VERDICT[c.verdict].color).text((c) => `${VERDICT[c.verdict].label} ${c.kept}/${c.scored}`);
  // report-card stamp: a tilted box around each PASS / FAIL
  rows.each(function (c) {
    const b = d3.select(this).select(".row-verdict").node().getBBox();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    d3.select(this).insert("rect", ".row-verdict").attr("class", "verdict-stamp")
      .attr("x", b.x - 5).attr("y", b.y - 3).attr("width", b.width + 10).attr("height", b.height + 6).attr("rx", 3)
      .attr("stroke", VERDICT[c.verdict].color).attr("transform", `rotate(-3,${cx},${cy})`);
  });
  rows.append("line").attr("class", "row-rule").attr("x1", M.left).attr("x2", W - M.right).attr("y1", y.bandwidth() / 2).attr("y2", y.bandwidth() / 2);

  const dotsG = svg.append("g");
  // kept promises within the 1-point tolerance sit on the target line, not left of it
  const pos = (r) => (r.result === "withdrawn" ? -CLAMP - 3
    : Math.max(-CLAMP, Math.min(CLAMP, RESULT[r.result].kept ? Math.max(0, r.gap_pts) : r.gap_pts)));

  function render(onlyPassed) {
    const data = onlyPassed ? passed : scored;
    // small vertical jitter so dots at the same spot stay visible
    const seen = new Map();
    data.forEach((r) => {
      const key = `${r.iso3}|${Math.round(pos(r) / 2)}`;
      const k = seen.get(key) ?? 0;
      seen.set(key, k + 1);
      r._dy = ((k % 3) - 1) * 7;
    });
    dotsG.selectAll("g.dot-g").data(data, (r) => r.promise_id).join(
      (enter) => {
        const g = enter.append("g").attr("class", "dot-g").attr("opacity", 0);
        g.append("circle").attr("r", 7);
        g.append("text").attr("class", "clip-arrow").attr("dy", "0.35em").attr("text-anchor", "middle");
        return g;
      },
      (update) => update,
      (exit) => exit.transition().duration(300).attr("opacity", 0).remove(),
    )
      .attr("transform", (r) => `translate(${x(pos(r))},${y(r.iso3) + y.bandwidth() / 2 + r._dy})`)
      .call((g) => g.transition().duration(400).attr("opacity", 1))
      .call((g) => g.select("circle")
        .attr("fill", (r) => (r.deadline_passed || r.result === "withdrawn" ? RESULT[r.result].color : "#fff"))
        .attr("stroke", (r) => RESULT[r.result].color).attr("stroke-width", (r) => (r.deadline_passed ? 2 : 2.5)))
      .call((g) => g.select("text.clip-arrow").attr("x", (r) => (r.gap_pts > CLAMP ? 13 : r.gap_pts < -CLAMP ? -13 : 0))
        .text((r) => (r.result !== "withdrawn" && Math.abs(r.gap_pts) > CLAMP ? (r.gap_pts > 0 ? "›" : "‹") : "")))
      .on("mousemove", (event, r) => showTip(event,
        `<div class="t-title">${NAMES[r.iso3]}: ${r.short_label} (${r.year_made})</div>` +
        `<div>${resultSentence(r)}</div><div class="t-muted">${RESULT[r.result].icon} ${RESULT[r.result].label}` +
        `${r.result !== "withdrawn" ? ` · ${r.gap_pts > 0 ? "beat by" : "missed by"} ${d3.format(".1f")(Math.abs(r.gap_pts))} points${r.deadline_passed ? "" : " (projected)"}` : ""}</div>`))
      .on("mouseleave", hideTip);
  }

  d3.selectAll("#verdict-toggle button").on("click", function () {
    d3.selectAll("#verdict-toggle button").classed("active", false);
    d3.select(this).classed("active", true);
    render(this.dataset.only === "passed");
  });
  render(false);

  return {
    showPicks(picks) {
      const el = d3.select("#verdict-picks");
      if (!picks) {
        el.html(`You didn't lock in picks at the top. <a href="#picks">Make your picks</a> and come back.`);
        return;
      }
      const right = countryScores.filter((c) => (c.verdict === "pass") === picks.has(c.iso3)).length;
      el.html(`<strong>Your picks:</strong> ${picks.size ? [...picks].map((i) => NAMES[i]).join(", ") : "none"}. ` +
        `You were right about <strong>${right} of 10</strong> countries.`);
    },
  };
}
