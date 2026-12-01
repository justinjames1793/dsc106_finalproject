// Section 2a: "draw your guess" for Germany (commit first, then reveal - the You Draw It pattern).
import { showTip, hideTip, fmt } from "./util.js";

const d3 = window.d3;
const W = 860, H = 360, M = { top: 24, right: 90, bottom: 40, left: 48 };

export function createGuess({ energy, promise }) {
  const iso = promise.iso3, metric = promise.metric;
  const start = promise.year_made; // reader draws from the year after the promise
  const series = [...energy.get(iso).values()]
    .filter((d) => d[metric] != null)
    .map((d) => ({ year: d.year, value: d[metric] }))
    .sort((a, b) => a.year - b.year);
  const known = series.filter((d) => d.year <= start);
  const hidden = series.filter((d) => d.year >= start);
  const lastYear = series[series.length - 1].year;

  const x = d3.scaleLinear().domain([2000, lastYear]).range([M.left, W - M.right]);
  const y = d3.scaleLinear().domain([0, 100]).range([H - M.bottom, M.top]);
  const line = d3.line().x((d) => x(d.year)).y((d) => y(d.value));

  const svg = d3.select("#guess-chart").append("svg").attr("viewBox", [0, 0, W, H]).style("touch-action", "none");
  svg.append("g").attr("class", "grid").attr("transform", `translate(${M.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(W - M.left - M.right)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.bottom})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(8));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${M.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat((d) => `${d}%`));
  svg.append("text").attr("class", "axis-title").attr("x", M.left).attr("y", M.top - 8)
    .text(`${promise.iso3 === "DEU" ? "Germany" : promise.iso3}: renewables share of electricity`);

  // the area the reader draws in
  svg.append("rect").attr("class", "draw-zone")
    .attr("x", x(start)).attr("y", M.top).attr("width", x(lastYear) - x(start)).attr("height", H - M.top - M.bottom);
  svg.append("text").attr("class", "annot muted").attr("x", (x(start) + x(lastYear)) / 2).attr("y", M.top + 18)
    .attr("text-anchor", "middle").text("Draw here");

  // the promise, so the reader knows what was at stake
  svg.append("line").attr("class", "made-line").attr("x1", x(start)).attr("x2", x(start)).attr("y1", M.top).attr("y2", H - M.bottom);
  svg.append("path").attr("class", "target")
    .attr("d", d3.symbol(d3.symbolDiamond, 110)())
    .attr("transform", `translate(${x(promise.target_year)},${y(promise.target_value)})`);
  svg.append("text").attr("class", "annot").attr("x", x(promise.target_year) + 10).attr("y", y(promise.target_value) + 4)
    .text(`Promise: ${promise.target_value}% by ${promise.target_year}`);

  svg.append("path").datum(known).attr("class", "line-actual").attr("d", line);
  const k = known[known.length - 1];
  svg.append("text").attr("class", "annot").attr("x", x(k.year) - 6).attr("y", y(k.value) - 10).attr("text-anchor", "end")
    .text(`${start}: ${fmt(k.value)}`);

  const guessPath = svg.append("path").attr("class", "line-guess");
  const revealPath = svg.append("path").attr("class", "line-actual");
  const endLabel = svg.append("text").attr("class", "annot");

  // guess[year] = value; the first point is pinned to the real value in the promise year
  const guess = new Map([[start, k.value]]);
  let revealed = false;
  const toGuessLine = () => [...guess.entries()].sort((a, b) => a[0] - b[0]).map(([year, value]) => ({ year, value }));

  function drawAt(event) {
    if (revealed) return;
    const [mx, my] = d3.pointer(event, svg.node());
    const yr = Math.round(x.invert(mx));
    if (yr <= start || yr > lastYear) return;
    const v = Math.max(0, Math.min(100, y.invert(my)));
    guess.set(yr, v);
    // fill any skipped years by straight line from the previous drawn year
    const years = [...guess.keys()].sort((a, b) => a - b);
    for (let i = 1; i < years.length; i++) {
      const a = years[i - 1], b = years[i];
      for (let t = a + 1; t < b; t++) guess.set(t, guess.get(a) + ((guess.get(b) - guess.get(a)) * (t - a)) / (b - a));
    }
    guessPath.attr("d", line(toGuessLine()));
    d3.select("#guess-reveal").property("disabled", !guess.has(lastYear));
  }

  let drawing = false;
  svg.on("pointerdown", (e) => { drawing = true; drawAt(e); })
    .on("pointermove", (e) => { if (drawing) drawAt(e); })
    .on("pointerup pointerleave", () => { drawing = false; });

  function reveal() {
    if (revealed) return;
    revealed = true;
    d3.select("#guess-reveal").property("disabled", true);
    revealPath.datum(hidden).attr("d", line);
    const len = revealPath.node().getTotalLength();
    revealPath.attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len)
      .transition().duration(1400).ease(d3.easeCubicInOut).attr("stroke-dashoffset", 0)
      .on("end", () => revealPath.attr("stroke-dasharray", null));

    const atTarget = series.find((d) => d.year === promise.target_year);
    const last = series[series.length - 1];
    endLabel.attr("x", x(last.year) + 6).attr("y", y(last.value) + 4).text(`${last.year}: ${fmt(last.value)}`)
      .attr("opacity", 0).transition().delay(1300).attr("opacity", 1);

    const g = guess.get(promise.target_year);
    const beat = atTarget.value - promise.target_value;
    const yours = g == null ? "" :
      `You guessed ${fmt(g)} for ${promise.target_year}. `;
    d3.select("#guess-result").html(
      `${yours}Germany actually reached <strong>${fmt(atTarget.value)}</strong> in ${promise.target_year}, ` +
      `${beat >= 0 ? `beating its promise by ${d3.format(".0f")(beat)} points` : `missing its promise by ${d3.format(".0f")(-beat)} points`}, ` +
      `and kept going to ${fmt(last.value)} by ${last.year}.`);
  }

  d3.select("#guess-reveal").on("click", reveal);
  d3.select("#guess-skip").on("click", reveal);

  // hover readout of the real line once revealed
  svg.on("mousemove.tip", (event) => {
    if (!revealed || drawing) return;
    const yr = Math.round(x.invert(d3.pointer(event, svg.node())[0]));
    const d = series.find((s) => s.year === yr);
    if (d) showTip(event, `<div class="t-title">${yr}</div><div>Actual: ${fmt(d.value)}</div>` +
      (guess.has(yr) && yr > start ? `<div class="t-muted">Your guess: ${fmt(guess.get(yr))}</div>` : ""));
  }).on("mouseleave.tip", hideTip);
}
