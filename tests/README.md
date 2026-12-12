# Guard tests

Automatic checks that catch problems before visitors do. They run on GitHub after every push, and from the Actions tab with **Run workflow** (workflow `Guard tests`, file `.github/workflows/guard.yml`). A failed run shows a red X and GitHub sends an email.

The tests read the site and the live database with the public key and the public demo logins only. They never place orders, create accounts or save changes. Where a check tries a change that must be refused, it uses the value that is already there, so nothing moves even if the refusal fails.

## What is checked

| File | Checks |
| --- | --- |
| `test_static.py` | No secret keys, passwords or `.env` in the repository. The browser uses the public key only. Every page has `noindex`, the referrer policy and an integrity check on outside scripts. Links point to real files. Every shop page has a phone page and the help chat. Every photo in use is in `CREDITS.md` and on both Credits pages |
| `test_database.py` | Shop tables are readable. Customer, order, session, event and staff data stay locked for visitors and for each demo account. The `analytics`, `monitor` and `auth` schemas are closed. Dashboards open only for Super Admins and Data Scientists. The demo Super Admin cannot see real staff emails. Demo accounts cannot change products, their name, password, email or phone. Guests cannot message the team, Data Scientists cannot read messages, demo accounts see only the sample conversations and cannot reply, close or switch to away. The demo Admin sees only its own sample chats, fewer than the demo Super Admin (migration 0029), and the away switch is closed to visitors and Data Scientists. Every photo is in the `product-photos` bucket |
| `test_pages.py` | Every shop page, desktop and phone, opens with no script errors and no broken photos. Phones get the phone page and computers the desktop page. Staff pages need sign-in, and phones get the staff note. Each demo account reaches only its own pages and is labeled Demo. Accessibility on shop pages (light and dark), phone pages and staff pages. The help chat answers a topic, asks guests to sign in before talking to a person, closes with Escape, and passes the accessibility check. The guest flow: browse, filter, add to cart, then sign-in at checkout |
| `admin/analytics-text.test.js` | The 30 tests for the plain-language dashboard summaries (run with Node) |

Placing a real order, creating staff and saving with the private Super Admin are not tested, because they would change real data. Those stay manual checks.

## When a check fails

Open the failed run on the Actions tab, then the **Guard tests** step. Each failure names the page, table or file and what went wrong. Fix the cause, not the test. Change a test only when the site was meant to change, for example a new page, a new photo with its credit, or a new role.

## Running on a computer

GitHub runs everything, so nothing needs installing. To run the tests on a computer as well, from the repository folder:

```
pip install -r tests/requirements.txt
python -m playwright install chromium
cd tests
python -m pytest
```

The tests need internet: the site runs from a small local server on port 5500, with the live Supabase database behind it.

## Tools

- pytest (MIT) and Playwright for Python (Apache 2.0), listed in `requirements.txt`.
- axe-core (Mozilla Public License 2.0) for the accessibility checks. It is downloaded only while the tests run and is never stored in the repository or sent to visitors.
