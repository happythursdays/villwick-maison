// Shared admin code: Supabase client, staff check, sidebar, top bar, colour mode and sign out.
// Each page names who may open it with <body data-roles="...">; sign-in pages use data-roles="public".
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const roleChip = document.getElementById('roleChip');
  const avatarInitials = document.getElementById('avatarInitials');
  const menuName = document.getElementById('menuName');
  const menuEmail = document.getElementById('menuEmail');
  const sideToggle = document.getElementById('sideToggle');
  const sideToggleLabel = document.getElementById('sideToggleLabel');
  const signOutButton = document.getElementById('signOutButton');
  const roleItems = document.querySelectorAll('[data-show-for]');

  // ==========================================
  // 2. Settings
  // ==========================================
  const ROLE_NAMES = { super_admin: 'Super Admin', admin: 'Admin', data_scientist: 'Data Scientist' };
  // Hosts like Cloudflare Pages drop ".html" from addresses, so add it back for comparisons
  const lastPart = decodeURIComponent(location.pathname.split('/').pop() || 'index');
  const page = lastPart.endsWith('.html') ? lastPart : `${lastPart}.html`;
  const allowedRoles = (document.body.dataset.roles || '').split(/\s+/).filter(Boolean);
  const isPublicPage = allowedRoles.includes('public');

  // Staff sessions use their own storage key, so the shop and admin never share a sign-in
  // config.js declares VILLWICK_CONFIG with const, so it is not a window property
  const config = typeof VILLWICK_CONFIG !== 'undefined' ? VILLWICK_CONFIG : {};
  const client = window.supabase && config.supabaseUrl
    ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey, {
        auth: { storageKey: 'vw-admin-auth' },
        db: { schema: 'app' }
      })
    : null;

  const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  // Only plain page names in this folder are allowed as a return address
  const safeNext = (value) => (/^[a-z-]+\.html$/.test(value || '') ? value : 'index.html');

  const formatPeso = (value) => (value == null || value === ''
    ? ''
    : `₱${Number(value).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`);

  // Same photo list as the shop (customer ui/catalog.js) until image_url is filled in the database
  // Photos live in the public Supabase Storage bucket (migration 0025)
  const PHOTO_FOLDER = `${VILLWICK_CONFIG.supabaseUrl}/storage/v1/object/public/product-photos/`;
  const PRODUCT_PHOTOS = {
    'Solene Solitaire Ring': 'web-solene-solitaire-ring.jpg',
    'Eloise Halo Ring': 'web-eloise-halo-ring.jpg',
    'Etoile Diamond Ring': 'web-etoile-diamond-ring.jpg',
    'Celeste Sapphire Ring': 'web-celeste-sapphire-ring.jpg',
    'Verde Emerald Ring': 'web-verde-emerald-ring.jpg',
    'Aube Diamond Band': 'web-3-rings.jpg',
    'Lune Signet Ring': 'web-lune-signet-ring.jpg',
    'Fil Stacking Ring': 'web-fil-stacking-ring.jpg',
    'Perle Pearl Ring': 'web-perle-pearl-ring.jpg',
    'Petite Silver Ring': 'web-petite-silver-ring.jpg',
    'Aria Silver Pearl Ring': 'web-aria-silver-pearl-ring.jpg',
    'Rosalie Heart Ring': 'web-rosalie-heart-ring.jpg',
    'Etoile Diamond Pendant': 'web-etoile-diamond-pendant.jpg',
    'Fil Chain Necklace': 'web-fil-chain-necklace.jpg',
    'Perle Pearl Pendant': 'web-perle-pearl-pendant.jpg',
    'Lune Crescent Pendant': 'web-lune-crescent-pendant.jpg',
    'Silver Chain Necklace': 'web-silver-chain-necklace.jpg',
    'Rosalie Heart Pendant': 'web-rosalie-heart-pendant.jpg',
    'Mother and Child Pendant': 'web-mother-and-child-pendant.jpg',
    'Noel Snowflake Pendant': 'web-noel-snowflake-pendant.jpg',
    'Riviere Diamond Necklace': 'web-riviere-diamond-necklace.jpg',
    'Fil Stud Earrings': 'web-fil-stud-earrings.jpg',
    'Etoile Diamond Studs': 'web-etoile-diamond-studs.jpg',
    'Perle Drop Earrings': 'web-perle-drop-earrings.jpg',
    'Fil Mini Hoop Earrings': 'web-fil-mini-hoop-earrings.jpg',
    'Silver Hoop Earrings': 'web-silver-hoop-earrings.jpg',
    'Silver Pearl Studs': 'web-silver-pearl-studs.jpg',
    'Celeste Sapphire Studs': 'web-celeste-sapphire-studs.jpg',
    'Aurore Chandelier Earrings': 'web-aurore-chandelier-earrings.jpg',
    'Rosalie Heart Studs': 'web-rosalie-heart-studs.jpg',
    'Bloom Pearl Earrings': 'web-bloom-pearl-earrings.jpg',
    'Fil Chain Bracelet': 'web-fil-chain-bracelet.jpg',
    'Riviere Tennis Bracelet': 'web-riviere-tennis-bracelet.jpg',
    'Lune Cuff': 'web-lune-cuff.jpg',
    'Perle Pearl Bracelet': 'web-perle-pearl-bracelet.jpg',
    'Silver Chain Bracelet': 'web-silver-chain-bracelet.jpg',
    'Noel Charm Bracelet': 'web-noel-charm-bracelet.jpg',
    'Noel Diamond Bangle': 'web-noel-diamond-bangle.jpg',
    'Lune Bangle': 'web-lune-bangle.jpg'
  };
  const photoFor = (product) => {
    if (product.image_url) return product.image_url;
    const file = PRODUCT_PHOTOS[product.name];
    return file ? encodeURI(PHOTO_FOLDER + file) : null;
  };

  // Database errors raised on purpose carry readable text; anything else gets a general message
  const DEMO_TEXT = 'This is a demo account, so changes are not saved.';

  const friendlyError = (error, fallback) => {
    const readable = ['P0001', '22023', '42501'];
    return error && readable.includes(error.code) && error.message ? error.message : fallback;
  };

  // ==========================================
  // 3. Staff record
  // ==========================================
  async function loadStaff() {
    if (!client) return null;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) return null;
    // Row level security returns only the signed-in person's own staff row
    const columns = 'staff_id, display_name, role, is_active, must_change_password';
    // Newer columns first; before migrations 0024 (is_demo) and 0018 (theme) fall back so sign-in still works
    // A missing column (42703) or a column not yet granted (42501) falls back, so sign-in never breaks
    const retry = (problem) => problem && (problem.code === '42703' || problem.code === '42501');
    let { data, error } = await client.from('staff_profiles').select(`${columns}, theme_preference, is_demo`).maybeSingle();
    if (retry(error)) ({ data, error } = await client.from('staff_profiles').select(`${columns}, theme_preference`).maybeSingle());
    if (retry(error)) ({ data, error } = await client.from('staff_profiles').select(columns).maybeSingle());
    if (error || !data) return { notStaff: true };
    return { ...data, email: sessionData.session.user?.email || '' };
  }

  async function signOut(reason) {
    if (client) await client.auth.signOut().catch(() => {});
    location.replace(reason ? `signin.html?reason=${reason}` : 'signin.html');
  }

  // ==========================================
  // 4. Sidebar and top bar
  // ==========================================
  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

  function fillShell(staff) {
    // Links and cards outside this role are removed from view; the database enforces the same limits
    roleItems.forEach((item) => {
      item.hidden = !item.dataset.showFor.split(/\s+/).includes(staff.role);
    });
    // Pages below a section (such as Edit product) light up their section
    const current = document.querySelector(`.side-link[href="${document.body.dataset.nav || page}"]`);
    if (current) current.setAttribute('aria-current', 'page');

    const roleName = ROLE_NAMES[staff.role] || staff.role;
    // Demo accounts say so in the top bar; the database refuses their changes
    if (roleChip) roleChip.textContent = staff.is_demo ? `${roleName} · Demo` : roleName;
    if (staff.is_demo) document.body.dataset.demo = 'true';
    if (avatarInitials) avatarInitials.textContent = initials(staff.display_name);
    if (menuName) menuName.textContent = staff.display_name;
    if (menuEmail) menuEmail.textContent = staff.email;
  }

  if (signOutButton) signOutButton.addEventListener('click', () => signOut());

  // ==========================================
  // 5. Sidebar size and colour mode
  // ==========================================
  // Tablets start with the small sidebar until someone picks a size
  const tabletQuery = window.matchMedia('(max-width: 63.9375em)');
  const isCollapsed = () => {
    const choice = document.documentElement.dataset.sidebar;
    return choice === 'collapsed' || (choice !== 'expanded' && tabletQuery.matches);
  };

  function showSidebarState() {
    if (!sideToggle) return;
    const collapsed = isCollapsed();
    sideToggle.setAttribute('aria-expanded', String(!collapsed));
    // The icon is the only thing on screen, so its name also shows on hover
    sideToggle.title = collapsed ? 'Expand menu' : 'Collapse menu';
    if (sideToggleLabel) sideToggleLabel.textContent = collapsed ? 'Expand menu' : 'Collapse menu';
  }

  if (sideToggle) {
    showSidebarState();
    sideToggle.addEventListener('click', () => {
      const next = isCollapsed() ? 'expanded' : 'collapsed';
      document.documentElement.dataset.sidebar = next;
      try { localStorage.setItem('vw-admin-sidebar', next); } catch (e) {}
      showSidebarState();
    });
    tabletQuery.addEventListener('change', showSidebarState);
  }

  // Colour mode is chosen in Settings and saved to the account. A copy in this browser
  // lets the head script set it before the page paints.
  const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  let themeMode = 'light';
  try { themeMode = localStorage.getItem('vw-admin-theme') || 'light'; } catch (e) {}

  function paintTheme() {
    const dark = themeMode === 'dark' || (themeMode === 'system' && darkQuery.matches);
    if (dark) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
  }

  function setTheme(mode) {
    themeMode = ['light', 'dark', 'system'].includes(mode) ? mode : 'light';
    try { localStorage.setItem('vw-admin-theme', themeMode); } catch (e) {}
    paintTheme();
  }

  // Match device follows the computer when it switches between light and dark
  darkQuery.addEventListener('change', () => { if (themeMode === 'system') paintTheme(); });

  // Eye buttons inside password boxes
  function setPasswordShown(button, show) {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    if (!input) return;
    input.type = show ? 'text' : 'password';
    // The name stays "Show password"; pressed or not tells screen readers its state
    button.setAttribute('aria-pressed', String(show));
    button.title = show ? 'Hide password' : 'Show password';
  }

  document.querySelectorAll('.show-password').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.getElementById(button.getAttribute('aria-controls'));
      if (input) setPasswordShown(button, input.type === 'password');
    });
  });

  // Passwords go back to dots once a form is done with them
  const hidePasswords = (root = document) => {
    root.querySelectorAll('.show-password').forEach((button) => setPasswordShown(button, false));
  };

  // ==========================================
  // 6. Unread help chat count beside Messages
  // ==========================================
  async function refreshMessageCount() {
    const link = document.querySelector('.side-link[href="messages.html"]');
    if (!client || !link) return;
    const { data, error } = await client.rpc('staff_chat_unread_count');
    // Before migration 0027 the function is missing; the link simply shows no count
    if (error) return;
    let badge = link.querySelector('.side-badge');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'side-badge';
      link.append(badge);
    }
    const count = Number(data) || 0;
    badge.hidden = count === 0;
    badge.innerHTML = `${count}<span class="sr-only"> unread</span>`;
  }

  // ==========================================
  // 7. Page check
  // ==========================================
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });

  async function checkPage() {
    if (isPublicPage) { resolveReady(null); return; }

    const staff = await loadStaff().catch(() => null);
    if (!staff) {
      location.replace(`signin.html?next=${encodeURIComponent(page)}`);
      return;
    }
    if (staff.notStaff) { await signOut('not-staff'); return; }
    if (!staff.is_active) { await signOut('archived'); return; }
    if (staff.must_change_password && page !== 'change-password.html') {
      location.replace('change-password.html');
      return;
    }
    if (allowedRoles.length && !allowedRoles.includes(staff.role) && !allowedRoles.includes('any')) {
      location.replace('index.html?denied=1');
      return;
    }

    fillShell(staff);
    if (staff.role === 'super_admin' || staff.role === 'admin') refreshMessageCount();
    // The account's saved colour mode wins over this browser's copy
    if (staff.theme_preference) setTheme(staff.theme_preference);
    window.villwickAdmin.staff = staff;
    document.documentElement.dataset.auth = 'ready';
    resolveReady(staff);
  }

  window.villwickAdmin = {
    client, ready, ROLE_NAMES, DEMO_TEXT, escapeHtml, safeNext, friendlyError, loadStaff, signOut, setTheme,
    getTheme: () => themeMode, fillShell, hidePasswords, formatPeso, photoFor, refreshMessageCount, staff: null
  };

  checkPage();
});
