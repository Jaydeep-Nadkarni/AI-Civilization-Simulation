# Economic model

This is a stylised model of a small town. The equations are chosen to behave sensibly and to make
trade-offs real. They are **documented assumptions, not estimates from data**. Use the simulator to
compare decision makers under equal conditions, not to forecast a real place.

The code is the final word. Each section names the file that implements it, under `engine/src/`.
Every parameter, with unit, range and description, is listed on the Parameters page of the app and
defined in `registry/domains/`.

Two helpers appear throughout:

- `toward(x, target, speed) = x + (target - x) * speed`: a value closes a share of its gap each day.
- `saturate(spend, scale) = 1 - e^(-spend / scale)`: spending has diminishing returns.

## Money

`core/ledger.js`

Money moves between four sectors: treasury, households, firms and the outside world. Balances are
whole paise and every transfer is double entry, so the four balances always add up to the same
total. The town cannot create money. It can earn it, borrow it from outside or spend it.

| Opening balance | INR |
|---|---|
| Treasury | 10 crore |
| Households | 3.2 crore |
| Firms | 2.6 crore |
| Outside world | 100 crore |

Before day 0 each town runs 30 days under a provisional administration with calm weather, no
events, no births and no private building. That settles prices, stocks and employment. The four
balances are then reset to the opening values. All towns share this warm-up, so all start equal.

Opening conditions: GDP of about 14 crore a year, 1,000 residents, unemployment 11%, poverty 17%,
Gini 33, happiness 60, average household income 4.4 lakh a year, no debt, and a running deficit of
about 48,000 a day before any decision. Doing nothing is not free.

## Order of a day

`sim/simulation.js`

Decisions, then due policy changes, debt, public spending, law costs, population, labour, energy,
water, agriculture, productivity, industry, private investment, construction, consumer markets,
fees, prices, hazards, crises, health, education, environment, housing, transport, technology,
infrastructure, disaster readiness, safety, courts, law-making, institutions, society. The books
are then closed, totals are aggregated, invariants are checked and the score is computed.

A decision made after day *d* takes effect on day *d + 1* at the earliest, for every controller.

## Output and productivity

`systems/industry.js`, `sim/aggregate.js`

GDP is the sum of value added in agriculture, industry, commerce, construction, public services,
utilities, housing and transport. The reported figure is the 30-day mean times 365. Real GDP divides
by the price index.

```
TFP = 100 * (infrastructure / 60)^0.16 * (skilled share / 26)^0.20 * (health / 58)^0.12 * (technology / 40)^0.26
```

Output responds to staffing with an elasticity of 0.68, so half the staff produce more than half the
output.

**Industry** plans production to hold about 8 days of stock. It is limited by capacity, workers,
power, water and by how much material the transport system can bring in. Export demand has a price
elasticity of -1.5 and also depends on world demand, trade access and openness.

**Agriculture** multiplies limiting factors: labour, inputs, soil, pests, moisture and heat. The
worst factor dominates, as in real crops. Fields go through growth cycles and are harvested at the
end. Traders restock to 16 days of cover, and the state can hold a reserve above that.

## Labour

`systems/labour.js`

- Private demand for workers follows capacity, confidence, cash and a wage drag of
  `(real wage)^-0.35`, which a high minimum wage strengthens.
- At least 2.2% of the workforce is between jobs. Firms hire at most 35% of the available pool a day.
- Wages follow a Phillips curve: slope 1.1 around a natural unemployment rate of 6%, plus 0.75 of
  expected inflation.
- Public jobs have fixed pay scales times the public wage multiplier. Doctors, nurses, teachers,
  engineers and scientists must be skilled, and skills come from schools, training and migration.

## Construction

`systems/construction.js`

Crews are the main limit on growth. Construction workers are capped at about 14% of the labour
force, around 60 people, while the queue of ordered work often asks for several times that. Public
projects are served first, by priority. **Private builders can always hire up to 35% of the crews**,
because they pay wages too and the state cannot employ every builder. Without that rule, private
building stopped entirely whenever a government kept a long list of projects.

Speed also depends on weather, administrative efficiency, supply disruption and laws. Spending is
40% value added in the town and the rest is materials.

Private firms start projects by rule (homes when vacancy is low, shops when services are full, and
so on). The chance rises with confidence squared and with cheap credit, open permits and incentives.

## Households and prices

`systems/households.js`

- Households spend 80% of their 14-day average income plus a small share of savings (0.11% a day),
  with a subsistence floor of 62 per person a day.
- Food comes first, with a price elasticity of -0.16. The rest goes 40% to goods and 60% to services.
- The share of goods bought locally depends on relative price, openness and the import tariff.
  Tariffs above 8% and corruption both cause smuggling, which pays no tax.
- Firms pay out 72% of net profit when they have a cash cushion.

The price index weights food 0.30, goods 0.20, services 0.27, rent 0.14 and utilities 0.09. Food
prices rise as stocks fall below 16 days of cover. Goods prices follow unit cost plus a markup.
Inflation compares with a year ago; the year before the founding is assumed to have had 4%.

```
expected inflation -> 0.55 * 4 + 0.25 * inflation + 0.20 * (30-day price change, annualised)
```

