// One promise on a timeline: what happened (solid line), the target (diamond),
// and where recent pace leads (dashed line + shaded wedge). The promise itself is written in the title above.
import { RESULT, measureLabel, isChange, fmtVal, shareTop, showTip, hideTip } from "./util.js";

const d3 = window.d3;

export function createPromiseChart(el, { width = 900, height = 430 } = {}) {
  const W = width, H = height, M = { top: 26, right: 150, bottom: 30, left: 50 };
  const svg = d3.select(el).append("svg").attr("viewBox", [0, 0, W, H]).attr("preserveAspectRatio", "xMidYMin meet");
  const gridG = svg.append("g").attr("class", "grid").attr("transform", `translate(${M.left},0)`);
  const xAxisG = svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.bottom})`);
  const yAxisG = svg.append("g").attr("class", "axis").attr("transform", `translate(${M.left},0)`);
  const yTitle = svg.append("text").attr("class", "axis-title").attr("x", M.left).attr("y", M.top - 12);
  const zeroLine = svg.append("line").attr("class", "zero-line");

  const wedge = svg.append("path").attr("class", "wedge");
  const projMid = svg.append("path").attr("class", "proj-mid");
  const madeLine = svg.append("line").attr("class", "made-line");
  const madeLabel = svg.append("text").attr("class", "annot muted");
  const deadline = svg.append("line").attr("class", "made-line");
  const actual = svg.append("path").attr("class", "line-actual");
  const endLabel = svg.append("text").attr("class", "annot");
  const target = svg.append("path").attr("class", "target").attr("d", d3.symbol(d3.symbolDiamond, 130)());
  const rightLabels = svg.append("g"); // target + recent-pace labels in the right margin
  const hoverRule = svg.append("line").attr("class", "hover-rule").style("display", "none");
  const hoverDot = svg.append("circle").attr("class", "hover-dot").attr("r", 5).style("display", "none");
  const hit = svg.append("rect").attr("fill", "transparent");

  let x, y, current = null, series = [];

  function show(r, data, { duration = 600 } = {}) {
    current = r;
    series = data;
    const end = Math.max(2030, r.target_year);
    x = d3.scaleLinear().domain([2000, end]).range([M.left, W - M.right]);
    if (isChange(r)) {
      const vals = [...data.map((d) => d.value), r.target, r.proj_low, r.proj_high, 0].filter((v) => v != null && !Number.isNaN(v));
      y = d3.scaleLinear().domain([Math.min(-10, d3.min(vals) - 8), Math.max(10, d3.max(vals) + 8)]).nice().range([H - M.bottom, M.top]);
    } else {
      // shares always start at 0 (never truncated); the top fits the data
      y = d3.scaleLinear().domain([0, shareTop([...data.map((d) => d.value), r.target, r.proj_high])]).range([H - M.bottom, M.top]);
    }
    const t = svg.transition().duration(duration);
    const line = d3.line().x((d) => x(d.year)).y((d) => y(d.value));

    gridG.transition(t).call(d3.axisLeft(y).ticks(5).tickSize(-(W - M.left - M.right)).tickFormat(""));
    xAxisG.transition(t).call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(7));
    yAxisG.transition(t).call(d3.axisLeft(y).ticks(5).tickFormat((d) => (isChange(r) ? `${d > 0 ? "+" : ""}${d}%` : `${d}%`)));
    yTitle.text(measureLabel(r));
    zeroLine.style("display", isChange(r) ? null : "none").attr("x1", M.left).attr("x2", W - M.right).attr("y1", y(0)).attr("y2", y(0));

    actual.datum(data).transition(t).attr("d", line);
    const last = data.at(-1);

    const xm = x(Math.max(2000, r.year_made)); // promises made before 2000 are pinned to the left edge
    madeLine.transition(t).attr("x1", xm).attr("x2", xm).attr("y1", M.top).attr("y2", H - M.bottom);
    // "Promised" label sits at whichever end (top/bottom) is farther from the line at that year
    const atMade = data.find((d) => d.year === r.year_made)?.value ?? last.value;
    const madeTop = y(atMade) > (M.top + H - M.bottom) / 2;
    madeLabel.transition(t).attr("x", xm + 4).attr("y", madeTop ? M.top + 12 : H - M.bottom - 8)
      .text(r.year_made < 2000 ? `Promised ${r.year_made} ←` : `Promised ${r.year_made}`);
    deadline.transition(t).attr("x1", x(r.target_year)).attr("x2", x(r.target_year)).attr("y1", M.top).attr("y2", H - M.bottom);

    // labels that live in the right margin, nudged apart so they never overlap
    const labels = [];
    const hasTarget = r.result !== "withdrawn";
    target.style("display", hasTarget ? null : "none");
    if (hasTarget) {
      target.transition(t).attr("transform", `translate(${x(r.target_year)},${y(r.target)})`);
      labels.push({ y: y(r.target), text: `Target ${r.direction === "at_most" && !isChange(r) ? "≤ " : ""}${fmtVal(r.target, r)}`, cls: "annot strong" });
    }
    const future = !r.deadline_passed && r.projected_at_deadline != null && !Number.isNaN(r.projected_at_deadline);
    if (future) {
      const v24 = r.value_2024;
      const area = [{ year: 2024, lo: v24, hi: v24 }, { year: r.target_year, lo: r.proj_low, hi: r.proj_high }];
      wedge.style("display", null).datum(area).transition(t).attr("d", d3.area().x((d) => x(d.year)).y0((d) => y(d.lo)).y1((d) => y(d.hi)));
      projMid.style("display", null).datum([{ year: 2024, value: v24 }, { year: r.target_year, value: r.projected_at_deadline }]).transition(t).attr("d", line);
      const py = y(r.projected_at_deadline);
      if (hasTarget && Math.abs(py - y(r.target)) < 16) {
        labels[0].text += ` · pace ${fmtVal(r.projected_at_deadline, r)}`; // too close: merge into one label
      } else {
        labels.push({ y: py, text: `Recent pace ${fmtVal(r.projected_at_deadline, r)}`, cls: "annot muted" });
      }
    } else {
      wedge.style("display", "none");
      projMid.style("display", "none");
    }
    let passedLabel = null;
    if (hasTarget && r.deadline_passed) {
      const actualY = y(r.actual_at_deadline ?? r.target);
      const nearEnd = Math.abs(x(r.target_year) - x(last.year)) < 110 && Math.abs(y(r.target) - y(last.value)) < 34;
      const above = nearEnd ? true : actualY > y(r.target); // put it on the side away from the line
      passedLabel = { ...labels.shift(), x: x(r.target_year), y: y(r.target) + (above ? -14 : 18), mid: true, above };
    }
    labels.sort((a, b) => a.y - b.y);
    for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 16) labels[i].y = labels[i - 1].y + 16;
    const lx = x(r.target_year) + 10;
    const all = passedLabel ? [...labels, passedLabel] : labels;
    rightLabels.selectAll("text").data(all).join("text").attr("class", (d) => d.cls)
      .attr("dy", "0.35em").attr("text-anchor", (d) => (d.mid ? "middle" : "start"))
      .attr("x", (d) => (d.mid ? d.x : lx)).text((d) => d.text).transition(t).attr("y", (d) => d.y);

    // latest value: above or below the line, away from the target
    const below = passedLabel?.above && Math.abs(x(r.target_year) - x(last.year)) < 110 ? true
      : hasTarget && y(r.target) < y(last.value) && Math.abs(y(r.target) - y(last.value)) < 40;
    // a passed target sitting near the line's end: put the latest value to the right of the line instead
    const sideways = passedLabel && Math.abs(x(r.target_year) - x(last.year)) < 110 && Math.abs(y(r.target) - y(last.value)) < 34;
    endLabel.transition(t).attr("x", sideways ? x(last.year) + 8 : x(last.year) - 6).attr("text-anchor", sideways ? "start" : "end")
      .attr("y", sideways ? y(last.value) + 4 : below ? y(last.value) + 20 : y(last.value) - 12).text(`${last.year}: ${fmtVal(last.value, r)}`);

    hit.attr("x", M.left).attr("y", M.top).attr("width", x(2024) - M.left).attr("height", H - M.top - M.bottom);
  }

  hit.on("mousemove", (event) => {
    if (!current) return;
    const yr = Math.round(x.invert(d3.pointer(event)[0]));
    const d = series.find((s) => s.year === yr);
    if (!d) return;
    hoverRule.style("display", null).attr("x1", x(yr)).attr("x2", x(yr)).attr("y1", M.top).attr("y2", H - M.bottom);
    hoverDot.style("display", null).attr("cx", x(yr)).attr("cy", y(d.value));
    showTip(event, `<div class="t-title">${yr}</div><div>${measureLabel(current)}: <strong>${fmtVal(d.value, current)}</strong></div>`);
  }).on("mouseleave", () => { hoverRule.style("display", "none"); hoverDot.style("display", "none"); hideTip(); });

  return { show };
}

export const resultBadge = (res) => {
  const s = RESULT[res];
  return `<span class="badge" style="background:${s.color}">${s.icon} ${s.label}</span>`;
};
