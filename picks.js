// Section 0: the opening question. The reader picks the countries they think are keeping up.
import { NAMES, flagSrc } from "./util.js";

const d3 = window.d3;

export function createPicks({ order, onLock }) {
  const picked = new Set();
  let locked = false;

  const btns = d3.select("#pick-grid").selectAll("button").data(order).join("button")
    .attr("type", "button").attr("class", "pick-btn").attr("aria-pressed", "false")
    .html((iso) => `<img src="${flagSrc(iso)}" alt=""><span>${NAMES[iso]}</span><span class="tick">✓</span>`)
    .on("click", function (e, iso) {
      if (locked) return;
      if (picked.has(iso)) picked.delete(iso); else picked.add(iso);
      d3.select(this).classed("on", picked.has(iso)).attr("aria-pressed", picked.has(iso));
      d3.select("#pick-count").text(`${picked.size} picked`);
    });

  d3.select("#pick-lock").on("click", () => {
    locked = !locked;
    btns.classed("locked", locked);
    d3.select("#pick-lock").text(locked ? "Change my picks" : "Lock in my picks");
    d3.select("#pick-msg").text(locked
      ? `Locked in: ${picked.size ? [...picked].map((i) => NAMES[i]).join(", ") : "no country"}. We'll check your picks at the end.`
      : "");
    onLock?.(locked ? new Set(picked) : null);
  });

  return { get picked() { return locked ? new Set(picked) : null; } };
}
