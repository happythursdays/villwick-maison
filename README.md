# Maison Vill-Wick

A fictional premium jewelry e-commerce brand with an integrated analytics
platform, built as a data analytics portfolio project.

> **Demo notice.** Maison Vill-Wick is a fictional brand, and nothing is sold.
> Customers, orders, sessions, prices and events are simulated, except for real
> sign-ups from the storefront, which are tagged `live`. Nothing here is real
> business data.

## Live site

Live at **https://villwick-maison.pages.dev**, hosted on Cloudflare Pages, which
redeploys on every push to `main`. The main address opens the shop (the
`customer ui` folder), and the staff site is at `/admin/`.

The database runs on the Supabase free plan, which pauses a project after a
week with no visits. The GitHub Actions workflow
`.github/workflows/keep-awake.yml` reads one category from the public catalog
every 3 days, using only the public key in `customer ui/config.js`, so the live
site stays awake. It can also be run by hand from the Actions tab.

### Demo staff accounts

The staff site at [villwick-maison.pages.dev/admin/](https://villwick-maison.pages.dev/admin/)
can be explored with these shared demo logins. They open every page of their
role but cannot save changes: the database refuses edits from demo accounts.

| Role | Email | Password |
|---|---|---|
| Super Admin (sees everything) | `superadmin@villwick.example` | `VillWick-SuperAdmin-Demo` |
| Admin (products) | `admin@villwick.example` | `VillWick-Admin-Demo` |
| Data Scientist (analytics) | `datascientist@villwick.example` | `VillWick-Analyst-Demo` |

The admin site is built for desktop screens; phones see a short note instead.
Product and page photos load from a public Supabase Storage bucket, so the
original photos never enter the repository.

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
| Shop and staff site | Plain HTML, CSS and JavaScript, no build step | Built. Live on Cloudflare Pages |
| Database | Supabase (PostgreSQL, Auth, row level security, Storage) | Built |
| Event tracking | OpenPanel, with a copy written to Supabase | Planned |
| Data generation | Python simulator (seeded, reproducible) | Built. 100,000-session dataset loaded |
| Analytics models | SQL views in a star schema | Built. 7 dimension and 8 fact views, 56 data tests |
| Dashboards | Pages in the staff site, reading the analytics views | Built |
| Guard tests | Python, pytest and Playwright, run by GitHub Actions on every push | Built. See [tests/README.md](tests/README.md) |

## Project status

Work follows milestones M0 to M9, tracked as GitHub milestones.

- **M0, planning:** scope baseline v1.0 signed off.
- **M1, data foundation:** database schema (27 tables), catalog and simulated metal price seed data, and the simulator specification are done. Row level security policies are written with the storefront in M2.
- **M4, simulator and historical load:** done. The simulator generated 24 months of data (100,000 planned sessions, 102,041 including bots, 1,334 orders) with a fixed seed, passed its validation checks, and loaded into Supabase at 219 MB. The planted patterns are recorded in `simulator/ground_truth.json`, which stays unopened until the findings are written.

- **M5, analytics layer:** done. A star schema of SQL views (7 dimensions, 8 facts) sits between the raw tables and the dashboards. It contains no personal data, and 56 data tests plus a comparison against the simulator's own records confirm the numbers. See [Analytics views](docs/analytics-views.md).

Build order: M0, M1, M4, M5, M2, M6, M3, then M7 to M9. Next is M2, the storefront.

## Real sign-ups and simulated data

Every customer, session, order and event has a `data_origin` tag:

| Tag | Meaning |
|---|---|
| `synthetic` | Made by the simulator. |
| `live` | A real person who signed up on the storefront. |

Live data is meant to replace the synthetic data over time. Both share the same tables.

### Quick view: monitor schema

In the Supabase dashboard, open **Table Editor** and choose the `monitor` schema from the schema list. It has two read-only views, newest first:

- `monitor.customers`: real sign-ups, with name, email, mobile number, email confirmation, terms version, marketing choice and theme.
- `monitor.testers`: simulated customers.

The `monitor` schema needs migration `0014_live_signups.sql`. The website cannot read it.

### Filter a table in the Table Editor

1. Open **Table Editor**, choose the `app` schema, and open `customers`, `sessions`, `orders` or `events`.
2. Click **Filter**, then **Add filter**.
3. Choose the column `data_origin`, the operator `equals`, and type `live` or `synthetic`.
4. Optional: click **Sort**, choose `created_at`, and pick descending to show the newest rows first.

Tables without a `data_origin` column, such as `consent_log`, `carts` and `order_items`, link to a tagged table. Filter those in the SQL Editor with a join, as shown below.

### Filter in the SQL Editor

These queries only read data.

Count rows by tag:

```sql
select data_origin, count(*) from app.customers group by data_origin;
```

Real sign-ups, newest first:

```sql
select created_at, first_name, last_name, email, mobile_number, email_verified_at
from app.customers
where data_origin = 'live'
order by created_at desc;
```

Consent records of real sign-ups (a table without its own tag):

```sql
select c.email, l.consent_type, l.document_version, l.accepted, l.recorded_at
from app.consent_log l
join app.customers c on c.customer_id = l.customer_id
where c.data_origin = 'live'
order by l.recorded_at desc;
```

Use `'synthetic'` in place of `'live'` for the simulated rows.

### In the analytics views

The fact views and `analytics.dim_customer` carry `data_origin` too, so the same filter works there, for example `where data_origin = 'live'`. The admin dashboards will offer this as a switch: Simulated, Real, or Both.

## Documentation

- [Project blueprint](docs/blueprint.md): scope, rules, decisions and the milestone checklist. This is the source of truth.
- [Changelog](docs/changelog.md): what changed and when.
- [Guard tests](tests/README.md): the automatic checks that run after every push.
- [Data dictionary](docs/data-dictionary.md): every table, column, event and analytics view.
- [Simulator specification](docs/simulator-spec.md): how the 24 months of synthetic data are generated, with the assumptions and planted patterns.
- [Analytics views](docs/analytics-views.md): each view, which view answers which metric, the rules behind the numbers, and the known limits.

More documents are added to `docs/` as they are finished.

## Credits and license

Code is released under the MIT license (see [LICENSE](LICENSE)). Outside
assets and their licenses are listed in [CREDITS.md](CREDITS.md).
