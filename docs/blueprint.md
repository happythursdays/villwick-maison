# Maison Vill-Wick blueprint

This file is the plan for the project: what gets built, what stays out, and the rules the code and data follow. When something here changes, the change is noted in [changelog.md](changelog.md).

Other docs:

- [Data dictionary](data-dictionary.md) has every table, column and tracked event.
- [Simulator specification](simulator-spec.md) explains how the fake history is made.
- [Analytics views](analytics-views.md) shows which view feeds which number.

## What the project is

Maison Vill-Wick is a made-up fine jewelry store, built as a data portfolio project. It has two parts that share one database:

- A shop where customers browse, fill a cart, sign up and place simulated orders.
- A staff site where staff manage products and read sales, product, funnel and pricing dashboards.

The data model came first. The shop was then built to collect what the analysis needs, so the questions drive the design and not the other way around.

All business data is simulated unless it is tagged as live. Nothing is sold or shipped.

## Goals

The analysis answers what the store's owners would want to know:

- Which products, categories, metals and price tiers bring in revenue and margin.
- Where shoppers drop off between looking and buying, and whether that changes by device, traffic source, or new and returning visitors.
- How much is lost to abandoned carts and abandoned checkouts, and how much comes back.
- Which promotions go with more sales, and what they cost in margin.

As a portfolio piece, the project shows JavaScript, SQL, Supabase, event tracking, data modeling, dashboards and business analysis. It leads with the analysis and has enough engineering behind it to hold up for nearby roles too.

The project does not include real payments, real shipping, real customers' personal data, or claims that one thing caused another.

## Scope baseline v1.0

The scope baseline was signed off on Nov 27, 2026. After that, the plan changes only when something is really missing.

| Area | Version 1 | Phase 2 (designed, built later) | Out of scope |
| --- | --- | --- | --- |
| Shop | Catalog with sets, product pages, guest cart, sign-up and sign-in, simulated checkout, order history | Wishlist and review screens, include and exclude filters | Real payments and shipping |
| Accounts | Customers; Super Admin, Admin and Data Scientist staff roles; a Team page that creates staff with a temporary password; demo accounts; row level security by role | Business, Finance, Analyst, Merchandiser and Support roles, invitation emails, two-step sign-in, audit log | Public staff sign-up |
| Orders | Placed to completed, with returns inside the 7-day window | Refund screens, order handling screens, late refunds | Real delivery |
| Help chat | Topic answers on every shop page; signed-in customers can message the team; a staff Messages page for Admins and Super Admins (added Dec 12, 2026) | A Support role takes over the Messages page | AI-written replies, live typing indicators |
| Tracking | The events for the features that exist, sent to OpenPanel and Supabase | Events for Phase 2 features | Ad tracking |
| Data | 24 months of simulated history with planted patterns, a ground truth file, bots and duplicates, and an assumptions register | Inventory and stockouts | Real customer data |
| Analytics | Star-schema views and staff dashboards for sales, products, funnel and carts, sets and pricing, with plain-language summaries and CSV, Excel and PDF downloads | AI-written summaries, forecasting, clustering, promotion effect analysis | None |
| Protection | Demo notices, privacy notice, terms, credits, sign-up consent, no secrets in the code | Identity checks and fraud review (kept as simulated columns) | None |

Version 1 cannot answer questions about stockouts, inventory or supply. Its seasonality is adapted from U.S. data, and every result is simulated unless it is labeled as live data from real sign-ups (`data_origin = 'live'`).

## Brand

### Name

The brand is written Vill-Wick in text and VILL•WICK in the wordmark, with MAISON set small above it. Files, code, database names and handles use `villwick`. Repositories use a `villwick-` prefix, like `villwick-maison`. The name may be reused for later portfolio projects.

### Catalog

