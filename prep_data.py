"""Build every file in data/ that the site reads (see the data contract in the team doc).

Run from the repo root:
    python prep_data.py

Inputs (raw, committed to the repo):
    energy-data/owid-energy-data.csv                      Our World in Data energy
    API_NY.GDP.MKTP.KD_DS2_en_csv_v2_64492.csv           World Bank GDP (constant 2015 US$)
    policy_data/climate_policy_database_policies_export.csv  Climate Policy Database
    data/promise_list.csv                                 hand-curated promises (scored by scorecard.py)

Outputs:
    data/energy.csv    one row per country-year, 2000-2024
    data/gdp.csv       one row per country-year, 2000-2025
    data/policies.csv  one row per policy, 10 focus countries
    data/pace.csv      one row per country x metric (pace + 2030 projection range)
"""
import os
import numpy as np
import pandas as pd

YEAR_MIN, YEAR_MAX = 2000, 2024
FOCUS = ["USA", "CHN", "JPN", "DEU", "IND", "GBR", "FRA", "ITA", "BRA", "KOR"]
os.makedirs("data", exist_ok=True)

# ---------------------------------------------------------------- energy.csv
e = pd.read_csv("energy-data/owid-energy-data.csv")
e = e[e.iso_code.str.len().eq(3) & ~e.iso_code.str.startswith("OWID", na=True)]
e = e[e.year.between(YEAR_MIN, YEAR_MAX)].copy()

e["bio_other_share_elec"] = e[["biofuel_share_elec", "other_renewables_share_elec"]].sum(axis=1, min_count=1)
SHARE_COLS = ["fossil", "low_carbon", "renewables", "coal", "gas", "oil",
              "nuclear", "hydro", "wind", "solar", "bio_other"]
CLEAN = ["hydro", "wind", "solar", "nuclear", "bio_other"]


def main_clean(row):
    vals = row[[f"{c}_share_elec" for c in CLEAN]]
    if vals.isna().all() or (vals.max() or 0) < 1:  # under 1% of electricity: no meaningful clean source
        return ""
    return vals.idxmax().replace("_share_elec", "")


e["main_clean_source"] = e.apply(main_clean, axis=1)
energy = e.rename(columns={"iso_code": "iso3", "fossil_fuel_consumption": "fossil_consumption_twh"})
energy = energy[["iso3", "country", "year"] + [f"{c}_share_elec" for c in SHARE_COLS]
                + ["main_clean_source", "fossil_consumption_twh", "population"]]
energy = energy.dropna(subset=["fossil_share_elec", "renewables_share_elec"], how="all")
energy.round(1).to_csv("data/energy.csv", index=False)
print("energy.csv", energy.shape, "countries:", energy.iso3.nunique())

# ---------------------------------------------------------------- gdp.csv
g = pd.read_csv("API_NY.GDP.MKTP.KD_DS2_en_csv_v2_64492.csv", skiprows=4)
years = [str(y) for y in range(2000, 2026)]
g = g.melt(id_vars=["Country Code"], value_vars=years, var_name="year", value_name="gdp_usd_2015")
g = g.rename(columns={"Country Code": "iso3"}).dropna(subset=["gdp_usd_2015"])
g["year"] = g.year.astype(int)
g = g[g.iso3.isin(energy.iso3.unique())]  # drops World Bank aggregates like "WLD", "EUU"
pop = energy[["iso3", "year", "population"]]
g = g.merge(pop, on=["iso3", "year"], how="left")
g["gdp_per_capita"] = (g.gdp_usd_2015 / g.population).round(0)
g[["iso3", "year", "gdp_usd_2015", "gdp_per_capita"]].round(0).to_csv("data/gdp.csv", index=False)
print("gdp.csv", g.shape)

# ---------------------------------------------------------------- policies.csv
p = pd.read_csv("policy_data/climate_policy_database_policies_export.csv")
p = p[(p.jurisdiction == "Country") & p.country_iso.isin(FOCUS)].copy()
instr = p.policy_instrument.fillna("")
ptype = p.policy_type.fillna("")
title = p.policy_title.fillna("")
keep = (ptype.str.contains("Renewables") & instr.str.contains("target", case=False)) | \
       title.str.contains(r"Nationally Determined|\bINDC\b|\bNDC\b|coal", case=False, regex=True)
# always keep policies that a hand-curated promise points to
promise_ids = []
if os.path.exists("data/promise_list.csv"):
    pl = pd.read_csv("data/promise_list.csv")
    promise_ids = list(pl.policy_id) + [int(x) for a in pl.also_in.dropna() for x in str(a).split(";") if x]
keep = keep | p.policy_id.isin(promise_ids)
p = p[keep & p.decision_date.notna()]


def category(row):
    t, s = str(row.policy_title), str(row.policy_instrument).lower()
    if any(k in t for k in ["Nationally Determined", "INDC", "NDC"]):
        return "paris_pledge"
    if "renewable energy target" in s:
        return "renewables_target"
    if "ghg reduction target" in s:
        return "emissions_target"
    return "other"


def binding(s):
    s = str(s).lower()
    if "legally binding" in s:
        return "binding"
    if "non-binding" in s:
        return "non-binding"
    return "not stated"


pol = pd.DataFrame({
    "policy_id": p.policy_id,
    "iso3": p.country_iso,
    "year": p.decision_date.astype(int),
    "title": p.policy_title,
    "instrument": p.policy_instrument,
    "category": p.apply(category, axis=1),
    "binding": p.policy_instrument.map(binding),
    "status": p.policy_status,
    "end_year": p.end_date,
    # "Ended" before its own end year = a promise dropped early. CHECK BY HAND before using in the story.
    "ended_early": np.where((p.policy_status == "Ended") & (p.end_date > 2025), "yes", "no"),
    "description": p.policy_description.fillna("").str.replace(r"\s+", " ", regex=True).str.slice(0, 280),
    "source_url": p.reference.fillna("").str.split().str[0],
})
pol.sort_values(["iso3", "year"]).to_csv("data/policies.csv", index=False)
print("policies.csv", pol.shape, pol.groupby("iso3").size().to_dict())

# ---------------------------------------------------------------- pace.csv
# pace = slope of a straight-line fit, in percentage points per year
METRICS = ["renewables_share_elec", "low_carbon_share_elec", "coal_share_elec", "fossil_share_elec"]


def slope(s, a, b):
    s = s.loc[a:b].dropna()
    return np.polyfit(s.index, s.values, 1)[0] if len(s) >= (b - a) else np.nan


rows = []
for iso, d in energy.groupby("iso3"):
    d = d.set_index("year")
    for m in METRICS:
        s = d[m]
        if s.loc[2015:2024].notna().sum() < 9:
            continue
        v24 = s.get(2024, np.nan)
        p1924 = slope(s, 2019, 2024)
        windows = [slope(s, a, a + 5) for a in range(2010, 2020)]  # every 5-year window since 2010
        windows = [w for w in windows if not np.isnan(w)]
        proj = lambda r: float(np.clip(v24 + 6 * r, 0, 100))  # 2024 -> 2030 is 6 years
        rows.append({
            "iso3": iso, "metric": m, "value_2024": v24,
            "pace_05_15": slope(s, 2005, 2015), "pace_15_24": slope(s, 2015, 2024), "pace_19_24": p1924,
            "proj2030_low": proj(min(windows)) if windows else np.nan,
            "proj2030_mid": proj(p1924),
            "proj2030_high": proj(max(windows)) if windows else np.nan,
        })
pace = pd.DataFrame(rows).round(2)
pace.to_csv("data/pace.csv", index=False)
print("pace.csv", pace.shape)
