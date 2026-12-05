// Staff overview: greeting, the last six months of store figures and the catalog check
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const greetingText = document.getElementById('greeting');
  const deniedMessage = document.getElementById('deniedMessage');
  const storeRevenue = document.getElementById('storeRevenue');
  const storeChange = document.getElementById('storeChange');
  const storeTrend = document.getElementById('storeTrend');
  const storeOrders = document.getElementById('storeOrders');
  const storeConversion = document.getElementById('storeConversion');
  const storeNote = document.getElementById('storeNote');
  const catalogLine = document.getElementById('catalogLine');
  const catalogMessage = document.getElementById('catalogMessage');
  const attentionList = document.getElementById('attentionList');
  const attentionNote = document.getElementById('attentionNote');

  if (!greetingText) return;

  const { client, ready, friendlyError } = window.villwickAdmin;
  const STORE_ROLES = ['super_admin', 'data_scientist'];
  const CATALOG_ROLES = ['super_admin', 'admin'];

  // Greeting follows the store's clock (Manila), not the visitor's
  function greeting() {
    const hour = Number(new Intl.DateTimeFormat('en-PH', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Manila' }).format(new Date()));
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  const missingMigration = (error) => error && (error.code === 'PGRST202' || error.code === '42883');
  const count = (value) => Number(value || 0).toLocaleString('en-PH');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = (text) => {
    const [year, month] = String(text).split('-').map(Number);
    return `${MONTHS[month - 1]} ${year}`;
  };

  // ==========================================
  // 2. Last six months (Super Admin and Data Scientist)
  // ==========================================
  const moneyShort = (value) => {
    const size = Math.abs(value || 0);
    if (size >= 1e6) return `₱${(size / 1e6).toFixed(size >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')}M`;
    if (size >= 1e3) return `₱${Math.round(size / 1e3)}K`;
    return `₱${Math.round(size)}`;
  };

  async function loadStore() {
    if (!client || !storeRevenue) return;
    const { data, error } = await client.rpc('analytics_summary', {
      p_months: 6, p_compare: 'previous', p_device: null, p_source: null, p_origin: 'synthetic'
    });
    if (error) {
      storeNote.textContent = missingMigration(error)
        ? 'These figures need migration 0020 in Supabase first.'
        : friendlyError(error, 'The figures could not be loaded. Analytics has the full view.');
      return;
    }
    const period = data?.period;
    if (!period?.has_data) {
      storeNote.textContent = 'No simulated data yet.';
      return;
    }
    const now = data.now || {};
    const before = data.before;
    storeRevenue.textContent = moneyShort(now.revenue);
    if (before && before.revenue > 0) {
      const change = Math.round(((now.revenue - before.revenue) / before.revenue) * 100);
      storeChange.textContent = `${change > 0 ? '+' : change < 0 ? '−' : ''}${Math.abs(change)}%`;
    }
    storeOrders.textContent = count(now.orders);
    storeConversion.textContent = now.conversion == null ? '–' : `${now.conversion}%`;
    storeNote.textContent = `Simulated data, ${monthName(period.from)} to ${monthName(period.to)}${before ? '; the change compares with the 6 months before' : ''}.`;

    // Same chart as the Analytics page, without the comparison line
    const charts = window.villwickCharts;
    const trend = data.trend || [];
    if (charts && storeTrend && trend.length) {
      charts.lineChart(storeTrend, {
        labels: trend.map((m) => monthName(m.month).split(' ')[0]),
        tipLabels: trend.map((m) => monthName(m.month)),
        series: [{ name: 'Revenue', style: 'main', values: trend.map((m) => m.revenue) }],
        format: (value, axis) => (axis ? moneyShort(value).replace('₱', '') : `₱${Math.round(value).toLocaleString('en-PH')}`),
        height: 12,
        ariaLabel: `Revenue by month, ${monthName(period.from)} to ${monthName(period.to)}. Use the left and right arrow keys to read each month.`
      });
    }
  }

  // ==========================================
  // 3. Catalog (Super Admin and Admin)
  // ==========================================
  const ISSUE_TEXT = {
    below_cost: () => 'A size is priced below its unit cost',
    no_sizes: () => 'Active, but no size is on sale',
    thin_margin: (item, limit) => `Margin ${item.lowest_margin}% on its lowest size, under ${limit}%`
  };

  async function loadCatalog() {
    if (!client || !catalogLine) return;
    const { data, error } = await client.rpc('staff_catalog_overview');
    if (error) {
      catalogLine.textContent = '';
      catalogMessage.textContent = missingMigration(error)
        ? 'The catalog check needs migration 0023 in Supabase first.'
        : friendlyError(error, 'The catalog check could not be loaded.');
      catalogMessage.hidden = false;
      return;
    }
    // One sentence instead of a row of number tiles
    const categories = (data.by_category || []).map((c) => `${c.category.toLowerCase()} ${c.active}`).join(', ');
    let line = `${count(data.active)} active products (${categories}), ${count(data.sizes_on_sale)} sizes on sale`;
    if (data.avg_margin_pct != null) line += ` at an average margin of ${data.avg_margin_pct}%`;
    line += data.archived ? `. ${count(data.archived)} archived.` : '.';
    catalogLine.textContent = line;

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
      ? `Flagged: a size below cost, a margin under ${data.thin_margin_pct}%, or no size on sale.`
      : `Nothing to fix: no size below cost, no margin under ${data.thin_margin_pct}%, and every active product has a size on sale.`;
  }

  // ==========================================
  // 4. Start
  // ==========================================
  ready.then((staff) => {
    if (!staff) return;
    // Demo accounts have role names, not first names, so they get the full name
    const name = staff.is_demo ? staff.display_name : staff.display_name.split(' ')[0];
    greetingText.textContent = `${greeting()}, ${name}.`;
    if (deniedMessage && new URLSearchParams(location.search).has('denied')) deniedMessage.hidden = false;
    if (STORE_ROLES.includes(staff.role)) loadStore();
    if (CATALOG_ROLES.includes(staff.role)) loadCatalog();
  });
});
