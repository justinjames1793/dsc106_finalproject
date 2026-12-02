# Promises vs. Pace — project data

The scrollytelling page follows ten focus economies from 2000 through 2024. The team plan supplies the country selection. A GDP ranking year and ranking method have yet to be documented. Describe them as the ten focus countries until that choice is sourced.

## Rebuild

Place the notebook beside the five supplied CSVs and run it from top to bottom with Python, pandas and NumPy. It downloads the full legacy OWID energy file on the first run and reuses that copy on later runs. Review the outputs in `review/data/` before copying them to the site's `data/` directory. The separate map asset `world-110m.json` must join on its ISO3 property. The notebook validates the supplied tables and rebuilds pace. The team's original prep_data.py, map file, raw World Bank download and raw Climate Policy Database export were unavailable for this audit.

## Data contract

| Output | Rows | Unit of observation and coverage |
|---|---:|---|
| energy.csv | 250 | One country-year, 2000–2024. Electricity shares are percentages rounded to one decimal. Population is people and primary fossil fuel consumption is TWh. |
| gdp.csv | 260 | One country-year, 2000–2025. GDP is constant 2015 US dollars. Per-capita values are blank for all ten countries in 2025. |
| policies.csv | 230 | One database policy per policy_id, 1977–2026. Year denotes the policy year. |
| pace.csv | 40 | One country and electricity metric. Slopes use percentage points per year. The 2030 columns are projected percentages. |
| promises.csv | 5 | One hand-entered target or deadline. Each links to a policy using iso3 and policy_id. |

Country codes are BRA, CHN, DEU, FRA, GBR, IND, ITA, JPN, KOR and USA. ISO3 plus year identifies a row in each annual table. Empty means unavailable. For the wealth scatter, use the 2015 and 2024 country-level GDP and fossil TWh values. The electricity shares have a different denominator from the TWh measure.

## What the audit found

- All 250 focus energy country-years match OWID on all four uploaded indicators within 0.000501 percentage points. The notebook displays five checks per country. The full release also supplies gas, oil, nuclear, hydro, wind, solar, other renewables including bioenergy, population and fossil consumption. The leading clean source uses the largest unrounded component among hydro, solar, wind, nuclear and other renewables. Its output labels are lowercase.
- Nine increased renewable electricity share between 2000 and 2024. Brazil went from 89.5% to 87.3%. All ten increased between 2015 and 2024. Seven had higher real GDP and lower fossil TWh in 2024 than in 2015. China, India and South Korea increased fossil TWh. Brazil and Italy both round to $2.03 trillion in 2024 using constant 2015 dollars.
- The policy file contains 224 records dated 2000–2026 and 211 dated 2000–2024. Category values include other, renewables_target, emissions_target and paris_pledge. Count policies for a policy caption and count hand-coded targets separately. The source has 76 blank end years and 27 blank descriptions.
- Five starter targets cover four countries and link to four policies. Germany has two deadlines under one policy ID. Every verified flag is no. The US emissions target has measurable=no and a recorded withdrawal year of 2025. Use its database status separately from measured outcomes. The UK unabated-coal target uses total coal share as a proxy. Energy observations stop in 2024.
- The projection fits an ordinary least-squares line to each inclusive period and extends its slope from the observed 2024 level. The 2030 middle extends 2019–2024. The range extends the minimum and maximum five-year slopes starting in 2010 through 2019. Bounds are clipped to 0–100. The team's one-percentage-point tolerance is directional. For an at_least target use value ≥ target − 1. For at_most use value ≤ target + 1. Compare observed values in the deadline year for met status. Label comparisons involving a projection as on/off pace and evaluate it for the actual target year. Withdrawals use the recorded year.
- Keep the before/after policy hypothesis provisional. Target verification and main-promise selection are incomplete, and a change in slope alone cannot establish policy impact.

## Sources

Energy data are from Our World in Data and its underlying providers, including Ember and the Energy Institute. The notebook uses the legacy release whose columns match the supplied extract. Credit OWID and the underlying data providers. Retain the upstream energy README for its detailed attribution and methodology. [Legacy energy CSV](https://owid-public.owid.io/data/energy/owid-energy-data.csv) · [Legacy codebook](https://github.com/owid/energy-data/blob/master/owid-energy-codebook.csv) · [OWID source documentation](https://github.com/owid/energy-data)

World Bank GDP and Climate Policy Database provenance follow the team plan. Record the team's original download URLs, indicator IDs and retrieval dates when available. Policy-level source links are in policies.csv and promises.csv. The OWID-specific license information applies only within its stated scope.

Energy reference SHA-256 for this run: `266f2e2baad7975351bc9bb4aa061d22b1da9fe4c47d51d2ac6071e01e171f76`.
