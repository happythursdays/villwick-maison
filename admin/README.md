# Admin site

The staff area of Maison Vill-Wick. Staff sign in with their own account, separate from any shopping account, and see only the tools their role allows. All store data is simulated, apart from sign-ups and orders from people testing the shop.

The layout follows the admin mockups on the design canvas: a light sidebar with icons, a top bar with the role and the person's initials (which open the account menu with Settings and Sign out), and square panels and tables. The icon beside the logo switches between the full sidebar and a small icon-only one; the choice is remembered in that browser. Tablets below 1024 pixels start with the small sidebar, as in the tablet mockups. Light, dark or match-device colours are chosen in Settings and saved to the account. Screens narrower than 768 pixels open `phone.html`, a short note to use a larger screen, instead of separate mobile pages.

## Roles

| Role | Level | Sees |
| --- | --- | --- |
| Super Admin | 0 | Everything, including the Team page |
| Admin | 1 | Products and Settings |
| Data Scientist | 1 | Analytics and Settings, with no personal data and no catalog changes |

Access follows the blueprint's version 1 roles. The design canvas also shows Orders, Returns and Customers screens; those are Phase 2 and are not in the sidebar yet. Pages that are not built yet show a **Soon** tag. Each page names the roles that may open it. A signed-in staff member who opens a page outside their role is sent to the overview with a short note. The database enforces the same limits, so hiding a link is never the only protection.

## Pages

| Page | Files | Who |
| --- | --- | --- |
| Staff sign in | `signin.html`, `auth.css`, `auth.js` | Anyone |
| Choose a password | `change-password.html`, `auth.css`, `auth.js` | Staff signing in with a temporary password for the first time |
| Overview | `index.html`, `index.css`, `index.js` | All staff; store figures show for Super Admins and Data Scientists, the catalog check for Super Admins and Admins |
| Products | `products.html`, `products.css`, `products.js` | Super Admin and Admin |
| Add or edit product | `product-edit.html`, `products.css`, `product-edit.js` | Super Admin and Admin |
| Analytics | `analytics.html`, `analytics.css`, `analytics.js`, `analytics-charts.js`, `analytics-text.js` | Super Admin and Data Scientist |
| Messages | `messages.html`, `messages.css`, `messages.js` | Super Admin and Admin |
| Team | `team.html`, `team.css`, `team.js` | Super Admin |
| Settings | `settings.html`, `settings.css`, `settings.js` | All staff: own name, password and colour mode, and a summary of the account's role, last sign-in and start date. Super Admins and Admins also get the help chat **I'm away** switch |
| Phone note | `phone.html`, `auth.css` | Phones |

Shared files: `style.css` (colors, type and layout, light and dark), `admin.js` (Supabase client, staff check, sidebar and its size, top bar, colour mode, sign out) and `config.js` (the project address and public key only). The sign-in pages show `web-ring-hand.jpg` (the same photo as the shop sign-in page), and the Products page shows product photos, both from the public Supabase Storage bucket `product-photos` (migration 0025) that the shop uses.

## One-time setup

These steps are done once, in the Supabase dashboard.

### 1. Run the migration

Run `supabase/migrations/0017_staff_access.sql` in the **SQL Editor**. It adds the Data Scientist role, the temporary-password flag and the staff functions.

Then run `supabase/migrations/0018_staff_settings.sql`, `supabase/migrations/0019_staff_products.sql` `supabase/migrations/0020_dashboard_summary_sales.sql`, `supabase/migrations/0021_session_activity.sql` and `supabase/migrations/0022_dashboard_funnel_products_pricing.sql`. 0018 lets each staff member save their own name and colour mode from Settings; until it runs, Settings shows a note, and the colour mode is kept in that browser only. 0019 adds the product tools. 0020 adds the dashboard numbers; until it runs, the Analytics page says so. 0021 makes the dashboards fast enough for Supabase's 8-second request limit; without it, the Summary view can fail with code 57014. 0022 adds the Product performance, Funnel and carts, and Pricing views; until it runs, those views say so. `supabase/migrations/0023_staff_catalog_overview.sql` adds the catalog summary on the overview. `supabase/migrations/0024_demo_staff_accounts.sql` adds the demo account rules. `supabase/migrations/0026_demo_email_lock.sql` stops demo accounts from changing their email or phone number (it needs 0024 first). `supabase/migrations/0027_help_chat.sql` adds the help chat and the Messages page; until it runs, the Messages page shows an error and the shop chat cannot send messages. `supabase/migrations/0028_chat_sample_thanks.sql` removes the unanswered thank-you message from the first sample conversation. `supabase/migrations/0029_chat_assign.sql` gives each chat to one admin, adds the away switch and closes quiet chats; it needs 0027 first.

