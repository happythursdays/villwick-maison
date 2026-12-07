# Maison Vill-Wick Project Blueprint

*Version 0.9 · Status: scope baseline signed off, simulator (M4) and analytics views (M5) complete, storefront (M2) next*

Items marked **(proposed)** are suggestions to confirm or change. Items marked **(decided)** come from planning so far. Section 14 lists the open decisions.

## 1. Overview

**Maison Vill-Wick** is a fictional premium jewelry brand with two connected products:

1. **The storefront:** a working e-commerce experience (catalog, product pages, cart, wishlist, simulated checkout).
2. **The intelligence platform:** event tracking, a modeled analytics layer, and role-based dashboards inside the admin site that explain sales, products, promotions, and customer behavior, with automatic plain-language interpretation and downloadable tables.

The project is a portfolio piece. It must show that the data model was designed for the questions the business needs answered, not retrofitted after the storefront was built.

**Guiding principle (decided):** establish the data structure first. The UI is built to capture what the analysis needs.

## 2. Objectives

**Business objectives (what Maison Vill-Wick's fictional leadership wants to know)**

- Which products, categories, metals, and price tiers drive revenue and margin?
- Where do shoppers drop out between browsing and buying, and does it differ by device, traffic source, or new vs. returning visitor?
- How much revenue is lost to abandoned carts and abandoned checkouts, and how much is recovered?
- Which promotions are associated with more sales, and at what cost to margin?

**Portfolio objectives**

- Demonstrate JavaScript, SQL, Supabase, event tracking, data modeling, dashboard development, and business analytics.
- Lead with analytics while showing enough engineering depth to stand on its own, so the same project holds up for related roles (Section 13).

**Non-goals**

- Real payments, real shipping, or real customers' personal data.
- Claiming causal conclusions from simulated or observational data.
- Building every advanced feature before the core is solid.

### Scope baseline v1.0 (for sign-off)

Principle: design what the analysis needs, and build what will be demonstrated. After sign-off, this blueprint changes only for something genuinely missing, and each change goes in the change log below.

| Area | In version 1 | Designed, built later (Phase 2) | Out of scope |
| --- | --- | --- | --- |
| Storefront | Catalog with sets, product pages, guest cart, register and login, simulated checkout, order history | Wishlist and review screens, include/exclude filters | Real payments, real shipping |
| Accounts | Customers, three demo accounts, Super Admin, Admin and Data Scientist roles, a Super Admin Team page that creates staff accounts with a temporary password, Row Level Security by role | Business, Finance, Analyst, Merchandiser and Support roles, invitation emails, MFA, audit log | Public staff sign-up |
| Orders | Lifecycle from placed to completed, returns inside the 7-day window | Refund screens, late refunds | Real fulfillment |
| Tracking | Events in Section 8 for the features that exist, sent to OpenPanel and Supabase | Events for Phase 2 features | Advertising tracking |
| Data | Simulator with 24 months of data, planted patterns, ground truth, bots and duplicates, assumptions register | Inventory and stockouts | Real customer data |
| Analytics | Star-schema views and in-site dashboards for sales and products, funnel and abandonment, sets and pricing, with rule-based interpretation and CSV, Excel and PDF downloads | AI-written interpretation, forecasting, clustering, promotion uplift analysis | None |
| Protection | Demo banner, privacy notice, terms, credits, sign-up consent, secrets hygiene | Identity verification and fraud-review workflows (kept as simulated columns) | None |

**Known limits of version 1:** questions about stockout losses, inventory turnover, and supply cannot be answered; seasonality is adapted from U.S. data; and every result comes from simulated data unless labeled as live data (real sign-ups, `data_origin = 'live'`).

**Sign-off criteria:** the trademark and handle check is done, the open decisions in Section 14 are resolved or deferred on purpose, and the data dictionary and simulator specification have been reviewed.

**Status (Nov 27, 2026):** The scope baseline v1.0 was signed off. The trademark check is partly done and the reviews of the data dictionary and simulator specification are still open (see M0).

**Change log**

- v0.5 (Nov 27, 2026): added this scope baseline, defined the return window and completion rules, moved staff-management features to Phase 2, and set a new build order (simulator, analytics, and dashboards before the storefront).
- v0.6 (Nov 27, 2026): scope baseline v1.0 signed off. Added the database sizing plan and data tiers (Section 7.3) and the working rules and documentation standards (Section 12). Recorded the Supabase project (Seoul region, 11 MB empty) and the GitHub step in M1. Power BI now loads CSV exports by default, and the live Supabase connection is optional.
- v0.7 (Nov 29, 2026): analytics move inside the admin site and Power BI is dropped from the plan. Dashboards are role-based, interpretation is rule-based (templates filled from the numbers), and tables can be downloaded as CSV, Excel and PDF. Version 1 roles are Super Admin, Admin (products: add, edit, archive) and Data Scientist. Nothing is ever deleted: removing a record archives it. Build order is now M0 and M1, M4, M5, M2, M6, M3, then M7 to M9.
- v0.8 (Nov 30, 2026): M4 is complete. The simulator generated 100,000 planned sessions (102,041 with bots), passed validation with no failures, and loaded into Supabase at 219 MB of the 400 MB cap. Revised dictionary estimates are 2,100 wishlist items, 2,000 order items and 1,650 payments. Price and cost history, guest wishlist sign-ups, banners and a consent log were added. Next is M5, the analytics views.
- v0.9 (Nov 30, 2026): M5 is complete. The analytics schema has 7 dimension views, 8 fact views and a data-window view (migrations 0010 and 0011), 56 data tests that pass on the loaded data, and a test that compares each view with the simulator's own records. Added fact_orders, which the average order value and shipping and tax metrics need. Bot sessions are flagged by rule because the app tables carry no bot tag. Cart recovery reads zero because the simulator does not plant returning cart buyers, and banner events cannot separate placement because events carry only the promotion ID. Next is M2.
- v0.10 (Dec 1, 2026): M2 storefront work. The customer pages share one type scale, spacing scale and set of controls, with no inline styles. Navigation adds Shop all, a search icon and shop links in the mobile footer. Draft Shipping, Returns, Privacy Policy, Terms of Use and Credits pages were added (terms version 2026-12-01). Shipping on the storefront is free on orders of PHP 10,000 or more and PHP 250 below that, the same rule the simulator uses. Tester data is now deleted when testing ends instead of after 6 months; the archive-only rule applies to real store data.
- v0.11 (Dec 2, 2026): real sign-ups are tagged `data_origin = 'live'` instead of `tester` (migration 0014), and they are the data meant to replace the synthetic data over time. They follow the keep-and-archive rule, replacing the v0.10 plan to delete them when testing ends. The private `monitor` schema adds two read-only dashboard views, `monitor.customers` (live) and `monitor.testers` (synthetic). Dashboards in M6 get a data switch: Simulated, Real, or Both.
- v0.12 (Dec 2, 2026): simulated checkout (migration 0015). One page with shipping address and payment, then a confirmation page. The database function `app.place_order` checks prices, applies the 10% set discount when every piece of a set is in the cart, adds shipping (PHP 250, free from PHP 10,000) and 12% VAT, and writes the session, cart, checkout, payment, order, order items, status history and checkout events, tagged `live`. Card payments use published test numbers in the browser only: one succeeds and two are declined, and a decline is saved as a failed payment on the same checkout. Real card numbers are refused, and card details are never sent or stored. Promotion discounts are not applied at checkout yet.
- v0.13 (Dec 2, 2026): headings, product names and prices switch from Bodoni Moda to Tinos, a calmer Times-style serif. Bodoni Moda stays for the VILL•WICK wordmark only.
- v0.14 (Dec 2, 2026): storefront audit fixes. Every page carries `noindex`, a referrer policy and an integrity check on the Supabase script. Added password reset, an account page (profile, dark mode setting, password change), a separate Orders page reached by a tab beside it, and order details. Seasonal promotions now apply at checkout (migration 0016), the same rule as the simulator, and the Midyear Sale 2027 was added. The footer note and the checkout and policy notices are the demo label. Accessibility fixes: one link per product card, an underlined link on the email check page, the top bar in its own landmark, and a submit button on the shop filters.
- v0.15 (Dec 3, 2026): admin shell started (M6). The admin site in `admin/` follows the admin mockups on the design canvas (light sidebar with icons that can shrink to an icon strip, top bar, light and dark colours) and has staff sign-in, a forced password change on first sign-in, an overview and a Super Admin Team page; phones get a note to use a computer instead of mobile pages. Migration 0017 adds the data_scientist role (level 1), the must-change-password flag and the staff functions. Staff creation moves into version 1 through the create-staff Edge Function, which uses temporary passwords because Supabase's built-in email only reaches the project team.
- v0.16 (Dec 3, 2026): admin Settings page (My account): each staff member changes their own name, password (the current password is checked first) and colour mode (Light, Dark or Match device), saved to the account by migration 0018. The account menu now holds Settings and Sign out. Store settings, notifications and signed-in devices from the mockup wait for the features they control.
- v0.17 (Dec 3, 2026): admin Products page. Super Admins and Admins list, search, filter, add, edit, archive and restore products (migration 0019). One price covers every size, as in the catalog seed. Cost inputs give a live unit cost and margin, and every price change is logged in price_changes with its reason. Photos are shown but not uploaded until photo hosting is decided. Bulk actions from the mockup are left for later.
- v0.18 (Dec 4, 2026): admin access kept to the version 1 roles. The design canvas gives Admins Orders, Returns and Customers screens; those stay Phase 2, so the admin sidebar shows Products to Admins, Analytics to Data Scientists and Team to Super Admins only.
- v0.19 (Dec 4, 2026): admin Analytics page, first part. The Summary and Sales tabs are built with the shared parts every tab uses: filters (last 3, 6 or 12 months or all months, a comparison with the months before or the same months last year, device and channel), a Simulated, Real or Both data switch that opens on Simulated, rule-based "What the data says" text with tests, and CSV, Excel (SheetJS, Apache 2.0) and PDF (print) downloads. Migration 0020 adds role-checked functions that read the analytics views and return totals only. The tabs follow this blueprint: Summary, Sales (with sets), Products, Funnel and carts (with the sign-in prompt and checkout steps) and Pricing; Customers, Returns and Data quality wait for Phase 2.
- v0.20 (Dec 5, 2026): dashboard speed fix (migration 0021). The Summary tab timed out on Supabase because the funnel was counted from every stored event on each request. A summary table, `analytics.session_activity`, keeps one row per session with its funnel flags and is updated by triggers whenever events are added, changed or removed, so live orders and simulator reloads appear at once. The dashboards read it through `analytics.session_funnel`, and cart abandonment through the lean `analytics.cart_outcomes`. The numbers are unchanged.
- v0.21 (Dec 5, 2026): admin Analytics page complete for version 1. The Products, Funnel and carts, and Pricing tabs are built (migration 0022). Products follows the design canvas, with a sortable product table, wishlist-to-purchase by category and the pieces bought with a set ring. Funnel and carts follows the design canvas and adds the checkout sign-in prompt; cart abandonment and checkout abandonment are shown as separate figures. Pricing was designed with the owner: margin by month with list-price changes marked, units before and after each change, promotion days against other days, price tiers and indexed metal prices. Products and Pricing show one period. The rule-based text covers every tab.
- v0.22 (Dec 5, 2026): fuller admin overview and Settings, agreed with the owner. Super Admins and Admins see a catalog summary on the overview (active and archived products, sizes on sale, average margin, products by category) and a "Needs attention" list of products priced below cost, with a margin under 50%, or with no size on sale (migration 0023). This stays inside the Admin's version 1 job; no order or customer data is shown. Settings uses two columns on wide screens and adds a "Your account" card with the role, what it can do, the last sign-in and the start date.
- v0.23 (Dec 5, 2026): portfolio demo accounts and a decision on customer service. The Super Admin, Admin and Data Scientist logins shown in the portfolio use made-up `villwick.example` addresses and are "look but don't change" accounts: migration 0024 adds `staff_profiles.is_demo`, and database triggers refuse their changes to products, prices, staff accounts and their own passwords. A demo Super Admin does not see the email of real staff accounts. The owner keeps a private Super Admin. Customer service stays Phase 2 (decided Dec 5, 2026): there is no Orders, Returns or Customers screen in version 1, so real orders stay at paid or placed, never complete, and the Real data switch shows no revenue until Phase 2 adds order handling.
- v0.24 (Dec 5, 2026): admin design review against common signs of AI-made sites. The sign-in pages lose their small uppercase labels above the heading; the overview drops its link cards (the sidebar already lists every page) and its four number tiles, and now shows the last six months of store figures (Super Admin and Data Scientist) and the catalog as one sentence with the "Needs attention" list (Super Admin and Admin); page leads that only described the page are removed from Analytics and Settings. Demo accounts use role names (Demo Super Admin, Demo Admin, Demo Data Scientist).
- v0.25 (Dec 5, 2026): admin layout pass. Page content is capped at 80rem and centered on wide screens; the type scale is one step larger (body 17px); the overview shows its three store figures larger, stacked beside a revenue-by-month chart. Shared chart styles move from analytics.css to a new charts.css.
- v0.26 (Dec 5, 2026): M7 gains a list of admin additions taken from a review of common admin dashboard features: a recent-changes list, an empty and loading state check, the Phase 2 customer service screens, staff MFA and sales by region. Chat, mail, kanban, calendar, colour skins, live counters and command palettes were reviewed and left out because they do not fit a single jewelry store.
- v0.27 (Dec 5, 2026): admin audit. All admin pages pass the accessibility check in light and dark at 1440, 1024 and 820 pixels with no sideways scrolling. Open items are noted in the checklist: the role-based access test (M6), the SheetJS credit and photo hosting before deployment (M2).
- v0.28 (Dec 6, 2026): product photos and hosting. 39 of the 40 products have a free-license photo (Pexels License, added to the allowed licenses); the Celeste Sapphire Pendant still needs one. Site photos move to the public Supabase Storage bucket `product-photos` (migration 0025), so the hosted site shows them while the original photos stay off GitHub. Only Super Admins and Admins can change photos, and demo accounts cannot. The site is hosted on Cloudflare Pages at villwick-maison.pages.dev (live Dec 7, 2026).
- v0.29 (Dec 7, 2026): staff site navigation. The sidebar is split into sections by lines; Analytics is a section title over five view links (Summary, Sales, Product performance, Funnel and carts, Pricing) that replace the page tabs. The wordmark under VILL•WICK reads STAFF for every role. Key figures are a plain row of labelled numbers, and panel headings use the heading font in sentence case, following the design audit. The site is live on Cloudflare Pages.
- v0.30 (Dec 7, 2026): demo email lock and credits. Migration 0026 refuses changes to a demo account's email and phone number, so the public demo logins cannot be taken over. The Credits page and `CREDITS.md` name the photographer and Pexels page of each photo in use, and add SheetJS. Nine older site photos have no known source, so they are replaced (decided Dec 7, 2026): the category tiles, two set tiles, the Register page and the staff sign-in pages now reuse credited product photos, and new photos replace the home page hero, the Perle Pearl Pendant and the Perle Drop Earrings. Two home page section photos still need new credited finds. A GitHub Actions workflow (`keep-awake.yml`) reads the public catalog every 3 days so the free Supabase project does not pause.

## 3. Brand and business context (proposed)

A coherent brand makes the synthetic data read like a real business.

**Name and naming convention (decided):** Maison Vill-Wick is a made-up brand name, written Vill-Wick in text and VILL•WICK in the logo, with MAISON set small. Files, code, database names, and handles use `villwick`, and repositories use a `villwick-` prefix plus the project (for example `villwick-maison`). The Vill-Wick name may be reused for future portfolio projects.

**Positioning:** premium, modern fine jewelry for self-purchase and gifting. Quality materials, simple elegant design, a moderate collection size.

**Catalog structure**

- **Categories:** Rings, Necklaces, Earrings, Bracelets.
- **Collections** (a separate dimension from categories): Classics (year-round core, renamed from Signature to avoid confusion with the Signature price tier), Bridal, Everyday, and seasonal collections tied to the promotional calendar.
- **Metals:** 18k yellow gold, 18k white gold, 18k rose gold, sterling silver, platinum.
- **Primary stones:** diamond, sapphire, emerald, pearl, none.
- **Size:** about 40 products at launch, growing toward 60 to 100 as imagery allows, each with 1 to 8 variants (ring sizes, chain lengths).
- **Variant rule:** metal and stone are product attributes. Variants differ by size only.

**Sets (decided):** four matching sets of ring, pendant, and earrings (Celeste, Perle, Rosalie, Etoile) can be bought as a set or piece by piece. Each piece keeps its own price, and a 10% set discount (assumption A13) applies automatically when all three pieces are in the cart. The other 28 products are single pieces. The 40-product draft is in `villwick_catalog_design.xlsx`.

**Pricing strategy**

- **Price tiers:** Entry, Core, Signature. Prices are in PHP. The range for each tier is still open (Section 14).
- **Cost:** each variant's unit cost is built from metal weight × the metal's price at the time, plus stone and labor costs. Metal prices move month to month, while list prices change only when Maison Vill-Wick reprices (see "Metal prices and repricing" below). Margin therefore rises and falls over time, which makes the margin analysis meaningful.
- **Discount policy:** promotions are time-boxed and targeted. Bridal items and Signature pieces receive smaller discounts than Everyday items.

**Promotional calendar (decided)**

| Campaign | Timing | Scope |
| --- | --- | --- |
| Valentine's Collection | February | Selected categories |
| Mother's Day Collection | May | Selected categories |
| Midyear Sale | June | Sitewide or category-targeted |
| Holiday Collection | November to December | Selected categories |

### Metal prices and repricing (proposed)

Metal prices are simulated, not copied from a data provider (decision, Nov 27, 2026), because the reuse terms of the real series could not be confirmed. The simulated series still gives the synthetic business a believable cost driver, so margin and discount results behave realistically. Calibration ranges are approximate, from news reports as of November 12, 2026 ([Kitco](https://www.kitco.com/news/article/2025-12-12/gold-can-hit-5000-dont-expect-see-another-65-gain-2026), [Fortune](https://fortune.com/article/current-price-of-gold-11-11-2026/), [Trading Economics](https://tradingeconomics.com/commodity/gold?refid=refid)).

- **Year 1 (Nov 2024 to Oct 2025):** gold rose steeply, from roughly $2,500 to $2,800 an ounce (USD) early in 2025 to above $4,000 by late 2025. Silver rose even faster.
- **Year 2 (Nov 2025 to Oct 2026):** gold held a high plateau near $4,000 an ounce, about level with a year earlier.
- **What this means for the simulator:** a strong rise in year 1 and a high, sideways year 2 fits the record. Cheaper retail prices in year 2 do not, because metal costs stayed far above year 1.

Design (proposed):

- Store a monthly `metal_prices` series for gold, silver, and platinum in PHP per gram. Generate the 24-month window as a seeded random walk per metal, calibrated loosely to recent ranges (a strong rise in year 1, then high and sideways in year 2), and convert it at a simulated monthly USD to PHP rate. No external data source is used, so no license applies. Commit the derived monthly series.
- Maison Vill-Wick reprices on a schedule (for example, quarterly) and passes most of the cost change into list prices with a lag. When metal rises between repricings, margin shrinks.
- Year 1: costs climb, so list prices rise several times and margin is squeezed between increases. Expect a demand bump before announced increases and a dip after.
- Year 2: prices hold near the higher level. Promotions are affordable because margin has been rebuilt, but shoppers face prices well above a year earlier, so price sensitivity is higher.
- Promotions and price changes are scheduled as separate, labeled events so their effects can be told apart.

### Visual identity (proposed)

The palette comes from the brown, pale gold, and glowing gold trio chosen for the brand. The Still Waters screenshot supplied during planning is a useful reference: a dark brown and gold hero, one glowing focal object, a large serif title, and a slim navigation bar.

| Color | Starting hex | Use |
| --- | --- | --- |
| Deep brown | #2B1A10 | Page background, header, footer |
| Pale gold | #E8D6A6 | Borders, secondary text, soft accents |
| Glowing gold | #F2C14E | Buttons, highlights, hover states; use sparingly |
| Ivory (neutral) | #F7F1E6 | Main text on brown, light panels |

Gold text on ivory or white is hard to read, so light panels use deep brown text. Check final contrast with a contrast checker. Hex values are starting points to adjust by eye. The "glow" can be a soft radial gradient behind the focal product, not a heavy effect.

Typography (direction settled, free fonts only): a high-contrast Didone or Baskerville-style serif for headlines and product names, paired with a clean sans-serif for body text and interface labels (Jost, Inter, or DM Sans). Didot and the original Bodoni are paid, so use free Google Fonts under the SIL Open Font License: Bodoni Moda (it has an optical-size setting that adjusts the hairlines for small text), Libre Bodoni, Libre Baskerville, or Baskervville. Hairline strokes can still thin out on dark brown, so test small sizes and use a Baskerville-style font for anything small. Chosen at M2: Tinos (Apache License 2.0, a Times-style serif) for headings, product names and prices, Jost for body text and labels, and Bodoni Moda for the wordmark only. Take the elegance of the reference, not its logo: Maison Vill-Wick gets its own wordmark.

### Voice (proposed)

"Luxury" in copy mostly means restraint: calm, confident, specific, and sensory.

- Short sentences. Name materials precisely (18k rose gold, freshwater pearl) instead of piling on adjectives.
- No exclamation marks, no all-caps discount shouting, no words like "cheap" or "deal".
- Promotions read as invitations, not sales. Examples: "The Valentine's Collection. Gifts worth keeping." and "A private offer on the Midyear Edit, until June 30."

### Product imagery (proposed)

"Product imagery approach" means how every product picture is produced and styled so the whole catalog looks like one brand: background, lighting, angles, and how many images each product gets.

| Approach | Strength | Watch out for |
| --- | --- | --- |
| Free-license or stock photos | Realistic | Hard to keep one look; license tracking per image |
| Illustrated or 3D-rendered | Fully original and consistent | Takes more time and skill |

Decision: use free-license photos from other sites, sourced later in the build (M2 starts with placeholders). Because the brand is fictional, build the catalog around the pictures that can be found, not the reverse, so each product's metal and stone match its photo. Keep an image log (source URL, photographer, license, date) and check each site's license terms before use. Keep the look consistent with one crop and aspect ratio, and place every product on the deep brown backdrop or a shared overlay. Avoid photos that show another brand's logo. The footer still states that Maison Vill-Wick is a fictional brand.

## 4. User roles

| User type | Level | Description | Key permissions |
| --- | --- | --- | --- |
| Guest (not signed in) | n/a | A customer before signing in | Browse, search, and add to cart. Cannot check out: must register or log in first |
| Customer | n/a | Registered shopper | Everything a guest can do, plus checkout, wishlist, order history, saved addresses |
| Super Admin | 0 | Owner of the store | Everything, including creating and removing staff accounts, changing roles, store settings, all dashboards, and the audit log |
| Admin | 1 | Store manager | Adds, edits and archives products and variants. Phase 2 adds inventory, promotions, banners, sets, orders and returns. Cannot manage roles or settings |
| Data Scientist | 1 | Analytics | All analytics dashboards, interpretations and downloads. Read-only, no personal data, no catalog changes |
| Merchandiser | 2 | Catalog and campaign staff (Phase 2) | Catalog, inventory, promotions, banners, and sets. No order or customer data |
| Support | 2 | Order and returns staff (Phase 2) | Orders, returns, refunds, and limited customer contact details. No catalog changes |
| Analyst | 2 | Reporting (Phase 2) | Read-only dashboards. No personal data |

There are two kinds of accounts, customers and staff. Version 1 staff roles are Super Admin, Admin and Data Scientist; Business, Finance, Analyst, Merchandiser and Support are Phase 2. Staff are created by the Super Admin (invitation links and multi-factor login are covered below). **No data is ever deleted.** An admin's Delete action archives the record (`is_active = false` or an archived status), so past orders, carts and events keep pointing to it. A guest is simply a customer who has not signed in. Live and Synthetic are not roles: they are data origins, tagged `data_origin = 'live'` (real people who sign up on the storefront) or `data_origin = 'synthetic'` (made by the simulator). Live data follows the same keep-and-archive rule as all other records.

**Staff rules (Phase 2 design)**

Version 1 (decided Dec 3, 2026): a Super Admin adds Admin and Data Scientist accounts from the admin Team page. The create-staff Edge Function makes the login with a temporary password, shown once, and the person chooses their own password at first sign-in. Invitation emails wait for a custom email provider. The first Super Admin is set up by hand.

- A role can create and manage only roles below its own level. Only a Super Admin creates Admins.
- Staff accounts are created only through an email invitation link sent by a higher-level account, never through public sign-up. The invitation is sent from server-side code (the service-role key never reaches the browser), the link should be single-use and expire, and the role is stored in server-controlled data, not in profile fields the user can edit. Staff and customer accounts are separate, so a staff member shops with a customer account.
- Super Admin and Admin accounts require multi-factor authentication.
- Every staff action that changes data is written to `audit_log`.
- Permissions are enforced in the database (Row Level Security by role), not only in the interface.

**Demo accounts (decided):** three customer accounts can really sign in so reviewers can try the site. They hold no real data and no special permissions, their credentials are public, and orders they place are tagged or reset regularly. Every other synthetic customer has no login. There is no demo admin account, because staff accounts are invitation-only.

**Security notes (proposed):** use Supabase Row Level Security so customers can only read and write their own carts, wishlists, and orders. Policies match the signed-in user to customers.auth\_user\_id. Staff roles are stored in server-controlled data (`staff_profiles`), and dashboard pages read the `analytics` views only. Data Scientist accounts get read-only access to those views and nothing in the `app` schema.

### Customer data and protection (proposed)

A guest can browse, search, and fill a cart, but checkout always requires an account. When a guest registers or logs in, the guest cart merges into the customer's cart. Registration collects what a real jewelry retailer needs to fulfill orders, handle returns, and limit fraud, and nothing more.

| Data | Why it is collected | Notes |
| --- | --- | --- |
| Full name, email, mobile number | Order contact, delivery, account recovery | Email verified before the first order |
| Shipping, billing, and return addresses | Delivery, payment checks, return pickups | Separate address records |
| Age confirmation (18 or older) | Capacity to enter a purchase contract | Store the confirmation, not the date of birth |
| Identity verification status | Fraud control on high-value orders | Status and method only; never ID images or numbers |
| Consent record | Proof of accepted terms, privacy policy, marketing opt-in | Document version and timestamp |
| Fraud-review flags | Hold suspicious orders for review | Rule-based (high value, new account, mismatched addresses) |

- Synthetic customers get made-up identities. People who sign up are told this is a demo store and asked to use made-up names and phone numbers. The email must be real so the confirmation code arrives. Government IDs are never requested or stored.
- Even for a demo, the design follows data minimization, as the Philippine Data Privacy Act of 2012 (RA 10173) expects of a real business.
- Personal data stays in the `app` schema. The analytics layer and the dashboards see `customer_id`, signup month, and region only: no names, emails, phone numbers, or addresses.
- The store also publishes its own return address and return policy on a policy page, separate from customer addresses.

## 5. Features and priorities

**Must have**

- Product catalog with filtering, sorting, and search
- Product detail page with variant selection
- Cart, registration or login, and simulated checkout (shipping step, payment step, confirmation)
- Core transactional data: products, customers, orders, order items, promotions
- Event tracking for views, carts, checkout, and purchases
- Sales and product performance dashboard

**Next**

- Wishlist
- Returns and refunds
- Product reviews, shipping information, and return policy pages (needed so the `select_content` events for reviews, shipping information, and the return policy can exist)
- Device and traffic-source segmentation
- Cart recovery analysis and customer segmentation
- Matching sets (Celeste, Perle, Rosalie, Etoile) bought as a set or piece by piece, with an automatic set discount
- Admin area: role-based screens for catalog, orders, returns, and staff management. Version 1 has Super Admin, Admin (product add, edit and archive) and Data Scientist (dashboards); the other roles and screens are Phase 2.

**Advanced**

- Demand forecasting
- Customer clustering
- Promotion uplift and experiment analysis

The schema and event contract are designed now to support all three tiers, even though the advanced tier is built last.

### Storefront layout and experience (proposed)

Guiding rule: one focal point per section, generous whitespace, two typefaces at most, and only the brand colors plus ivory. A calm page reads as luxury and avoids the crowded look.

**Home page, top to bottom**

1. Header: logo, category links, search, wishlist, cart, account.
2. Hero carousel: 3 to 4 slides (a new collection, the active promotion, a brand story), with arrows, dots, and auto-advance that pauses on hover.
3. Category tiles: Rings, Necklaces, Earrings, Bracelets.
4. Promotion banner slot: one wide banner for the active campaign. This is the "ad" space, and it links to a filtered collection.
5. Featured products row.
6. Footer: shipping, returns, privacy, contact, and the fictional-brand notice.

**Catalog page:** a left filter sidebar in the style of Pandora (category, collection, metal, stone, price range, size, on promotion, in stock) with collapsible groups, removable active-filter chips, a sort menu, and a spacious product grid. An AO3-style include/exclude toggle per filter (for example, exclude pearls) is a Next-tier enhancement.

**Product page:** image gallery, variant selection, price, materials, add to cart, wishlist, and expandable reviews, shipping, and return policy.

**Tracking tie-in:** every carousel slide and promo banner carries a `banner_id` and `placement`, so impressions and clicks can be measured per campaign (events in Section 8).

## 6. Data architecture

There are two kinds of data:

- **Operational data** is the current state the app needs to function.
- **Behavioral data** is an append-only history of what users did.

A cart row changes when an item is removed, while `add_to_cart` and `remove_from_cart` events preserve what happened. Abandonment analysis needs both.

| Data | System of record | Notes |
| --- | --- | --- |
| Catalog, customers, orders, order items, promotions, returns, inventory | Supabase (`app` schema) | Needs integrity and constraints |
| Carts, cart items, wishlists, checkout progress | Supabase (`app` schema) | App state that changes over time |
| Synthetic session and event history | Supabase (`app` schema) | Backdated data loads reliably |
| Live events (real sign-ups) | OpenPanel, plus a copy in Supabase (dual-write, decided) | Real behavior, with OpenPanel's funnel and session features working as designed |
| Analytics models | Supabase (`analytics` schema) | Feeds the in-site dashboards |

**Why synthetic events are not OpenPanel-only:** OpenPanel's documentation states that events with timestamps older than 15 minutes do not create sessions. A two-year backdated history would therefore not populate its session-based views. A small test import should confirm this before the design relies on it.

**Two datasets, one schema:** synthetic and live data share the same event contract and table structure, separated by `data_origin`. Every dashboard has a data switch (Simulated, Real, or Both), and simulated results are never presented as real user behavior. Live data is meant to replace the synthetic data over time: Real becomes the default view once it can stand on its own, and the synthetic rows can then be removed with the simulator's cleanup, which touches only `synthetic` rows. For checking sign-ups in the Supabase dashboard, the private `monitor` schema has two read-only views: `monitor.customers` (live) and `monitor.testers` (synthetic).

## 7. Database schema

All tables use surrogate primary keys (`uuid` or `bigint`) and `created_at`. Columns below are the essentials. Money columns use `numeric(12,2)`. This is a design spec, not final DDL.

### 7.1 Operational tables (`app` schema)

**customers**: `customer_id` (PK, own uuid), auth\_user\_id (nullable, unique, links to the Supabase Auth login), email, email\_verified\_at, first\_name, last\_name, mobile\_number, age\_confirmed\_at, identity\_verification\_status (unverified, pending, verified), verification\_method, fraud\_risk\_flag, signup\_source, created\_at, `data_origin`

**categories**: `category_id` (PK), name, description

**collections**: `collection_id` (PK), name, description, launch\_date

**products**: `product_id` (PK), name, description, `category_id` (FK), `collection_id` (FK), metal, primary\_stone, price\_tier, is\_active, image\_url, created\_at

**product\_variants**: `variant_id` (PK), `product_id` (FK), sku (unique), size\_label, metal\_weight\_g, stone\_cost, labor\_cost, list\_price, current\_unit\_cost, is\_active. Unit cost is calculated from metal weight × the current metal price, plus stone and labor.

**inventory**: `variant_id` (PK, FK), quantity\_on\_hand, reorder\_level, updated\_at

**promotions**: `promotion_id` (PK), name, campaign\_type (seasonal, sitewide, category, clearance), discount\_type (percent, fixed), discount\_value, start\_date, end\_date, min\_order\_value (nullable)

**promotion\_targets**: `promotion_id` (FK), `category_id` (nullable FK), `product_id` (nullable FK). No rows for a promotion means sitewide.

**carts**: `cart_id` (PK), `customer_id` (nullable FK), `session_id` (FK), status (active, converted, expired), created\_at, updated\_at

**cart\_items**: `cart_item_id` (PK), `cart_id` (FK), `variant_id` (FK), quantity, unit\_price\_at\_add, added\_at, removed\_at (nullable)

**wishlist\_items**: `wishlist_item_id` (PK), `customer_id` (FK), `product_id` (FK), added\_at, removed\_at (nullable)

**checkout\_sessions**: `checkout_id` (PK), `cart_id` (FK), `session_id` (FK), `customer_id` (nullable FK), current\_step (cart\_review, shipping, payment, review), status (in\_progress, completed, abandoned), started\_at, updated\_at, completed\_at

**orders**: `order_id` (PK), `customer_id` (FK), `cart_id` (FK), `checkout_id` (FK), `session_id` (FK), order\_status (placed, paid, shipped, delivered, completed, cancelled, return\_requested, refunded), placed\_at, shipped\_at, delivered\_at, completed\_at (delivered\_at + 7 days when no return is requested; otherwise the resolution time), subtotal\_list, discount\_total, shipping\_fee, tax, order\_total, currency (PHP), payment\_method, `shipping_address_id` (FK), `billing_address_id` (FK), shipping\_region (copied from the address for analytics), fraud\_review\_status

**order\_items**: `order_item_id` (PK), `order_id` (FK), `variant_id` (FK), `product_id` (FK), quantity, **unit\_list\_price, unit\_discount, unit\_net\_price, unit\_cost** (all snapshots at time of sale), `promotion_id` (nullable FK), bundle\_id (nullable FK), bundle\_discount, line\_net\_total

**order\_status\_history**: `order_id` (FK), status, changed\_at

**payments** (simulated): `payment_id` (PK), `order_id` (FK), method, status, amount, paid\_at

**returns**: `return_id` (PK), `order_item_id` (FK), quantity, reason\_code, requested\_at, resolved\_at, refund\_amount, restocked (boolean)

**reviews** (Next tier): `review_id` (PK), `product_id` (FK), `customer_id` (nullable FK), rating, body, created\_at

**Why snapshots matter:** prices, costs, and discounts are copied into `order_items` at sale time. Looking them up from `products` later would rewrite history whenever a price changes, and margin analysis would be wrong.

**customer\_addresses**: `address_id` (PK), `customer_id` (FK), address\_type (shipping, billing, return), recipient\_name, line1, line2, barangay, city, province, region, postal\_code, country, is\_default

**consent\_log**: `consent_id` (PK), `customer_id` (FK), consent\_type (terms, privacy, marketing), document\_version, accepted, recorded\_at

**banners**: `banner_id` (PK), placement (hero\_carousel, promo\_slot), headline, image\_url, link\_target, `promotion_id` (nullable FK), position, start\_date, end\_date

**metal\_prices**: `price_date`, metal (gold, silver, platinum), price\_php\_per\_gram, source\_note. Monthly rows for the 24-month window; PK is price\_date + metal.

**price\_changes**: `price_change_id` (PK), `variant_id` (FK), old\_list\_price, new\_list\_price, effective\_date, reason (metal\_cost, seasonal, correction)

**bundles**: `bundle_id` (PK), name, discount\_pct, is\_active, start\_date, end\_date

**bundle\_items**: `bundle_id` (FK), `product_id` (FK). PK is bundle\_id + product\_id. A set has one ring, one pendant, and one pair of earrings.

**staff\_profiles**: `staff_id` (PK, linked to Supabase Auth user), display\_name, role (super\_admin, admin, merchandiser, support, analyst), role\_level, is\_active, created\_by (FK to staff\_id), mfa\_enabled, created\_at

**audit\_log**: `audit_id` (PK), `staff_id` (FK), action, table\_name, record\_id, before\_value (jsonb), after\_value (jsonb), occurred\_at

**Phase 2 tables:** `audit_log` and `reviews`, plus the extra staff roles. Version 1 creates `staff_profiles` with the Super Admin, Admin and Data Scientist roles and does not create `audit_log` or `reviews`.

### 7.2 Behavioral tables (`app` schema)

**sessions**: `session_id` (PK), `anonymous_id`, `customer_id` (nullable), started\_at, ended\_at, device\_type (desktop, tablet, mobile), traffic\_source (direct, organic, social, referral, paid), utm\_campaign, landing\_page, is\_new\_visitor, `data_origin`

**events**: `event_id` (PK), `session_id` (FK), `anonymous_id`, `customer_id` (nullable), event\_name, event\_timestamp, `product_id` (nullable), `variant_id` (nullable), `cart_id` (nullable), `checkout_id` (nullable), `order_id` (nullable), properties (jsonb), `data_origin`

Index on `(event_name, event_timestamp)`, `(session_id)`, and `(product_id)`.

### 7.3 Analytics layer (`analytics` schema)

Built as SQL views or materialized views (a star schema), so the dashboards never read raw app tables.

- **Dimensions:** `dim_date`, `dim_product`, `dim_customer`, `dim_promotion`, `dim_channel` (device and traffic source)
- **`fact_order_items`:** one row per order line, with net sales, cost, margin, discount, and return flags
- **`fact_sessions`:** one row per session, with stage flags (viewed\_product, added\_to\_cart, started\_checkout, purchased)
- **`fact_carts`:** one row per cart, with item count, value, last\_activity\_at, started\_checkout, purchased, abandoned\_24h, recovered
- **`fact_checkouts`:** one row per checkout, with last step reached and outcome
- **`fact_wishlist`:** wishlist adds, removals, and whether the product was later purchased

Additions: `dim_metal_price` (monthly), `fact_price_changes`, and `fact_banner_events` (impressions and clicks by placement and promotion). `dim_customer` holds `customer_id`, signup month, region, and segment only, with no personal data.

Sets add `dim_bundle` and a `bundle_id` on `fact_order_items`, so full sets, partial sets, and set completion over several visits can be analyzed.

### Database sizing plan (decided)

The Supabase free tier allows 500 MB per database. The empty `villwick-maison` project measured 11 MB on Nov 27, 2026 (Seoul region, ap-northeast-2). The plan keeps the data under about 400 MB so there is room for mistakes and reloads. Before measurement, the full baseline was estimated at 310 to 450 MB, which was too close, so the data grew in tiers, with a size check before each step. The loaded baseline measured 219 MB (Nov 30, 2026).

| Tier | Sessions | Purpose | Gate to the next tier |
| --- | --- | --- | --- |
| dev | 5,000 | Build and debug the pipeline. Break things freely. | The pipeline runs end to end. |
| test | 20,000 | Measure size and check that the planted patterns appear. | Measured size projects to under 400 MB at baseline. |
| baseline | 100,000 | The final portfolio dataset. | None. |

- **Measured (Nov 30, 2026):** the full baseline of 100,000 planned sessions loaded at 219 MB, of which `events` is 184 MB. This is within the 400 MB target, so no reduction was needed.
- **Measure:** load a batch, then run `pg_database_size(current_database())` and `pg_total_relation_size` per table in the SQL editor. Divide by the rows loaded and scale up to the tier.
- **If the projection is over 400 MB:** lower the session count first, then roll old raw `events` into daily summary tables. A second free project is the last resort because it adds complexity.
- **Keep it lean:** only the indexes the views need, a small `jsonb` payload on `events`, and no materialized views over `events`.
- **Backups:** the free tier has no automatic backups. The simulator seed and `ground_truth.json` are the recovery path, and a reload must be one command.

## 8. Event tracking plan

### 8.1 Event contract

Every event carries these fields:

`event_id`, `event_name` (snake\_case), `event_timestamp` (UTC), `session_id`, `anonymous_id`, `customer_id` (null until login), `device_type`, `traffic_source`, `data_origin`

### 8.2 Events

Event and parameter names follow GA4's recommended and automatic events wherever one exists. Custom events are used only when no standard exists, and they follow GA4's naming rules (start with a letter, letters, numbers, and underscores only, 40 characters or fewer, no reserved names). `value` is the sum of price times quantity for the items, excluding shipping and tax, and `currency` is PHP.

| Event | Type | Fired when | Key parameters |
| --- | --- | --- | --- |
| `page_view` | GA4 automatic | Any page loads | page\_location, page\_referrer |
| `view_item_list` | GA4 recommended | A category, collection, set, or search results list is shown | item\_list\_id, item\_list\_name, items |
| `select_item` | GA4 recommended | A product is clicked from a list | item\_list\_id, item\_list\_name, items |
| `view_item` | GA4 recommended | A product page loads | currency, value, items |
| `search` | GA4 recommended | A search is submitted | search\_term |
| `filter_applied` | Custom | A catalog filter changes | filter\_name, filter\_value |
| `select_content` | GA4 recommended | Reviews, shipping information, or the return policy is opened | content\_type (product\_reviews, shipping\_information, return\_policy), content\_id |
| `add_to_wishlist` | GA4 recommended | A product is added to the wishlist | currency, value, items |
| `remove_from_wishlist` | Custom | A product is removed from the wishlist | items |
| `add_to_cart` | GA4 recommended | An item is added to the cart | currency, value, items |
| `remove_from_cart` | GA4 recommended | An item is removed from the cart | currency, value, items |
| `view_cart` | GA4 recommended | The cart page opens | currency, value, items |
| `view_promotion` | GA4 recommended | A carousel slide or promo banner is shown | promotion\_id, promotion\_name, creative\_name, creative\_slot |
| `select_promotion` | GA4 recommended | A banner or slide is clicked | promotion\_id, promotion\_name, creative\_name, creative\_slot |
| `checkout_intent` | Custom | Someone clicks Checkout in the cart | cart\_id, cart\_value, is\_guest |
| `signin_prompted` | Custom | A guest is sent to register or log in | cart\_id, cart\_value |
| `sign_up` | GA4 recommended | An account is created | method |
| `login` | GA4 recommended | A customer logs in | method |
| `begin_checkout` | GA4 recommended | Checkout begins (signed in) | currency, value, coupon, items |
| `add_shipping_info` | GA4 recommended | The shipping step is submitted | currency, value, shipping\_tier, coupon, items |
| `add_payment_info` | GA4 recommended | The payment step is submitted. Failed attempts are recorded in payments | currency, value, payment\_type, coupon, items |
| `purchase` | GA4 recommended | An order is confirmed | transaction\_id (the order ID), currency, value, tax, shipping, coupon, items |
| `refund` | GA4 recommended | A refund is issued (recorded server-side) | transaction\_id, currency, value, items |

**Derived, not tracked:** product revisits (repeat `view_item` for the same product), abandoned cart, abandoned checkout, and cart recovery. These are computed in the analytics layer, so definitions can change without re-instrumenting.

**Sets:** product and cart events carry an optional `bundle_id` when a piece is viewed or added from a set. Set completion (all three pieces in the cart or bought) is derived in the analytics layer.

### 8.3 Funnel stage mapping

View item (`view_item`) → Add to cart (`add_to_cart`) → Begin checkout (`begin_checkout`) → Purchase (`purchase`)

Checkout sub-steps for drop-off analysis: `add_shipping_info`, `add_payment_info`.

Because guests cannot check out, two more events sit between add-to-cart and checkout: `checkout_intent` (someone clicks Checkout) and `signin_prompted` (a guest is sent to register or log in). The share of guests who stop at that prompt is reported on its own, separate from cart abandonment and checkout abandonment.

### 8.4 Identity and session rules

- **anonymous\_id:** persistent per browser, created on first visit.
- **Identity stitching:** on signup or login, link `anonymous_id` to `customer_id`, so pre-login behavior attaches to the customer.
- **Session:** a new session begins after 30 minutes of inactivity (proposed). The simulator and the storefront must use the same rule.
- **Unit of analysis for the funnel:** the session. Product-level views are a separate analysis.
- **Required join keys:** `order_id` on `purchase` (as `transaction_id`) and `cart_id` on all cart and checkout events. Without them, behavior cannot be tied to revenue.

## 9. Metric definitions (updated after review)

| Metric | Definition | Notes |
| --- | --- | --- |
| Net product sales | List price minus discounts on items in completed orders, excluding refunded items. Dated by delivery date | Excludes shipping and tax |
| Shipping revenue | Shipping fees on completed orders, dated by delivery date | Tracked as its own line |
| Tax collected | Tax charged on completed orders, dated by delivery date | Tracked as its own line. Kept out of revenue and AOV (proposed), since tax is collected for the government |
| Booked sales | Order totals by order date, before delivery and returns | For demand and funnel analysis only |
| Orders | Orders in completed status | Delivered, then 7 days with no return. Orders inside the window are pending |
| AOV | Net product sales ÷ completed orders | Also report AOV including shipping |
| Gross margin | Net product sales minus cost of goods sold | Cost uses the unit cost snapshot at sale. Report amount and percentage. Restocked returns reverse COGS |
| Return rate | Items refunded ÷ items delivered, by delivery date | Report by category and product |
| Conversion rate | Purchasing sessions ÷ eligible sessions | Eligible = non-bot sessions with at least one `view_item` event |
| Cart abandonment rate | Eligible carts with no `begin_checkout` within 24 hours of last cart activity ÷ eligible carts | Only carts older than the window are evaluated. Test longer windows |
| Checkout abandonment rate | Checkouts started without a purchase ÷ checkouts started | Report last step reached |
| Sign-in prompt drop-off | Guest sessions with `signin_prompted` and no `sign_up` or `login` afterward ÷ guest sessions with `signin_prompted` | New, from the guest checkout rule |
| Cart recovery rate | Abandoned carts that later result in a purchase within the recovery window ÷ abandoned carts | Recovery window: 7 days to start |
| Repeat purchase rate | Customers with more than one completed order ÷ customers with at least one | Depends on the observation window. Add a cohort view |
| Wishlist-to-purchase rate | Wishlisted products purchased by the same customer within a window ÷ wishlisted products | Choose the window |

**Naming rule:** "cart abandonment" and "checkout abandonment" are always reported separately. The common industry figure lumps them together, so the unqualified term is never used.

### Order lifecycle and dating (decided)

An order moves through placed, paid, shipped, delivered, and completed. It is **completed** once the customer has received it and 7 days pass with no return request.

- Revenue, refunds, and returns are dated by the delivery date, not the order date. A refund reduces the period in which the item was delivered.
- Revenue counts only when an order completes. Deliveries from the last 7 days are marked pending on dashboards (proposed).
- Shipping revenue and tax collected follow the same dating.
- The simulator gives each order realistic shipping and delivery delays, so some orders are placed in one month and delivered in the next.

**Return window and completion (decided)**

- The return window is exactly 7 × 24 hours, from `delivered_at` to `delivered_at + 7 days`. Times are stored in UTC, and a day always means 24 hours.
- A return request made before the window closes moves the order to `return_requested` and pauses completion.
- If no request exists when the window closes, the order becomes `completed` at that moment (`completed_at = delivered_at + 7 days`).
- When a request is resolved, a fully approved return makes the order `refunded`. A partly approved or rejected return makes the order `completed`, with `completed_at` set to the resolution time. Refund amounts attach to the returned items.
- Requests after the window closes are not accepted in version 1.
- An order counts toward revenue only when it is `completed`, and refunded amounts reduce the period of the original delivery date.

## 10. Analytical questions

**A. Sales performance**

- How do revenue, orders, and AOV trend over time?
- Is there recurring seasonality across the two-year history, and how much is explained by promotions vs. the underlying calendar?
- Which categories, metals, and price tiers drive revenue vs. volume vs. margin?
- How are discounts associated with units sold and with margin?

**B. Product performance**

- Which products have high views but low purchases?
- Which are wishlisted often but rarely bought, and what behavior do those shoppers show (reviews, shipping info, return policy, revisits)?
- Which products and categories have the highest return rates?

**C. Conversion funnel**

- Where is the largest drop-off, and how does it vary by device, traffic source, and new vs. returning visitors?

**D. Cart and checkout abandonment**

- What are cart abandonment and checkout abandonment by category, cart value, and device?
- At which checkout step do shoppers leave?
- What share of abandoned carts is recovered, and how quickly?

**E. Customers**

- What is the repeat purchase rate, and how do gift buyers differ from self-purchasers?

**F. Pricing and metal costs**

- How did rising metal costs in year 1 change margin between repricings?
- What happened to units sold just before and after list-price increases?
- Did year 2 promotions recover volume without eroding margin, given higher base prices?

**G. Sign-in requirement**

- What share of guest sessions stop at the sign-in prompt, and does it vary by device or cart value?

**H. Sets**

- What share of buyers purchase a full set, and what share buy one or two pieces from it?
- Does the set discount raise order value enough to cover the lost margin?
- Do shoppers complete a set over several visits, and how long does it take?
- Do set discounts take sales away from the same pieces sold singly?

**Analytical discipline**

- Seasonality and promotion results are described as **associations** unless a controlled comparison supports more.
- Wishlist and abandonment behavior is described as observed patterns. Possible explanations are listed as hypotheses to investigate.
- Discount analysis compares incremental units against margin lost, checks for post-promotion dips (pull-forward), and notes that discounts are often applied to slower sellers.

## 11. Simulation plan

The goal is data with a believable business story that analysis can discover.

**Scope (proposed)**

- 24 months of history ending at the last full month before generation.
- Start with about 100,000 sessions, a few thousand customers, and a few thousand orders. Scale up or down after the Supabase size limit is checked.
- Tag everything `data_origin = 'synthetic'`. Real sign-ups are tagged `data_origin = 'live'` in the same tables.

**Target funnel ranges (proposed, tunable):** about 55% of sessions view a product; 8 to 12% of those add to cart; roughly half of carts reach checkout; roughly half to 60% of checkouts complete. That produces an overall session conversion in the low single digits, with jewelry at the lower end.

**Seeded patterns (documented in a ground-truth file, kept out of the analysis until findings are written)**

- Seasonal demand peaks around the four campaigns, plus year-end gifting.
- Mobile converts lower than desktop.
- Rings: high views and high abandonment at the shipping step.
- Some products are heavily wishlisted with low purchase rates.
- Higher return rate for rings (sizing).
- Discounts lift units but reduce margin, with a post-promotion dip for some categories.
- Low repeat purchase rate, higher among gift-heavy segments.
- Some shoppers buy a full set at once, while others complete a set over several visits.

**Experimental design built into the calendar**

- Vary promotions between years (for example, the Midyear Sale runs in year 1 but not year 2).
- Apply some promotions to selected categories only, so other categories act as comparison.
- Keep promo-free baseline periods.

This lets the analysis test whether its method recovers a known effect, while the README states plainly that the patterns were seeded.

**Metal prices and sign-in wall:** the simulator reads the monthly metal price series from Section 3, derives unit costs, and applies the repricing schedule. A share of guest sessions stop at the sign-in prompt, more often on mobile. Promotions and price changes are logged separately in the ground-truth file.

### Reference data and license policy (decided)

Maison Vill-Wick's data is generated by the simulator. Outside data only informs it, and only from clearly permissive sources, so there are no license gray areas.

- Allowed: CC0, public-domain, CC BY, Apache 2.0, and MIT sources, with credit in the README.
- Not used, even privately: datasets under non-commercial or share-alike terms (for example, Olist), and any dataset whose license cannot be confirmed.
- Raw rows from outside datasets are never committed to the repository. Only derived parameters (ratios and monthly shapes) are used.
- A reference log in the repository records each source, its license, the date checked, and what was borrowed.

| Source | License | Used for |
| --- | --- | --- |
| UCI Online Retail and Online Retail II | CC BY 4.0 | Repeat-purchase timing and order-size spread. A UK gift-ware retailer with many wholesale customers, so not for jewelry prices |
| U.S. Census Bureau Monthly Retail Trade, jewelry stores (NAICS 44831) | U.S. government statistics; confirm terms on census.gov | Monthly seasonality shape for jewelry retail, adjusted for the Philippine calendar |
| Shopify product CSV and GA4 event documentation | Published documentation | Column and event naming conventions only |
| theLook eCommerce (synthetic), optional | Confirm on its listing before use | Schema ideas only |

Funnel and conversion rates stay as stated assumptions (see the targets above) and are tested for sensitivity, because no clearly licensed jewelry funnel data has been confirmed.

## 12. Technology stack

| Layer | Choice | Status |
| --- | --- | --- |
| Frontend | JavaScript with React, Vite (dev server and build tool), and Tailwind CSS | decided |
| Backend and database | Supabase (Postgres, Auth, Row Level Security, Storage for images) | decided |
| Event tracking | OpenPanel SDK, wrapped in one `track()` function used everywhere | decided (OpenPanel and dual-write) |
| Simulator | Python (NumPy, psycopg), loading into Supabase | decided, built |
| Analytics models | SQL views or materialized views in an `analytics` schema; dbt optional | proposed |
| Dashboards | In-site pages in the React app reading the `analytics` views, with a chart library, rule-based interpretation text, and CSV, Excel and PDF downloads (Power BI dropped Nov 29, 2026) | decided |
| Notebooks | Jupyter, for forecasting, clustering, and uplift analysis | proposed |
| Hosting | Cloudflare, Vercel, Netlify, or Render for the frontend (compare at M2; all deploy from GitHub) | proposed |
| Editor, version control, and docs | VS Code, Git and GitHub, README, data dictionary, metric definitions doc | proposed |

**Early technical checks**

- Decision (Nov 27, 2026): Power BI loads CSV exports of the analytics views. A live connection through the Supabase session pooler was tried, and it failed with "the remote certificate is invalid" because Windows does not trust the Supabase root certificate. Installing that certificate was declined for now, so the live connection is optional and can be revisited at M6.
- Decision (Nov 29, 2026): Power BI is dropped. Analytics are shown inside the admin site, so the certificate problem above no longer applies. Interpretation is rule-based first; machine learning or AI-written text is a later addition once the core is polished. PDF export turns the table or chart on screen into a PDF.
- Run a small backdated import into OpenPanel to confirm how session and funnel features behave.
- Measure database size with a sample load, following the sizing plan in Section 7.3. The empty project measured 11 MB.

### Documentation standards (decided)

- **One shared vocabulary.** The data dictionary and the naming rule are the glossary. Use the same names in docs, code and dashboards.
- **Keep docs in step with behavior.** When a rule changes, update the blueprint, dictionary and simulator specification in the same sitting and log it in the change log.
- **Write docs for the reader.** Follow the GitHub Docs best practices: name the audience and purpose, give one or two core tasks per page, lead with the conclusion, use descriptive headings, plain words, active voice, short sentences and paragraphs, lists and tables for scanning, code blocks for commands, and bold on under 10% of the text. Write so the text translates and reads well with a screen reader.
- **Page shape for guides.** What it is, when to use it, common questions, and how to tell it is working.
- **Modern web platform for the storefront (M2).** Prefer native browser features (dialog, container queries, view transitions) with light fallbacks over heavy libraries, with performance and accessibility checked as in Google Chrome's Modern Web Guidance.

## 13. Positioning

Maison Vill-Wick is presented as one analytics-led project, not as separate tracks for different jobs. The README opens with the business problem, the data model, and the findings. How it was built (stack choices, event pipeline, storefront) follows as supporting evidence.

Breadth shows through the depth of the work itself: a clean data model, a working pipeline, and a storefront that produces the data. Tailoring for a specific application happens in the resume, cover letter, and portfolio intro, not in the repository.

## 14. Open decisions

**Settled in review**

- Currency is PHP. Price tiers: Entry ₱5,000 to 20,000; Core ₱20,000 to 80,000; Signature ₱80,000 and up.
- Live events from real sign-ups are written to both OpenPanel and Supabase. Event names follow GA4's standard names, and custom events follow GA4's naming rules.
- An order is completed once the customer has received it and 7 days pass without a return. Revenue and refunds are dated by delivery date, and count once the window passes. Shipping and tax are tracked, with tax excluded from revenue and AOV.
- No refunds after the 7-day window in version 1.
- Guests cannot check out. Registration collects the data in Section 4. Version 1 staff roles are Super Admin, Admin and Data Scientist; the rest of the staff hierarchy is Phase 2.
- Metal prices: simulated monthly series (seeded random walk) converted at a simulated monthly USD/PHP rate. Maison Vill-Wick reprices quarterly.
- Brand colors are deep brown, pale gold, and glowing gold. Typography uses free fonts only (Google Fonts): a Didone or Baskerville-style serif with a clean sans-serif.
- Product images come from free-license sources, sourced last.
- Frontend is React with Vite and Tailwind. Plain SQL views for the analytics layer, kept as files in the repository.
- Simulation baseline is about 100,000 sessions. Reference data comes only from clearly permissive licenses (CC0, CC BY, public domain), credited in the README.
- Dashboard delivery: the live admin site with the dashboards, screenshots, and a short walkthrough video.
- Two account types: customers (a guest is a customer who has not signed in) and staff, with a role hierarchy: Super Admin, Admin, then Merchandiser, Support, and Analyst. Customers have their own ID, and only accounts that can sign in (real sign-ups and three demo accounts) link to a login.

**Still open**

1. Hosting: Cloudflare, Vercel, Netlify, or Render, compared at M2. Decided Dec 6, 2026: Cloudflare Pages for the site (villwick-maison.pages.dev) and Supabase Storage for the photos.
2. Final font pairing, tested on the hero section at M2.
3. Image sources and the catalog built around them, done last in M2.
4. Supabase free-tier size limit, which the sizing plan in Section 7.3 covers. The baseline stays at 100,000 sessions until the test tier is measured.
5. Resolved Nov 27, 2026: metal prices and the USD/PHP rate are simulated, since the reuse terms of the World Bank Pink Sheet could not be confirmed. Remaining in M1: the calibration ranges and random-walk parameters.
6. Brand name: Maison Vill-Wick is chosen (written Vill-Wick, wordmark VILL•WICK, files and code use villwick). Run the trademark search and check repository and handle availability before M2.
7. Session traffic\_source values (direct, organic, social, referral, paid) are a simplification. Check GA4's default channel groupings and align them if wanted. Deferred.

## 15. Milestones

Each milestone is done when all its boxes are ticked. Build order (updated Nov 29, 2026): M0 and M1, then M4 (simulator), M5 (analytics views), M2 (storefront, sign-in and admin shell), M6 (in-site dashboards), then M3 (live tracking), then M7 to M9. M7 holds Phase 2 items and happens only if time allows. Milestone numbers are identifiers and do not change.

- [ ] **M0 Blueprint sign-off**
  - [x] Resolve the open decisions in Section 14, or defer them on purpose
  - [x] Sign off the scope baseline v1.0 (Section 2), done Nov 27, 2026
  - [ ] Review the rest of the blueprint, the data dictionary, and the simulator specification
  - [ ] Run the Vill-Wick trademark search and check repository and handle availability. A Google search and a GitHub repository search found no conflicts on Nov 27, 2026. The trademark registries, domains, and handles still need a manual check.
- [ ] **M1 Data foundation**
  - [x] Create the Supabase project (done Nov 27, 2026: `villwick-maison`, Seoul region, 11 MB empty)
  - [x] Add the `app` and `analytics` schemas (done Nov 27, 2026)
  - [x] Write the schema DDL for the version 1 tables in Section 7 (Phase 2 tables are skipped). Done Nov 27, 2026: migrations 0001 to 0006 in supabase/migrations create all 27 version 1 tables, with row level security switched on and no policies yet.
  - [x] Seed the Maison Vill-Wick catalog (with placeholder images), categories, collections, sets, promotions, and metal prices (done Nov 27, 2026: migrations 0007 and 0008; metal prices and USD to PHP are simulated)
  - [ ] Write the Row Level Security policies for customers and the three version 1 staff roles (row level security is already on for all 27 tables with no policies, so nothing is readable through the API yet), and test them
  - [x] Create the GitHub repository (README, folders, and a .gitignore that blocks secrets). Done Nov 27, 2026: public repository villwick-maison, two commits, secret scanning and push protection on. The issue board is deferred.
  - [x] Add the documentation conventions from Section 12 (done Nov 27, 2026)
- [ ] **M2 Storefront MVP**
  - [ ] Brand setup: palette, typography, wordmark (done); free-license images with a source log come last (in progress: product photo checklist)
  - [x] Home page: header, hero (a single image instead of a carousel), category tiles, promo banner slot
  - [x] Catalog page with side filters, sort, and search
  - [x] Product detail page with variant selection
  - [x] Cart that works for guests and merges on login (the cart lives in the browser, so it carries over when a guest signs in)
  - [x] Registration and login, with guests blocked from checkout; password reset and an account page with orders, profile and dark mode
  - [x] Simulated checkout: shipping, payment, confirmation. Card fields take published test numbers only; real card numbers are refused and cleared, and card details never leave the browser
  - [ ] Add the demo banner, privacy notice, terms, and credits pages, then deploy (compare Cloudflare, Vercel, Netlify, and Render)
    - [x] Credits: add SheetJS 0.20.3 (Apache 2.0), used for the admin Excel downloads
    - [ ] Credits: replace the two older photos listed in `CREDITS.md`, whose sources are unknown (layered necklaces and gold leaf sections on the home page)
    - [ ] Photos: hosted in the public Supabase Storage bucket `product-photos` (migration 0025, decided Dec 6, 2026); upload the `web-*.jpg` copies before deploying
    - [x] Hosting: Cloudflare Pages at villwick-maison.pages.dev, live Dec 7, 2026; one project with the shop and `/admin` (decided Dec 6, 2026)
- [ ] **M3 Tracking**
  - [ ] Build the `track()` wrapper that writes to OpenPanel and Supabase
  - [ ] Emit every must-have event with the full contract
  - [ ] Verify events in both systems with test sessions
  - [ ] Run a small backdated import into OpenPanel and note what happens
- [x] **M4 Simulator and historical load** (done Nov 30, 2026)
  - [x] Load monthly metal prices and the repricing schedule
  - [x] Generate customers, sessions, events, orders, deliveries, and returns (with noise, overlapping effects, decoys, and bots and duplicates)
  - [x] Run the dev tier, then the test tier, and check the database size against the sizing plan (Section 7.3) before the baseline tier
  - [x] Validate funnel ranges and seeded patterns, then write the ground-truth file
- [x] **M5 Analytics layer** (done Nov 30, 2026)
  - [x] Build the dimension and fact views
  - [x] Confirm each metric reproduces known simulator values
  - [x] Add basic data tests (no orphan keys, no negative prices, valid status order)
- [ ] **M6 Must-have dashboards**
  - [ ] Role-based access: Super Admin, Admin and Data Scientist, enforced with Row Level Security and tested
    - [ ] Demo Admin: only Products opens; typing the address of Analytics or Team is blocked
    - [ ] Demo Data Scientist: only Analytics opens; Products and Team are blocked
    - [ ] Demo Super Admin: every page opens, and every save shows the demo message
    - [ ] Private Super Admin: changes save
  - [x] Dashboard pages read the `analytics` views only (no personal data). Done Dec 4, 2026: migration 0020 functions return totals only
  - [x] Rule-based interpretation: plain-language text generated from the numbers, with tests. Done Dec 5, 2026: every tab, 30 tests in `admin/analytics-text.test.js`
  - [x] Downloads: CSV and Excel for every table, PDF for the table or chart on screen. Done Dec 5, 2026: every tab; PDF prints the open tab
  - [x] Admin product management: add, edit and archive (no delete). Done Dec 3, 2026; photo uploads wait for photo hosting
  - [x] Sales and product performance pages. Done Dec 5, 2026: Summary, Sales, Products and Pricing tabs
  - [x] Funnel and abandonment pages, including the sign-in prompt. Done Dec 5, 2026: Funnel and carts tab
- [ ] **M7 Next tier**
  - [ ] Wishlist, returns, reviews, and the extra staff roles (Business, Finance, Analyst, Merchandiser, Support), invitations, MFA, audit log, and AI-written interpretation or forecasting
  - [ ] Device and traffic segmentation, cart recovery, customer segments, and light inventory with stockouts
  - [ ] Admin additions (noted Dec 5, 2026, from a review of common admin dashboard features):
    - [ ] Overview "Recent changes" list: who changed which product or price, and when, read from `price_changes` and product updates
    - [ ] Empty and loading states checked on every admin panel, including a brand-new store with no data
    - [ ] Orders, Returns and Customers admin screens (the Phase 2 customer service decision of Dec 5, 2026)
    - [ ] Two-step sign-in (MFA) for staff, using Supabase's built-in support; `staff_profiles.mfa_enabled` is already designed
    - [ ] Sales by region on Analytics, as a ranked list from `orders.shipping_region` (no map)
- [ ] **M8 Advanced tier**
  - [ ] Demand forecasting
  - [ ] Customer clustering
  - [ ] Promotion and price-change effect analysis
- [ ] **M9 Packaging**
  - [ ] README that leads with the business problem and findings
  - [ ] Case-study write-up
  - [ ] Dashboard screenshots and demo video
  - [ ] Data dictionary, metric definitions, assumptions register, and reference log

M2 and M4 can overlap, and the simulator can run before the storefront is finished so dashboard design is not blocked. The dashboards (M6) are built after the storefront shell (M2) because they live inside the admin site.

## 16. Risks

- **Scope creep:** mitigated by the tiered priorities and milestone definitions of done.
- **Circular analysis:** simulated data confirms what was seeded. Mitigated by documenting the ground truth and adding live data from real sign-ups.
- **Seasonality is confounded with promotions:** mitigated by deliberate promotion variation in the calendar.
- **Two systems, one story:** OpenPanel and Supabase must share keys. Mitigated by the event contract and dual-write.
- **Free-tier limits:** database size and connection constraints. Mitigated by early tests and tuned volumes.

* **Personal data from sign-ups:** mitigated by asking for made-up names and phone numbers and never collecting ID documents.
* **Data source terms:** mitigated by using only clearly permissive sources (Section 11) and keeping a reference log.

## 17. Assumptions register (proposed)

Every simulator number that is an assumption rather than a measurement is listed here with an ID. Each report names the assumptions it depends on, and key findings are retested across the ranges below (sensitivity analysis). Ranges are proposed starting points.

| ID | Assumption | Starting value | Range to test | Basis |
| --- | --- | --- | --- | --- |
| A1 | Sessions that view at least one product | 55% | 45% to 65% | Assumption |
| A2 | Product-viewing sessions that add to cart | 8% to 12% | 4% to 15% | Assumption |
| A3 | Carts that reach checkout | About 50% | 35% to 60% | Assumption |
| A4 | Checkouts that complete | 50% to 60% | 40% to 70% | Assumption |
| A5 | Guest sessions that stop at the sign-in prompt | Set in M4 | Several levels, higher on mobile | Assumption |
| A6 | Monthly demand shape (seasonality) | U.S. jewelry-store monthly sales shape, adjusted for the Philippine calendar | ±20% around each month's multiplier | Public statistics, adapted from a U.S. shape (see the simulator specification for limits) |
| A7 | Metal price path | Simulated monthly series (gold, silver, platinum) with a simulated USD to PHP rate | Fixed by the seed, not varied | Simulated (seeded random walk), no external source |
| A8 | Repricing pass-through | Most of the cost change, quarterly | 70% to 100% | Assumption |
| A9 | Promotion uplift and post-promotion dip | Set in M4, recorded in the ground-truth file | Several levels | Assumption (planted) |
| A10 | Return rate, higher for rings | Set in M4 | Several levels | Assumption (planted) |
| A11 | Repeat purchase rate | Low, with timing shaped by UCI Online Retail | Several levels | Assumption plus CC BY data |
| A12 | Shipping and delivery delays | Set in M4 | Several levels | Assumption |
| A13 | Set discount for matching sets | 10% | 5% to 15% | Assumption |
| A14 | Share of orders that include a full set | Set in M4 | Several levels | Assumption (planted) |

- Every dashboard and write-up carries a "Simulated data" label.
- A finding is called robust only if it holds across the tested ranges.
- Changes to an assumption are logged with the ID, old and new values, date, and reason.

## 18. Safeguards and disclosures (proposed)

This is practical risk reduction for a fictional demo store, not legal advice. Anything beyond a portfolio, such as selling real products, needs proper legal advice.

| Risk | Safeguard |
| --- | --- |
| Maison Vill-Wick is mistaken for a real store, or flagged as phishing because a fake store asks for logins | The footer of every page says the store is fictional, and checkout, order and policy pages carry a "Demo store" notice: Maison Vill-Wick is a fictional brand, and nothing is sold or shipped. Checkout is simulated and never asks for real card numbers. People who sign up are told not to reuse real passwords. Every page asks search engines not to index it (`noindex`) |
| Brand name could overlap an existing business | Search trademark databases (for example WIPO's Global Brand Database and the Philippine IPO's search) before using the name publicly for a domain, repository, or logo. Keep the "fictional demo" label visible. Aurelia was dropped after other jewelry businesses turned up using it. Check Vill-Wick the same way, plus repository and social handles, before M2 |
| Personal data from sign-ups | Short privacy notice and a consent checkbox before sign-up, recorded in `consent_log`. Ask for made-up names and phone numbers and collect the minimum. Never request government IDs or real card data. Live data is kept and archived like all real data. A person who asks for erasure is handled through the privacy contact, which must be set up before the site is shared |
| Leaked credentials or abused sign-ups | Never commit secrets: `.env` files go in `.gitignore`. Only the Supabase public key is used in the browser, and the service-role key never leaves a trusted machine or server. Row Level Security on every table. Turn on GitHub secret scanning, and rotate any key that leaks. Use email verification and rate limits, plus a bot challenge on the public demo (for example, Cloudflare Turnstile) |
| Dataset, image, and font licenses | Permissive-only policy (Section 11). Credit sources in the README, keep the reference log and image log, and keep a copy of each license text |
| Misleading claims about results | Label everything as simulated, keep the assumptions register, avoid causal language, and describe the author's own contribution accurately on a resume and in interviews |
| Other brands' material | No real brand logos, product photos, or copied product text. Take inspiration, not trade dress, and use an original wordmark |
| Third-party service terms | Read the free-tier terms of Supabase, OpenPanel, and the host for demo use with real sign-ups |
| Fraud features look real | Fraud flags and identity verification status are demo features. No real identity checks or payment processing exist |

**Pages the site includes:** demo notice, privacy notice, short terms of use (demonstration only, no warranty), a contact for deletion and takedown requests, and a credits page listing sources and licenses.
