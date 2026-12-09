// Section 3: "draw your guess" for any country. Commit first, then see what happened.
import { NAMES, flagSrc, promiseSentence, RESULT, measureLabel, isChange, fmtVal, shareTop, showTip, hideTip } from "./util.js";

const d3 = window.d3;
const W = 860, H = 360, M = { top: 30, right: 96, bottom: 40, left: 52 };

export function createGuess({ scorecard, seriesById, order }) {
  // one guessable promise per country: its first main promise made by 2019, with a line to draw
  const pick = new Map();
  for (const iso of order) {
    const rows = scorecard.filter((r) => r.iso3 === iso && seriesById.has(r.promise_id) && r.result !== "not scored" && r.year_made >= 2002 && r.year_made <= 2019)
      .sort((a, b) => d3.descending(a.main === "yes", b.main === "yes") || d3.ascending(a.year_made, b.year_made));
    if (rows.length) pick.set(iso, rows[0]);
  }
  const countries = order.filter((iso) => pick.has(iso));

  d3.select("#guess-buttons").selectAll("button").data(countries).join("button")
    .attr("type", "button").attr("class", "chip-btn")
    .html((iso) => `<img src="${flagSrc(iso)}" alt="">${NAMES[iso]}`)
    .on("click", (e, iso) => load(iso));

  const svg = d3.select("#guess-chart").append("svg").attr("viewBox", [0, 0, W, H]).style("touch-action", "none");
  const root = svg.append("g");
  let state = null;

  function load(iso) {
    d3.selectAll("#guess-buttons button").classed("active", (d) => d === iso);
    const r = pick.get(iso);
    const all = seriesById.get(r.promise_id);
    const start = r.year_made;
    const known = all.filter((d) => d.year <= start);
    const hidden = all.filter((d) => d.year >= start);
    const last = all.at(-1).year;
    const x = d3.scaleLinear().domain([2000, last]).range([M.left, W - M.right]);
    let y;
    if (isChange(r)) {
      const vals = [...all.map((d) => d.value), r.target, 0];
      y = d3.scaleLinear().domain([Math.min(-10, d3.min(vals) - 15), Math.max(10, d3.max(vals) + 15)]).nice().range([H - M.bottom, M.top]);
    } else y = d3.scaleLinear().domain([0, shareTop([...all.map((d) => d.value), r.target])]).range([H - M.bottom, M.top]);
    const line = d3.line().x((d) => x(d.year)).y((d) => y(d.value));

    root.selectAll("*").remove();
    root.append("g").attr("class", "grid").attr("transform", `translate(${M.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickSize(-(W - M.left - M.right)).tickFormat(""));
    root.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.bottom})`).call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(8));
    root.append("g").attr("class", "axis").attr("transform", `translate(${M.left},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat((d) => (isChange(r) ? `${d > 0 ? "+" : ""}${d}%` : `${d}%`)));
    root.append("text").attr("class", "axis-title").attr("x", M.left).attr("y", M.top - 12).text(`${NAMES[iso]}: ${measureLabel(r).toLowerCase()}`);
    if (isChange(r)) root.append("line").attr("class", "zero-line").attr("x1", M.left).attr("x2", W - M.right).attr("y1", y(0)).attr("y2", y(0));

    root.append("rect").attr("class", "draw-zone").attr("x", x(start)).attr("y", M.top)
      .attr("width", x(last) - x(start)).attr("height", H - M.top - M.bottom);
    root.append("text").attr("class", "annot muted").attr("x", (x(start) + x(last)) / 2).attr("y", M.top + 18)
      .attr("text-anchor", "middle").text("Draw here");
    root.append("line").attr("class", "made-line").attr("x1", x(start)).attr("x2", x(start)).attr("y1", M.top).attr("y2", H - M.bottom);

    // the promise, so the reader knows what was at stake: a dotted line at the target level,
    // plus a diamond when the deadline falls inside the chart
    const ty = Math.min(r.target_year, last);
    root.append("line").attr("class", "target-line")
      .attr("x1", M.left).attr("x2", W - M.right).attr("y1", y(r.target)).attr("y2", y(r.target));
    if (r.target_year <= last) {
      root.append("path").attr("class", "target").attr("d", d3.symbol(d3.symbolDiamond, 120)())
        .attr("transform", `translate(${x(r.target_year)},${y(r.target)})`);
    }
    // label sits on the line at the left edge, away from the end-of-line labels on the right
    root.append("text").attr("class", "annot target-label").attr("x", M.left + 6).attr("y", y(r.target) - 7)
      .text(`Promise: ${fmtVal(r.target, r)} by ${r.target_year}`);
    root.append("path").datum(known).attr("class", "line-actual").attr("d", line);
    const k = known.at(-1);
    root.append("text").attr("class", "annot").attr("x", x(k.year) - 6).attr("y", y(k.value) - 10).attr("text-anchor", "end")
      .text(`${k.year}: ${fmtVal(k.value, r)}`);

    const guessPath = root.append("path").attr("class", "line-guess");
    const revealPath = root.append("path").attr("class", "line-actual");
    const endLabel = root.append("text").attr("class", "annot");

    state = { r, x, y, line, start, last, k, all, hidden, ty, guess: new Map([[start, k.value]]), revealed: false, guessPath, revealPath, endLabel };
    d3.select("#guess-prompt").html(`<strong>${promiseSentence(r)}</strong> Drag across the shaded area to draw what you think happened.`);
    d3.select("#guess-result").html("");
    d3.select("#guess-reveal").property("disabled", true);
  }

  function drawAt(event) {
    if (!state || state.revealed) return;
    const { x, y, start, last, guess, line } = state;
    const [mx, my] = d3.pointer(event, svg.node());
    const yr = Math.round(x.invert(mx));
    if (yr <= start || yr > last) return;
    const [lo, hi] = y.domain();
    guess.set(yr, Math.max(lo, Math.min(hi, y.invert(my))));
    const years = [...guess.keys()].sort((a, b) => a - b);
    for (let i = 1; i < years.length; i++) {
      const a = years[i - 1], b = years[i];
      for (let t = a + 1; t < b; t++) guess.set(t, guess.get(a) + ((guess.get(b) - guess.get(a)) * (t - a)) / (b - a));
    }
    state.guessPath.attr("d", line([...guess.entries()].sort((a, b) => a[0] - b[0]).map(([year, value]) => ({ year, value }))));
    d3.select("#guess-reveal").property("disabled", !guess.has(last));
  }

  // drawing: stop the browser from selecting page text, pause scroll snapping, and keep following the pointer even outside the chart
  let drawing = false;
  const stop = (e) => {
    if (!drawing) return;
    drawing = false;
    document.body.classList.remove("no-select");
    document.documentElement.classList.remove("drawing");
    if (e && svg.node().hasPointerCapture?.(e.pointerId)) svg.node().releasePointerCapture(e.pointerId);
  };
  svg.on("pointerdown", (e) => {
    e.preventDefault();
    drawing = true;
    document.documentElement.classList.add("drawing");
    document.body.classList.add("no-select");
    svg.node().setPointerCapture?.(e.pointerId);
    drawAt(e);
  })
    .on("pointermove", (e) => { if (drawing) { e.preventDefault(); drawAt(e); } })
    .on("pointerup pointercancel lostpointercapture", stop);
  svg.on("selectstart", (e) => e.preventDefault()).on("dragstart", (e) => e.preventDefault());
  svg.on("wheel", (e) => { if (drawing) e.preventDefault(); }, { passive: false });
  
  function reveal() {
    if (!state || state.revealed) return;
    const { r, x, y, line, hidden, revealPath, endLabel, all, guess, ty } = state;
    state.revealed = true;
    d3.select("#guess-reveal").property("disabled", true);
    revealPath.datum(hidden).attr("d", line);
    const len = revealPath.node().getTotalLength();
    revealPath.attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len)
      .transition().duration(1400).ease(d3.easeCubicInOut).attr("stroke-dashoffset", 0)
      .on("end", () => revealPath.attr("stroke-dasharray", null));
    const lastPt = all.at(-1);
    endLabel.attr("x", x(lastPt.year) + 6).attr("y", y(lastPt.value) + 4).text(`${lastPt.year}: ${fmtVal(lastPt.value, r)}`)
      .attr("opacity", 0).transition().delay(1300).attr("opacity", 1);

    const actual = all.find((d) => d.year === ty)?.value;
    const g = guess.get(ty);
    const s = RESULT[r.result];
    const pts = (v) => `${d3.format(".0f")(Math.abs(v))} point${Math.round(Math.abs(v)) === 1 ? "" : "s"}`;
    // how far off the guess was: a dashed bracket at the comparison year, drawn once the real line arrives
    if (g != null && actual != null && Math.abs(g - actual) >= 0.5) {
      const gx = x(ty) + 10;
      const gap = root.append("g").attr("class", "guess-gap").attr("opacity", 0);
      gap.append("line").attr("x1", gx).attr("x2", gx).attr("y1", y(g)).attr("y2", y(actual));
      gap.append("text").attr("class", "annot").attr("x", gx + 6).attr("y", (y(g) + y(actual)) / 2 + 4).text(`off by ${pts(g - actual)}`);
      gap.transition().delay(1300).attr("opacity", 1);
    }
    // where the real number sits against the promise (positive = better than promised)
    const better = (actual - r.target) * (r.direction === "at_most" ? -1 : 1);
    const vsPromise = r.target_year <= ty
      ? (Math.abs(better) < 0.5 ? "right on the promise" : better > 0 ? `${pts(better)} better than the promise` : `${pts(better)} short of the promise`)
      : (better >= 0 ? "already past the promise" : `${pts(better)} to go to the promise of ${fmtVal(r.target, r)} by ${r.target_year}`);
    d3.select("#guess-result").html(
      (g != null ? `You guessed ${fmtVal(g, r)} for ${ty}${Math.abs(g - actual) >= 0.5 ? `, ${pts(g - actual)} off` : ", spot on"}. ` : "") +
      `The real number was <strong>${fmtVal(actual, r)}</strong>, ${vsPromise}. ` +
      `<span class="badge" style="background:${s.color}">${s.icon} ${s.label}</span>`);
  }

  d3.select("#guess-reveal").on("click", reveal);
  d3.select("#guess-skip").on("click", reveal);

  svg.on("mousemove.tip", (event) => {
    if (!state?.revealed || drawing) return;
    const yr = Math.round(state.x.invert(d3.pointer(event, svg.node())[0]));
    const d = state.all.find((s) => s.year === yr);
    if (d) showTip(event, `<div class="t-title">${yr}</div><div>Actual: ${fmtVal(d.value, state.r)}</div>` +
      (state.guess.has(yr) && yr > state.start ? `<div class="t-muted">Your guess: ${fmtVal(state.guess.get(yr), state.r)}</div>` : ""));
  }).on("mouseleave.tip", hideTip);

  load(countries.includes("USA") ? "USA" : countries[0]); // start on the largest economy
}





