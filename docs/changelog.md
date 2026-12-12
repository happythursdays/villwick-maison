# Changelog

What changed in the plan and the build, newest first. The current plan is in [blueprint.md](blueprint.md).

## Dec 12, 2026

v0.36 - one admin per chat

- before this, every admin saw every chat, so two people could answer the same customer (or nobody, each thinking the other had it). now each chat belongs to one admin, like Shopee or TikTok live chat
- new chats go to admins in turn. super admins aren't in the turn, they see everything and pick up any chat no admin could take
- an "I'm away" switch in Settings. new chats skip you, and your open chats move to the next admin right away
- a chat closes 15 minutes after the team's last reply if the customer goes quiet. writing again starts a new chat
- customers see who's answering, like "Ana · Vill-Wick team"
- in the demo, the Admin gets two of the sample chats and the third is unassigned, so the demo Admin and demo Super Admin actually see different lists
- migration 0029, plus guard checks for the away switch and chat owners

v0.35 - made the chat answers more specific

- shipping now lists delivery times for Metro Manila, rest of Luzon, Visayas and Mindanao, with example places, and says no international shipping for now. the Shipping page matches
- returns lists the steps, ring sizing points to a new Ring size guide page (size chart plus two ways to measure at home) instead of the team, and my order explains step by step how to find your orders
- links in the chat sit on their own line and are underlined so they're easier to see, and long answers start at the top
- ring product pages and every footer link to the size guide
- the size guide has a small line drawing beside each way to measure (the hole of a ring, a paper strip around a finger). drawn in code, so they follow dark mode and need no photo credit
- took out the far-flung islands row, Mindanao covers those now
- the Ring sizing sample conversation had the customer saying thank you to nobody. migration 0028 just removes the thank-you, so it's an open question waiting for a reply

v0.34 - built the help chat