### 2. Deploy the create-staff function

The Team page creates logins through a Supabase Edge Function, because creating a login needs the secret key, which never goes in the browser or the repository.

1. Open **Edge Functions**, click **Deploy a new function**, then **Via Editor**.
2. Replace the starter code with the contents of `supabase/functions/create-staff/index.ts`.
3. Name the function `create-staff`, then click **Deploy function**.
4. If the function's settings show **Verify JWT**, leave it on. The function also checks that the caller is an active Super Admin.

To change the function later, open it, paste the new code and click **Deploy updates**.

Supabase gives the function its project address and keys automatically. No secrets need to be added.

### 3. Set up the first Super Admin

The first Super Admin is the only staff account made by hand. Use an email that is not already a shopping account. A Gmail address with `+admin` added before the `@` works as a separate address.

1. Open **Authentication**, then **Users**, then **Add user**, then **Create new user**.
2. Enter the email and a strong password, and turn on **Auto Confirm User**.
3. Run this in the **SQL Editor**, with the name and email changed:

   ```sql
   insert into app.staff_profiles (staff_id, display_name, role, role_level, accepted_at)
   select id, 'Jamie Villanueva', 'super_admin', 0, now()
     from auth.users
    where email = 'name+admin@example.com';
   ```

   The result should say `INSERT 0 1`. `INSERT 0 0` means the email did not match a user.

## Open the admin site

1. Open `admin/signin.html` in VS Code and click **Go Live**.
2. Sign in with the Super Admin account from step 3.

The admin site keeps its sign-in separate from the shop (storage key `vw-admin-auth`), so signing in to one does not sign in to the other.

## Overview

- **Last 6 months** (Super Admins and Data Scientists) shows simulated revenue with its change, completed orders and conversion, a small revenue-by-month chart (the same chart as Analytics, without the comparison line) and a link to Analytics.
- **Catalog** (Super Admins and Admins) sums up the catalog in one sentence: active products by category, sizes on sale and their average margin at today's list price and unit cost, and archived products.
- **Needs attention** lists active products with a size priced below its unit cost, a size with a margin under 50% (the catalog normally sits at 55% to 65%), or no size on sale, each with an Edit link.

The sidebar is the only menu; the overview has no separate link cards.

## Products

- **Products** lists every product with Active, Archived and All tabs, a search box and a category filter, 20 to a page.
- **Add product** and **Edit** open the same form. One price applies to every size. The sizes on offer follow the category (rings US 5 to US 10, necklaces 16 to 20 in, earrings one size, bracelets 6.5 to 7.5 in or S to L). A switched-off size is hidden from the store.
- The **Cost** section (metal weight, stone cost, labor cost) shows the unit cost and margin as they are typed, and warns when the price is below cost. Unit cost uses the latest metal price, the same sum as the catalog seed.
- Changing the price of a product asks why (metal cost, seasonal or correction). Each change is logged in `price_changes` for the pricing analysis.
- The category is fixed once a product is saved, because its product code and sizes depend on it. Sets are read-only here.
- **Archive** hides a product from the store and **Restore** brings it back. Nothing is deleted.
- Photos are shown but cannot be uploaded yet; that waits for photo hosting.

## Messages

