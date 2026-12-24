# Governance model

Each controller founds its own civilization before day 1. It writes a constitution, sets up offices,
departments and courts, and can change all of them later. This page explains how those choices turn
into mechanics.

One rule shaped the design: **no form of government is declared better**. The engine never reads the
name of a system. It reads structure (who makes law, how leaders are chosen, how strong courts are)
and each choice has costs as well as benefits. The formulas below are modelling assumptions, not
findings from political science.

Code: `engine/src/governance/` and `engine/src/systems/institutions.js`.

## Founding

A model returns a founding document. The engine makes it valid and records every change it made, so
you can see what was asked for and what was accepted (Government page, Structure and Constitution).

Limits: 31 seats, 16 departments, 14 positions, 14 judges, a debt ceiling of at most 60% of GDP and an
income tax of at most 45%.

If a model gives no usable document, the town keeps the provisional administration: a plain
executive with three offices. The run records this. No other model writes a constitution for it.

## How law is made

| Mechanism | Days to decide | How it passes | Main cost |
|---|---|---|---|
| Executive decree | 1 | Always | Erodes constitutional fidelity when public support is under 42 |
| Council | 4 | Council share, partly driven by public support | Slower than a decree |
| Legislature | 5 + 0.3 per seat | Seats held by the governing side and opposition | Slowest with many seats; can say no |
| Referendum | 16 | Public support and turnout | 28 per resident for every vote |

A passed law takes effect 4 days later and a tax change 3 days later. Taxes go through whoever holds
the tax power in the constitution. Constitutional amendments use their own mechanism and threshold,
and every version is kept.

Public support starts at `50 + 0.35 * (approval - 50)` and moves by up to 30 points depending on the
law and on present conditions. A minimum wage is popular when poverty is high, for example.

There are 36 legal instruments. Each has effects, a daily cost of enforcement and, for some, a
conflict with rights such as expression or property. Effects scale with how well the law is obeyed.

## Choosing leaders and officials

Each person has an ability and an integrity from 0 to 100. The way a person is chosen sets the odds:

| Method | Ability (mean, sd) | Integrity (mean, sd) |
|---|---|---|
| Popular election | 55, 13 | 56, 13 |
| Legislative election | 57, 12 | 54, 12 |
| Merit appointment | 66, 9 | 54, 12 |
| Executive appointment | 58, 12 | 49, 14 |
| Hereditary | 51, 17 | 52, 17 |
| Council rotation | 53, 10 | 58, 10 |
| Sortition (by lot) | 47, 11 | 63, 9 |

**This table is the strongest assumption in the governance model.** Merit appointment gives able
people and sortition gives honest ones, and no method is best at both. If you disagree, change
`SELECTION` in `governance/people.js` and run the experiment again. Better pay raises both a little.

The draws come from a stream shared by all towns, so two towns that use the same method for the same
post on the same day get equally able people.

Terms end in a new selection. Offices without a term keep their holder until removal.

## Power, participation and accountability

```
participation        = franchise + how the leader is chosen + how the legislature is chosen
                       + assemblies, petitions, referendums
power concentration  = law-making mechanism + tax power + term limits
                       - courts, seats and local autonomy
transparency        -> open records, audits, freedom of expression, participation
accountability      -> 0.30 judicial independence + 0.26 participation + 0.20 transparency
                       + 0.14 (100 - concentration) + 0.16 audits
```

What follows from them:

- **Corruption** falls with accountability, transparency, integrity, good pay and working courts. It
  rises with concentrated power, long chains of command and heavy construction spending. It moves
  slowly, about 2% of the gap a day.
- **Administrative efficiency** depends mostly on staff compared with the load, then on ability,
  tools and continuity. Concentrated power helps a little. Open records slow work a little. More
  than three layers of hierarchy cost 3.2 points each.
- **Trust** follows transparency, low corruption, courts, participation and approval.

So a decree government acts fast and cheaply but tends to be more corrupt and less trusted. A
parliament is slower and has a larger payroll, but gains trust. Neither wins in every run.

## Departments

There are 21 public functions, such as health, energy and justice. For each one, delivery is:

```
(0.36 + 0.0062 * administrative efficiency) * (0.96 + 0.0042 * (ability of the head - 50))
```

A department with more than four functions loses 3.5% for each extra one. A function that no
department owns runs at 62%. Programme money is multiplied by this figure, so an incompetent
department wastes money even when nobody steals it.

## Courts and police

Judges clear a daily caseload. Independence comes from the constitution and the appointment method.
Independent courts can review laws, and strike one down when its conflict with a protected right is
too strong (rights cut times strength, plus protection, less 100, above 8).

Notable cases go through stages you can follow: registered, review, evidence, verdict, appeal and
enforcement. A corruption conviction removes the least honest official.

Crime depends on unemployment, inequality, police coverage and the courts. Police coverage is the
number of officers compared with residents, plus stations and equipment.

## Emergencies and defence

If the constitution allows it, a government can declare an emergency for a limited number of days.
That adds 4 points of administrative efficiency and takes 15 from rights and 10 from participation.
Constitutional fidelity falls each day it lasts.

Armed forces need a constitution that allows them. They raise security and cost money and workers.
The outside threat is low by default, so most towns do better without them. There is no war between
towns.

## Diplomacy

Towns see only public facts about each other: name, population, GDP per person, kind of government,
reputation, treaties and messages. They never see another town's treasury, score, plans, prompts or
decisions.

| Treaty | Effect |
|---|---|
| Trade | More exports and cheaper imports for both |
| Technology | Faster research spillover |
| Defence | More security; needs armed forces |
| Immigration | Easier movement between the towns |
| Environment | Shared limits on emissions |
| Non-aggression | Steadier relations and slightly better security |
| Resource | One side ships food daily at an agreed price |
| Investment | A loan from one town to the other at an agreed rate |

A proposal expires after 14 days. Relations run from 0 to 100 and drift back to 50. Sanctions cost the
target 11 points of trade access and the sender 5. A town that misses 10 days of an agreement breaks
it. Payments between towns must cancel out exactly, and the engine checks this daily.

## Institutional memory

At each decision a model sees its own notes, its earlier decisions with their results, how its
forecasts turned out and any rejected actions. That memory belongs to the town and is never shared.

## Comparing forms of government

One run cannot tell you that a form of government is better. It has one set of events and one
controller. Use Experiments with several seeds, and change only one thing at a time.
