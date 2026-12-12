# Customer UI (storefront)

The Maison Vill-Wick shop that customers see (milestone M2). It is written in plain HTML, CSS and JavaScript, with no install step and no build tool.

## Run locally

1. In the Supabase dashboard, open **Settings > API Keys** (or the project's **Connect** button) and copy the project URL and the publishable key. A legacy `anon` key also works. Paste both into `config.js`. Both are safe in the browser because row level security protects the data. The secret key, the service-role key and the database password never go in this folder.
2. Apply `supabase/migrations/0012_storefront_read_access.sql` to the database, and add `app` to **Exposed schemas** in the Data API settings.
3. Open the repository root in VS Code, open `customer ui/index.html`, and click **Go Live**. Photos load from the Supabase Storage bucket, so an internet connection is needed to see them.

Without step 1, the pages still open and show "The collection could not be loaded".

## Files

Each screen has a desktop page and a mobile page. Both pages of a screen share the same script.

| Screen | Desktop | Mobile | Script |
| --- | --- | --- | --- |
| Home | `index.html`, `index.css` | `mobile-index.html`, `mobile-index.css` | `index.js` |
| Shop | `shop.html`, `shop.css` | `mobile-shop.html`, `mobile-shop.css` | `shop.js` |
| Product | `product.html`, `product.css` | `mobile-product.html`, `mobile-product.css` | `product.js` |
| Sign in | `signin.html`, `auth.css` | `mobile-signin.html`, `mobile-auth.css` | `auth.js` |
| Create account | `register.html`, `auth.css` | `mobile-register.html`, `mobile-auth.css` | `auth.js` |
| Check your email | `verify.html`, `auth.css` | `mobile-verify.html`, `mobile-auth.css` | `auth.js` |
| Forgot password | `forgot-password.html`, `auth.css` | `mobile-forgot-password.html`, `mobile-auth.css` | `auth.js` |
| New password | `reset-password.html`, `auth.css` | `mobile-reset-password.html`, `mobile-auth.css` | `auth.js` |
| My account | `account.html`, `account.css` | `mobile-account.html`, `mobile-account.css` | `account.js` |
| Orders | `orders.html`, `account.css`, `orders.css` | `mobile-orders.html`, `mobile-account.css`, `mobile-orders.css` | `orders.js` |
| Cart | `cart.html`, `cart.css` | `mobile-cart.html`, `mobile-cart.css` | `order.js`, `cart.js` |
| Checkout | `checkout.html`, `checkout.css` | `mobile-checkout.html`, `mobile-checkout.css` | `order.js`, `checkout.js` |
| Order placed | `confirmation.html`, `checkout.css` | `mobile-confirmation.html`, `mobile-checkout.css` | `confirmation.js` |
| Shipping | `shipping.html`, `policy.css` | `mobile-shipping.html`, `mobile-policy.css` | none |
| Returns | `returns.html`, `policy.css` | `mobile-returns.html`, `mobile-policy.css` | none |
| Ring size guide | `size-guide.html`, `policy.css`, `size-guide.css` | `mobile-size-guide.html`, `mobile-policy.css`, `mobile-size-guide.css` | none |
| Privacy Policy | `privacy.html`, `policy.css` | `mobile-privacy.html`, `mobile-policy.css` | none |
| Terms of Use | `terms.html`, `policy.css` | `mobile-terms.html`, `mobile-policy.css` | none |
| Credits | `credits.html`, `policy.css` | `mobile-credits.html`, `mobile-policy.css` | none |

Shared files:

- `style.css`: colors for light and dark mode, the type and spacing scales, fonts, shared controls (buttons, fields, selects, chips, filters, swatches, expandable sections), product cards, and the desktop header and footer.
- `mobile-style.css`: the mobile header, menu and footer.
- `config.js`: the Supabase address and public key.
- `app.js`: the Supabase connection, the signed-in name and Sign out in the header, dark mode for signed-in shoppers, cart count and add to cart, seasonal calendar, mobile menu, and price formatting.
- `auth.js`: the sign-in, create account and email check forms.
- `catalog.js`: loads products, prices and sets from Supabase, matches product photos, and builds product cards.
- `chat.js` and `chat.css`: the Help button and chat on every page. Topic answers for everyone; signed-in customers can chat with the team, and the account page's **Messages** section opens their conversations. Replies show the team member's first name. A chat closes 15 minutes after the team's last reply if the customer says nothing more, and writing again starts a new chat. Needs migrations `0027_help_chat.sql` and `0029_chat_assign.sql`.

Scripts load in this order at the bottom of each page: the Supabase library (from a CDN), `config.js`, `app.js`, `chat.js`, `catalog.js`, then the page script.

## Accounts setup

Sign-in uses Supabase Auth with email and password.

1. Apply `supabase/migrations/0013_customer_accounts.sql`. It adds `theme_preference`, creates the customer record and consent records at sign-up, and lets each signed-in customer read and edit only their own record.
   Then apply `0014_live_signups.sql`, `0015_checkout.sql` for checkout, and `0016_checkout_promotions.sql` for seasonal promotions. New sign-ups are tagged `data_origin = 'live'`. To see them apart from the simulated customers, choose the `monitor` schema in the Table Editor: `monitor.customers` lists real sign-ups and `monitor.testers` lists simulated ones.
2. In **Authentication > URL Configuration**, add the address the site runs on to **Redirect URLs**, for example `http://127.0.0.1:5500/**`. The link in the confirmation email returns to `verify.html`, and the password reset email returns to `reset-password.html`.
3. Email limits: without a custom email (SMTP) provider, Supabase sends only to members of the project's team, about 2 emails an hour, and only with the default email that holds a link. The link works with `verify.html`.
4. Optional, for a typed code: connect a free SMTP provider in **Authentication > Emails > SMTP Settings**, then add `{{ .Token }}` to the **Confirm signup** email. `verify.html` accepts 6 to 8 digits.

## Saving to GitHub

The folder name `customer ui` has a space, so Git commands need quotes around it. Without quotes, Git reads two names (`customer` and `ui`) and skips the folder.

```
git add "customer ui"
git commit -m "Short description of the change"
git push
```

Single quotes (`'customer ui'`) also work in PowerShell.

## How it works

- **Phone or desktop page:** a small script at the top of each page sends screens under 48em (768 px at the default text size) to the mobile page, and wider screens to the desktop page. Tablets use the desktop page.
- **Sizes and units:** text and spacing use `rem`, so pages follow the shopper's text size setting, and each page has `<meta name="text-scale" content="scale">` so phones apply the system text size. Headings, page edges and section spacing scale smoothly with `clamp()` (shared values `--page-x`, `--section-y`, `--header-x` and `--m-page-x` sit at the top of `style.css`). Product grids use `minmax()` and fill the space on their own: up to 3 columns on the shop page and up to 4 for related pieces. Borders, outlines and shadows stay in `px`. Pages are checked at 320 px wide and with text at 200%.
- **Fonts:** `--serif` is Tinos, used for headings, product names and prices. `--logo-serif` is Bodoni Moda, used only for the VILL•WICK wordmark. Body text and labels use Jost. All three load from Google Fonts in each page's head.
- **Type scale:** every font size comes from the `--fs-*` values at the top of `style.css`: eight fixed steps from `--fs-2xs` to `--fs-2xl`, and fluid heading sizes `--fs-h3`, `--fs-h2`, `--fs-h2-feature`, `--fs-h1` and `--fs-display`. Each page has one `h1`. Section titles are `h2`, and product names on cards are `h3`. Only the logo uses its own sizes.
- **Spacing and padding:** spacing uses the `--space-*` steps, and controls share padding values (`--pad-btn`, `--pad-btn-sm`, `--pad-field`, `--pad-chip`, `--pad-tag`, and `--field-height`). Shared controls are styled once in `style.css`; page files only set layout.
- **No inline styles:** pages and scripts never use `style=""`. Metal and stone swatches use classes such as `.swatch-18k-rose-gold`, defined in `style.css`.
- **Header:** the main menu starts with **Shop all**, then the categories, Sets and the seasonal link. Search is a magnifier icon. Visitors see **Sign in** and **Create account** side by side (a person icon and the menu on phones). The header stays on one row from 1440 px down to 768 px; below 60em the seasonal link moves to the top bar, which links to the same offer. Signed-in shoppers see their first name and **Sign out**. Sign-in returns to the page it started from.
- **Forms:** built from Google's sign-in and sign-up form guidance (Chrome modern web guidance): labels, `autocomplete` for password managers, a **Show** password button, no repeated password box, errors only after a field is left or the form is sent, and one code box with `autocomplete="one-time-code"`.
- **Light and dark mode:** visitors always see light mode. Dark mode is a setting on the customer record (`theme_preference`), applied after sign-in. A copy is kept in the browser as `vw-account-theme` so pages open in the right mode, and signing out removes it.
- **Shop filters:** category, set, metal, stone, collection, price, search and sort are kept in the page address (for example `shop.html?category=Rings&metal=18k+white+gold`), so a filtered view can be bookmarked or shared.
- **Photos:** pages use web-sized copies (files named `web-*.jpg`, at most 1600 px wide) from the public Supabase Storage bucket `product-photos` (migration 0025). The originals stay in the local `jewelry pics` folder, which is not in the repository. Product cards use `image_url` from the database when it is filled. Otherwise they use the photo list at the top of `catalog.js`, which pairs each piece with the closest free-license photo found (same type of piece; metal or stone may differ, as noted in the photo checklist). The Celeste Sapphire Pendant has no photo yet and shows a soft gold placeholder. The home page category tiles, the Celeste and Perle set tiles and the Register page reuse product photos whose sources are credited, so every photo on the site appears in `CREDITS.md`. Photos without a known source are not used; their spots show the blank frame instead.
- **Loading:** while data loads, grey skeleton shapes in the shape of the page show in place of products. They shimmer unless the device asks for reduced motion.
- **Product page:** `product.html?id=3` shows one piece. Metal and stone are shown as facts, not choices, because each product has one metal and one stone (sizes are the only variants). The size list changes the price when sizes differ. Add to cart saves the size in the browser's session storage as `vw-cart`. Pieces in a set show the other two pieces of the set. Other pieces show up to four from the same category.
- **Cart:** `cart.html` reads `vw-cart` from session storage. The cart empties when the tab closes and when the shopper signs out, so a shared computer never shows the last person's cart. Each tab keeps its own cart; a page opened from a link in the same tab keeps it. Each piece has a quantity from 1 to 5 and a Remove button. On load, prices are checked against `product_variants.list_price`, and a piece that no longer exists is marked "No longer available" and left out of the total. The summary shows the subtotal, the set discount, shipping and the total before VAT. Checkout sends guests to Sign in first, then on to checkout. Phone pages link the header cart to `mobile-cart.html`.
- **Search engines and safety:** every page has `<meta name="robots" content="noindex, nofollow">`, so the demo stays out of search results, and a `strict-origin-when-cross-origin` referrer policy. The Supabase script from jsDelivr carries an `integrity` hash, so the browser refuses it if the file was changed. After updating the Supabase version, compute the new hash from the package's `dist/umd/supabase.js` with `openssl dgst -sha384 -binary supabase.js | openssl base64 -A` and replace it on every page.
- **Product cards:** each card has one link, on the product name. It stretches over the whole card, so the photo is still clickable, and keyboard and screen reader users meet one link per product instead of two.
- **Password reset:** Sign in links to Forgot password. It always shows the same message, whether or not the email has an account, so the page cannot reveal who is signed up. The email link opens `reset-password.html`, which asks for a new password; an old or used link shows "This link has expired".
- **My account:** the signed-in name in the header (the person icon on phones) opens `account.html`. Two tabs sit at the top of the account area: **Profile and settings** and **Orders**.
  - `account.html`: profile (name and mobile number), the saved address, the light or dark setting (saved to `theme_preference`, so it follows the shopper to every device), a password change and Sign out.
  - `orders.html`: the order list, newest first. Each order opens its details.
- **Order math:** `order.js` holds the order rules in one place: the 10% set discount when every piece of a set is in the cart, then the best seasonal promotion running today for every other piece (from `app.promotions`), shipping of ₱250 (free from ₱10,000 after discounts, the same rule as the Shipping page and the simulator) and 12% VAT. The database function `app.place_order` (migration `0015_checkout.sql`) works out the same totals again and has the final say.
- **Checkout:** one page with contact, shipping address and payment, and the order summary beside it (above it on phones). The last saved address fills in by itself. Payment choices are Card, E-wallet and Cash on delivery. Errors show in red under each field after it is left or the form is sent.
- **Test cards (safety net):** the card fields have no `name`, so they are never part of the form data, and browsers are asked not to fill them. Only these numbers work: `4242 4242 4242 4242` (goes through), `4000 0000 0000 0002` (declined) and `4000 0000 0000 9995` (declined, not enough funds). A number that passes the checksum real cards use, but is not a test number, is refused and cleared at once. Card details are never sent or saved: only the result (succeeded or failed) goes to the database, and the fields are wiped after each try and when the page closes. A declined card is saved as a failed payment, and the next try continues the same checkout.
- **Order placed:** `confirmation.html?order=ID` reads the shopper's own order through row level security and shows the pieces, totals, payment, address and a demo note. Placing an order empties the cart.
- **Footer:** desktop and mobile footers both list the shop links and the Shipping, Returns, Privacy, Terms and Credits pages. The mobile menu also has Search.
- **Policy pages:** Shipping, Returns, Privacy Policy, Terms of Use and Credits follow standard store templates and are marked as drafts. Each shows a last updated date and a version. The version matches `TERMS_VERSION` in `auth.js`, which is saved in the consent records at sign-up, so both change together. The Privacy Policy follows the notice structure of the Philippine Data Privacy Act of 2012 (RA 10173).
- **Seasonal calendar:** the top bar, the home page promo banner and one menu link follow the promotion calendar in `docs/blueprint.md`: Valentine's Collection (February 1 to 14), Mother's Day Collection (May 1 to 11), Midyear Edit (June), and Holiday Collection (November 15 to December 24). On other days they show the free shipping threshold (₱10,000) and the 10% set offer. The shipping fee and threshold match the Shipping page. Add `?preview-date=2026-06-10` to a page address to preview another day.

## Not built yet

- Credited photos for the two photo-and-text sections on the home page, which show a blank frame for now.
- A photo for the Celeste Sapphire Pendant, and closer matches where the checklist marks a photo as close (see the photo checklist).
- Final wording for the policy pages: return pickup cost and the privacy contact.
- Sale prices on product cards and an "On sale" filter. Discounts show in the cart and at checkout only, and the top bar dates still live in `app.js`.
- The newsletter form checks the email address but does not store it.
