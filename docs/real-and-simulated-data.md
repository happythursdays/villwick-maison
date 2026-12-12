# Real sign-ups and simulated data

How to tell real sign-ups from simulated rows in Supabase. Every query here only reads data.

Every customer, session, order and event has a `data_origin` tag:

| Tag | Meaning |
|---|---|
| `synthetic` | Made by the simulator. |
| `live` | A real person who signed up on the storefront. |

Live data is meant to replace the synthetic data over time. Both share the same tables.

## Quick view: monitor schema

In the Supabase dashboard, open **Table Editor** and choose the `monitor` schema from the schema list. It has two read-only views, newest first:

- `monitor.customers`: real sign-ups, with name, email, mobile number, email confirmation, terms version, marketing choice and theme.
- `monitor.testers`: simulated customers.

The `monitor` schema needs migration `0014_live_signups.sql`. The website cannot read it.

## Filter a table in the Table Editor

1. Open **Table Editor**, choose the `app` schema, and open `customers`, `sessions`, `orders` or `events`.
2. Click **Filter**, then **Add filter**.
3. Choose the column `data_origin`, the operator `equals`, and type `live` or `synthetic`.
4. Optional: click **Sort**, choose `created_at`, and pick descending to show the newest rows first.

Tables without a `data_origin` column, such as `consent_log`, `carts` and `order_items`, link to a tagged table. Filter those in the SQL Editor with a join, as shown below.

## Filter in the SQL Editor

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

## In the analytics views

The fact views and `analytics.dim_customer` carry `data_origin` too, so the same filter works there, for example `where data_origin = 'live'`. The staff dashboards offer this as a switch: Simulated, Real or Both.
