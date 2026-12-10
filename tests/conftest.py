# Shared setup for the guard tests: repo paths, the public Supabase values,
# the demo logins, a local web server for the site, and a browser.
import json
import os
import re
import threading
import urllib.error
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

# ==========================================
# 1. Paths and public values
# ==========================================
ROOT = Path(__file__).resolve().parent.parent
SHOP = ROOT / 'customer ui'
ADMIN = ROOT / 'admin'

# Port 5500 is one of the addresses Supabase Auth already allows
SITE_PORT = 5500
SITE_URL = f'http://127.0.0.1:{SITE_PORT}'
SHOP_URL = f'{SITE_URL}/customer%20ui/'
ADMIN_URL = f'{SITE_URL}/admin/'

AXE_VERSION = '4.14.1'


def read_config():
    # The shop's own config file holds the address and the public key, so nothing is copied here
    text = (SHOP / 'config.js').read_text(encoding='utf-8')
    url = re.search(r"supabaseUrl:\s*'([^']+)'", text).group(1)
    key = re.search(r"supabaseAnonKey:\s*'([^']+)'", text).group(1)
    return url, key


SUPABASE_URL, PUBLIC_KEY = read_config()


def read_demo_accounts():
    # The demo logins are public in the README, so the tests read them from there
    text = (ROOT / 'README.md').read_text(encoding='utf-8')
    rows = re.findall(r'\|\s*([^|]+?)\s*\|\s*`([^`]+@villwick\.example)`\s*\|\s*`([^`]+)`\s*\|', text)
    accounts = {}
    for label, email, password in rows:
        role = email.split('@')[0]
        accounts[role] = {'label': label, 'email': email, 'password': password}
    return accounts


DEMO = read_demo_accounts()


# ==========================================
# 2. Talking to Supabase
# ==========================================
def call(method, path, token=None, body=None, profile='app'):
    # Returns (status, parsed body); errors come back as data so tests can check them
    headers = {'apikey': PUBLIC_KEY, 'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    if profile:
        headers['Accept-Profile'] = profile
        headers['Content-Profile'] = profile
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(f'{SUPABASE_URL}{path}', data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode() or 'null'
            return response.status, json.loads(raw)
    except urllib.error.HTTPError as error:
        raw = error.read().decode() or 'null'
        try:
            return error.code, json.loads(raw)
        except json.JSONDecodeError:
            return error.code, raw


_tokens = {}


def sign_in(role):
    # One sign-in per demo account per run, to stay far from Supabase's rate limits
    if role not in _tokens:
        account = DEMO[role]
        status, body = call('POST', '/auth/v1/token?grant_type=password', profile=None,
                            body={'email': account['email'], 'password': account['password']})
        assert status == 200, f'{account["email"]} could not sign in: {body}'
        _tokens[role] = body
    return _tokens[role]


# ==========================================
# 3. Local web server for the site
# ==========================================
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope='session')
def site():
    handler = partial(QuietHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(('127.0.0.1', SITE_PORT), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield SITE_URL
    server.shutdown()


# ==========================================
# 4. Browser and accessibility tool
# ==========================================
@pytest.fixture(scope='session')
def browser():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as playwright:
        chromium = playwright.chromium.launch()
        yield chromium
        chromium.close()


@pytest.fixture(scope='session')
def axe_source():
    # axe-core is only fetched while testing and never stored in the repository.
    # AXE_PATH can point to a local copy when there is no internet.
    local = os.environ.get('AXE_PATH')
    if local:
        return Path(local).read_text(encoding='utf-8')
    url = f'https://cdn.jsdelivr.net/npm/axe-core@{AXE_VERSION}/axe.min.js'
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.read().decode()