- Help button on every shop page (desktop and phone), with the five topics and their answers, "did that answer it?", and talk to a person
- signed-in customers can message the team and see replies in the chat. a dot on the Help button means there's a reply. the account page got a Messages section too
- new Messages page on the staff site for Super Admins and Admins, with an unread count in the sidebar
- migration 0027 adds the chat tables and functions. nobody reads the tables directly, only through the functions, and demo staff only see 3 sample conversations from simulated customers (so no real customer's messages ever show to the public demo logins)
- guard tests now check the chat too: guests and Data Scientists can't read messages, demo accounts can't reply, and the chat answers and asks guests to sign in

v0.33 - the help chat moved into version 1 (just the chat, the other customer service screens stay Phase 2)

- topic buttons with set answers first, no AI. "talk to a person" only for signed-in customers
- Admins and Super Admins answer from a new Messages page for now, and it goes to the Support role once customer service is live in Phase 2
- made the mockup: shop chat on desktop (clickable), phone for a guest, phone for a signed-in customer, and the staff Messages page
- refreshed the README for recruiters: what's built, how to try it, a status table, and a small diagram. the Supabase how-to moved to docs/real-and-simulated-data.md

## Dec 10, 2026

v0.32 - added the guard tests, basically a security guard for the site that doesn't need Claude

- GitHub runs them after every push (and there's a Run workflow button). red X and an email if something breaks
- checks for leaked keys, missing noindex, broken links, photos without credits, locked private data, demo accounts that can save, page errors, broken photos, accessibility, and the shop flow up to the sign-in at checkout
- nothing in them changes data. no orders, no new accounts
- the main index.html was missing noindex and the referrer policy. first thing the guard caught, fixed

## Dec 7, 2026

v0.31 - noted the next thing to build: a customer help chat with auto replies, then "want to talk to a real person?". nothing designed yet

v0.30 - locked the demo emails and finished the credits

- demo staff accounts can't change their email or phone anymore (migration 0026), so nobody can take over a public demo login
- credits page and CREDITS.md now name every photographer with a link to the photo, plus SheetJS
- nine old photos had no known source so they're gone. the category tiles, two set tiles, Register and staff sign-in reuse credited photos, and the hero, Perle Pearl Pendant and Perle Drop Earrings got new ones
- the two photo-and-text sections on the home page are blank for now. blank is better than uncredited
- added a GitHub Actions workflow that pokes the database every 3 days so the free Supabase project doesn't fall asleep

v0.29 - redid the staff sidebar

- sidebar is split into sections with lines in between
- Analytics is now a title (not clickable) with the five views listed under it as their own links, so the tabs are gone
- the tag under VILL•WICK says STAFF for everyone
- key figures are a plain row of numbers, panel headings use the heading font in sentence case
- site is live on Cloudflare Pages

## Dec 6, 2026

v0.28 - photos and going live

- 39 of 40 products have a free-license photo. Pexels License got added to the allowed list. Celeste Sapphire Pendant still has none
- photos moved to the public Supabase Storage bucket `product-photos` (migration 0025), so the hosted site shows them and the originals stay off GitHub
- only Super Admins and Admins can change photos, and demo accounts can't
- hosted on Cloudflare Pages at villwick-maison.pages.dev

## Dec 5, 2026

v0.27 - admin audit. every admin page passes the accessibility check in light and dark at 1440, 1024 and 820 pixels with no sideways scrolling. still open: the role-based access test, the SheetJS credit, photo hosting

v0.26 - went through common admin dashboard features and listed the useful ones for later (recent changes, empty and loading states, customer service screens, staff two-step sign-in, sales by region). skipped chat, mail, kanban, calendar, color skins, live counters and command palettes since a single jewelry store doesn't need them

v0.25 - admin layout pass. content is capped at 80rem and centered, text is one step bigger (17px body), the overview shows three big store figures next to a revenue-by-month chart. chart styles moved into charts.css

v0.24 - fixed the parts that looked AI-made. removed the tiny uppercase labels on sign-in, the overview link cards and its four number tiles, and page intros that only described the page. the overview now shows the last six months of store figures, plus the catalog in one sentence with the "Needs attention" list. demo accounts use role names

v0.23 - demo staff accounts

- Super Admin, Admin and Data Scientist demo logins on made-up `villwick.example` emails, look but don't change
- migration 0024 adds `staff_profiles.is_demo`, and the database refuses their changes to products, prices, staff and their own password
- a demo Super Admin can't see real staff emails
- decided customer service stays Phase 2. no Orders, Returns or Customers screens in version 1, so real orders stay at paid or placed and the Real switch shows no revenue yet

v0.22 - fuller overview and Settings. Super Admins and Admins get a catalog summary and a "Needs attention" list (below cost, margin under 50%, no size on sale) from migration 0023. Settings has two columns and a "Your account" card

v0.21 - Analytics done for version 1. added the Products, Funnel and carts, and Pricing views (migration 0022). cart and checkout abandonment are separate numbers. Pricing shows margin by month with price changes marked, units before and after each change, promotion days vs other days, price tiers and metal prices

v0.20 - speed fix. the Summary view kept timing out because the funnel was counted from every event on every load. `analytics.session_activity` now keeps one row per session, updated by triggers (migration 0021). same numbers, way faster

## Dec 4, 2026

v0.19 - Analytics part 1. Summary and Sales views with the shared bits every view uses: filters, the Simulated, Real or Both switch, "What the data says" text, and CSV, Excel (SheetJS) and PDF downloads. migration 0020 adds role-checked functions that only return totals

v0.18 - kept the admin to the version 1 roles. the design canvas had Orders, Returns and Customers for Admins but those are Phase 2, so Admins see Products, Data Scientists see Analytics, Super Admins see Team

## Dec 3, 2026

v0.17 - Products page. Super Admins and Admins list, search, filter, add, edit, archive and restore products (migration 0019). cost fields show unit cost and margin live, and every price change is logged with a reason. photos show but can't be uploaded yet

v0.16 - Settings page. staff change their own name, password and color mode (migration 0018). the account menu has Settings and Sign out

v0.15 - start of admin. staff sign-in, forced password change on first sign-in, an overview and the Team page. migration 0017 adds the data_scientist role and the staff functions. staff creation moved into version 1 through the create-staff Edge Function with temporary passwords, since Supabase's built-in email only reaches the project team

## Dec 2, 2026

v0.14 - storefront audit fixes. every page gets `noindex`, a referrer policy and an integrity check on the Supabase script. added password reset, the account page, a separate Orders page and order details. seasonal promotions apply at checkout (migration 0016). a bunch of accessibility fixes

v0.13 - headings, product names and prices switched from Bodoni Moda to Tinos. Bodoni Moda stays for the wordmark only

v0.12 - simulated checkout (migration 0015). one page for shipping and payment, then a confirmation page. `app.place_order` checks prices, applies the set discount, adds shipping and 12% VAT, and writes the whole order tagged `live`. test card numbers only, real ones get refused and nothing card-related is stored

v0.11 - real sign-ups are tagged `live` instead of `tester` (migration 0014) and are meant to replace the simulated data over time. added the private `monitor` views. dashboards get a Simulated, Real or Both switch

## Dec 1, 2026

v0.10 - storefront work. one type scale, one spacing scale and shared controls, no inline styles. added Shop all, a search icon and draft Shipping, Returns, Privacy, Terms and Credits pages. shipping is free from ₱10,000 and ₱250 below that, same rule as the simulator

## Nov 30, 2026

v0.9 - analytics views done (M5). 7 dimension views, 8 fact views and a data window view (migrations 0010 and 0011), 56 data tests passing, and a check against the simulator's own numbers. cart recovery reads zero because the simulator doesn't plant returning cart buyers

v0.8 - simulator done (M4). 100,000 planned sessions (102,041 with bots), passed validation, loaded into Supabase at 219 MB of the 400 MB target

## Nov 29, 2026

v0.7 - dropped Power BI. analytics moved inside the admin site with role-based dashboards, rule-based summaries and CSV, Excel and PDF downloads. version 1 roles are Super Admin, Admin and Data Scientist. nothing gets deleted, only archived. new build order: M0 and M1, M4, M5, M2, M6, M3, then M7 to M9

## Nov 27, 2026

v0.6 - scope baseline v1.0 signed off. added the database sizing plan and the docs rules. made the Supabase project (Seoul region, 11 MB empty). Power BI was going to load CSV exports because the live connection failed on a certificate error

v0.5 - added the scope baseline, the return window and completion rules, moved staff management to Phase 2, and put the simulator and analytics before the storefront