- Customers who pick **Talk to a person** in the shop's Help chat, while signed in, show here as live chats. Guests are asked to sign in first.
- Each chat belongs to one person. New chats go to Admins in turn, skipping anyone who is away. Super Admins are not in the turn. When no Admin is available, the chat shows at the top of the Super Admins' list as **Unassigned**, and the Super Admin who replies takes it over.
- Admins see only their own chats. Super Admins see every chat, with an **Assigned to** name.
- **Open** and **Closed** switch between the two lists. Each chat shows the customer's name, topic, last message and time, a dot when it is unread, "moved from" when it came from someone who went away, and "closes in" once the team has replied.
- A chat closes by itself 15 minutes after the team's last reply if the customer says nothing more. **Close chat** closes it sooner. A closed chat cannot be opened again; if the customer writes later, it starts a new chat.
- Customers see replies as "first name · Vill-Wick team". Lines such as "This chat moved to Ana" are for staff only.
- The list updates every 20 seconds. The sidebar shows the number of unread open chats beside **Messages**.
- The page shows whether the signed-in person is available or away, with a link to **Settings**, where the **I'm away** switch is. Turning it on moves that person's open chats to the next Admin straight away.
- Demo accounts see sample chats from simulated customers, which never close by themselves. Two belong to the demo Admin. The third is unassigned, so only the demo Super Admin sees it, at the top of the list. They cannot reply, close chats or switch to away. When the Phase 2 Support role exists, this page moves to it.

## Analytics

- **Views.** Summary, Sales, Product performance, Funnel and carts, and Pricing, each a link in the sidebar under the Analytics heading (`analytics.html#sales` and so on), so a view can be bookmarked or shared. The page heading and top bar name the open view. Customers, Returns and Data quality are Phase 2.
- **Summary** shows revenue, completed orders, average order value, conversion, cart abandonment and return rate, each with its change against the comparison period; the revenue trend; the conversion funnel; the top five products; orders by device; and the promotion calendar.
- **Sales** shows revenue by month and by category, sets bought whole or piece by piece, the revenue components from gross sales to net product revenue (shipping and tax tracked apart), and gross margin by category.
- **Products** lists every product with the visits that viewed it, the share of those that added it to the cart, units sold, revenue and gross margin. Column headings sort the table, 10 products to a page, with category and set filters of its own. Below it: wishlist saves bought within 30 days by category, and the pieces bought with a set ring.
- **Funnel and carts** shows the funnel overall, by device and by traffic source; checkout steps reached; cart abandonment overall and by cart value, and checkout abandonment, always as separate figures; the checkout sign-in prompt and its drop-off by device; and cart recovery within 7 days.
- **Pricing** shows gross margin by month with the months of list-price changes marked; units a day of the repriced products in the 30 days before and after each change, with the promotion days inside each window; promotion days against other days; price tiers; and gold, silver and platinum prices per gram, indexed to the first month shown. Choose **All months** to see both years. Products and Pricing show one period, so the comparison filter does not apply there.
- **Filters.** Last 3, 6 or 12 months or all months, ending with the last month of data; compared with the months before, the same months a year earlier, or nothing; device; and channel. Every panel follows the same filters.
- **Data switch.** Simulated (the default), Real (sign-ups and orders from the live shop, `data_origin = 'live'`) or Both. The label beside the heading always names the data on screen, and downloads carry it too.
- **What the data says** is rule-based: fixed sentences filled from the numbers in `analytics-text.js`. Revenue changes during promotions are described as associations, not causes, and small samples are flagged first. The tests run with `node --test analytics-text.test.js` from this folder (Node 18 or later, nothing to install).
- **Downloads.** CSV gives every table of the view in one file. Excel gives one sheet per table, using SheetJS 0.20.3 (Apache 2.0) from its own CDN, loaded only when Excel is clicked and pinned with an integrity hash. PDF opens the print dialog with a print layout; choose **Save as PDF**.
- **Charts** are plain SVG and HTML. Hovering the trend chart, or focusing it and pressing the arrow keys, shows each month; **Show the numbers** lists them as a table.
- **Privacy.** The page receives totals only, from `app.analytics_summary`, `app.analytics_sales`, `app.analytics_products`, `app.analytics_funnel` and `app.analytics_pricing`. No customer names, emails, addresses or IDs reach the browser.

## Add staff

