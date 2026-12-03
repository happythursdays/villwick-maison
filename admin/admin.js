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
  const page = location.pathname.split('/').pop() || 'index.html';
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

  // Database errors raised on purpose carry readable text; anything else gets a general message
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
    const { data, error } = await client
      .from('staff_profiles')
      .select('staff_id, display_name, role, is_active, must_change_password')
      .maybeSingle();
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
    const current = document.querySelector(`.side-link[href="${page}"]`);
    if (current) current.setAttribute('aria-current', 'page');

    const roleName = ROLE_NAMES[staff.role] || staff.role;
    if (roleChip) roleChip.textContent = roleName;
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

  // Colour mode lives in Settings; it is saved in this browser and set before each page paints
  function setTheme(mode) {
    if (mode === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('vw-admin-theme', mode === 'dark' ? 'dark' : 'light'); } catch (e) {}
  }

  // ==========================================
  // 6. Page check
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
    window.villwickAdmin.staff = staff;
    document.documentElement.dataset.auth = 'ready';
    resolveReady(staff);
  }

  window.villwickAdmin = {
    client, ready, ROLE_NAMES, escapeHtml, safeNext, friendlyError, loadStaff, signOut, setTheme, staff: null
  };

  checkPage();
});
