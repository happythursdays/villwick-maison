# Checks that read the files only: no secrets, page safety settings, links,
# matching phone pages, and credits for every photo.
import base64
import json
import os
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote

import pytest

from conftest import ADMIN, PUBLIC_KEY, ROOT, SHOP

# ==========================================
# 1. Files to scan
# ==========================================
SKIP_DIRS = {'.git', 'node_modules', '__pycache__', '.venv', 'venv', 'jewelry pics', '.pytest_cache'}
TEXT_TYPES = {'.html', '.js', '.css', '.md', '.sql', '.py', '.yml', '.yaml', '.json', '.txt',
              '.toml', '.cfg', '.ini', '.sh', '.ps1', '.jsonc', '.csv'}


def repo_files():
    for path in ROOT.rglob('*'):
        if path.is_file() and not SKIP_DIRS.intersection(path.relative_to(ROOT).parts):
            yield path


def text_files():
    for path in repo_files():
        if path.suffix.lower() in TEXT_TYPES and path.stat().st_size < 5_000_000:
            yield path


PAGES = sorted(SHOP.glob('*.html')) + sorted(ADMIN.glob('*.html')) + [ROOT / 'index.html']


def short(path):
    return str(path.relative_to(ROOT))


# ==========================================
# 2. Secrets
# ==========================================
JWT = re.compile(r'eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}')
SECRET_PATTERNS = {
    'Supabase secret key': re.compile(r'sb_secret_[A-Za-z0-9_-]{10,}'),
    'service-role key in a setting': re.compile(r'SERVICE_ROLE_KEY\s*[=:]\s*["\']?[A-Za-z0-9_.-]{20,}'),
    # Local test databases (localhost) are examples, not real logins
    'database address with a password': re.compile(r'postgres(?:ql)?://[^:\s/]+:[^@\s]{4,}@(?!localhost|127\.0\.0\.1)'),
    'private key': re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----'),
    'GitHub token': re.compile(r'gh[pousr]_[A-Za-z0-9]{30,}'),
}


def jwt_role(payload):
    padded = payload + '=' * (-len(payload) % 4)
    try:
        return json.loads(base64.urlsafe_b64decode(padded)).get('role')
    except (ValueError, json.JSONDecodeError):
        return None


def test_no_secrets_in_files():
    found = []
    for path in text_files():
        text = path.read_text(encoding='utf-8', errors='ignore')
        for name, pattern in SECRET_PATTERNS.items():
            if pattern.search(text):
                found.append(f'{short(path)}: {name}')
        for match in JWT.finditer(text):
            # A public (anon) key is fine; any other key is a leak
            if jwt_role(match.group(1)) != 'anon':
                found.append(f'{short(path)}: a key that is not the public key')
    assert not found, 'Possible secrets found:\n' + '\n'.join(found)


def test_env_file_stays_private():
    ignored = (ROOT / '.gitignore').read_text(encoding='utf-8').splitlines()
    assert '.env' in [line.strip() for line in ignored], '.env is missing from .gitignore'
    if os.environ.get('GITHUB_ACTIONS'):
        # On GitHub the folder is a fresh copy of the repository, so a .env here was pushed
        assert not (ROOT / '.env').exists(), '.env was pushed to GitHub'


def test_browser_uses_public_key_only():
    is_publishable = PUBLIC_KEY.startswith('sb_publishable_')
    is_anon_jwt = PUBLIC_KEY.count('.') == 2 and jwt_role(PUBLIC_KEY.split('.')[1]) == 'anon'
    assert is_publishable or is_anon_jwt, 'customer ui/config.js does not hold the public key'


# ==========================================
# 3. Page safety settings
# ==========================================
@pytest.mark.parametrize('page', PAGES, ids=short)
def test_page_safety_settings(page):
    text = page.read_text(encoding='utf-8')
    assert re.search(r'<meta name="robots" content="noindex', text), 'missing noindex'
    assert '<meta name="referrer"' in text, 'missing referrer policy'
    for tag in re.findall(r'<script[^>]+src="https?://[^"]+"[^>]*>', text):
        assert 'integrity="sha' in tag and 'crossorigin=' in tag, f'outside script without an integrity check: {tag}'


# ==========================================
# 4. Links and phone pages
# ==========================================
class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name in ('href', 'src') and value:
                self.links.append(value)


def is_local(link):
    return not re.match(r'^(https?:|mailto:|tel:|#|javascript:|data:|\$\{)', link)


@pytest.mark.parametrize('page', PAGES, ids=short)
def test_links_point_to_real_files(page):
    parser = LinkParser()
    parser.feed(page.read_text(encoding='utf-8'))
    missing = []
    for link in filter(is_local, parser.links):
        target = unquote(re.split(r'[?#]', link)[0])
        if target and not (page.parent / target).resolve().exists():
            missing.append(link)
    assert not missing, f'links to missing files: {missing}'


def test_every_shop_page_has_a_phone_page():
    desktop = {p.name for p in SHOP.glob('*.html') if not p.name.startswith('mobile-')}
    mobile = {p.name.removeprefix('mobile-') for p in SHOP.glob('mobile-*.html')}
    assert desktop == mobile, f'without a pair: {sorted(desktop ^ mobile)}'


@pytest.mark.parametrize('page', sorted(SHOP.glob('*.html')), ids=short)
def test_shop_page_has_the_help_chat(page):
    text = page.read_text(encoding='utf-8')
    assert 'href="chat.css"' in text and 'src="chat.js"' in text, 'the help chat is missing'
    assert text.index('src="app.js"') < text.index('src="chat.js"'), 'chat.js must load after app.js'


# ==========================================
# 5. Photos and credits
# ==========================================
def photos_in_use():
    found = set()
    for folder in (SHOP, ADMIN):
        for path in list(folder.glob('*.html')) + list(folder.glob('*.js')):
            found.update(re.findall(r'web-[a-z0-9-]+\.jpg', path.read_text(encoding='utf-8')))
    return found


def credited_photos():
    # Only the credits table counts, not the list of removed photos below it
    rows = re.findall(r'^\| `(web-[a-z0-9-]+\.jpg)` \|[^|]*\| \[Pexels (\d+)\]',
                      (ROOT / 'CREDITS.md').read_text(encoding='utf-8'), flags=re.M)
    return dict(rows)


def test_every_photo_in_use_is_credited():
    missing = sorted(photos_in_use() - set(credited_photos()))
    assert not missing, f'photos used on the site but missing from CREDITS.md: {missing}'


@pytest.mark.parametrize('name', ['credits.html', 'mobile-credits.html'])
def test_credits_page_lists_every_photo(name):
    page = (SHOP / name).read_text(encoding='utf-8')
    credits = credited_photos()
    missing = sorted(photo for photo in photos_in_use()
                     if photo in credits and f'pexels.com/photo/{credits[photo]}/' not in page)
    assert not missing, f'photos missing from {name}: {missing}'


def photo_list():
    return sorted(photos_in_use())
