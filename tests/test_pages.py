# Checks in a real browser: pages open without errors, photos load, phone
# pages and staff access work, accessibility, and the shop flow up to checkout.
# The site is served from this copy of the repository, with the live database behind it.
import re

import pytest

from conftest import ADMIN, ADMIN_URL, DEMO, SHOP, SHOP_URL, call

# ==========================================
# 1. Pages
# ==========================================
SHOP_PAGES = sorted(p.name for p in SHOP.glob('*.html') if not p.name.startswith('mobile-'))
PHONE_PAGES = sorted(p.name for p in SHOP.glob('mobile-*.html'))
STAFF_PAGES = sorted(p.name for p in ADMIN.glob('*.html'))
STAFF_PRIVATE = [p for p in STAFF_PAGES if p not in ('signin.html', 'phone.html')]

DESKTOP = {'width': 1280, 'height': 900}
PHONE = {'width': 390, 'height': 844}
WIDE = {'width': 1440, 'height': 900}


def page_roles(name):
    text = (ADMIN / name).read_text(encoding='utf-8')
    return re.search(r'data-roles="([^"]*)"', text).group(1).split()


def first_product_id():
    status, rows = call('GET', '/rest/v1/products?select=product_id&is_active=eq.true&order=product_id&limit=1')
    return rows[0]['product_id']


def address(name):
    # Product pages need a product to show
    return f'{name}?id={first_product_id()}' if name in ('product.html', 'mobile-product.html') else name


# ==========================================
# 2. Helpers
# ==========================================
def open_page(browser, viewport, theme=None):
    context = browser.new_context(viewport=viewport)
    if theme:
        context.add_init_script(
            f"localStorage.setItem('vw-account-theme','{theme}');localStorage.setItem('vw-admin-theme','{theme}')")
    page = context.new_page()
    problems = []
    page.on('pageerror', lambda error: problems.append(f'script error: {error}'))
    page.on('console', lambda message: problems.append(f'console error: {message.text}')
            if message.type == 'error' and 'favicon' not in message.text else None)

    def check_response(response):
        broken_local = response.url.startswith('http://127.0.0.1') and response.status >= 400
        broken_photo = response.request.resource_type == 'image' and response.status >= 400
        if (broken_local or broken_photo) and 'favicon' not in response.url:
            problems.append(f'{response.status} for {response.url}')
    page.on('response', check_response)
    return context, page, problems


def settle(page):
    page.wait_for_load_state('networkidle')
    # Load photos further down the page too, then look for any that failed
    page.evaluate("document.querySelectorAll('img[loading=lazy]').forEach(i => { i.loading = 'eager'; })")
    page.wait_for_load_state('networkidle')
    page.wait_for_timeout(300)


def broken_images(page):
    return page.evaluate(
        "[...document.images].filter(i => i.getAttribute('src') && i.complete && i.naturalWidth === 0).map(i => i.src)")


def run_axe(page, axe_source):
    page.add_script_tag(content=axe_source)
    return page.evaluate(
        "axe.run().then(r => r.violations.map(v => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(', ')}`))")


def staff_sign_in(browser, role, viewport=WIDE, theme=None):
    context, page, problems = open_page(browser, viewport, theme)
    page.goto(ADMIN_URL + 'signin.html')
    page.fill('#signinEmail', DEMO[role]['email'])
    page.fill('#signinPassword', DEMO[role]['password'])
    page.click('#signinButton')
    page.wait_for_url(re.compile(r'/admin/index\.html'), timeout=20000, wait_until='commit')
    return context, page, problems


# ==========================================
# 3. Shop pages open cleanly
# ==========================================
@pytest.mark.parametrize('name', SHOP_PAGES)
def test_shop_page_opens_cleanly(site, browser, name):
    context, page, problems = open_page(browser, DESKTOP)
    page.goto(SHOP_URL + address(name))
    settle(page)
    problems += [f'broken photo: {src}' for src in broken_images(page)]
    context.close()
    assert not problems, '\n'.join(problems)


