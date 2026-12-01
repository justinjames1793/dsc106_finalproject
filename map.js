// Section 1: the sticky world map driven by the scroll steps.
import {
  fossilColor, FOSSIL_COLORS, FOSSIL_BINS, NO_DATA, SOURCES, SOURCE_COLORS, SOURCE_LABELS,
  STATUS, scorePromise, showTip, hideTip, fmt, mixBarHTML,
} from "./util.js";

const d3 = window.d3;
const topojson = window.topojson;
const W = 960, H = 500;

export function createMap({ world, energy, pace, promises, focus, onSelect }) {
  const features = topojson
    .feature(world, world.objects.countries)
    .features.filter((f) => f.properties.name !== "Antarctica");

  // Equal-area projection: country size on screen matches real area (Lecture 15: no Mercator for choropleths)
  const projection = d3.geoEqualEarth().fitExtent([[8, 8], [W - 8, H - 8]], { type: "Sphere" });
  const path = d3.geoPath(projection);

  const svg = d3.select("#map").append("svg").attr("viewBox", [0, 0, W, H]).attr("role", "img")
    .attr("aria-label", "World map of fossil fuel share of electricity");
  svg.append("path").attr("class", "sphere").attr("d", path({ type: "Sphere" }));
  // keep zoomed countries inside the globe outline
  svg.append("clipPath").attr("id", "map-clip").append("path").attr("d", path({ type: "Sphere" }));

  let year = 2000, mode = "fossil", asOf = 2000, highlight = [], targetYear = 2000;
  let ticker = null;

  // everything geographic lives in zoomG so a step can zoom to the countries it talks about
  const zoomG = svg.append("g").attr("clip-path", "url(#map-clip)").append("g");
  let T = d3.zoomIdentity;
  const countries = zoomG.append("g").selectAll("path")
    .data(features)
    .join("path")
    .attr("class", (d) => `country${focus.includes(d.properties.iso3) ? " focus" : ""}`)
    .attr("d", path)
    .on("mousemove", (event, d) => {
      const row = energy.get(d.properties.iso3)?.get(year);
      const src = row?.main_clean_source;
      showTip(event, `<div class="t-title">${d.properties.name} · ${year}</div>` +
        (row
          ? `<div>Fossil share of electricity: <strong>${fmt(row.fossil_share_elec)}</strong></div>` +
            `<div class="t-muted">Main clean source: ${src ? SOURCE_LABELS[src] : "none above 1%"}</div>` +
            mixBarHTML(row)
          : `<div class="t-muted">No data</div>`) +
        (focus.includes(d.properties.iso3) ? `<div class="t-muted">Click to open in "Promise vs. pace"</div>` : ""));
    })
    .on("mouseleave", hideTip)
    .on("click", (event, d) => { if (focus.includes(d.properties.iso3)) onSelect(d.properties.iso3); });

  // Focus countries drawn again on top so their outlines are never hidden by neighbors
  zoomG.append("g").selectAll("path")
    .data(features.filter((f) => focus.includes(f.properties.iso3)))
    .join("path").attr("d", path).attr("fill", "none").attr("stroke", "#191919").attr("stroke-width", 1)
    .attr("pointer-events", "none").attr("class", "focus-outline");

  const yearMark = svg.append("text").attr("class", "year-mark").attr("x", 24).attr("y", H - 40).attr("pointer-events", "none");
  const pinsG = svg.append("g");
  const centroid = new Map(features.map((f) => [f.properties.iso3, projection(d3.geoCentroid(f))]));
  // geoCentroid of the US/France lands off the mainland, so anchor pins to readable spots
  const PIN_AT = { USA: [-98, 39], FRA: [2.5, 46.5], GBR: [-1.5, 52.5], DEU: [10.4, 51], KOR: [128, 36.3], JPN: [138.5, 36.5] };
  for (const [iso, lonlat] of Object.entries(PIN_AT)) centroid.set(iso, projection(lonlat));
  // pins sit a little away from their country (with a leader line) so neighbors never overlap
  const PIN_OFFSET = { GBR: [-34, -26], DEU: [30, -30], FRA: [-30, 26], ITA: [26, 30] };
  const DEFAULT_OFFSET = [0, -26];
  const byIso = new Map(features.map((f) => [f.properties.iso3, f]));

  function fill(d) {
    const row = energy.get(d.properties.iso3)?.get(year);
    if (!row) return NO_DATA;
    if (mode === "fossil") return row.fossil_share_elec == null ? NO_DATA : fossilColor(row.fossil_share_elec);
    return row.main_clean_source ? SOURCE_COLORS[row.main_clean_source] : NO_DATA;
  }

  function render() {
    yearMark.text(year);
    countries.attr("fill", fill)
      .classed("hl", (d) => highlight.includes(d.properties.iso3));
    renderPins();
  }

  function renderPins() {
    // while the year is still ticking, score promises as of the year on screen
    const eff = year >= targetYear ? Math.max(asOf, year) : year;
    const visible = promises.filter((p) => p.year_made <= year);
    // one pin per country = that country's first promise; extra promises are listed in section 2
    const first = d3.rollups(visible, (v) => v[0], (p) => p.iso3).map(([, p]) => p);
    const data = first.map((p) => {
      const c = centroid.get(p.iso3);
      if (!c) return null;
      const at = T.apply(c);
      const off = PIN_OFFSET[p.iso3] ?? DEFAULT_OFFSET;
      return { p, status: scorePromise(p, energy, pace, eff), at, xy: [at[0] + off[0], at[1] + off[1]], off };
    }).filter(Boolean);
    pinsG.selectAll("g.pin")
      .data(data, (d) => d.p.iso3)
      .join(
        (enter) => {
          const g = enter.append("g").attr("class", "pin")
            .attr("transform", (d) => `translate(${d.xy[0]},${d.xy[1] - 30})`).attr("opacity", 0);
          g.append("line").attr("class", "leader").attr("stroke", "#191919").attr("stroke-width", 1);
          g.append("circle").attr("r", 9);
          g.append("text").attr("class", "icon");
          g.append("text").attr("class", "lab").attr("x", 14).attr("dy", "0.35em");
          // drop in: motion pulls the eye to the new promise
          g.transition().duration(600).ease(d3.easeBounceOut)
            .attr("transform", (d) => `translate(${d.xy[0]},${d.xy[1]})`).attr("opacity", 1);
          return g;
        },
        (update) => update.call((u) => u.transition().duration(700).attr("transform", (d) => `translate(${d.xy[0]},${d.xy[1]})`)),
        (exit) => exit.transition().duration(250).attr("opacity", 0).remove(),
      )
      .call((g) => g.select("circle").transition().duration(400).attr("fill", (d) => STATUS[d.status].color))
      .call((g) => g.select("text.icon").text((d) => STATUS[d.status].icon))
      .call((g) => g.select("line.leader").attr("x1", 0).attr("y1", 0).attr("x2", (d) => -d.off[0]).attr("y2", (d) => -d.off[1]))
      .call((g) => g.select("text.lab")
        .attr("x", (d) => (d.off[0] < 0 ? -13 : 13)).attr("text-anchor", (d) => (d.off[0] < 0 ? "end" : "start"))
        .text((d) => `${d.p.iso3} ${STATUS[d.status].label}`))
      .on("mousemove", (event, d) => showTip(event,
        `<div class="t-title">${d.p.short_name} (${d.p.year_made})</div><div>${d.p.promise_text}</div>` +
        `<div class="t-muted">Status: ${STATUS[d.status].icon} ${STATUS[d.status].label}</div>`))
      .on("mouseleave", hideTip);
  }

  function renderLegend() {
    const lg = d3.select("#map-legend").html("");
    if (mode === "fossil") {
      const box = lg.append("div").attr("class", "item").style("flex-direction", "column").style("align-items", "flex-start");
      box.append("div").attr("class", "ramp").selectAll("span").data(FOSSIL_COLORS).join("span")
        .attr("class", "swatch").style("background", (d) => d);
      box.append("div").attr("class", "ramp-labels").selectAll("span").data([0, ...FOSSIL_BINS, 100]).join("span")
        .text((d) => `${d}%`);
    } else {
      lg.selectAll("span.item").data(SOURCES).join("span").attr("class", "item")
        .html((d) => `<span class="swatch" style="background:${SOURCE_COLORS[d]}"></span>${SOURCE_LABELS[d]}`);
    }
    lg.append("span").attr("class", "item").html(`<span class="swatch" style="background:${NO_DATA}"></span>No data`);
  }

  // Animate the year label and colors through every in-between year so the change "flows"
  function goTo(target, opts = {}) {
    highlight = opts.highlight ?? [];
    asOf = opts.asOf ?? target;
    targetYear = target;
    zoomTo(opts.zoom ? highlight : []);
    if (ticker) ticker.stop();
    if (target === year) { render(); return; }
    const stepMs = 110;
    const dir = Math.sign(target - year);
    ticker = d3.interval(() => {
      year += dir;
      render();
      if (year === target) ticker.stop();
    }, stepMs);
  }

  function zoomTo(isos) {
    let next = d3.zoomIdentity;
    const feats = isos.map((i) => byIso.get(i)).filter(Boolean);
    if (feats.length) {
      const [[x0, y0], [x1, y1]] = path.bounds({ type: "FeatureCollection", features: feats });
      const k = Math.min(3, 0.35 / Math.max((x1 - x0) / W, (y1 - y0) / H));
      next = d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    }
    if (next.toString() === T.toString()) return;
    T = next;
    zoomG.transition().duration(900).ease(d3.easeCubicInOut).attr("transform", T.toString());
    renderPins();
  }

  function setMode(m) { mode = m; renderLegend(); render(); }

  renderLegend();
  render();
  return { goTo, setMode };
}
