# Maison Vill-Wick

A fictional premium jewelry e-commerce brand with an integrated analytics
platform, built as a data analytics portfolio project.

> **Demo notice.** Maison Vill-Wick is a fictional brand. All customers,
> orders, sessions, prices and events are simulated. Nothing here is real
> business data.

## Business problem

A jewelry retailer needs to know what drives revenue and margin, where
shoppers drop out, and how pricing and promotions change results. The analytics
in this project are built to answer questions such as:

- Which products, categories, metals and price tiers drive revenue and margin?
- Where do shoppers leave the funnel, and why do carts get abandoned?
- How do metal price changes and repricing affect margin over time?
- Which sets and promotions perform best?

Findings will be added here once the analysis exists. Until then, this section
is intentionally empty of results.

## Tech stack

| Area | Tool | Status |
|---|---|---|
| Storefront | React, Vite, Tailwind | Planned |
| Database | Supabase (PostgreSQL) | Schema and seed data built |
| Event tracking | OpenPanel, with a copy written to Supabase | Planned |
| Data generation | Python simulator (seeded, reproducible) | Built. 100,000-session dataset loaded |
| Analytics models | SQL views in a star schema | Built. 7 dimension and 8 fact views, 56 data tests |
| Dashboards | In-site pages in the admin site, reading the analytics views | Planned |

## Project status

Work follows milestones M0 to M9, tracked as GitHub milestones.

- **M0, planning:** scope baseline v1.0 signed off.
- **M1, data foundation:** database schema (27 tables), catalog and simulated metal price seed data, and the simulator specification are done. Row level security policies are written with the storefront in M2.
- **M4, simulator and historical load:** done. The simulator generated 24 months of data (100,000 planned sessions, 102,041 including bots, 1,334 orders) with a fixed seed, passed its validation checks, and loaded into Supabase at 219 MB. The planted patterns are recorded in `simulator/ground_truth.json`, which stays unopened until the findings are written.

- **M5, analytics layer:** done. A star schema of SQL views (7 dimensions, 8 facts) sits between the raw tables and the dashboards. It contains no personal data, and 56 data tests plus a comparison against the simulator's own records confirm the numbers. See [Analytics views](docs/analytics-views.md).

Build order: M0, M1, M4, M5, M2, M6, M3, then M7 to M9. Next is M2, the storefront.

## Documentation

- [Project blueprint](docs/blueprint.md): scope, milestones, decisions and open items. This is the source of truth.
- [Data dictionary](docs/data-dictionary.md): every table, column, event and analytics view.
- [Simulator specification](docs/simulator-spec.md): how the 24 months of synthetic data are generated, with the assumptions and planted patterns.
- [Analytics views](docs/analytics-views.md): each view, which view answers which metric, the rules behind the numbers, and the known limits.

More documents are added to `docs/` as they are finished.

## Credits and license

Code is released under the MIT license (see [LICENSE](LICENSE)). Outside
assets and their licenses are listed in [CREDITS.md](CREDITS.md).