## Public finance

`systems/fiscal.js`

Revenue comes from income, business, consumption, property and import taxes, plus fees and utility
tariffs. Food pays half the consumption tax.

Collection falls as the total burden rises, which gives a Laffer curve in effect:

```
load = 0.9 * income + 0.7 * business + 1.0 * consumption + 5 * property     (rates in %)
compliance -> 97 - 0.55 * max(0, load - 12) * (0.35 + load / 90)
              - 0.12 * corruption + 0.10 * (trust - 50) + 0.12 * (admin efficiency - 55)
```

Programme money goes 50% to households, 22% to local firms and 28% outside the town. Upkeep of
public buildings goes 60% to local firms and 40% to imported parts. Corruption takes a share of
programme and building money before it does any good.

```
credit rating -> 82 - 0.75 * debt/GDP - 0.55 * max(0, 60 - days of cash) + balance term (-14 to +10)
                 + 0.18 * (stability - 55) - 0.25 * debt service
interest rate  = world rate + 0.075 * (100 - rating) + 0.11 * max(0, debt/GDP - 25)
```

Borrowing stops at 60% of GDP, or lower if the constitution says so, and the limit shrinks with the
rating. A loan that cannot be repaid rolls over for 90 days at 3 points more, and the rating drops
by 18.

## Utilities

`systems/utilities.js`

**Energy** uses renewables first, then thermal plants, then the outside grid. If supply falls short,
power is cut in this order: industry, commerce, farms, homes, public services. Demand has a price
elasticity of -0.22. **Water** comes from a reservoir filled by rain and from groundwater that can be
overdrawn. Its price elasticity is -0.18.

## Health, education, technology, environment

`systems/services.js`

- **Health.** Residents are susceptible, infected or immune. Transmission rises with crowding and
  outbreaks and falls with sanitation and prevention. Immunity lasts 540 days on average. Access is
  the smaller of beds and staff, times medicine and power.
- **Education.** Enrolment depends on places, teachers and poverty. Quality moves slowly and literacy
  much more slowly, so school spending pays off late.
- **Technology.** Research takes about 60 days to turn into level gains. Openness brings some
  knowledge in from outside.
- **Environment.** Pollution is a stock that decays. Regulation cuts emissions and costs industry.

## People and society

`systems/population.js`, `systems/society.js`

Residents are held in five age groups (92, 198, 322, 290 and 98 people at the start). Births, deaths
and ageing are daily draws. Arrivals follow the town's attraction:
`e^((attraction - 50) / 100 * 3.4)` times a base of 8.5% a year, limited by vacant homes.

Income is spread lognormally within each job group (sd 0.38), and 7% of adults own firms and receive
75% of dividends. The poverty line is 152 a person a day in opening prices. Gini and poverty come
from this distribution rather than being set directly.

Happiness moves 4% a day toward a weighted mean of satisfaction with income (0.25), health (0.16),
safety (0.14), housing (0.13), food (0.12), environment (0.10) and freedom (0.10), less a penalty
for a tax burden above 14% of GDP.

## World events

`events/`

The schedule for the year is drawn from the seed before day 1: at most two events of a kind, and none
in the first 12 days. Some events raise the chance of others. The hazard is the same for every town.
The harm depends on what each town has exposed and how it prepared. Opportunities cost the same for
all and must be taken up by a decision. Local crises such as fires and industrial accidents depend
on each town's own conditions.

## Score

`analytics/kpi.js`

Fifteen measures are mapped to 0-100 and averaged with these default weights, which can be changed
when a run is created:

| Measure | Weight | Measure | Weight |
|---|---|---|---|
| GDP | 3 | Population growth | 3 |
| GDP growth | 10 | Health | 8 |
| GDP per person | 8 | Education | 7 |
| Treasury | 7 | Infrastructure | 7 |
| Employment | 8 | Happiness | 8 |
| Household income | 8 | Environment | 6 |
| Poverty | 8 | Resilience | 4 |
| Inflation | 5 | | |

Penalties are then taken off for debt above 30% of GDP, inflation above 8%, poverty above 25%,
unemployment above 14%, environment below 35, food security below 45 and health below 35. Each is
capped at 8 points, or 10 for debt.

```
final score = 0.7 * mean of the last 30 days + 0.3 * mean of the whole year
```

A last-day sprint cannot decide it, and neither can a good start.

## Checks

`sim/invariants.js`

Every day the engine checks that money adds up, payments between towns cancel out, people are whole
and non-negative, and no value is missing or infinite. A violation stops the run instead of letting a
wrong number through.

## Known simplifications

- One representative firm per sector. Firms do not go bankrupt one by one.
- No banks. Credit is a rate and an outside lender.
- Residents are counts by age and occupation, not individual agents.
- The town takes world prices as given.
- One year is short. Schooling, research and forests pay off mostly after the run ends, so the score
  undervalues them. Population growth is mostly migration.
- Sizes are compressed so that one year of building visibly changes a town of 1,000 people.
- Growth of 50-80% in a year is far above any real economy. The town starts with idle labour and cash
  equal to most of a year's GDP, and the model lets it put both to work quickly.
