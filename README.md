# Maison Vill-Wick

A fictional fine jewelry store with its own analytics platform, built as a data analytics portfolio project. Customers can browse, fill a cart, sign up and place simulated orders. Staff manage products and read sales, product, funnel and pricing dashboards built on a star schema of SQL views. Two years of business history come from a seeded simulator with patterns planted on purpose, so the analysis can be checked against a known answer.

> **Demo notice.** Maison Vill-Wick is a fictional brand, and nothing is sold.
> Customers, orders, sessions, prices and events are simulated, except for real
> sign-ups from the shop, which are tagged `live`. Nothing here is real
> business data.

## Try it

- Shop: **https://villwick-maison.pages.dev**
- Staff site: **https://villwick-maison.pages.dev/admin/** (desktop screens; phones see a short note)

The staff site can be explored with these shared demo logins. Each opens every page of its role, but the database refuses any change from a demo account.

| Role | Sees | Email | Password |
|---|---|---|---|
| Super Admin | Everything | `superadmin@villwick.example` | `VillWick-SuperAdmin-Demo` |
| Admin | Products | `admin@villwick.example` | `VillWick-Admin-Demo` |
| Data Scientist | Analytics | `datascientist@villwick.example` | `VillWick-Analyst-Demo` |

## Business problem

A jewelry retailer needs to know what drives revenue and margin, where shoppers drop out, and how pricing and promotions change results. The project is built to answer questions such as:

- Which products, categories, metals and price tiers bring in revenue and margin?
- Where do shoppers leave between viewing a product and buying it, and does that change by device or traffic source?
- How much is lost to abandoned carts and abandoned checkouts?
- How did rising metal costs change margin between price rises, and did promotions bring volume back without hurting margin?
- Do shoppers buy whole sets, and does the set discount pay for itself?

## Findings

Findings are written once the analysis is complete (milestone M9). The simulator's planted patterns are stored in `simulator/ground_truth.json`, which stays unopened until then, so the findings can be checked against it honestly.

## What is built

```mermaid
flowchart LR
  shop[Shop<br>customer ui] --> db[(Supabase<br>app schema)]
  staff[Staff site<br>admin] --> fn[Role-checked<br>functions]
  fn --> views[analytics schema<br>star-schema views]
  views --> db
  sim[Python simulator<br>24 months of history] --> db
  gh[GitHub Actions<br>guard tests, keep-awake] -.-> shop
  gh -.-> db
```

- **Shop.** Catalog with four sets, filters and search, product pages, a guest cart that carries over on sign-in, sign-up with consent, a simulated checkout (test card numbers only), order history, and policy and credits pages. Every page has a phone version.
- **Staff site.** Role-based pages for Super Admin, Admin and Data Scientist. Product management with live margin and a logged reason for every price change. A Team page that creates staff with a temporary password.
- **Dashboards.** Summary, Sales, Product performance, Funnel and carts, and Pricing views, each with filters, a Simulated, Real or Both data switch, a plain-language "What the data says" summary, and CSV, Excel and PDF downloads.
- **Data.** 27 tables, a seeded simulator (100,000 planned sessions, 102,041 with bots, 1,334 orders) with noise, decoys, bots and duplicates, and an assumptions register.
- **Analytics layer.** 7 dimension views and 8 fact views with no personal data, checked by 56 data tests and against the simulator's own records.
- **Security.** Row level security on every table, column-level grants that keep costs hidden from visitors, demo accounts locked by database triggers, and no secrets in the repository.
- **Guard tests.** About 390 automatic checks that GitHub runs after every push: leaked keys, page safety settings, links, photo credits, locked private data, demo refusals, page errors, accessibility and the shop flow. See [tests/README.md](tests/README.md).
- **Help chat.** A Help button on every shop page with set answers for common topics, and messages to the team for signed-in customers, answered from a Messages page on the staff site. Demo staff logins see sample conversations only.

## Tech stack

| Area | Tool |
|---|---|
| Shop and staff site | Plain HTML, CSS and JavaScript, no framework or build step |
| Database and sign-in | Supabase: PostgreSQL, Auth, row level security, Storage, an Edge Function |
| Simulator | Python (NumPy, psycopg) |
| Analytics | SQL views in a star schema, kept as numbered migrations |
| Dashboards | Pages in the staff site, with SheetJS for Excel |
| Tests | pytest and Playwright, run by GitHub Actions |
| Hosting | Cloudflare Pages, redeployed on every push to `main` |
| Event tracking | OpenPanel, with a copy in Supabase (planned) |

The Supabase free plan pauses a project after a week with no visits, so a second workflow, `.github/workflows/keep-awake.yml`, reads one category from the public catalog every 3 days. Product photos load from a public Supabase Storage bucket, so original photos never enter the repository.

## Project status

| Milestone | Status |
|---|---|
| M0 Plan | Scope baseline v1.0 signed off. Trademark check still open |
| M1 Data foundation | Done. A guard check for the customer role is still to be added |
| M2 Shop | Done and live. Three photo spots wait for credited photos |
| M3 Event tracking | Planned |
| M4 Simulator and history | Done |
| M5 Analytics layer | Done |
| M6 Dashboards | Done. One manual check left |
| Help chat | Built (added to version 1 on Dec 12, 2026) |
| M7 to M9 | Phase 2 features, deeper analysis, and the findings write-up |

## Documentation

- [Project blueprint](docs/blueprint.md): scope, rules, decisions and the milestone checklist. This is the source of truth.
- [Changelog](docs/changelog.md): what changed and when.
- [Data dictionary](docs/data-dictionary.md): every table, column, event and analytics view.
- [Simulator specification](docs/simulator-spec.md): how the 24 months of simulated data are made, with the assumptions and planted patterns.
- [Analytics views](docs/analytics-views.md): each view, which view answers which metric, and the known limits.
- [Real sign-ups and simulated data](docs/real-and-simulated-data.md): how to tell real sign-ups from simulated rows in Supabase.
- [Guard tests](tests/README.md): the automatic checks that run after every push.

## Credits and license

Code is released under the MIT license (see [LICENSE](LICENSE)). Outside assets and their licenses are listed in [CREDITS.md](CREDITS.md).
