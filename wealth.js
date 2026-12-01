// Section 3: economic growth vs. change in fossil fuel use, 2015 -> 2024, for the ten focus countries.
import { showTip, hideTip } from "./util.js";

const d3 = window.d3;
const W = 860, H = 440, M = { top: 24, right: 30, bottom: 50, left: 60 };
const CUT = "#257de0", MORE = "#f47230"; // two categories only: burned less vs. burned more

export function createWealth({ energy, gdp, focus, names }) {
  const pct = (a, b) => (b / a - 1) * 100;
  const data = focus.map((iso) => {
    const g15 = gdp.get(iso)?.get(2015)?.gdp_usd_2015, g24 = gdp.get(iso)?.get(2024)?.gdp_usd_2015;
    const f15 = energy.get(iso)?.get(2015)?.fossil_consumption_twh, f24 = energy.get(iso)?.get(2024)?.fossil_consumption_twh;
    return { iso, name: names.get(iso), gdp: pct(g15, g24), fossil: pct(f15, f24) };
  }).filter((d) => Number.isFinite(d.gdp) && Number.isFinite(d.fossil));

  const x = d3.scaleLinear().domain([0, d3.max(data, (d) => d.gdp) * 1.08]).nice().range([M.left, W - M.right]);
  const ext = d3.extent(data, (d) => d.fossil);
  const y = d3.scaleLinear().domain([Math.min(ext[0], -5) * 1.1, Math.max(ext[1], 5) * 1.1]).nice().range([H - M.bottom, M.top]);

  const svg = d3.select("#wealth-chart").append("svg").attr("viewBox", [0, 0, W, H]);
  // shaded quadrant: economy grew AND fossil use fell
  svg.append("rect").attr("class", "quadrant").attr("x", x(0)).attr("y", y(0))
    .attr("width", x.range()[1] - x(0)).attr("height", y.range()[0] - y(0));
  svg.append("text").attr("class", "quadrant-label").attr("x", x.range()[1] - 8).attr("y", y.range()[0] - 10)
    .attr("text-anchor", "end").text("Grew the economy, burned less fossil fuel");

  svg.append("g").attr("class", "grid").attr("transform", `translate(${M.left},0)`)
    .call(d3.axisLeft(y).ticks(6).tickSize(-(W - M.left - M.right)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.bottom})`)
    .call(d3.axisBottom(x).ticks(7).tickFormat((d) => `+${d}%`));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${M.left},0)`)
    .call(d3.axisLeft(y).ticks(6).tickFormat((d) => `${d > 0 ? "+" : ""}${d}%`));
  svg.append("line").attr("class", "zero-line").attr("x1", M.left).attr("x2", W - M.right).attr("y1", y(0)).attr("y2", y(0));
  svg.append("text").attr("class", "axis-title").attr("x", W - M.right).attr("y", H - 10).attr("text-anchor", "end")
    .text("Economic growth, 2015–2024 (real GDP) →");
  svg.append("text").attr("class", "axis-title").attr("x", M.left).attr("y", M.top - 10)
    .text("↑ Change in fossil fuel use, 2015–2024");

  const g = svg.append("g").selectAll("g").data(data).join("g")
    .attr("transform", (d) => `translate(${x(d.gdp)},${y(d.fossil)})`)
    .on("mousemove", (event, d) => showTip(event,
      `<div class="t-title">${d.name}</div><div>Economy: ${d3.format("+.0f")(d.gdp)}%</div>` +
      `<div>Fossil fuel use: ${d3.format("+.0f")(d.fossil)}%</div>`))
    .on("mouseleave", hideTip);
  g.append("circle").attr("class", "dot").attr("r", 8).attr("fill", (d) => (d.fossil < 0 ? CUT : MORE));
  g.append("text").attr("class", "dot-label").attr("x", 12).attr("dy", "0.35em").text((d) => d.name);

  // nudge labels that collide (simple vertical relaxation)
  const labels = g.select("text").nodes();
  for (let it = 0; it < 30; it++) {
    for (let i = 0; i < data.length; i++) for (let j = i + 1; j < data.length; j++) {
      const a = data[i], b = data[j];
      const ay = y(a.fossil) + (a.dy ?? 0), by = y(b.fossil) + (b.dy ?? 0);
      if (Math.abs(x(a.gdp) - x(b.gdp)) < 110 && Math.abs(ay - by) < 14) {
        const push = (14 - Math.abs(ay - by)) / 2;
        a.dy = (a.dy ?? 0) + (ay <= by ? -push : push);
        b.dy = (b.dy ?? 0) + (ay <= by ? push : -push);
      }
    }
  }
  labels.forEach((n, i) => d3.select(n).attr("y", data[i].dy ?? 0));

  const cut = data.filter((d) => d.fossil < 0).length;
  const legend = svg.append("g").attr("transform", `translate(${M.left + 12},${M.top + 10})`);
  [[CUT, `Burned less fossil fuel (${cut})`], [MORE, `Burned more (${data.length - cut})`]].forEach(([c, t], i) => {
    legend.append("circle").attr("cx", 6).attr("cy", i * 20).attr("r", 6).attr("fill", c);
    legend.append("text").attr("class", "axis-title").attr("x", 18).attr("y", i * 20 + 4).text(t);
  });
}
