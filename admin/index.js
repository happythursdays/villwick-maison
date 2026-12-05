// Staff overview: greeting, what the role can do, the catalog summary and links to the tools
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const greetingText = document.getElementById('greeting');
  const deniedMessage = document.getElementById('deniedMessage');
  const catalogMessage = document.getElementById('catalogMessage');
  const statActive = document.getElementById('statActive');
  const statCategories = document.getElementById('statCategories');
  const statArchived = document.getElementById('statArchived');
  const statSizes = document.getElementById('statSizes');
  const statMargin = document.getElementById('statMargin');
  const attentionList = document.getElementById('attentionList');
  const attentionNote = document.getElementById('attentionNote');

  if (!greetingText) return;

  const { client, ready, friendlyError } = window.villwickAdmin;
  const CATALOG_ROLES = ['super_admin', 'admin'];

  // ==========================================
  // 2. Role descriptions
  // ==========================================
  const ROLE_TEXT = {
    super_admin: 'Full access to products, analytics and the team.',
    admin: 'Access to products: add, edit and archive them.',
    data_scientist: 'Access to analytics and downloads, with no personal data and no catalog changes.'
  };

  // Greeting follows the store's clock (Manila), not the visitor's
  function greeting() {
    const hour = Number(new Intl.DateTimeFormat('en-PH', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Manila' }).format(new Date()));
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  // ==========================================
  // 3. Catalog summary (Super Admin and Admin)
  // ==========================================
  const ISSUE_TEXT = {
    below_cost: () => 'A size is priced below its unit cost',
    no_sizes: () => 'Active, but no size is on sale',
    thin_margin: (item, limit) => `Margin ${item.lowest_margin}% on its lowest size, under ${limit}%`
  };

  async function loadCatalog() {
    if (!client || !statActive) return;
    const { data, error } = await client.rpc('staff_catalog_overview');
    if (error) {
      const missing = error.code === 'PGRST202' || error.code === '42883';
      catalogMessage.textContent = missing
        ? 'The catalog summary needs migration 0023 in Supabase first.'
        : friendlyError(error, 'The catalog summary could not be loaded.');
      catalogMessage.hidden = false;
      return;
    }
    statActive.textContent = data.active.toLocaleString('en-PH');
    statCategories.textContent = (data.by_category || []).map((c) => `${c.category} ${c.active}`).join(' · ');
    statArchived.textContent = data.archived.toLocaleString('en-PH');
    statSizes.textContent = data.sizes_on_sale.toLocaleString('en-PH');
    statMargin.textContent = data.avg_margin_pct == null ? '–' : `${data.avg_margin_pct}%`;

    attentionList.textContent = '';
    (data.attention || []).forEach((item) => {
      const row = document.createElement('li');
      row.className = 'attention-item';
      const name = document.createElement('span');
      name.className = 'attention-name';
      name.textContent = item.name;
      const category = document.createElement('span');
      category.className = 'attention-category';
      category.textContent = item.category;
      const issue = document.createElement('span');
      issue.className = 'attention-issue';
      issue.textContent = ISSUE_TEXT[item.issue](item, data.thin_margin_pct);
      const link = document.createElement('a');
      link.className = 'link-button';
      link.href = `product-edit.html?id=${encodeURIComponent(item.product_id)}`;
      link.textContent = 'Edit';
      const hidden = document.createElement('span');
      hidden.className = 'sr-only';
      hidden.textContent = ` ${item.name}`;
      link.appendChild(hidden);
      row.append(name, category, issue, link);
      attentionList.appendChild(row);
    });
    attentionNote.textContent = data.attention?.length
      ? `Checks: a size below cost, a margin under ${data.thin_margin_pct}%, or an active product with no size on sale.`
      : `All active products look fine: no size below cost, no margin under ${data.thin_margin_pct}%, and every product has a size on sale.`;
  }

  // ==========================================
  // 4. Start
  // ==========================================
  ready.then((staff) => {
    if (!staff) return;
    const firstName = staff.display_name.split(' ')[0];
    greetingText.textContent = `${greeting()}, ${firstName}. ${ROLE_TEXT[staff.role] || ''}`;
    if (deniedMessage && new URLSearchParams(location.search).has('denied')) deniedMessage.hidden = false;
    if (CATALOG_ROLES.includes(staff.role)) loadCatalog();
  });
});
