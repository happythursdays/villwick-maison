// ==========================================
// Shared page code: cart count, seasonal calendar, menu, helpers
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Page elements
  // ==========================================
  const cartLink = document.getElementById('cartLink');
  const menuButton = document.getElementById('menuButton');
  const menuDialog = document.getElementById('menuDialog');
  const menuClose = document.getElementById('menuClose');
  const campaignBar = document.getElementById('campaignBar');
  const campaignNav = document.getElementById('campaignNav');
  const promoEyebrow = document.getElementById('promoEyebrow');
  const promoTitle = document.getElementById('promoTitle');
  const promoText = document.getElementById('promoText');
  const promoLink = document.getElementById('promoLink');
  const accountLinks = document.getElementById('accountLinks');
  const accountShortcut = document.getElementById('accountShortcut');
  const signInLink = document.getElementById('signInLink');

  // The cart lives in session storage: closing the tab empties it, and so does signing out
  const CART_KEY = 'vw-cart';
  // Carts saved before this change sat in local storage; remove them
  try { localStorage.removeItem(CART_KEY); } catch (e) { /* storage blocked */ }

  // ==========================================
  // 2. Helpers other scripts use
  // ==========================================
  const pesoFormat = new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    maximumFractionDigits: 0
  });

  function formatPrice(amount) {
    return pesoFormat.format(Number(amount));
  }

  // Product text comes from the database, so escape it before it goes into HTML
  function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c]);
  }

  window.villwick = window.villwick || {};
  window.villwick.formatPrice = formatPrice;
  window.villwick.escapeHtml = escapeHtml;

  // ==========================================
  // 3. Dark mode (signed-in shoppers only)
  // ==========================================
  // Visitors always see light mode. Account settings will call setAccountTheme,
  // and signing out will call clearAccountTheme.
  const THEME_KEY = 'vw-account-theme';

  function setAccountTheme(theme) {
    if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* storage blocked */ }
  }

  function clearAccountTheme() {
    delete document.documentElement.dataset.theme;
    try { localStorage.removeItem(THEME_KEY); } catch (e) { /* storage blocked */ }
  }

  window.villwick.setAccountTheme = setAccountTheme;
  window.villwick.clearAccountTheme = clearAccountTheme;

  // ==========================================
  // 4. Cart count in the header
  // ==========================================
  function cartCount() {
    try {
      const items = JSON.parse(sessionStorage.getItem(CART_KEY)) || [];
      return items.reduce((total, item) => total + (Number(item.qty) || 0), 0);
    } catch (e) {
      return 0;
    }
  }

  function showCartCount() {
    if (cartLink) cartLink.textContent = `Cart (${cartCount()})`;
  }

  // Adds one of a size, or one more if that size is already in the cart
  function addToCart(item) {
    let items = [];
    try { items = JSON.parse(sessionStorage.getItem(CART_KEY)) || []; } catch (e) { items = []; }
    const found = items.find((i) => i.variant_id === item.variant_id);
    if (found) found.qty += 1;
    else items.push({ ...item, qty: 1 });
    try { sessionStorage.setItem(CART_KEY, JSON.stringify(items)); } catch (e) { return false; }
    showCartCount();
    return true;
  }

  window.villwick.addToCart = addToCart;
  window.villwick.showCartCount = showCartCount;
  showCartCount();
  // Keeps the count right when the cart changes in another tab
  window.addEventListener('storage', showCartCount);

  // ==========================================
  // 5. Seasonal calendar (top bar, promo banner, menu link)
  // ==========================================
  // Same yearly dates as the promotion calendar in docs/blueprint.md
  const CAMPAIGNS = [
    {
      start: '02-01', end: '02-14',
      bar: "The Valentine's Collection. Gifts worth keeping. Free shipping on orders of ₱10,000 or more.",
      barShort: "The Valentine's Collection. Gifts worth keeping.",
      eyebrow: "Valentine's Collection", title: 'Gifts worth keeping',
      text: 'Rings, pendants and studs chosen for February 14.',
      cta: 'Shop the collection', nav: "Valentine's", query: "collection=Valentine's"
    },
    {
      start: '05-01', end: '05-11',
      bar: "The Mother's Day Collection. Pieces she will keep. Free shipping on orders of ₱10,000 or more.",
      barShort: "The Mother's Day Collection.",
      eyebrow: "Mother's Day Collection", title: 'Pieces she will keep',
      text: "Pendants and pearls chosen for Mother's Day.",
      cta: 'Shop the collection', nav: "Mother's Day", query: "collection=Mother's Day"
    },
    {
      start: '06-01', end: '06-30',
      bar: 'Midyear Edit: 15% off bracelets and earrings until June 30. Free shipping on orders of ₱10,000 or more.',
      barShort: 'Midyear Edit: 15% off bracelets and earrings until June 30.',
      eyebrow: 'Midyear Edit', title: '15% off bracelets and earrings',
      text: 'A private offer on bracelets and earrings, until June 30.',
      cta: 'Shop the edit', nav: 'Midyear Edit', query: 'category=Bracelets,Earrings'
    },
    {
      start: '11-15', end: '12-24',
      bar: 'The Holiday Collection. Order by December 15 for holiday delivery. Free shipping on orders of ₱10,000 or more.',
      barShort: 'The Holiday Collection. Order by December 15.',
      eyebrow: 'Holiday Collection', title: 'Gifts worth keeping',
      text: 'Order by December 15 for holiday delivery, in a keepsake box.',
      cta: 'Shop the collection', nav: 'Holiday', query: 'collection=Holiday'
    }
  ];

  // ?preview-date=2026-06-10 shows how the site looks on another day
  function todayMonthDay() {
    const preview = new URLSearchParams(location.search).get('preview-date');
    if (preview && /^\d{4}-\d{2}-\d{2}$/.test(preview)) return preview.slice(5);
    const now = new Date();
    return `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  function currentCampaign() {
    const today = todayMonthDay();
    return CAMPAIGNS.find((c) => today >= c.start && today <= c.end) || null;
  }

  // Outside a campaign the HTML keeps its everyday text about free shipping and sets
  const campaign = currentCampaign();
  if (campaign) {
    const shopPage = location.pathname.includes('mobile-') ? 'mobile-shop.html' : 'shop.html';
    const link = `${shopPage}?${campaign.query}`;

    // The bar links to the offer too, so it stays reachable when the header hides its link
    if (campaignBar) {
      const barLink = document.createElement('a');
      barLink.href = link;
      barLink.textContent = campaignBar.dataset.short === 'true' ? campaign.barShort : campaign.bar;
      campaignBar.replaceChildren(barLink);
    }
    if (campaignNav) {
      campaignNav.textContent = campaign.nav;
      campaignNav.href = link;
      campaignNav.dataset.category = campaign.query;
      campaignNav.hidden = false;
    }
    if (promoEyebrow) promoEyebrow.textContent = campaign.eyebrow;
    if (promoTitle) promoTitle.textContent = campaign.title;
    if (promoText) promoText.textContent = campaign.text;
    if (promoLink) {
      promoLink.href = link;
      if (!promoLink.classList.contains('m-promo')) promoLink.textContent = campaign.cta;
    }
  }

  // ==========================================
  // 6. Supabase connection (shared by every page)
  // ==========================================
  const config = typeof VILLWICK_CONFIG !== 'undefined' ? VILLWICK_CONFIG : {};
  const hasLibrary = typeof supabase !== 'undefined' && supabase.createClient;
  const client = hasLibrary && config.supabaseUrl && config.supabaseAnonKey
    ? supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, { db: { schema: 'app' } })
    : null;
  window.villwick.client = client;

  // ==========================================
  // 7. Signed-in state in the header
  // ==========================================
  // Sends shoppers back to this page after they sign in
  if (!/signin|register|verify|password/.test(location.pathname)) {
    // Hosts like Cloudflare Pages drop ".html", so add it back for the return address
    const name = location.pathname.split('/').pop() || 'index';
    const here = (name.endsWith('.html') ? name : `${name}.html`) + location.search;
    [signInLink, accountShortcut].forEach((link) => {
      if (link) link.href = `${link.getAttribute('href')}?next=${encodeURIComponent(here)}`;
    });
  }

  async function signOut() {
    if (client) await client.auth.signOut();
    clearAccountTheme();
    try { sessionStorage.removeItem(CART_KEY); } catch (e) { /* storage blocked */ }
    // Pages only for signed-in shoppers send them home instead
    if (/account|orders|checkout|confirmation/.test(location.pathname)) {
      location.href = location.pathname.includes('mobile-') ? 'mobile-index.html' : 'index.html';
    } else {
      location.reload();
    }
  }

  function showSignedIn(firstName) {
    const isMobile = location.pathname.includes('mobile-');
    const accountPage = isMobile ? 'mobile-account.html' : 'account.html';
    const hello = firstName ? `Hi, ${escapeHtml(firstName)}` : 'My account';
    if (accountLinks) {
      accountLinks.innerHTML = `
        <a href="${accountPage}" class="account-hello">${hello}<span class="sr-only">, my account</span></a>
        <button type="button" class="link-btn" id="signOutButton">Sign out</button>`;
      document.getElementById('signOutButton').addEventListener('click', signOut);
    }
    // On phones the person icon goes straight to the account page
    if (accountShortcut) {
      accountShortcut.setAttribute('aria-label', 'My account');
      accountShortcut.setAttribute('href', accountPage);
      accountShortcut.onclick = null;
    }
  }

  // Reads the saved session in this browser, then the account's name and dark mode choice
  async function loadAccount() {
    if (!client) return;
    const { data } = await client.auth.getSession();
    const user = data.session ? data.session.user : null;
    window.villwick.user = user;
    if (!user) {
      clearAccountTheme();
      return;
    }
    showSignedIn(user.user_metadata && user.user_metadata.first_name);

    // Row level security returns only this shopper's row. Shoppers cannot read
    // auth_user_id, so filtering on it would be refused.
    const { data: customer } = await client
      .from('customers')
      .select('first_name, theme_preference')
      .maybeSingle();
    if (customer) {
      showSignedIn(customer.first_name);
      setAccountTheme(customer.theme_preference);
    }
  }

  window.villwick.signOut = signOut;
  window.villwick.refreshAccount = () => loadAccount().catch(() => {});
  window.villwick.accountReady = loadAccount().catch(() => {});

  // ==========================================
  // 8. Mobile menu
  // ==========================================
  if (menuButton && menuDialog) {
    menuButton.addEventListener('click', () => menuDialog.showModal());
    if (menuClose) menuClose.addEventListener('click', () => menuDialog.close());
    // Tapping the dark area outside the drawer closes it
    menuDialog.addEventListener('click', (e) => {
      if (e.target === menuDialog) menuDialog.close();
    });
    // A link to a spot on the same page would stay hidden behind the open menu
    menuDialog.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => menuDialog.close());
    });
  }
});