- Categories: Rings, Necklaces, Earrings, Bracelets.
- Collections, separate from categories: Classics (year-round), Bridal, Everyday, and seasonal collections tied to the promotions.
- Metals: 18k yellow, white and rose gold, sterling silver, platinum.
- Main stones: diamond, sapphire, emerald, pearl, or none.
- About 40 products, each with 1 to 8 sizes. Metal and stone belong to the product; sizes are the only difference between variants.
- Four sets (Celeste, Perle, Rosalie and Etoile), each a ring, a pendant and earrings. Each piece keeps its own price, and 10% comes off when all three are in the cart (assumption A13). The other 28 products are single pieces.

### Prices

Prices are in PHP, in three tiers:

| Tier | Price range |
| --- | --- |
| Entry | ₱5,000 to ₱20,000 |
| Core | ₱20,000 to ₱80,000 |
| Signature | ₱80,000 and up |

A variant's unit cost is its metal weight times the metal price that month, plus stone and labor. Metal prices move every month, but list prices change only when the store reprices, about once a quarter. Margin rises and falls between repricings, which gives the margin analysis something real to find.

Promotions run for a set time and target certain products. Bridal and Signature pieces get smaller discounts than Everyday ones.

| Promotion | When | Covers |
| --- | --- | --- |
| Valentine's Collection | February | Some categories |
| Mother's Day Collection | May | Some categories |
| Midyear Sale | June | Whole store or some categories |
| Holiday Collection | November to December | Some categories |

### Metal prices