@pytest.mark.parametrize('name', PHONE_PAGES)
def test_phone_page_opens_cleanly(site, browser, name):
    context, page, problems = open_page(browser, PHONE)
    page.goto(SHOP_URL + address(name))
    settle(page)
    problems += [f'broken photo: {src}' for src in broken_images(page)]
    context.close()
    assert not problems, '\n'.join(problems)


def visited(browser, viewport, url):
    # Every address the tab passed through, since some pages go on to sign-in
    context, page, problems = open_page(browser, viewport)
    seen = []
    page.on('framenavigated', lambda frame: seen.append(frame.url) if frame == page.main_frame else None)
    page.goto(url)
    page.wait_for_load_state('networkidle')
    context.close()
    return seen


@pytest.mark.parametrize('name', SHOP_PAGES)
def test_phones_get_the_phone_page(site, browser, name):
    seen = visited(browser, PHONE, SHOP_URL + name)
    assert any(f'/mobile-{name}' in url for url in seen), f'never reached mobile-{name}: {seen}'


@pytest.mark.parametrize('name', PHONE_PAGES)
def test_computers_get_the_desktop_page(site, browser, name):
    desktop = name.removeprefix('mobile-')
    seen = visited(browser, DESKTOP, SHOP_URL + name)
    assert any(f'/customer%20ui/{desktop}' in url for url in seen), f'never reached {desktop}: {seen}'


# ==========================================
# 4. Staff site access
# ==========================================
@pytest.mark.parametrize('name', STAFF_PRIVATE)
def test_staff_pages_need_sign_in(site, browser, name):
    context, page, problems = open_page(browser, WIDE)
    page.goto(ADMIN_URL + name)
    page.wait_for_url(re.compile(r'/admin/signin\.html'), timeout=15000, wait_until='commit')
    context.close()


def test_staff_site_on_phones_shows_the_note(site, browser):
    context, page, problems = open_page(browser, PHONE)
    page.goto(ADMIN_URL + 'signin.html')
    page.wait_for_url(re.compile(r'/admin/phone\.html'), timeout=10000, wait_until='commit')
    context.close()


@pytest.mark.parametrize('role,staff_role', [
    ('superadmin', 'super_admin'), ('admin', 'admin'), ('datascientist', 'data_scientist')])
def test_demo_staff_reach_only_their_pages(site, browser, role, staff_role):
    context, page, problems = staff_sign_in(browser, role)
    wrong = []
    for name in STAFF_PRIVATE:
        if name == 'change-password.html':
            continue
        roles = page_roles(name)
        allowed = 'any' in roles or staff_role in roles
        page.goto(ADMIN_URL + name)
        page.wait_for_load_state('networkidle')
        page.wait_for_timeout(500)
        # Analytics adds the open view after #, so compare the address without it
        denied = 'denied=1' in page.url or not re.split(r'[?#]', page.url)[0].endswith(name)
        if allowed == denied:
            wrong.append(f'{name}: {"blocked" if denied else "opened"}, ended at {page.url}')
    context.close()
    assert not wrong, f'{role}:\n' + '\n'.join(wrong)
    assert not problems, '\n'.join(problems)


@pytest.mark.parametrize('role', list(DEMO))
def test_demo_accounts_are_labeled(site, browser, role):
    context, page, problems = staff_sign_in(browser, role)
    page.wait_for_function("(document.getElementById('roleChip') || {}).textContent?.includes('Demo')", timeout=10000)
    context.close()


# ==========================================
# 5. Accessibility
# ==========================================
@pytest.mark.parametrize('theme', ['light', 'dark'])
@pytest.mark.parametrize('name', SHOP_PAGES)
def test_shop_page_accessibility(site, browser, axe_source, name, theme):
    context, page, problems = open_page(browser, DESKTOP, theme)
    page.goto(SHOP_URL + address(name))
    settle(page)
    issues = run_axe(page, axe_source)
    context.close()
    assert not issues, '\n'.join(issues)


@pytest.mark.parametrize('name', PHONE_PAGES)
def test_phone_page_accessibility(site, browser, axe_source, name):
    context, page, problems = open_page(browser, PHONE)
    page.goto(SHOP_URL + address(name))
    settle(page)
    issues = run_axe(page, axe_source)
    context.close()
    assert not issues, '\n'.join(issues)


