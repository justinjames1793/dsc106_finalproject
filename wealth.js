// Section 5: did going clean cost growth? Each country's path from 2015 to 2024:
// economy size (x) against fossil fuel use (y), both indexed to 2015 = 100.
import { NAMES, showTip, hideTip, fmt } from "./util.js";

const d3 = window.d3;
const W = 860, H = 460, M = { top: 30, right: 120, bottom: 52, left: 60 };
const CUT = "#257de0", MORE = "#f47230";

export function createGrowth({ energy, gdp, order }) {
  const data = order.map((iso) => {
    const pts = d3.range(2015, 2025).map((yr) => {
      const g = gdp.get(iso)?.get(yr)?.gdp_usd_2015, g0 = gdp.get(iso)?.get(2015)?.gdp_usd_2015;
      const f = energy.get(iso)?.get(yr)?.fossil_consumption_twh, f0 = energy.get(iso)?.get(2015)?.fossil_consumption_twh;
      return { year: yr, gx: (g / g0) * 100, fy: (f / f0) * 100, ren: energy.get(iso)?.get(yr)?.renewables_share_elec };
    }).filter((p) => Number.isFinite(p.gx) && Number.isFinite(p.fy));
    const end = pts.at(-1);
    return { iso, pts, end, cut: end.fy < 100 };
  });
  const nCut = data.filter((d) => d.cut && d.end.gx > 100).length;
  d3.select("#growth-title").text(`Going clean didn't stop growth: ${nCut} of 10 grew their economies while burning less fossil fuel`);

  const allPts = data.flatMap((d) => d.pts);
  const x = d3.scaleLinear().domain([95, d3.max(allPts, (p) => p.gx) + 4]).nice().range([M.left, W - M.right]);
  const y = d3.scaleLinear().domain([Math.min(75, d3.min(allPts, (p) => p.fy) - 3), Math.max(110, d3.max(allPts, (p) => p.fy) + 4)]).nice()
    .range([H - M.bottom, M.top]);

  const svg = d3.select("#growth-chart").append("svg").attr("viewBox", [0, 0, W, H]);
  const defs = svg.append("defs");
  [["cut", CUT], ["more", MORE]].forEach(([id, c]) => defs.append("marker").attr("id", `arrow-${id}`)
    .attr("viewBox", "0 0 10 10").attr("refX", 6).attr("refY", 5).attr("markerWidth", 6).attr("markerHeight", 6)
    .attr("orient", "auto-start-reverse").append("path").attr("d", "M0,0 L10,5 L0,10 z").attr("fill", c));

  svg.append("rect").attr("class", "quadrant").attr("x", x(100)).attr("y", y(100)).attr("width", x.range()[1] - x(100)).attr("height", y.range()[0] - y(100));
  svg.append("text").attr("class", "quadrant-label").attr("x", x.range()[1] - 6).attr("y", y.range()[0] - 10).attr("text-anchor", "end")
    .text("Economy grew, fossil fuel use fell");
  svg.append("g").attr("class", "grid").attr("transform", `translate(${M.left},0)`).call(d3.axisLeft(y).ticks(6).tickSize(-(W - M.left - M.right)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.bottom})`).call(d3.axisBottom(x).ticks(7).tickFormat((d) => `${d - 100 >= 0 ? "+" : ""}${d - 100}%`));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${M.left},0)`).call(d3.axisLeft(y).ticks(6).tickFormat((d) => `${d - 100 >= 0 ? "+" : ""}${d - 100}%`));
  svg.append("line").attr("class", "zero-line").attr("x1", M.left).attr("x2", W - M.right).attr("y1", y(100)).attr("y2", y(100));
  svg.append("line").attr("class", "zero-line").attr("x1", x(100)).attr("x2", x(100)).attr("y1", M.top).attr("y2", H - M.bottom);
  svg.append("text").attr("class", "axis-title").attr("x", W - M.right).attr("y", H - 12).attr("text-anchor", "end").text("Economy size since 2015 (real GDP) →");
  svg.append("text").attr("class", "axis-title").attr("x", M.left).attr("y", M.top - 12).text("↑ Fossil fuel use since 2015");

  // a straight arrow from 2015 to 2024; the year-by-year path appears on hover
  const line = d3.line().x((p) => x(p.gx)).y((p) => y(p.fy));
  const g = svg.append("g").selectAll("g").data(data).join("g").attr("class", "growth-country");
  g.append("path").attr("class", "growth-trail").attr("d", (d) => line(d.pts)).attr("stroke", (d) => (d.cut ? CUT : MORE));
  g.append("path").attr("class", "growth-path").attr("d", (d) => line([d.pts[0], d.end]))
    .attr("stroke", (d) => (d.cut ? CUT : MORE)).attr("marker-end", (d) => `url(#arrow-${d.cut ? "cut" : "more"})`);
  g.append("path").attr("class", "growth-hit").attr("d", (d) => line([d.pts[0], d.end]));
  g.append("text").attr("class", "dot-label").attr("x", (d) => x(d.end.gx) + 8).attr("y", (d) => y(d.end.fy)).attr("dy", "0.35em").text((d) => NAMES[d.iso]);

  // nudge end labels that collide
  const lab = data.map((d) => ({ d, x: x(d.end.gx), y: y(d.end.fy) }));
  for (let it = 0; it < 40; it++) for (let i = 0; i < lab.length; i++) for (let j = i + 1; j < lab.length; j++) {
    const a = lab[i], b = lab[j];
    if (Math.abs(a.x - b.x) < 90 && Math.abs(a.y - b.y) < 14) {
      const push = (14 - Math.abs(a.y - b.y)) / 2, s = a.y <= b.y ? -1 : 1;
      a.y += s * push; b.y -= s * push;
    }
  }
  g.select("text").attr("y", (d, i) => lab[i].y);

  // hover: highlight one country's path and read its numbers
  g.on("mouseenter", function (e, d) { g.classed("dim", (o) => o !== d); d3.select(this).classed("show-trail", true); })
    .on("mousemove", (event, d) => {
      const first = d.pts[0];
      showTip(event, `<div class="t-title">${NAMES[d.iso]}, 2015 → ${d.end.year}</div>` +
        `<div>Economy: ${d3.format("+.0f")(d.end.gx - 100)}%</div><div>Fossil fuel use: ${d3.format("+.0f")(d.end.fy - 100)}%</div>` +
        `<div class="t-muted">Renewable share of electricity: ${fmt(first.ren)} → ${fmt(d.end.ren)}</div>`);
    })
    .on("mouseleave", function () { g.classed("dim", false); d3.select(this).classed("show-trail", false); hideTip(); });

  d3.select("#growth-legend").html(
    `<span class="item"><span class="line-key" style="background:${CUT}"></span>Burned less fossil fuel by 2024</span>` +
    `<span class="item"><span class="line-key" style="background:${MORE}"></span>Burned more</span>` +
    `<span class="item t-muted">Hover an arrow for its year-by-year path</span>`);
}
