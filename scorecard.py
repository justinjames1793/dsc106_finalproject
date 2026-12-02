"""Score every promise in data/promise_list.csv against the raw energy data.

Run from the repo root:
    python scorecard.py

Reads   data/promise_list.csv (hand-curated from Climate Policy Database descriptions)
        energy-data/owid-energy-data.csv
        policy_data/climate_policy_database_policies_export.csv
Writes  data/scorecard.csv       one row per promise, with the result
        data/promise_series.csv  the yearly values each promise is measured on (for the charts)
        data/country_scores.csv  one row per country: pass / fail

Rules (agreed by the team):
  - Deadline passed (target year <= 2024): met if the actual value is within 1 point of the target.
  - Deadline ahead: "ahead" if already reached in 2024, else project the 2019-2024 pace
    (straight-line slope) to the target year: "on pace" or "off pace".
  - A pledge the database lists as Ended before its target year counts as "withdrawn".
  - Kept = met, ahead or on pace. A country passes if at least 2/3 of its scored promises are kept.
"""
import numpy as np
import pandas as pd

LAST = 2024
TOL = 1.0
NAMES = {"USA": "United States", "CHN": "China", "JPN": "Japan", "DEU": "Germany", "IND": "India",
         "GBR": "United Kingdom", "FRA": "France", "ITA": "Italy", "BRA": "Brazil", "KOR": "South Korea"}

pr = pd.read_csv("data/promise_list.csv")
e = pd.read_csv("energy-data/owid-energy-data.csv")
e = e[e.iso_code.isin(NAMES)].set_index(["iso_code", "year"]).sort_index()
cpd = pd.read_csv("policy_data/climate_policy_database_policies_export.csv").set_index("policy_id")


def series(row):
    """The yearly values this promise is measured on."""
    d = e.loc[row.iso3]
    if row.calc == "level":
        s = d[row.metric]
    elif row.calc == "nonhydro":
        s = d["renewables_share_elec"] - d["hydro_share_elec"]
    elif row.calc == "nonhydro_energy":
        s = d["renewables_share_energy"] - d["hydro_share_energy"]
    elif row.calc == "change_pct":
        s = (d[row.metric] / d.loc[int(row.base_year), row.metric] - 1) * 100
    else:
        return None
    return s.loc[1990:LAST].dropna()


def ok(v, row):
    return v <= row.target + TOL if row.direction == "at_most" else v >= row.target - TOL


out = []
series_rows = []
for _, r in pr.iterrows():
    pol = cpd.loc[r.policy_id]
    rec = {
        "promise_id": r.promise_id, "iso3": r.iso3, "country": NAMES[r.iso3], "year_made": r.year_made,
        "short_label": r.short_label, "measure_group": r.measure_group, "metric": r.metric, "calc": r.calc,
        "direction": r.direction, "target": r.target, "target_year": r.target_year, "main": r.main,
        "include": r.include, "base_year": r.base_year, "policy_id": r.policy_id,
        "also_in": r.also_in if pd.notna(r.also_in) else "", "policy_title": pol.policy_title,
        "policy_status": pol.policy_status, "source_url": str(pol.reference).split()[0] if pd.notna(pol.reference) else "",
        "flag": r.flag if pd.notna(r.flag) else "", "note": r.note if pd.notna(r.note) else "",
    }
    if r.calc == "withdrawn":
        ended_early = pol.policy_status == "Ended" and pd.notna(pol.end_date) and pol.end_date > 2025
        rec.update(result="withdrawn" if ended_early else "not scored", deadline_passed=False)
        out.append(rec)
        continue

    s = series(r)
    series_rows.extend({"promise_id": r.promise_id, "year": int(y), "value": round(v, 2)}
                       for y, v in s.loc[2000:LAST].items())
    made = s.loc[:r.year_made].iloc[-1] if (s.index <= r.year_made).any() else np.nan
    rec["value_when_made"] = round(made, 1)
    rec["already_met_when_made"] = "yes" if pd.notna(made) and (
        made >= r.target if r.direction == "at_least" else made <= r.target) else "no"
    now = s.loc[LAST]
    rec["value_2024"] = round(now, 1)

    if r.target_year <= LAST:
        actual = s.loc[r.target_year]
        rec.update(deadline_passed=True, actual_at_deadline=round(actual, 1),
                   result="met" if ok(actual, r) else "missed")
        rec["gap_pts"] = round((actual - r.target) * (1 if r.direction == "at_least" else -1), 1)
    else:
        rec["deadline_passed"] = False
        reached = now >= r.target if r.direction == "at_least" else now <= r.target + TOL
        yrs = list(range(2019, LAST + 1))
        pace = np.polyfit(yrs, s.loc[yrs].values, 1)[0]
        proj = now + pace * (r.target_year - LAST)
        if r.calc != "change_pct":
            proj = float(np.clip(proj, 0, 100))
        # projection range: slowest and fastest 5-year pace since 2010
        wins = [np.polyfit(range(a, a + 6), s.loc[a:a + 5].values, 1)[0]
                for a in range(2010, LAST - 4) if s.loc[a:a + 5].notna().sum() == 6]
        lo, hi = (min(wins), max(wins)) if wins else (pace, pace)
        clip = (lambda v: float(np.clip(v, 0, 100))) if r.calc != "change_pct" else (lambda v: v)
        rec.update(pace_19_24=round(pace, 2), projected_at_deadline=round(proj, 1),
                   proj_low=round(clip(now + lo * (r.target_year - LAST)), 1),
                   proj_high=round(clip(now + hi * (r.target_year - LAST)), 1))
        rec["result"] = "ahead" if reached else ("on pace" if ok(proj, r) else "off pace")
        rec["gap_pts"] = round((proj - r.target) * (1 if r.direction == "at_least" else -1), 1)
    if r.include != "yes":
        rec["result_if_counted"] = rec["result"]
        rec["result"] = "not scored"
    out.append(rec)