@pytest.mark.parametrize('theme', ['light', 'dark'])
def test_staff_page_accessibility(site, browser, axe_source, theme):
    context, page, problems = staff_sign_in(browser, 'superadmin', theme=theme)
    issues = []
    for name in STAFF_PRIVATE:
        if name == 'change-password.html':
            continue
        target = f'product-edit.html?id={first_product_id()}' if name == 'product-edit.html' else name
        page.goto(ADMIN_URL + target)
        settle(page)
        issues += [f'{name}: {issue}' for issue in run_axe(page, axe_source)]
    page.goto(ADMIN_URL + 'signin.html')
    context.close()
    assert not issues, '\n'.join(issues)


def test_staff_sign_in_accessibility(site, browser, axe_source):
    context, page, problems = open_page(browser, WIDE)
    page.goto(ADMIN_URL + 'signin.html')
    settle(page)
    issues = run_axe(page, axe_source)
    context.close()
    assert not issues, '\n'.join(issues)


# ==========================================
# 6. Help chat
# ==========================================
@pytest.mark.parametrize('name,viewport', [('index.html', DESKTOP), ('mobile-index.html', PHONE)])
def test_help_chat_answers_and_asks_guests_to_sign_in(site, browser, name, viewport):
    context, page, problems = open_page(browser, viewport)
    page.goto(SHOP_URL + name)
    settle(page)
    page.click('#helpButton')
    page.wait_for_selector('#helpPanel:not([hidden])')
    page.click('.help-choice:has-text("Returns")')
    assert '7 days' in page.inner_text('#helpLog'), 'the Returns answer is missing'
    page.click('.help-choice:has-text("Talk to a person")')
    sign_in = page.locator('#helpChoices a', has_text='Sign in')
    assert sign_in.count() == 1 and 'signin.html?next=' in sign_in.get_attribute('href'), 'guests are not asked to sign in'
    page.keyboard.press('Escape')
    assert page.locator('#helpPanel').is_hidden(), 'Escape does not close the chat'
    context.close()
    assert not problems, '\n'.join(problems)


@pytest.mark.parametrize('name', ['index.html', 'mobile-index.html'])
def test_help_chat_accessibility(site, browser, axe_source, name):
    context, page, problems = open_page(browser, PHONE if name.startswith('mobile-') else DESKTOP)
    page.goto(SHOP_URL + name)
    settle(page)
    page.click('#helpButton')
    page.click('.help-choice:has-text("Shipping and delivery")')
    issues = run_axe(page, axe_source)
    context.close()
    assert not issues, '\n'.join(issues)


# ==========================================
# 7. Shop flow up to checkout
# ==========================================
def test_guest_shop_flow_stops_at_sign_in(site, browser):
    context, page, problems = open_page(browser, DESKTOP)
    page.goto(SHOP_URL + 'index.html')
    settle(page)

    # Browse the shop and narrow it with a filter
    page.goto(SHOP_URL + 'shop.html')
    settle(page)
    before = page.locator('#productGrid a[href*="product.html"]').count()
    assert before > 0, 'the shop shows no products'
    page.locator('#filterGroups input[type=checkbox]').first.check()
    page.wait_for_timeout(500)
    after = page.locator('#productGrid a[href*="product.html"]').count()
    assert 0 < after <= before, f'the filter left {after} of {before} products'

    # Open a product and add it to the cart
    page.locator('#productGrid a[href*="product.html"]').first.click()
    page.wait_for_selector('#addButton', timeout=15000)
    size = page.locator('#sizeSelect')
    if size.count():
        values = [v for v in size.locator('option').evaluate_all('o => o.map(x => x.value)') if v]
        if values:
            size.select_option(values[0])
    page.click('#addButton')
    page.wait_for_timeout(500)

    # The cart has it, and a guest is sent to sign in instead of checking out
    page.goto(SHOP_URL + 'cart.html')
    settle(page)
    assert not page.locator('#emptyCart').is_visible(), 'the cart is empty after adding a product'
    page.click('#checkoutButton')
    page.wait_for_url(re.compile(r'signin\.html\?next='), timeout=10000, wait_until='commit')
    context.close()
    assert not problems, '\n'.join(problems)