Metal prices are simulated, not copied from a data provider, because the reuse terms of the real series could not be confirmed (Nov 27, 2026). The series is a seeded random walk per metal (gold, silver, platinum), in PHP per gram, converted at a simulated USD to PHP rate. It loosely follows news reports from November 2026 ([Kitco](https://www.kitco.com/news/article/2025-12-12/gold-can-hit-5000-dont-expect-see-another-65-gain-2026), [Fortune](https://fortune.com/article/current-price-of-gold-11-11-2026/), [Trading Economics](https://tradingeconomics.com/commodity/gold?refid=refid)):

- Year 1 (Nov 2024 to Oct 2025): gold climbs from about $2,500 an ounce to above $4,000. Silver climbs faster. The store raises prices several times, and margin gets squeezed in between.
- Year 2 (Nov 2025 to Oct 2026): gold stays high, near $4,000. Prices hold, promotions are affordable again, and shoppers are more price-sensitive.

Promotions and price changes are logged as separate events so their effects can be told apart.

### Look and voice

The colors are deep brown, pale gold and a brighter gold used sparingly, with ivory for light panels. Gold text on light backgrounds is hard to read, so light panels use brown text.

| Color | Starting hex | Used for |
| --- | --- | --- |
| Deep brown | #2B1A10 | Dark backgrounds, header, footer |
| Pale gold | #E8D6A6 | Borders, soft accents |
| Bright gold | #F2C14E | Buttons and highlights |
| Ivory | #F7F1E6 | Light panels, text on brown |

Fonts are free Google Fonts: Tinos for headings, product names and prices, Jost for body text and labels, and Bodoni Moda for the wordmark only.

Shop copy is calm and specific. Sentences are short, materials are named exactly (18k rose gold, freshwater pearl), and there are no exclamation marks, all-caps sale banners, or words like "cheap" or "deal". For example: "The Valentine's Collection. Gifts worth keeping."

### Photos

Product photos come from free-license sites, mostly Pexels. Every photo on the site is credited on the Credits page and in `CREDITS.md`. Photos are only cropped and resized, never recolored. A spot with no credited photo shows a blank frame instead of an uncredited picture. Photos with another brand's logo are not used.

## People and access

### Roles

| Role | Level | Can do |
| --- | --- | --- |
| Guest | n/a | Browse, search, fill a cart. Must sign up or sign in to check out |
| Customer | n/a | Everything a guest can, plus checkout, order history and saved addresses |
| Super Admin | 0 | Everything, including creating staff accounts and changing roles |
| Admin | 1 | Add, edit and archive products and sizes |
| Data Scientist | 1 | Read every dashboard, summary and download. No personal data, no product changes |
| Merchandiser, Support, Analyst | 2 | Phase 2 |

Nothing is ever deleted. Removing a record archives it, so old orders, carts and events still point to it. Live and synthetic are not roles; they are data origins.

### Staff accounts

A Super Admin adds Admin and Data Scientist accounts from the Team page. The create-staff Edge Function makes the login with a temporary password that is shown once, and the person picks their own password at first sign-in. The first Super Admin was set up by hand. Invitation emails wait for a custom email provider.

Rules for the full staff setup in Phase 2:

- A role can create and manage only roles below its own level.
- Staff join only by invitation, never by public sign-up. Roles live in server-controlled data, not in fields a user can edit. Staff shop with a separate customer account.
- Super Admins and Admins use two-step sign-in.
- Every staff change is written to `audit_log`.

Permissions are checked by the database with row level security, not only by the pages.

### Demo accounts

Three customer accounts can sign in so reviewers can try the shop. They hold no real data, and their orders are tagged or reset.

The staff site has a demo Super Admin, Admin and Data Scientist on made-up `villwick.example` addresses. Their logins are public in the README. They can open every page of their role, but the database refuses their changes to products, prices, staff, their own password, email and phone (migrations 0024 and 0026). A demo Super Admin does not see the email of real staff. The owner keeps a private, non-demo Super Admin for real changes.

### Customer data

Checkout always needs an account. A guest's cart carries over on sign-in. Sign-up collects only what a real jewelry store needs:

| Data | Why |
| --- | --- |
| Name, email, mobile number | Order contact and account recovery. The email is confirmed before the first order |
| Shipping, billing and return addresses | Delivery, payment checks, return pickups |
| Confirmation of being 18 or older | Old enough to buy. The confirmation is stored, not the birth date |
| Identity check status | Fraud control on expensive orders. Status only, never ID images or numbers |
| Consent record | Which terms and privacy notice were accepted, and when |
| Fraud review flags | Holding suspicious orders, by simple rules |

People who sign up are told this is a demo store and asked to use made-up names and phone numbers; only the email has to be real. Government IDs are never asked for. The design follows the Philippine Data Privacy Act of 2012 (RA 10173). Personal data stays in the `app` schema, and the dashboards see only customer ID, sign-up month and region.

## Shop and staff site

The shop has a home page, shop page with filters, sort and search, product pages, cart, sign-up, sign-in, password reset, checkout, account and orders pages, and Shipping, Returns, Ring size guide, Privacy, Terms and Credits pages. Ring product pages link to the size guide. Every desktop page has a phone version.

Checkout is one page with shipping and payment, then a confirmation page. The database function `app.place_order` checks prices, applies the set discount and promotions, adds shipping (₱250, free from ₱10,000) and 12% VAT, and writes the order with its events. Card fields take published test numbers only. Real card numbers are refused, and card details never leave the browser.

The staff site has sign-in, a forced password change on first sign-in, an overview, Products, Analytics (Summary, Sales, Product performance, Funnel and carts, Pricing), Team and Settings. Phones get a note to use a computer.

Each Analytics view has filters (time range, comparison, device, channel), a Simulated, Real or Both data switch, a plain-language "What the data says" summary built from rules, and CSV, Excel and PDF downloads.

### Help chat

Added to version 1 on Dec 12, 2026, as a change to the scope baseline. Only the chat moves up; the Orders, Returns and Customers screens stay in Phase 2.

- A Help button sits on every shop page, desktop and phone. It opens a chat with topic buttons: Shipping and delivery, Returns, Ring sizing, My order, and Something else. Each topic gives a fixed answer that matches the policy pages (delivery times by area, return steps, a link to the ring size guide, the steps to find an order), then asks whether it helped. Ring sizing points to the size guide page instead of the team, so the most common question never needs a person. Nothing in the chat uses AI.
- "Talk to a person" is for signed-in customers, so staff know the account and orders. A guest is asked to sign in or create an account first.
- A customer's messages show in the chat, and the Messages section of their account page opens them. A dot on the Help button means the team has replied.
- The staff site gets a Messages page for Super Admins and Admins, with open and closed chats, the customer's name, topic and order count, a reply box and "Close chat". When the Phase 2 Support role exists, the Messages page moves to it.
- Chats work like the live chat of big online shops: each one is handled in one sitting by one person (changed Dec 12, 2026, migration 0029).
  - New chats go to Admins in turn. Super Admins are not in the turn. With no Admin available, the chat waits for the Super Admins, and the one who replies takes it over.
  - Admins see only their own chats, so two people never answer the same customer. Super Admins see all of them.
  - An "I'm away" switch in Settings skips that person for new chats and moves their open chats to the next Admin straight away.
  - A chat closes 15 minutes after the team's last reply if the customer says nothing more. Writing again starts a new chat.
  - Customers see replies as "first name · Vill-Wick team".
- Messages are personal data. They stay in the `app` schema, are readable only by their customer and by staff who answer chats, and never reach the dashboards. Demo staff accounts can read but not send.
- The design is in the "Vill-Wick customer chat" design canvas. Built Dec 12, 2026: `chat.js` and `chat.css` in the shop, the staff Messages page, the away switch in Settings, and migrations 0027 to 0029.

## Data

### Where data lives

There are two kinds of data. Operational data is the current state the app needs, like a cart. Behavioral data is a history of what people did, like adding to and removing from that cart. Abandonment analysis needs both.

| Data | Stored in |
| --- | --- |
| Catalog, customers, orders, returns, carts, checkouts | Supabase, `app` schema |
| Simulated sessions and events | Supabase, `app` schema |
| Live events from real sign-ups | OpenPanel, plus a copy in Supabase (M3) |
| Analytics views | Supabase, `analytics` schema |
| Product photos | Supabase Storage, public bucket `product-photos` |

The simulated history stays out of OpenPanel because OpenPanel does not build sessions from events older than 15 minutes, so two years of backdated events would not show up in its session views.

Simulated and live data share the same tables and are told apart by `data_origin`. Every dashboard has the data switch, and simulated results are never shown as real behavior. Over time, live data is meant to replace the simulated data. For checking sign-ups in Supabase, the private `monitor` schema has `monitor.customers` (live) and `monitor.testers` (simulated).

Every table, column and allowed value is in the [data dictionary](data-dictionary.md). Prices, costs and discounts are copied into `order_items` at the time of sale, so a later price change never rewrites old margins.

### Analytics layer

The dashboards never read the app tables directly. They read SQL views in the `analytics` schema, laid out as a star schema:

- Dimensions: date, product, customer, promotion, channel, set and monthly metal price. The customer dimension holds only ID, sign-up month, region and segment.
- Facts: order items, orders, sessions, carts, checkouts, wishlist, price changes and banner events.

`analytics.session_activity` keeps one row per session with its funnel flags, updated by triggers, so the dashboards stay under Supabase's 8-second limit.

### Size

The free Supabase plan allows 500 MB, and the plan keeps the data under about 400 MB. The full simulated history of 100,000 planned sessions measured 219 MB on Nov 30, 2026, with 184 MB of that in `events`. If it ever grows too big, the first fixes are fewer sessions, then rolling old events into daily totals.

The free plan has no automatic backups. The simulator seed and the ground truth file are the way back, and a reload is one command.

## Tracking rules

Event names follow GA4's standard events wherever one exists. Custom events are used only when GA4 has none, and they follow GA4's naming rules. The full list is in the data dictionary's event catalog.

- Every event carries `event_id`, `event_name`, `event_timestamp` (UTC), `session_id`, `anonymous_id`, `customer_id` (empty until sign-in), `device_type`, `traffic_source` and `data_origin`.
- `anonymous_id` stays the same for a browser. On sign-up or sign-in it is linked to the customer, so what happened before sign-in counts too.
- A new session starts after 30 minutes with no activity. The simulator and the shop use the same rule.
- `purchase` carries the order ID, and every cart and checkout event carries the cart ID, so behavior can be tied to money.
- Abandoned carts, abandoned checkouts, revisits and cart recovery are worked out in the analytics layer, not tracked as events.

The funnel is `view_item`, `add_to_cart`, `begin_checkout`, `purchase`, measured per session. Checkout has two steps in between (`add_shipping_info`, `add_payment_info`). Because guests cannot check out, `checkout_intent` and `signin_prompted` sit between the cart and checkout, and the share of guests who stop at the sign-in prompt is reported on its own.

## Metrics

| Metric | How it is counted |
| --- | --- |
| Net product sales | List price minus discounts on items in completed orders, minus refunded items. Dated by delivery. No shipping or tax |
| Shipping revenue | Shipping fees on completed orders, dated by delivery |
| Tax collected | Tax on completed orders, dated by delivery. Kept out of revenue and average order value |
| Booked sales | Order totals by order date, before delivery and returns. For demand and funnel analysis only |
| Completed orders | Delivered, then 7 days with no return request |
| Average order value | Net product sales divided by completed orders. Also shown with shipping |
| Gross margin | Net product sales minus the cost at time of sale, as an amount and a percentage. Restocked returns give the cost back |
| Return rate | Items refunded divided by items delivered |
| Conversion rate | Sessions with a purchase divided by non-bot sessions that viewed a product |
| Cart abandonment | Carts with no checkout within 24 hours of the last cart activity, divided by all carts old enough to judge |
| Checkout abandonment | Checkouts started without a purchase, divided by checkouts started, with the last step reached |
| Sign-in prompt drop-off | Guests shown the sign-in prompt who did not sign up or sign in, divided by guests shown the prompt |
| Cart recovery | Abandoned carts that end in a purchase within 7 days, divided by abandoned carts |
| Repeat purchase rate | Customers with more than one completed order, divided by customers with at least one |
| Wishlist to purchase | Wishlisted products the same customer later buys, divided by wishlisted products |

Cart abandonment and checkout abandonment are always reported separately. The single industry number mixes them, so the plain term "abandonment" is never used alone.

### Orders and returns

An order goes from placed to paid, shipped, delivered and completed.

- The return window is exactly 7 × 24 hours from `delivered_at`. Times are UTC, and a day is always 24 hours.
- A return request inside the window moves the order to `return_requested` and pauses completion.
- With no request, the order becomes `completed` when the window closes (`completed_at = delivered_at + 7 days`).
- A fully approved return ends as `refunded`. A rejected or partly approved one ends as `completed` at the time it is settled. Refunds attach to the returned items.
- Requests after the window are not accepted in version 1.
- An order counts toward revenue only once it is completed. Revenue, refunds, shipping and tax are dated by the delivery date, and deliveries from the last 7 days show as pending.

Real orders from the shop stay at placed or paid until Phase 2 adds order handling, so the Real data switch shows no revenue yet.

## Questions the analysis answers

- Sales: How do revenue, orders and order value move over time? How much of the seasonal pattern comes from promotions and how much from the calendar? Which categories, metals and tiers lead in revenue, volume and margin? How do discounts relate to units and margin?
- Products: Which products get many views but few sales? Which are wishlisted often but rarely bought? Which are returned most?
- Funnel: Where is the biggest drop-off, and does it change by device, source, or new and returning visitors?
- Carts and checkout: How do cart and checkout abandonment change by category, cart value and device? At which checkout step do people leave? How many abandoned carts come back, and how fast?
- Customers: How many buy again, and do gift buyers differ from people buying for themselves?
- Pricing: How did rising metal costs in year 1 change margin between repricings? What happened to sales just before and after a price rise? Did year 2 promotions bring volume back without hurting margin?
- Sign-in: How many guests stop at the sign-in prompt, and does that change by device or cart value?
- Sets: How many buyers take a full set, and how many buy one or two pieces? Does the set discount raise order value enough to cover the lost margin? Do people finish a set over several visits?

Seasonal and promotion results are described as patterns that go together, not as causes, unless a fair comparison supports more. Possible reasons behind wishlist and abandonment patterns are listed as ideas to check. Discount analysis weighs the extra units against the margin lost, looks for a dip after each promotion, and keeps in mind that discounts often go to slower sellers.

## Simulated data

The simulator makes 24 months of history that tells a believable business story for the analysis to find. Everything it makes is tagged `data_origin = 'synthetic'`.

The baseline is about 100,000 sessions (102,041 with bots), a few thousand customers and a few thousand orders. Target funnel: about 55% of sessions view a product, 8 to 12% of those add to cart, about half of carts reach checkout, and 50 to 60% of checkouts complete.

Patterns planted on purpose, and written in the ground truth file:

- Demand peaks around the four promotions and at year end.
- Phones convert less than computers.
- Rings get many views and many drop-offs at the shipping step, and more returns because of sizing.
- Some products are wishlisted often and bought rarely.
- Discounts raise units but lower margin, with a dip afterward for some categories.
- Few customers buy again, more among gift buyers.
- Some shoppers buy a full set at once, others finish it over several visits.
- Some guests stop at the sign-in prompt, more on phones.

The promotion calendar doubles as a test. Some promotions run in year 1 but not year 2, some cover only certain categories so the rest can be compared, and some periods have no promotions at all. The analysis can then check whether it finds an effect that is known to be there. The README says plainly that the patterns were planted.

### Outside data

Outside data only shapes the simulator, and only from clearly permissive sources: CC0, public domain, CC BY, Apache 2.0, MIT and the Pexels License for photos. Non-commercial or share-alike sources (for example Olist) are not used, even privately, and neither is anything with an unclear license. Raw rows from outside datasets never go in the repository, only the ratios and shapes taken from them. Test tools may also use MPL 2.0 when they are not stored in the repository or sent to visitors; axe-core in the guard tests is the one case (decided Dec 10, 2026).

| Source | License | Used for |
| --- | --- | --- |
| UCI Online Retail and Online Retail II | CC BY 4.0 | Timing of repeat purchases and spread of order sizes. A UK gift wholesaler, so not used for jewelry prices |
| U.S. Census Bureau Monthly Retail Trade, jewelry stores (NAICS 44831) | U.S. government statistics | Monthly seasonality, adjusted for the Philippine calendar |
| Shopify product CSV and GA4 event documentation | Published documentation | Naming of columns and events only |

No clearly licensed jewelry funnel data was found, so the funnel rates stay as stated assumptions and are tested across ranges.

### Assumptions register

Every number in the simulator that is a guess, not a measurement, has an ID here. Each report names the assumptions it depends on, and a finding is called solid only if it holds across the ranges below. Changes are logged with the ID, the old and new values, the date and the reason.

| ID | Assumption | Starting value | Range to test | Basis |
| --- | --- | --- | --- | --- |
| A1 | Sessions that view a product | 55% | 45% to 65% | Assumption |
| A2 | Product-viewing sessions that add to cart | 8% to 12% | 4% to 15% | Assumption |
| A3 | Carts that reach checkout | About 50% | 35% to 60% | Assumption |
| A4 | Checkouts that complete | 50% to 60% | 40% to 70% | Assumption |
| A5 | Guests who stop at the sign-in prompt | Set in M4 | Several levels, higher on phones | Assumption |
| A6 | Monthly demand shape | U.S. jewelry store sales, adjusted for the Philippine calendar | ±20% per month | Public statistics |
| A7 | Metal price path | Simulated monthly series with a simulated USD to PHP rate | Fixed by the seed | Simulated |
| A8 | Share of cost changes passed to prices | Most of it, quarterly | 70% to 100% | Assumption |
| A9 | Promotion lift and the dip after | Set in M4, in the ground truth file | Several levels | Planted |
| A10 | Return rate, higher for rings | Set in M4 | Several levels | Planted |
| A11 | Repeat purchase rate | Low, timing shaped by UCI Online Retail | Several levels | Assumption and CC BY data |
| A12 | Shipping and delivery delays | Set in M4 | Several levels | Assumption |
| A13 | Set discount | 10% | 5% to 15% | Assumption |
| A14 | Orders that include a full set | Set in M4 | Several levels | Planted |

Every dashboard and write-up is labeled as simulated data.

## Tech stack

| Part | Used |
| --- | --- |
| Shop and staff site | Plain HTML, CSS and JavaScript, with no framework or build step |
| Database and sign-in | Supabase: Postgres, Auth, row level security, Storage, and the create-staff Edge Function |
| Simulator | Python (NumPy, psycopg), loading into Supabase |
| Analytics | Plain SQL views in the `analytics` schema, kept as migration files |
| Dashboards | Pages in the staff site, with SheetJS for Excel and the browser's print for PDF |
| Event tracking | OpenPanel through one `track()` function, plus a copy in Supabase (M3) |
| Hosting | Cloudflare Pages at villwick-maison.pages.dev |
| Keep-awake | A GitHub Actions workflow that reads the catalog every 3 days so the free Supabase project does not pause |
| Guard tests | Python tests (pytest and Playwright) that GitHub runs after every push: secrets, page settings, links, photo credits, locked data, demo refusals, page errors, accessibility and the shop flow. See `tests/README.md` |
| Later analysis | Jupyter notebooks for forecasting, clustering and promotion effects |

Power BI was in the first plan and was dropped on Nov 29, 2026, when the dashboards moved into the staff site.

## Writing and docs

- One set of names everywhere. The data dictionary is the glossary, and docs, code and dashboards use the same names.
- When a rule changes, the blueprint, data dictionary and simulator specification are updated in the same change, and the change goes in the changelog.
- Docs follow GitHub Docs style: plain words, short sentences, headings that say what the section is about, and lists or tables where they help scanning. The changelog is the exception and is written casually, like the commit messages.
- The shop prefers built-in browser features (dialog, container queries) over heavy libraries, and checks speed and accessibility.

The README opens with the business problem, the data model and the findings. How it was built comes after, as support. Tailoring for a specific job happens in the resume and cover letter, not in the repository.

## Open questions

- The Vill-Wick trademark check. A Google search and a GitHub search found nothing on Nov 27, 2026. Trademark registries (WIPO, Philippine IPO), domains and handles still need a manual check.
- The traffic source values (direct, organic, social, referral, paid) are simpler than GA4's default channel groups. Aligning them is put off for now.

## Checklist

Each milestone is done when all its boxes are ticked. The build order is M0 and M1, M4, M5, M2, M6, M3, then M7 to M9. M7 is Phase 2 and happens only if there is time. Milestone numbers never change, because other files refer to them.

- [ ] **M0 Plan sign-off**
  - [x] Settle the open decisions or put them off on purpose
  - [x] Sign off the scope baseline v1.0 (Nov 27, 2026)
  - [ ] Review the blueprint, data dictionary and simulator specification
  - [ ] Finish the trademark, domain and handle check
- [ ] **M1 Data foundation**
  - [x] Create the Supabase project `villwick-maison` (Seoul region, Nov 27, 2026)
  - [x] Add the `app` and `analytics` schemas
  - [x] Create the 27 version 1 tables (migrations 0001 to 0006)
  - [x] Seed the catalog, categories, collections, sets, promotions and metal prices (migrations 0007 and 0008)
  - [ ] Write and test the row level security policies for customers and the three staff roles
  - [x] Create the public GitHub repository with secret scanning and push protection
  - [x] Add the docs rules
- [ ] **M2 Shop**
  - [x] Palette, fonts and wordmark
  - [x] Home page with header, hero, category tiles and promotion slot
  - [x] Shop page with filters, sort and search
  - [x] Product page with size selection
  - [x] Guest cart that carries over on sign-in
  - [x] Sign-up and sign-in with guests blocked from checkout, password reset, and an account page with orders, profile and dark mode
  - [x] Simulated checkout with test card numbers only
  - [x] Demo notices, privacy notice, terms and credits pages
  - [x] Credits for SheetJS and every photo in use; photos with unknown sources removed
  - [x] Photos in the Supabase Storage bucket `product-photos` (migration 0025)
  - [x] Hosting on Cloudflare Pages, live Dec 7, 2026
  - [ ] Help chat (design approved and built Dec 12, 2026; done once migrations 0027 to 0029 are run and the guard passes)
  - [ ] Credited photos for the two blank home page sections (layered necklaces, gold leaf set) and the Celeste Sapphire Pendant
- [ ] **M3 Tracking**
  - [ ] Build `track()` to write to OpenPanel and Supabase
  - [ ] Send every version 1 event with all the shared fields
  - [ ] Check the events in both places with test sessions
  - [ ] Try a small backdated import into OpenPanel and note what happens
- [x] **M4 Simulator and history** (Nov 30, 2026)
  - [x] Monthly metal prices and the repricing schedule
  - [x] Customers, sessions, events, orders, deliveries and returns, with noise, decoys, bots and duplicates
  - [x] Dev and test runs, with a size check before the full load
  - [x] Funnel ranges and planted patterns checked, ground truth file written
- [x] **M5 Analytics layer** (Nov 30, 2026)
  - [x] Dimension and fact views (migrations 0010 and 0011)
  - [x] Each metric matches the simulator's own numbers
  - [x] Data tests: no orphan keys, no negative prices, valid status order
- [ ] **M6 Dashboards**
  - [ ] Role-based access enforced by row level security and tested
    - [x] Demo Admin sees only Overview, Products and Settings; other pages are blocked
    - [x] Demo Data Scientist sees only Overview, Analytics and Settings; other pages are blocked
    - [x] Demo Super Admin opens every page, and every save is refused
    - [ ] Private Super Admin saves real changes
  - [x] Dashboards read the `analytics` views only and get totals, never personal data (migration 0020)
  - [x] Plain-language summaries for every view, with 30 tests in `admin/analytics-text.test.js`
  - [x] CSV and Excel for every table, PDF of the open view
  - [x] Product management: add, edit and archive
  - [x] Summary, Sales, Product performance, Funnel and carts, and Pricing views
- [ ] **M7 Phase 2**
  - [ ] Wishlist, returns, reviews, the extra staff roles, invitations, two-step sign-in, audit log, AI-written summaries
  - [ ] Device and traffic segments, cart recovery, customer segments, simple inventory with stockouts
  - [ ] Orders, Returns and Customers screens for staff
  - [ ] A "Recent changes" list on the overview, read from `price_changes` and product updates
  - [ ] Empty and loading states on every staff panel, including a brand-new store
  - [ ] Sales by region as a ranked list from `orders.shipping_region`
  - [ ] Photo upload from the product edit page
- [ ] **M8 Deeper analysis**
  - [ ] Demand forecasting
  - [ ] Customer clustering
  - [ ] Promotion and price change effects
- [ ] **M9 Packaging**
  - [ ] README that leads with the business problem and findings
  - [ ] Case study write-up
  - [ ] Dashboard screenshots and a demo video
  - [ ] Final data dictionary, metric definitions, assumptions register and reference log

## Risks and safeguards

This is practical risk reduction for a made-up demo store, not legal advice.

| Risk | What is in place |
| --- | --- |
| The store is mistaken for a real one, or flagged as phishing | Every page footer says the brand is fictional. Checkout, order and policy pages carry a demo notice. Checkout never asks for real card numbers. Every page has `noindex` |
| The name matches a real business | Trademark check before wider use. Aurelia was dropped for this reason |
| Personal data from sign-ups | A privacy notice and consent checkbox before sign-up, saved in `consent_log`. Made-up names and phone numbers are asked for. No government IDs or card numbers. Deletion requests go through the privacy contact |
| Leaked keys or fake sign-ups | No secrets in the repository; `.env` is ignored. Only the Supabase public key is used in the browser. Row level security on every table. GitHub secret scanning is on. Email confirmation and rate limits; a bot check such as Cloudflare Turnstile is planned |
| Licenses for data, photos and fonts | Permissive sources only, credited in `CREDITS.md` and on the Credits page |
| Overstated results | Everything is labeled simulated, the assumptions register is kept, and results are not described as causes |
| Copying other brands | No real brand logos, product photos or product text, and an original wordmark |
| Free plan limits | Database size measured early, volumes tuned, and the keep-awake workflow |
| Something breaks and nobody notices | The guard tests run after every push and email on failure |
| Simulated data only confirms what was planted | The ground truth is written down, and live data from real sign-ups is added over time |