sc = pd.DataFrame(out)
cols = ["promise_id", "iso3", "country", "year_made", "short_label", "measure_group", "target", "target_year", "base_year",
        "direction", "deadline_passed", "value_when_made", "already_met_when_made", "actual_at_deadline",
        "value_2024", "pace_19_24", "projected_at_deadline", "proj_low", "proj_high", "result", "gap_pts", "main", "include",
        "flag", "note", "result_if_counted", "metric", "calc", "policy_id", "also_in", "policy_title", "policy_status", "source_url"]
sc = sc[[c for c in cols if c in sc]]
sc.to_csv("data/scorecard.csv", index=False)
pd.DataFrame(series_rows).to_csv("data/promise_series.csv", index=False)

KEPT = {"met", "ahead", "on pace"}
scored = sc[sc.result != "not scored"]
rows = []
for iso, g in scored.groupby("iso3"):
    kept = g.result.isin(KEPT).sum()
    passed = g[g.deadline_passed == True]
    rows.append({
        "iso3": iso, "country": NAMES[iso], "scored": len(g), "kept": int(kept),
        "kept_share": round(kept / len(g), 2), "verdict": "pass" if kept / len(g) >= 2 / 3 else "fail",
        "deadline_passed": len(passed), "deadline_passed_met": int((passed.result == "met").sum()),
        "main_promises": "; ".join(g[g.main == "yes"].short_label),
    })
cs = pd.DataFrame(rows)
gdp = pd.read_csv("data/gdp.csv")
cs = cs.merge(gdp[gdp.year == 2024][["iso3", "gdp_usd_2015"]], on="iso3").sort_values("gdp_usd_2015", ascending=False)
cs["gdp_rank"] = range(1, len(cs) + 1)
cs.to_csv("data/country_scores.csv", index=False)

passed_all = scored[scored.deadline_passed == True]
print(f"Scored promises: {len(scored)} (not scored: {(sc.result == 'not scored').sum()})")
print(f"Deadline passed: {len(passed_all)}, met {int((passed_all.result == 'met').sum())} "
      f"= {(passed_all.result == 'met').mean():.0%}  -> 2/3 rule: "
      f"{'KEEPING' if (passed_all.result == 'met').mean() >= 2/3 else 'NOT KEEPING'}")
print(f"All scored kept: {scored.result.isin(KEPT).mean():.0%}")
print(cs[["gdp_rank", "country", "scored", "kept", "kept_share", "verdict", "deadline_passed", "deadline_passed_met"]].to_string(index=False))
