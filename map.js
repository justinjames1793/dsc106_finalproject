// World map used twice: the full-world scrolling map, and the zoomed map in each country's story.
import {
  fossilColor, FOSSIL_COLORS, FOSSIL_BINS, NO_DATA, SOURCES, SOURCE_COLORS, SOURCE_LABELS,
  showTip, hideTip, fmt, mixBarHTML,
} from "./util.js";

const d3 = window.d3;
const topojson = window.topojson;

let clipCount = 0;

export function createMap({ el, legendEl, world, energy, focus = [], onSelect, width = 960, height = 500, yearLabel = true, isolate = false }) {
  const W = width, H = height;
  const features = topojson.feature(world, world.objects.countries).features
    .filter((f) => f.properties.name !== "Antarctica");
  const byIso = new Map(features.map((f) => [f.properties.iso3, f]));

  // Equal-area projection so country size on screen matches real area (no Mercator for choropleths)
  const projection = d3.geoEqualEarth().fitExtent([[6, 6], [W - 6, H - 6]], { type: "Sphere" });
  const path = d3.geoPath(projection);

  const svg = d3.select(el).append("svg").attr("viewBox", [0, 0, W, H]).attr("role", "img")
    .attr("aria-label", "Map of fossil fuel share of electricity");
  const clipId = `map-clip-${clipCount++}`;
  svg.append("clipPath").attr("id", clipId).append("rect").attr("width", W).attr("height", H);
  if (!isolate) svg.append("rect").attr("class", "sea").attr("width", W).attr("height", H);
  const zoomG = svg.append("g").attr("clip-path", `url(#${clipId})`).append("g");
  if (!isolate) zoomG.append("path").attr("class", "sphere").attr("d", path({ type: "Sphere" }));

  let year = 2000, mode = "fossil", highlight = [], T = d3.zoomIdentity, ticker = null;

  const countries = zoomG.append("g").selectAll("path").data(features).join("path")
    .attr("class", (d) => `country${focus.includes(d.properties.iso3) ? " focus" : ""}`)
    .attr("d", path)
    .on("mousemove", (event, d) => {
      const row = energy.get(d.properties.iso3)?.get(year);
      const src = row?.main_clean_source;
      showTip(event, `<div class="t-title">${d.properties.name} · ${year}</div>` +
        (row
          ? `<div>Fossil share of electricity: <strong>${fmt(row.fossil_share_elec)}</strong></div>` +
            `<div class="t-muted">Main clean source: ${src ? SOURCE_LABELS[src] : "none above 1%"}</div>` + mixBarHTML(row)
          : `<div class="t-muted">No data</div>`) +
        (onSelect && focus.includes(d.properties.iso3) ? `<div class="t-muted">Click to open its promises</div>` : ""));
    })
    .on("mouseleave", hideTip)
    .on("click", (event, d) => { if (onSelect && focus.includes(d.properties.iso3)) onSelect(d.properties.iso3); });

  // focus outlines on top so neighbors never hide them: a white halo under a dark line,
  // so the outline stands out on both light and dark fills
  const focusFeatures = features.filter((f) => focus.includes(f.properties.iso3));
  const halos = zoomG.append("g").selectAll("path").data(focusFeatures).join("path")
    .attr("d", path).attr("class", "focus-halo").attr("pointer-events", "none");
  const outlines = zoomG.append("g").selectAll("path")
    .data(features.filter((f) => focus.includes(f.properties.iso3))).join("path")
    .attr("d", path).attr("class", "focus-outline").attr("pointer-events", "none");

  const yearMark = yearLabel
    ? svg.append("text").attr("class", "year-mark").attr("x", 20).attr("y", H - 28).attr("pointer-events", "none")
    : null;

  function fill(d) {
    const row = energy.get(d.properties.iso3)?.get(year);
    if (!row) return NO_DATA;
    if (mode === "fossil") return row.fossil_share_elec == null ? NO_DATA : fossilColor(row.fossil_share_elec);
    return row.main_clean_source ? SOURCE_COLORS[row.main_clean_source] : NO_DATA;
  }

  function render() {
    if (yearMark) yearMark.text(year);
    // isolate mode (country stories): only the highlighted country is drawn
    countries.attr("fill", fill).classed("hl", (d) => !isolate && highlight.includes(d.properties.iso3))
      .classed("off", (d) => isolate && !highlight.includes(d.properties.iso3));
    outlines.classed("hl", (d) => !isolate && highlight.includes(d.properties.iso3))
      .classed("off", (d) => isolate);
    halos.classed("hl", (d) => !isolate && highlight.includes(d.properties.iso3))
      .classed("off", (d) => isolate);
  }

  function renderLegend() {
    if (!legendEl) return;
    const lg = d3.select(legendEl).html("");
    if (mode === "fossil") {
      const box = lg.append("div").attr("class", "item").style("flex-direction", "column").style("align-items", "flex-start");
      box.append("div").attr("class", "ramp").selectAll("span").data(FOSSIL_COLORS).join("span")
        .attr("class", "swatch").style("background", (d) => d);
      box.append("div").attr("class", "ramp-labels").selectAll("span").data([0, ...FOSSIL_BINS, 100]).join("span").text((d) => `${d}%`);
    } else {
      lg.selectAll("span.item").data(SOURCES).join("span").attr("class", "item")
        .html((d) => `<span class="swatch" style="background:${SOURCE_COLORS[d]}"></span>${SOURCE_LABELS[d]}`);
    }
    lg.append("span").attr("class", "item").html(`<span class="swatch" style="background:${NO_DATA}"></span>No data`);
    if (focus.length && !isolate) lg.append("span").attr("class", "item").html(`<span class="swatch outline-key"></span>10 largest economies`);
  }

  // Step the year one at a time so colors "flow" through every in-between year
  function goTo(target, opts = {}) {
    highlight = opts.highlight ?? highlight;
    if (ticker) ticker.stop();
    if (target === year || opts.instant) { year = target; render(); return; }
    const dir = Math.sign(target - year);
    ticker = d3.interval(() => {
      year += dir;
      render();
      if (year === target) ticker.stop();
    }, opts.stepMs ?? 110);
  }

  function zoomTo(isos, { duration = 900, maxScale = 4, pad = 0.55 } = {}) {
    let next = d3.zoomIdentity;
    const feats = isos.map((i) => byIso.get(i)).filter(Boolean);
    if (feats.length) {
      // the US and France include far-away territories; zoom to their mainland instead
      const MAIN = { USA: [[-125, 24], [-66, 50]], FRA: [[-5, 42], [8.5, 51.5]] };
      const boxes = isos.map((i) => (MAIN[i] ? MAIN[i].map((p) => projection(p)) : path.bounds(byIso.get(i))));
      const x0 = d3.min(boxes, (b) => Math.min(b[0][0], b[1][0])), x1 = d3.max(boxes, (b) => Math.max(b[0][0], b[1][0]));
      const y0 = d3.min(boxes, (b) => Math.min(b[0][1], b[1][1])), y1 = d3.max(boxes, (b) => Math.max(b[0][1], b[1][1]));
      const k = Math.min(maxScale, pad / Math.max((x1 - x0) / W, (y1 - y0) / H));
      next = d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    }
    T = next;
    zoomG.transition().duration(duration).ease(d3.easeCubicInOut).attr("transform", T.toString());
  }

  function setMode(m) { mode = m; renderLegend(); render(); }

  renderLegend();
  render();
  return { goTo, setMode, zoomTo, get year() { return year; } };
}