1. Open **Team** and click **Add staff**, then fill in the name, work email and role.
2. Click **Create account**. The page shows the email, a temporary password and the sign-in link once.
3. Click **Copy details** and send them to the person privately, then click **Done**.
4. At first sign-in, the person must choose a new password of at least 10 characters. Until then, the Team page shows **Waiting for first sign-in**.

Staff accounts are never deleted. **Change role** switches between Admin and Data Scientist. **Archive** turns an account off, and **Restore** turns it back on. Nobody can change their own account, and Super Admin accounts are changed by hand in Supabase.

## Look and copy

The admin site avoids the common signs of template or AI-made design: no gradients, rounded cards, emoji icons, arrows on links, zero-padded numbers or small uppercase labels above headings. Colours are the brand's own ivory, sage, espresso and gold. Panels are used for dashboards and forms only; summaries are written as sentences or plain rows of figures instead of number tiles, and every sentence on a page has a job (a rule, a definition or a status). On wide screens the page content stops at 80rem (about 1,280px) and sits in the middle, so lines and tables do not stretch from edge to edge. Body text is 17px; chart styles shared by Overview and Analytics live in `charts.css`.

## Demo accounts

The portfolio lists demo logins for the Super Admin, Admin and Data Scientist roles. They use made-up addresses on `villwick.example`, a domain reserved for examples, so no mail is ever sent to them.

- Demo accounts open every page of their role and show the same data as any other account.
- Changes are refused by the database (migration 0024): products, sizes and prices, staff names, roles and archiving, new staff accounts, and the account's own password. Migration 0026 also refuses a change to a demo account's email or phone number, so nobody can take over a public demo login. The page shows "This is a demo account, so changes are not saved."
- The top bar shows the role with "· Demo". Colour mode still works, saved in that browser only.
- On the Team page, a demo Super Admin sees "Hidden in the demo" instead of the email of any real account.
- The owner keeps a private, non-demo Super Admin for real changes. A demo account's password can still be reset from the SQL editor.

Marking an account as demo is done by hand in the SQL editor (`update app.staff_profiles set is_demo = true where staff_id = ...`), so personal emails never appear in the repository.

## Common questions

**Why temporary passwords instead of invitation emails?** Supabase's built-in email only reaches members of the Supabase project team, at about 2 emails an hour. Invitation emails can replace temporary passwords once a custom email provider is connected.

**Who handles orders, returns and customer questions?** Nobody in version 1. Orders, Returns and Customers screens and the Support role are Phase 2. Real orders placed in the shop stay at "paid" (or "placed" for cash on delivery), so they never complete and the Real data switch shows no revenue yet. Deletion and takedown requests arrive through the contact on the privacy page and are handled by hand in Supabase.

**A staff member forgot their password.** Version 1 has no reset email for staff. In **Authentication**, then **Users**, open the user and send a password recovery, or set a new password, then ask them to change it after signing in.

**Sign-in says the account is not a staff account.** The login exists but has no `staff_profiles` row, or it is a shopping account. Check step 3 or the Team page.

## How to tell it is working

- Signing in as the Super Admin opens the overview with "Good morning", "Good afternoon" or "Good evening" and the first name, and the sidebar shows Overview, Products, Analytics, Team and Settings.
- A new staff account appears on the Team page as **Waiting for first sign-in**, and changes to **Active** after the person chooses a password.
- An Admin sees Overview, Products and Settings. A Data Scientist sees Overview, Analytics and Settings. Opening `team.html` sends them to the overview, and an Admin opening `analytics.html` is sent there too.
- Analytics opens on Summary with **Simulated data** beside the heading. On the full simulated history, the default filters show "Showing May to Oct 2026, compared with Nov 2025 to Apr 2026". Switching to **Real** before any live orders exist shows "No real data yet".
- In Settings, choosing **Dark** changes the colours at once, and signing in on another computer opens in dark too. **Match device** follows the computer's own light or dark setting.
- Saving a new name in Settings updates the initials and the account menu straight away.
- The icon beside the logo (named **Collapse menu** on hover) shrinks the sidebar to icons, and pressing it again (**Expand menu**) brings the names back. The choice stays after a reload.
