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
| Data generation | Python simulator (seeded, reproducible) | Planned |
| Analytics models | SQL views in a star schema | Planned |
| Dashboards | Power BI Desktop | Planned |

## Project status

Work follows milestones M0 to M9, tracked as GitHub milestones.

- **M0, planning:** scope baseline v1.0 signed off.
- **M1, data foundation:** database schema (27 tables), catalog and simulated metal price seed data, and the simulator specification are done. Row level security policies are written with the storefront in M2.

Build order: M0, M1, M4, M5, M6, then M2 and M3, then M7 to M9.

## Documentation

- [Project blueprint](docs/blueprint.md): scope, milestones, decisions and open items. This is the source of truth.
- [Data dictionary](docs/data-dictionary.md): every table, column, event and analytics view.
- [Simulator specification](docs/simulator-spec.md): how the 24 months of synthetic data are generated, with the assumptions and planted patterns.

More documents are added to `docs/` as they are finished.

## Credits and license

Code is released under the MIT license (see [LICENSE](LICENSE)). Outside
assets and their licenses are listed in [CREDITS.md](CREDITS.md).
