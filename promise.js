// Section 2b: promise vs. pace for one country and one promise.
import { STATUS, METRIC_LABELS, LAST_YEAR, scorePromise, projectedAt, showTip, hideTip, fmt } from "./util.js";

const d3 = window.d3;
const W = 860, H = 400, M = { top: 28, right: 150, bottom: 74, left: 48 };
const X_END = 2030;
const CATEGORY_LABELS = {
  paris_pledge: "Paris pledges (NDCs)",
  renewables_target: "Renewable energy targets",
  emissions_target: "Emissions targets",
  other: "Other plans",
};

export function createPromiseChart({ energy, pace, promises, policies, names }) {
  const countries = [...new Set(promises.map((p) => p.iso3))];
  let iso = countries[0];
  let promiseIdx = 0;
  const shownCategories = new Set(Object.keys(CATEGORY_LABELS));

  const x = d3.scaleLinear().domain([2000, X_END]).range([M.left, W - M.right]);
  const y = d3.scaleLinear().domain([0, 100]).range([H - M.bottom, M.top]); // always 0-100: never truncate a share
  const line = d3.line().defined((d) => d.value != null).x((d) => x(d.year)).y((d) => y(d.value));

  const svg = d3.select("#promise-chart").append("svg").attr("viewBox", [0, 0, W, H]);
  svg.append("g").attr("class", "grid").attr("transform", `translate(${M.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickSize(-(W - M.left - M.right)).tickFormat(""));
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - M.bottom})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")).ticks(7));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${M.left},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat((d) => `${d}%`));
  const yTitle = svg.append("text").attr("class", "axis-title").attr("x", M.left).attr("y", M.top - 10);
  svg.append("text").attr("class", "axis-title").attr("x", M.left).attr("y", H - 4).text("↑ Each square is a policy in the database, by year. Hover for details.");

  const wedge = svg.append("path").attr("class", "wedge");
  const projMid = svg.append("path").attr("class", "proj-mid");
  const projLabel = svg.append("text").attr("class", "annot muted");
  const madeLine = svg.append("line").attr("class", "made-line");
  const madeLabel = svg.append("text").attr("class", "annot muted");
  const actual = svg.append("path").attr("class", "line-actual");
  const endLabel = svg.append("text").attr("class", "annot");
  const target = svg.append("path").attr("class", "target").attr("d", d3.symbol(d3.symbolDiamond, 120)());
  const targetLabel = svg.append("text").attr("class", "annot");
  const ticksG = svg.append("g");
  const hoverRule = svg.append("line").attr("class", "hover-rule").attr("y1", M.top).attr("y2", H - M.bottom).style("display", "none");
  const hoverDot = svg.append("circle").attr("class", "hover-dot").attr("r", 5).style("display", "none");

  // ---------- controls ----------
  function renderButtons() {
    d3.select("#country-buttons").selectAll("button").data(countries).join("button")
      .attr("type", "button").classed("active", (d) => d === iso).text((d) => names.get(d) ?? d)
      .on("click", (e, d) => select(d));
    const list = promises.filter((p) => p.iso3 === iso);
    d3.select("#promise-buttons").selectAll("button").data(list).join("button")
      .attr("type", "button").classed("active", (d, i) => i === promiseIdx).text((d) => d.short_name)
      .on("click", (e, d) => { promiseIdx = list.indexOf(d); render(); });
  }

  d3.select("#policy-filter").selectAll("label").data(Object.entries(CATEGORY_LABELS)).join("label")
    .html(([k, label]) => `<input type="checkbox" value="${k}" checked> ${label}`)
    .select("input").on("change", (e) => {
      if (e.target.checked) shownCategories.add(e.target.value); else shownCategories.delete(e.target.value);
      renderTicks();
    });

  // ---------- render ----------
  function current() { return promises.filter((p) => p.iso3 === iso)[promiseIdx]; }

  function render() {
    renderButtons();
    const p = current();
    const name = names.get(iso) ?? iso;
    const metric = p.measurable === "yes" ? p.metric : "renewables_share_elec";
    yTitle.text(`${name}: ${METRIC_LABELS[metric].toLowerCase()}${p.measurable === "yes" ? "" : " (shown for context)"}`);
    d3.select("#promise-title").text(`Promise vs. pace: ${name}`);

    const series = [...energy.get(iso).values()].map((d) => ({ year: d.year, value: d[metric] })).sort((a, b) => a.year - b.year);
    actual.datum(series).transition().duration(500).attr("d", line);
    const last = series.filter((d) => d.value != null).at(-1);
    endLabel.transition().duration(500).attr("x", x(last.year) - 4).attr("y", y(last.value) - 10)
      .attr("text-anchor", "end").text(`${last.year}: ${fmt(last.value)}`);

    // projection wedge: slowest -> fastest 5-year pace since 2010; dashed = 2019-24 pace
    const pr = pace.get(`${iso}|${metric}`);
    if (pr) {
      const area = [
        { year: LAST_YEAR, lo: pr.value_2024, hi: pr.value_2024 },
        { year: X_END, lo: pr.proj2030_low, hi: pr.proj2030_high },
      ];
      wedge.datum(area).transition().duration(500)
        .attr("d", d3.area().x((d) => x(d.year)).y0((d) => y(d.lo)).y1((d) => y(d.hi)));
      projMid.datum([{ year: LAST_YEAR, value: pr.value_2024 }, { year: X_END, value: pr.proj2030_mid }])
        .transition().duration(500).attr("d", line);
      projLabel.transition().duration(500).attr("x", x(X_END) + 6).attr("y", y(pr.proj2030_mid) + 4)
        .text(`2030 at recent pace: ${fmt(pr.proj2030_mid)}`);
    }

    // the promise
    madeLine.transition().duration(500).attr("x1", x(p.year_made)).attr("x2", x(p.year_made))
      .attr("y1", M.top).attr("y2", H - M.bottom);
    madeLabel.transition().duration(500).attr("x", x(p.year_made) + 4).attr("y", M.top + 12).text(`Promise made ${p.year_made}`);
    if (p.measurable === "yes") {
      target.style("display", null).transition().duration(500)
        .attr("transform", `translate(${x(p.target_year)},${y(p.target_value)})`);
      const right = x(p.target_year) > W - M.right - 40;
      targetLabel.style("display", null).transition().duration(500)
        .attr("x", x(p.target_year) + (right ? -10 : 10)).attr("y", y(p.target_value) + (p.target_value < 8 ? -12 : 4))
        .attr("text-anchor", right ? "end" : "start")
        .text(`Promise: ${p.direction === "at_most" ? "≤ " : ""}${p.target_value}% by ${p.target_year}`);
    } else {
      target.style("display", "none");
      targetLabel.style("display", "none");
    }

    renderStatus(p);
    renderTicks();
  }

  function renderStatus(p) {
    const s = scorePromise(p, energy, pace, 2026);
    const st = STATUS[s];
    const series = energy.get(p.iso3);
    let why = "";
    if (s === "met" || s === "missed") {
      why = `It reached ${fmt(series.get(p.target_year)?.[p.metric])} in ${p.target_year}.`;
    } else if (s === "ahead") {
      why = `It was already at ${fmt(series.get(LAST_YEAR)?.[p.metric])} in ${LAST_YEAR}, ahead of the ${p.target_year} deadline.`;
    } else if (s === "on_pace" || s === "off_pace") {
      why = `At its 2019–2024 pace it reaches about ${fmt(projectedAt(p, energy, pace, p.target_year))} by ${p.target_year}.`;
    } else if (s === "withdrawn") {
      why = `Withdrawn in ${p.withdrawn_year}. The policy database lists it as Ended, though its target year is ${p.target_year}. Our data cannot measure an emissions target, so the chart shows renewables for context.`;
    } else {
      why = "Our data cannot measure this promise.";
    }
    d3.select("#promise-status").html(
      `<span class="badge" style="background:${st.color}">${st.icon} ${st.label}</span>` +
      `<p><strong>${p.promise_text}</strong> (promised ${p.year_made}). ${why}` +
      (p.verified !== "yes" ? ` <span class="t-muted" style="color:#666">· target not yet verified</span>` : "") + `</p>`);
  }

  function renderTicks() {
    const p = current();
    const list = policies.filter((d) => d.iso3 === iso && shownCategories.has(d.category) && d.year >= 2000 && d.year <= X_END);
    // stack ticks that share a year so none overlap
    const count = new Map();
    const placed = list.map((d) => {
      const k = count.get(d.year) ?? 0;
      count.set(d.year, k + 1);
      return { ...d, row: k };
    });
    ticksG.selectAll("rect")
      .data(placed, (d) => d.policy_id)
      .join("rect")
      .attr("class", (d) => `policy-tick${d.policy_id === p.policy_id ? " is-promise" : ""}`)
      .attr("x", (d) => x(d.year) - 3).attr("width", 6).attr("height", 6).attr("rx", 1)
      .attr("y", (d) => H - M.bottom + 28 + Math.min(d.row, 4) * 8)
      .on("mousemove", (event, d) => showTip(event,
        `<div class="t-title">${d.title} (${d.year})</div>` +
        `<div class="t-muted">${CATEGORY_LABELS[d.category]} · ${d.binding} · status: ${d.status}</div>` +
        `<div>${d.description}${d.description.length >= 280 ? "…" : ""}</div>`))
      .on("mouseleave", hideTip);
  }

  // crosshair readout on the actual line
  svg.append("rect").attr("x", M.left).attr("y", M.top).attr("width", x(LAST_YEAR) - M.left).attr("height", H - M.top - M.bottom)
    .attr("fill", "transparent")
    .on("mousemove", (event) => {
      const p = current();
      const metric = p.measurable === "yes" ? p.metric : "renewables_share_elec";
      const yr = Math.round(x.invert(d3.pointer(event)[0]));
      const v = energy.get(iso)?.get(yr)?.[metric];
      if (v == null) return;
      hoverRule.style("display", null).attr("x1", x(yr)).attr("x2", x(yr));
      hoverDot.style("display", null).attr("cx", x(yr)).attr("cy", y(v));
      showTip(event, `<div class="t-title">${yr}</div><div>${METRIC_LABELS[metric]}: <strong>${fmt(v)}</strong></div>`);
    })
    .on("mouseleave", () => { hoverRule.style("display", "none"); hoverDot.style("display", "none"); hideTip(); });

  function select(code) {
    if (!countries.includes(code)) return false;
    iso = code;
    promiseIdx = 0;
    render();
    return true;
  }

  render();
  return { select };
}
