// Analytics page: Summary and Sales tabs, the filters and data switch, and the downloads.
// Numbers come from app.analytics_summary and app.analytics_sales (migration 0020), which
// return totals only. The text in "What the data says" comes from analytics-text.js.
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const tabLead = document.getElementById('tabLead');
  const dataChip = document.getElementById('dataChip');
  const filterForm = document.getElementById('filterForm');
  const filterMonths = document.getElementById('filterMonths');
  const filterCompare = document.getElementById('filterCompare');
  const filterDevice = document.getElementById('filterDevice');
  const filterSource = document.getElementById('filterSource');
  const periodText = document.getElementById('periodText');
  const loadMessage = document.getElementById('loadMessage');
  const printNote = document.getElementById('printNote');
  const downloadCsv = document.getElementById('downloadCsv');
  const downloadExcel = document.getElementById('downloadExcel');
  const downloadPdf = document.getElementById('downloadPdf');
  const tabs = document.querySelectorAll('.an-tab[role="tab"]');

  const summaryTrend = document.getElementById('summaryTrend');
  const summaryMonthRows = document.getElementById('summaryMonthRows');
  const summaryNotes = document.getElementById('summaryNotes');
  const summaryFunnel = document.getElementById('summaryFunnel');
  const summaryDevices = document.getElementById('summaryDevices');
  const topRows = document.getElementById('topRows');
  const promoMonths = document.getElementById('promoMonths');
  const promoText = document.getElementById('promoText');

  const salesTrend = document.getElementById('salesTrend');
  const salesMonthRows = document.getElementById('salesMonthRows');
  const salesNotes = document.getElementById('salesNotes');
  const salesCategories = document.getElementById('salesCategories');
  const salesSets = document.getElementById('salesSets');
  const salesMargins = document.getElementById('salesMargins');
  const componentRows = document.getElementById('componentRows');

  const productCategory = document.getElementById('productCategory');
  const productSets = document.getElementById('productSets');
  const productRows = document.getElementById('productRows');
  const productCount = document.getElementById('productCount');
  const productPager = document.getElementById('productPager');
  const productWishlist = document.getElementById('productWishlist');
  const productRing = document.getElementById('productRing');
  const productNotes = document.getElementById('productNotes');
  const sortButtons = document.querySelectorAll('.sort-button');

  const funnelOverall = document.getElementById('funnelOverall');
  const funnelDeviceRows = document.getElementById('funnelDeviceRows');
  const funnelSteps = document.getElementById('funnelSteps');
  const funnelBands = document.getElementById('funnelBands');
  const funnelSourceRows = document.getElementById('funnelSourceRows');
  const funnelSignin = document.getElementById('funnelSignin');
  const funnelNotes = document.getElementById('funnelNotes');
  const cartLeftBefore = document.getElementById('cartLeftBefore');
  const cartLeftDuring = document.getElementById('cartLeftDuring');
  const signinDropped = document.getElementById('signinDropped');
  const signinPrompted = document.getElementById('signinPrompted');
  const recoveryRate = document.getElementById('recoveryRate');
  const recoveryDays = document.getElementById('recoveryDays');

  const pricingMargin = document.getElementById('pricingMargin');
  const pricingNotes = document.getElementById('pricingNotes');
  const repriceRows = document.getElementById('repriceRows');
  const promoDayRows = document.getElementById('promoDayRows');
  const tierRows = document.getElementById('tierRows');
  const pricingMetals = document.getElementById('pricingMetals');

  const admin = window.villwickAdmin;
  const text = window.villwickText;
  const charts = window.villwickCharts;
  if (!admin || !text || !charts || !filterForm) return;

  // ==========================================
  // 2. Settings and state
  // ==========================================
  const TAB_LEADS = {
    summary: 'The summary page. A read-only view of the reporting data; source tables cannot be edited from here.',
    sales: 'Sales performance by period, category and set.',
    products: 'How each product performs from view to purchase.',
    funnel: 'Where visitors leave, and where carts are lost.',
    pricing: 'Margin, list-price changes, promotions and metal costs.'
  };
  const ORIGIN_NAMES = { synthetic: 'Simulated data', live: 'Real data', both: 'Simulated and real data' };
  const RPC = {
    summary: 'analytics_summary', sales: 'analytics_sales', products: 'analytics_products',
    funnel: 'analytics_funnel', pricing: 'analytics_pricing'
  };
  const PAGE_SIZE = 10;
  const productView = { sort: 'revenue', direction: -1, page: 1 };

  // Pinned SheetJS build (Apache 2.0), loaded only when someone asks for Excel
  const SHEETJS = {
    src: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js',
    integrity: 'sha384-NG/W3xvO3ynQEcDQYIOcZTXRtwUs83cLv1FIl9PuqWPDuNhsMRF6wutlNLFwlb71'
  };

  let activeTab = 'summary';
  let requestNumber = 0;
  const results = {};

  const filters = () => ({
    months: Number(filterMonths.value),
    compare: filterCompare.value,
    device: filterDevice.value || null,
    source: filterSource.value || null,
    origin: filterForm.querySelector('input[name="origin"]:checked')?.value || 'synthetic'
  });
  const filterKey = (tab, f) => `${tab}|${f.months}|${f.compare}|${f.device}|${f.source}|${f.origin}`;

  const capital = (word) => (word ? word[0].toUpperCase() + word.slice(1) : '');

  // ==========================================
  // 3. Loading
  // ==========================================
  async function load(tab) {
    const f = filters();
    const key = filterKey(tab, f);
    const number = ++requestNumber;
    if (results[key]) { show(tab, results[key], f); return; }

    // The last render stays on screen, faded, until the new numbers arrive
    const panel = document.getElementById(`panel-${tab}`);
    panel.classList.add('is-loading');
    panel.setAttribute('aria-busy', 'true');
    loadMessage.hidden = true;

    const { data, error } = await admin.client.rpc(RPC[tab], {
      p_months: f.months, p_compare: f.compare, p_device: f.device, p_source: f.source, p_origin: f.origin
    });
    if (number !== requestNumber) return;
    panel.classList.remove('is-loading');
    panel.removeAttribute('aria-busy');
    if (error) {
      const missing = error.code === 'PGRST202' || error.code === '42883';
      const slow = error.code === '57014';
      // The code helps match the problem to the database log
      loadMessage.textContent = missing
        ? `This tab needs migration ${tab === 'summary' || tab === 'sales' ? '0020' : '0022'} in Supabase first.`
        : slow
          ? 'The database took too long to answer (code 57014). Try a shorter period.'
          : `${admin.friendlyError(error, 'The numbers could not be loaded. Check the connection and try again.')}${error.code ? ` (code ${error.code})` : ''}`;
      loadMessage.hidden = false;
      return;
    }
    results[key] = data;
    show(tab, data, f);
  }

  function show(tab, data, f) {
    showShared(data, f);
    const views = { summary: showSummary, sales: showSales, products: showProducts, funnel: showFunnel, pricing: showPricing };
    views[tab](data, f);
  }

  // ==========================================
  // 4. Shared parts
  // ==========================================
  function showShared(data, f) {
    const period = data.period || {};
    // Products and Pricing show one period; the comparison applies to the other tabs
    const usesCompare = activeTab !== 'products' && activeTab !== 'pricing';
    const hasCompare = usesCompare && Boolean(period.prev_from);
    document.body.classList.toggle('has-compare', hasCompare);
    document.querySelectorAll('.compare-name').forEach((node) => {
      node.textContent = f.compare === 'last_year' ? 'Same months last year' : 'Previous period';
    });

    dataChip.textContent = ORIGIN_NAMES[f.origin];
    if (!period.has_data) {
      periodText.textContent = f.origin === 'live'
        ? 'No real data yet. It arrives with sign-ups and orders from the live shop.'
        : 'No data yet.';
    } else {
      let line = `Showing ${text.rangeLabel(period.from, period.to)}`;
      if (hasCompare) {
        line += `, compared with ${text.rangeLabel(period.prev_from, period.prev_to)}`;
        if (!period.prev_complete) line += ' (only partly covered by the data)';
      } else if (!usesCompare) {
        line += '. This tab has no comparison';
      } else if (f.compare !== 'none') {
        line += '. No earlier data to compare with';
      }
      periodText.textContent = `${line}.`;
    }
    printNote.textContent = `Maison Vill-Wick is a fictional store. ${ORIGIN_NAMES[f.origin]}. ${periodText.textContent} ${describeFilters(f)}.`;
  }

  const SOURCE_NAMES = { organic: 'Organic search', paid: 'Paid ads', social: 'Social', referral: 'Referral', direct: 'Direct', '(not set)': 'Not set' };
  const describeFilters = (f) => `${f.device ? capital(f.device) : 'All devices'}, ${f.source ? SOURCE_NAMES[f.source] : 'all channels'}`;

  // Arrow, size of change and a spoken version, under each key figure
  function changeLine(node, now, before, kind, f, data) {
    if (!node) return;
    node.textContent = '';
    if (!data.before) return;
    const diff = kind === 'points' ? text.pointChange(now, before) : text.change(now, before);
    if (diff === null) { node.textContent = 'No earlier figure'; return; }
    const rounded = kind === 'points' ? Math.round(diff * 10) / 10 : Math.round(diff);
    const shown = kind === 'points' ? `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded).toFixed(1)} pt` : `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded)}%`;
    const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'level';
    node.dataset.direction = direction;
    const arrow = document.createElement('span');
    arrow.className = 'change-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    const value = document.createElement('span');
    value.setAttribute('aria-hidden', 'true');
    value.textContent = shown;
    const spoken = document.createElement('span');
    spoken.className = 'sr-only';
    spoken.textContent = direction === 'level'
      ? `Level with ${text.compareLabel(data.period, f.compare)}`
      : `${capital(direction)} ${shown.replace('−', '').replace('+', '').replace('pt', 'points')} from ${text.compareLabel(data.period, f.compare)}`;
    node.append(arrow, value, spoken);
  }

  function setKpi(key, value, display, kind, f, data) {
    const valueNode = document.getElementById(`kpi${key}`);
    if (valueNode) valueNode.textContent = display;
    const before = data.before ? data.before[value] : null;
    changeLine(document.getElementById(`kpi${key}Change`), data.now?.[value], before, kind, f, data);
  }

  function showNotes(list, notes) {
    list.textContent = '';
    notes.forEach((note) => {
      const item = document.createElement('li');
      item.textContent = note;
      list.appendChild(item);
    });
  }

  function showTrend(host, rows, data, f) {
    const trend = data.trend || [];
    const before = data.trend_before || [];
    const series = [{ name: 'This period', style: 'main', values: trend.map((m) => m.revenue) }];
    if (before.length) {
      series.push({
        name: f.compare === 'last_year' ? 'Same months last year' : 'Previous period',
        style: 'compare',
        values: before.map((m) => m.revenue),
        tipNames: before.map((m) => text.monthName(m.month))
      });
    }
    const total = text.moneyShort(data.now?.revenue);
    charts.lineChart(host, {
      labels: trend.map((m) => text.monthName(m.month, trend.length > 12)),
      tipLabels: trend.map((m) => text.monthName(m.month)),
      series,
      format: (value, axis) => (axis ? text.moneyShort(value).replace('₱', '') : text.money(value)),
      labelWidth: trend.length > 12 ? 5.5 : 4.5,
      ariaLabel: `Revenue by month, ${text.rangeLabel(data.period?.from, data.period?.to)}, ${total} in total. Use the left and right arrow keys to read each month. The numbers are also in the table below.`
    });

    rows.textContent = '';
    trend.forEach((month, i) => {
      const row = document.createElement('tr');
      const cells = [text.monthName(month.month), text.money(month.revenue), text.count(month.orders)];
      if (before.length) cells.push(before[i] ? text.monthName(before[i].month) : '', before[i] ? text.money(before[i].revenue) : '');
      cells.forEach((value, c) => {
        const cell = document.createElement(c === 0 ? 'th' : 'td');
        if (c === 0) cell.scope = 'row';
        cell.textContent = value;
        row.appendChild(cell);
      });
      rows.appendChild(row);
    });
  }

  // ==========================================
  // 5. Summary tab
  // ==========================================
  function showSummary(data, f) {
    const now = data.now || {};
    setKpi('Revenue', 'revenue', text.moneyShort(now.revenue), 'percent', f, data);
    setKpi('Orders', 'orders', text.count(now.orders), 'percent', f, data);
    setKpi('Aov', 'aov', text.money(now.aov), 'percent', f, data);
    setKpi('Conversion', 'conversion', text.pct(now.conversion, 2), 'points', f, data);
    setKpi('Abandonment', 'abandonment', text.pct(now.abandonment, 0), 'points', f, data);
    setKpi('Returns', 'return_rate', text.pct(now.return_rate), 'points', f, data);

    showTrend(summaryTrend, summaryMonthRows, data, f);
    showNotes(summaryNotes, text.summaryNotes(data, f.compare));

    const viewed = now.viewed || 0;
    charts.barList(summaryFunnel, viewed ? text.FUNNEL_STEPS.map((step) => ({
      label: step.label,
      value: now[step.key],
      display: text.pct((now[step.key] / viewed) * 100, 0),
      note: `${text.count(now[step.key])} sessions`
    })) : [], { max: viewed });

    const deviceTotal = (data.devices || []).reduce((sum, d) => sum + d.orders, 0);
    charts.barList(summaryDevices, (data.devices || []).map((d) => ({
      label: capital(d.device),
      value: d.orders,
      display: text.pct((d.orders / deviceTotal) * 100, 0),
      note: `${text.count(d.orders)} orders`
    })), { max: deviceTotal });

    topRows.textContent = '';
    (data.top_products || []).forEach((p) => {
      const row = document.createElement('tr');
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = p.product_name;
      const units = document.createElement('td');
      units.textContent = text.count(p.units);
      const revenue = document.createElement('td');
      revenue.className = 'cell-nowrap';
      revenue.textContent = text.moneyShort(p.revenue);
      revenue.title = text.money(p.revenue);
      row.append(name, units, revenue);
      topRows.appendChild(row);
    });
    if (!topRows.children.length) topRows.innerHTML = '<tr><td colspan="3">No completed orders for these filters.</td></tr>';

    showPromotions(data);
  }

  function showPromotions(data) {
    promoMonths.textContent = '';
    const trend = data.trend || [];
    trend.forEach((month) => {
      const item = document.createElement('li');
      item.className = month.promotions ? 'promo-month is-promo' : 'promo-month';
      const short = document.createElement('span');
      short.setAttribute('aria-hidden', 'true');
      short.textContent = text.monthName(month.month, false)[0];
      const full = document.createElement('span');
      full.className = 'sr-only';
      full.textContent = `${text.monthName(month.month)}: ${month.promotions || 'no promotion'}`;
      item.title = `${text.monthName(month.month)}${month.promotions ? `: ${month.promotions}` : ''}`;
      item.append(short, full);
      promoMonths.appendChild(item);
    });
    const promos = data.promotions || [];
    promoText.textContent = promos.length
      ? `${promos.map((p) => `${p.name} (${text.rangeLabel(p.start_date, p.end_date)})`).join(', ')}.`
      : 'No promotions ran in this period.';
  }

  // ==========================================
  // 6. Sales tab
  // ==========================================
  function showSales(data, f) {
    const now = data.now || {};
    showTrend(salesTrend, salesMonthRows, data, f);
    showNotes(salesNotes, text.salesNotes(data, f.compare));

    const categories = data.categories || [];
    charts.barList(salesCategories, categories.map((c) => {
      const diff = text.change(c.revenue, c.revenue_before);
      return {
        label: c.category,
        value: c.revenue,
        display: text.moneyShort(c.revenue),
        note: diff === null ? text.money(c.revenue) : `${text.money(c.revenue)}, ${diff >= 0 ? 'up' : 'down'} ${Math.abs(Math.round(diff))}% on ${text.compareLabel(data.period, f.compare)}`
      };
    }));

    const setRevenue = (data.sets || []).reduce((sum, s) => sum + s.set_revenue, 0);
    const singleRevenue = (data.sets || []).reduce((sum, s) => sum + s.single_revenue, 0);
    const setTotal = setRevenue + singleRevenue;
    charts.barList(salesSets, setTotal > 0 ? [
      { label: 'Bought as a set', value: setRevenue, display: text.pct((setRevenue / setTotal) * 100, 0), note: text.money(setRevenue) },
      { label: 'Single pieces', value: singleRevenue, display: text.pct((singleRevenue / setTotal) * 100, 0), note: text.money(singleRevenue) }
    ] : [], { max: setTotal, empty: 'No set pieces sold for these filters.' });

    const ranked = categories.filter((c) => c.revenue > 0)
      .map((c) => ({ ...c, rate: (c.gross_margin / c.revenue) * 100 }))
      .sort((a, b) => b.rate - a.rate);
    charts.barList(salesMargins, ranked.map((c) => ({
      label: c.category, value: c.rate, display: text.pct(c.rate, 0), note: `${text.money(c.gross_margin)} margin`
    })), { max: 100 });

    componentRows.textContent = '';
    componentList(now).forEach(([label, amount, share, isTotal]) => {
      const row = document.createElement('tr');
      if (isTotal) row.className = 'is-total';
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = label;
      const value = document.createElement('td');
      value.className = 'cell-nowrap';
      value.textContent = amount;
      const part = document.createElement('td');
      part.textContent = share;
      row.append(name, value, part);
      componentRows.appendChild(row);
    });
  }

  // Gross sales down to net product revenue, then the lines tracked apart from revenue
  function componentList(now) {
    const gross = now.gross_sales || 0;
    const share = (value) => (gross > 0 ? text.pct((value / gross) * 100) : '–');
    const minus = (value) => (value > 0 ? `−${text.money(value)}` : text.money(0));
    return [
      ['Gross sales', text.money(gross), gross > 0 ? '100%' : '–'],
      ['Promotion discounts', minus(now.promotion_discount), share(now.promotion_discount)],
      ['Set discounts', minus(now.set_discount), share(now.set_discount)],
      ['Refunds', minus(now.refunds), share(now.refunds)],
      ['Net product revenue', text.money(now.revenue), share(now.revenue), true],
      ['Product cost', minus(now.cogs), share(now.cogs)],
      ['Gross margin', text.money(now.gross_margin), now.margin_pct == null ? '–' : `${text.pct(now.margin_pct)} of net`, true],
      ['Shipping charged', text.money(now.shipping), 'Tracked apart'],
      ['Tax collected', text.money(now.tax), 'Tracked apart']
    ];
  }

  // ==========================================
  // 7. Shared table helper
  // ==========================================
  // rows: arrays of cell text; the first cell is the row heading
  function fillRows(body, rows, empty, columns) {
    body.textContent = '';
    if (!rows.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = columns;
      cell.textContent = empty;
      row.appendChild(cell);
      body.appendChild(row);
      return;
    }
    rows.forEach((cells) => {
      const row = document.createElement('tr');
      cells.forEach((value, c) => {
        const cell = document.createElement(c === 0 ? 'th' : 'td');
        if (c === 0) cell.scope = 'row';
        cell.textContent = value;
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
  }

  const share = (part, whole, digits = 0) => (whole > 0 ? text.pct((part / whole) * 100, digits) : '–');

  // ==========================================
  // 8. Products tab
  // ==========================================
  const productValue = {
    product_name: (p) => p.product_name.toLowerCase(),
    viewed: (p) => p.viewed,
    to_cart: (p) => (p.viewed > 0 ? p.added / p.viewed : -1),
    units: (p) => p.units,
    revenue: (p) => p.revenue,
    margin: (p) => (p.revenue > 0 ? p.gross_margin / p.revenue : -1)
  };

  function filteredProducts(data) {
    const category = productCategory?.value || '';
    const sets = productSets?.value || '';
    return (data.products || []).filter((p) => (!category || p.category === category)
      && (!sets || (sets === 'set' ? Boolean(p.set_name) : !p.set_name)));
  }

  function showProducts(data, f) {
    showNotes(productNotes, text.productNotes(data));
    renderProductTable(data);

    charts.barList(productWishlist, (data.wishlist || []).map((w) => ({
      label: w.category,
      value: w.saved > 0 ? (w.bought / w.saved) * 100 : 0,
      display: share(w.bought, w.saved),
      note: `${text.count(w.bought)} of ${text.count(w.saved)} saves`
    })), { empty: 'No wishlist saves old enough to judge.' });

    const ring = data.with_ring || {};
    charts.barList(productRing, ring.orders > 0 ? [
      { label: 'Pendant of the same set', value: (ring.pendant / ring.orders) * 100, display: share(ring.pendant, ring.orders), note: `${text.count(ring.pendant)} of ${text.count(ring.orders)} orders` },
      { label: 'Earrings of the same set', value: (ring.earrings / ring.orders) * 100, display: share(ring.earrings, ring.orders), note: `${text.count(ring.earrings)} of ${text.count(ring.orders)} orders` },
      { label: 'Another ring', value: (ring.another_ring / ring.orders) * 100, display: share(ring.another_ring, ring.orders), note: `${text.count(ring.another_ring)} of ${text.count(ring.orders)} orders` }
    ] : [], { max: 100, empty: 'No orders with a set ring for these filters.' });
  }

  function renderProductTable(data) {
    if (!data) return;
    const list = filteredProducts(data);
    const value = productValue[productView.sort];
    list.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      return (x < y ? -1 : x > y ? 1 : 0) * productView.direction || a.product_name.localeCompare(b.product_name);
    });
    const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    productView.page = Math.min(productView.page, pages);
    const start = (productView.page - 1) * PAGE_SIZE;
    fillRows(productRows, list.slice(start, start + PAGE_SIZE).map((p) => [
      p.product_name,
      text.count(p.viewed),
      share(p.added, p.viewed, 1),
      text.count(p.units),
      text.moneyShort(p.revenue),
      share(p.gross_margin, p.revenue)
    ]), 'No products match these filters.', 6);

    productCount.textContent = list.length
      ? `${start + 1} to ${Math.min(start + PAGE_SIZE, list.length)} of ${list.length} products`
      : '';
    productPager.textContent = '';
    if (pages > 1) {
      for (let page = 1; page <= pages; page += 1) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pager-button';
        button.textContent = String(page);
        button.setAttribute('aria-label', `Page ${page}`);
        if (page === productView.page) button.setAttribute('aria-current', 'page');
        button.addEventListener('click', () => { productView.page = page; renderProductTable(currentResult()); });
        productPager.appendChild(button);
      }
    }
    sortButtons.forEach((button) => {
      const active = button.dataset.sort === productView.sort;
      button.closest('th').setAttribute('aria-sort', active ? (productView.direction > 0 ? 'ascending' : 'descending') : 'none');
    });
  }

  sortButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.sort;
      // Names start A to Z; numbers start with the largest
      productView.direction = productView.sort === key ? -productView.direction : (key === 'product_name' ? 1 : -1);
      productView.sort = key;
      productView.page = 1;
      renderProductTable(currentResult());
    });
  });
  [productCategory, productSets].forEach((select) => select?.addEventListener('change', () => {
    productView.page = 1;
    renderProductTable(currentResult());
  }));

  // ==========================================
  // 9. Funnel and carts tab
  // ==========================================
  const STEP_LABELS = [
    ['cart_review', 'Cart review'], ['shipping', 'Shipping details'], ['payment', 'Payment'], ['review', 'Review'], ['purchased', 'Purchase completed']
  ];

  function showFunnel(data) {
    const now = data.now || {};
    const visits = data.visits || {};
    showNotes(funnelNotes, text.funnelTabNotes(data));

    const viewed = now.viewed || 0;
    charts.barList(funnelOverall, viewed ? text.FUNNEL_STEPS.map((step) => ({
      label: step.label, value: now[step.key], display: share(now[step.key], viewed), note: `${text.count(now[step.key])} visits`
    })) : [], { max: viewed });

    fillRows(funnelDeviceRows, (visits.devices || []).map((d) => [
      capital(d.device), '100%', share(d.added_to_cart, d.viewed), share(d.began_checkout, d.viewed), share(d.purchased, d.viewed, 1)
    ]), 'No visits for these filters.', 5);

    const checkout = data.checkout || {};
    charts.barList(funnelSteps, checkout.started > 0 ? STEP_LABELS.map(([key, label]) => ({
      label, value: checkout[key], display: share(checkout[key], checkout.started), note: `${text.count(checkout[key])} checkouts`
    })) : [], { max: checkout.started, empty: 'No checkouts started for these filters.' });

    cartLeftBefore.textContent = now.abandonment == null ? '–' : text.pct(now.abandonment, 0);
    cartLeftDuring.textContent = share(checkout.abandoned, checkout.decided);
    charts.barList(funnelBands, (data.bands || []).map((b) => ({
      label: capital(text.BAND_NAMES[b.band] || b.band),
      value: b.decided > 0 ? (b.abandoned / b.decided) * 100 : 0,
      display: share(b.abandoned, b.decided),
      note: `${text.count(b.abandoned)} of ${text.count(b.decided)} carts`
    })), { max: 100 });

    fillRows(funnelSourceRows, (visits.sources || []).map((src) => [
      SOURCE_NAMES[src.source] || capital(src.source), text.count(src.viewed), share(src.purchased, src.viewed, 1)
    ]), 'No visits for these filters.', 3);

    const signin = visits.signin || {};
    signinDropped.textContent = share(signin.dropped, signin.prompted);
    signinPrompted.textContent = text.count(signin.prompted);
    charts.barList(funnelSignin, (signin.by_device || []).map((d) => ({
      label: capital(d.device),
      value: d.prompted > 0 ? (d.dropped / d.prompted) * 100 : 0,
      display: share(d.dropped, d.prompted),
      note: `${text.count(d.dropped)} of ${text.count(d.prompted)} visits`
    })), { max: 100, empty: 'No sign-in prompts for these filters.' });

    const recovery = data.recovery || {};
    recoveryRate.textContent = share(recovery.recovered, recovery.abandoned);
    recoveryDays.textContent = recovery.median_days == null ? '–' : `${recovery.median_days} ${recovery.median_days === 1 ? 'day' : 'days'}`;
  }

  // ==========================================
  // 10. Pricing tab
  // ==========================================
  function showPricing(data) {
    showNotes(pricingNotes, text.pricingNotes(data));
    const months = data.months || [];
    const marks = months.map((m, i) => (m.increases + m.decreases > 0 ? i : -1)).filter((i) => i >= 0);
    charts.lineChart(pricingMargin, {
      labels: months.map((m) => text.monthName(m.month, months.length > 12)),
      tipLabels: months.map((m) => text.monthName(m.month)),
      noDots: months.length > 12,
      labelWidth: months.length > 12 ? 5.5 : 4.5,
      series: [{ name: 'Gross margin', style: 'main', values: months.map((m) => m.margin_pct) }],
      format: (value, axis) => (value == null ? '–' : axis ? `${Math.round(value)}%` : text.pct(value)),
      fit: 2,
      marks,
      markNotes: months.map((m) => (m.increases + m.decreases > 0
        ? `${text.count(m.increases + m.decreases)} sizes repriced, ${m.avg_change_pct > 0 ? '+' : ''}${m.avg_change_pct}% on average`
        : '')),
      ariaLabel: `Gross margin by month, ${text.rangeLabel(data.period?.from, data.period?.to)}, with ${marks.length} months of list-price changes marked. Use the left and right arrow keys to read each month.`
    });

    fillRows(repriceRows, (data.repricings || []).map((r) => {
      const before = r.days_before > 0 ? r.units_before / r.days_before : null;
      const after = r.days_after > 0 ? r.units_after / r.days_after : null;
      const diff = text.change(after, before);
      const promo = r.promo_days_before + r.promo_days_after;
      return [
        text.dayName(r.date), text.count(r.variants), `${r.avg_change_pct > 0 ? '+' : ''}${text.pct(r.avg_change_pct)}`,
        before == null ? '–' : before.toFixed(1), after == null ? '–' : after.toFixed(1),
        diff === null ? '–' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(Math.round(diff))}%`,
        promo > 0 ? `${r.promo_days_before} before, ${r.promo_days_after} after` : 'None'
      ];
    }), 'No list-price changes in these months.', 7);

    fillRows(promoDayRows, (data.promo_days || []).map((d) => [
      d.promotion ? 'Promotion days' : 'Other days', text.count(d.days), d.units_per_day == null ? '–' : d.units_per_day.toFixed(1), text.pct(d.margin_pct)
    ]), 'No orders in these months.', 4);

    const totalRevenue = (data.tiers || []).reduce((sum, t) => sum + t.revenue, 0);
    fillRows(tierRows, (data.tiers || []).map((t) => [
      t.tier, `${text.moneyShort(t.revenue)} (${share(t.revenue, totalRevenue)})`, text.count(t.units), share(t.gross_margin, t.revenue)
    ]), 'No completed orders in these months.', 4);

    const metalMonths = [...new Set((data.metals || []).map((m) => m.month))].sort();
    const series = [['gold', 'Gold', 'main'], ['silver', 'Silver', 'compare'], ['platinum', 'Platinum', 'third']].map(([metal, name, style]) => ({
      name, style, values: metalMonths.map((month) => (data.metals.find((m) => m.metal === metal && m.month === month) || {}).index ?? null)
    }));
    charts.lineChart(pricingMetals, {
      labels: metalMonths.map((m) => text.monthName(m, metalMonths.length > 12)),
      tipLabels: metalMonths.map((m) => text.monthName(m)),
      series,
      format: (value) => (value == null ? '–' : value.toFixed(0)),
      fit: 10,
      height: 12,
      noDots: true,
      labelWidth: 4,
      ariaLabel: 'Gold, silver and platinum prices per gram by month, indexed to the first month shown. Use the left and right arrow keys to read each month.'
    });
  }

  // ==========================================
  // 11. Tabs
  // ==========================================
  function openTab(tab, focus = false) {
    if (!RPC[tab]) tab = 'summary';
    activeTab = tab;
    tabs.forEach((button) => {
      const selected = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && focus) button.focus();
      document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
    });
    tabLead.textContent = TAB_LEADS[tab];
    if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
    load(tab);
  }

  tabs.forEach((button, index) => {
    button.addEventListener('click', () => openTab(button.dataset.tab));
    // Arrow keys move between tabs, as screen reader users expect
    button.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = tabs[(index + step + tabs.length) % tabs.length];
      openTab(next.dataset.tab, true);
    });
  });

  filterForm.addEventListener('change', () => load(activeTab));

  // ==========================================
  // 12. Downloads
  // ==========================================
  function currentResult() {
    return results[filterKey(activeTab, filters())];
  }

  // Each download carries the same tables: plain numbers, no formatting
  function downloadTables() {
    const data = currentResult();
    if (!data) return null;
    const f = filters();
    const period = data.period || {};
    const tables = [{
      name: 'About',
      columns: ['Item', 'Value'],
      rows: [
        ['Store', 'Maison Vill-Wick, a fictional store'],
        ['Data', ORIGIN_NAMES[f.origin]],
        ['Tab', capital(activeTab)],
        ['Months', period.has_data ? `${period.from} to ${period.to}` : 'No data'],
        ['Compared with', data.before ? `${period.prev_from} to ${period.prev_to}` : 'Nothing'],
        ['Device', f.device ? capital(f.device) : 'All devices'],
        ['Channel', f.source ? SOURCE_NAMES[f.source] : 'All channels'],
        ['Downloaded', new Date().toISOString()]
      ]
    }];
    if (!period.has_data) return tables;
    if (activeTab === 'products') return tables.concat(productTables(data));
    if (activeTab === 'funnel') return tables.concat(funnelTables(data));
    if (activeTab === 'pricing') return tables.concat(pricingTables(data));

    const trendRows = (data.trend || []).map((m, i) => {
      const old = (data.trend_before || [])[i];
      return [m.month.slice(0, 7), m.revenue, m.orders, m.promotions || '', old ? old.month.slice(0, 7) : '', old ? old.revenue : ''];
    });
    tables.push({ name: 'Revenue by month', columns: ['Month', 'Revenue (PHP)', 'Completed orders', 'Promotions', 'Compared month', 'Revenue then (PHP)'], rows: trendRows });

    const now = data.now || {};
    const before = data.before || {};
    if (activeTab === 'summary') {
      const figure = (label, key) => [label, now[key] ?? '', data.before ? before[key] ?? '' : ''];
      tables.splice(1, 0, {
        name: 'Key figures',
        columns: ['Figure', 'This period', 'Compared period'],
        rows: [
          figure('Revenue (PHP)', 'revenue'), figure('Completed orders', 'orders'), figure('Average order value (PHP)', 'aov'),
          figure('Conversion (%)', 'conversion'), figure('Cart abandonment (%)', 'abandonment'), figure('Return rate (%)', 'return_rate'),
          figure('Revenue still in the return window (PHP)', 'pending_revenue')
        ]
      });
      tables.push({
        name: 'Funnel',
        columns: ['Step', 'Sessions', 'Share of product views (%)'],
        rows: text.FUNNEL_STEPS.map((s) => [s.label, now[s.key] ?? 0, now.viewed ? Math.round((now[s.key] / now.viewed) * 1000) / 10 : ''])
      });
      tables.push({
        name: 'Top products',
        columns: ['Product', 'Category', 'Set', 'Units sold', 'Revenue (PHP)'],
        rows: (data.top_products || []).map((p) => [p.product_name, p.category, p.set_name || '', p.units, p.revenue])
      });
      tables.push({ name: 'Orders by device', columns: ['Device', 'Completed orders'], rows: (data.devices || []).map((d) => [capital(d.device), d.orders]) });
      tables.push({ name: 'Promotions', columns: ['Promotion', 'Type', 'Start', 'End'], rows: (data.promotions || []).map((p) => [p.name, p.type, p.start_date, p.end_date]) });
      tables.push({ name: 'What the data says', columns: ['Note'], rows: text.summaryNotes(data, f.compare).map((n) => [n]) });
    } else {
      tables.push({
        name: 'Categories',
        columns: ['Category', 'Revenue (PHP)', 'Gross margin (PHP)', 'Margin (%)', 'Units sold', 'Revenue then (PHP)'],
        rows: (data.categories || []).map((c) => [c.category, c.revenue, c.gross_margin,
          c.revenue > 0 ? Math.round((c.gross_margin / c.revenue) * 1000) / 10 : '', c.units, c.revenue_before ?? ''])
      });
      tables.push({
        name: 'Sets',
        columns: ['Set', 'Revenue as full sets (PHP)', 'Revenue as single pieces (PHP)', 'Units in full sets', 'Units as single pieces', 'Orders as full sets', 'Orders with set pieces'],
        rows: (data.sets || []).map((s) => [s.set_name, s.set_revenue, s.single_revenue, s.set_units, s.single_units, s.set_orders, s.orders])
      });
      tables.push({
        name: 'Revenue components',
        columns: ['Component', 'This period (PHP)', 'Compared period (PHP)'],
        rows: [['Gross sales', 'gross_sales'], ['Promotion discounts', 'promotion_discount'], ['Set discounts', 'set_discount'],
          ['Refunds', 'refunds'], ['Net product revenue', 'revenue'], ['Product cost', 'cogs'], ['Gross margin', 'gross_margin'],
          ['Shipping charged', 'shipping'], ['Tax collected', 'tax']]
          .map(([label, key]) => [label, now[key] ?? '', data.before ? before[key] ?? '' : ''])
      });
      tables.push({ name: 'What the data says', columns: ['Note'], rows: text.salesNotes(data, f.compare).map((n) => [n]) });
    }
    return tables;
  }


  const pctOf = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : '');

  function productTables(data) {
    return [
      {
        name: 'Products',
        columns: ['Product', 'Category', 'Collection', 'Metal', 'Price tier', 'Set', 'Visits that viewed', 'Visits that added to cart', 'View to cart (%)',
          'Units sold', 'Revenue (PHP)', 'Gross margin (PHP)', 'Margin (%)', 'Items delivered', 'Items refunded', 'Revenue then (PHP)'],
        rows: (data.products || []).map((p) => [p.product_name, p.category, p.collection, p.metal, p.price_tier, p.set_name || '',
          p.viewed, p.added, pctOf(p.added, p.viewed), p.units, p.revenue, p.gross_margin, pctOf(p.gross_margin, p.revenue),
          p.delivered_units, p.refunded_units, p.revenue_before ?? ''])
      },
      {
        name: 'Wishlisted then bought',
        columns: ['Category', 'Wishlist saves', 'Bought within 30 days', 'Share (%)'],
        rows: (data.wishlist || []).map((w) => [w.category, w.saved, w.bought, pctOf(w.bought, w.saved)])
      },
      {
        name: 'Pieces bought with a ring',
        columns: ['Piece', 'Orders with a set ring', 'Orders that also held it', 'Share (%)'],
        rows: [['Pendant of the same set', 'pendant'], ['Earrings of the same set', 'earrings'], ['Another ring', 'another_ring']]
          .map(([label, key]) => [label, data.with_ring?.orders ?? 0, data.with_ring?.[key] ?? 0, pctOf(data.with_ring?.[key], data.with_ring?.orders)])
      },
      { name: 'What the data says', columns: ['Note'], rows: text.productNotes(data).map((n) => [n]) }
    ];
  }

  function funnelTables(data) {
    const now = data.now || {};
    const visits = data.visits || {};
    const checkout = data.checkout || {};
    return [
      {
        name: 'Funnel',
        columns: ['Step', 'Visits', 'Share of product views (%)'],
        rows: text.FUNNEL_STEPS.map((s) => [s.label, now[s.key] ?? 0, pctOf(now[s.key], now.viewed)])
      },
      {
        name: 'By device',
        columns: ['Device', 'Viewed a product', 'Added to cart', 'Began checkout', 'Purchased', 'Conversion (%)'],
        rows: (visits.devices || []).map((d) => [capital(d.device), d.viewed, d.added_to_cart, d.began_checkout, d.purchased, pctOf(d.purchased, d.viewed)])
      },
      {
        name: 'Checkout steps',
        columns: ['Step', 'Checkouts reaching it', 'Share of started (%)'],
        rows: STEP_LABELS.map(([key, label]) => [label, checkout[key] ?? 0, pctOf(checkout[key], checkout.started)])
      },
      {
        name: 'Cart abandonment',
        columns: ['Cart value', 'Decided carts', 'Abandoned', 'Abandonment (%)'],
        rows: [['All carts', now.decided ?? 0, now.abandoned ?? 0, now.abandonment ?? '']]
          .concat((data.bands || []).map((b) => [text.BAND_NAMES[b.band] || b.band, b.decided, b.abandoned, pctOf(b.abandoned, b.decided)]))
      },
      {
        name: 'Checkout abandonment',
        columns: ['Checkouts decided', 'Ended without purchase', 'Checkout abandonment (%)'],
        rows: [[checkout.decided ?? 0, checkout.abandoned ?? 0, pctOf(checkout.abandoned, checkout.decided)]]
      },
      {
        name: 'By traffic source',
        columns: ['Source', 'Viewed a product', 'Purchased', 'Conversion (%)'],
        rows: (visits.sources || []).map((src) => [SOURCE_NAMES[src.source] || src.source, src.viewed, src.purchased, pctOf(src.purchased, src.viewed)])
      },
      {
        name: 'Sign-in prompt',
        columns: ['Device', 'Visits asked to sign in', 'Left without signing in', 'Drop-off (%)'],
        rows: [['All devices', visits.signin?.prompted ?? 0, visits.signin?.dropped ?? 0, pctOf(visits.signin?.dropped, visits.signin?.prompted)]]
          .concat((visits.signin?.by_device || []).map((d) => [capital(d.device), d.prompted, d.dropped, pctOf(d.dropped, d.prompted)]))
      },
      {
        name: 'Cart recovery',
        columns: ['Abandoned carts', 'Recovered within 7 days', 'Recovery (%)', 'Median days to the order'],
        rows: [[data.recovery?.abandoned ?? 0, data.recovery?.recovered ?? 0, pctOf(data.recovery?.recovered, data.recovery?.abandoned), data.recovery?.median_days ?? '']]
      },
      { name: 'What the data says', columns: ['Note'], rows: text.funnelTabNotes(data).map((n) => [n]) }
    ];
  }

  function pricingTables(data) {
    return [
      {
        name: 'Margin by month',
        columns: ['Month', 'Revenue (PHP)', 'Gross margin (PHP)', 'Margin (%)', 'Sizes repriced up', 'Sizes repriced down', 'Average change (%)'],
        rows: (data.months || []).map((m) => [m.month.slice(0, 7), m.revenue, m.gross_margin, m.margin_pct ?? '', m.increases, m.decreases, m.avg_change_pct ?? ''])
      },
      {
        name: 'Price changes',
        columns: ['Date', 'Sizes repriced', 'Increases', 'Average change (%)', 'Units in 30 days before', 'Days before', 'Units in 30 days after', 'Days after', 'Promotion days before', 'Promotion days after'],
        rows: (data.repricings || []).map((r) => [r.date, r.variants, r.increases, r.avg_change_pct, r.units_before, r.days_before, r.units_after, r.days_after, r.promo_days_before, r.promo_days_after])
      },
      {
        name: 'Promotion days',
        columns: ['Days', 'Count', 'Units ordered', 'Units a day', 'Margin (%)'],
        rows: (data.promo_days || []).map((d) => [d.promotion ? 'Promotion days' : 'Other days', d.days, d.units, d.units_per_day ?? '', d.margin_pct ?? ''])
      },
      {
        name: 'Price tiers',
        columns: ['Tier', 'Revenue (PHP)', 'Units sold', 'Gross margin (PHP)', 'Margin (%)'],
        rows: (data.tiers || []).map((t) => [t.tier, t.revenue, t.units, t.gross_margin, pctOf(t.gross_margin, t.revenue)])
      },
      {
        name: 'Metal prices',
        columns: ['Month', 'Metal', 'PHP per gram', 'Index (first month = 100)'],
        rows: (data.metals || []).map((m) => [m.month.slice(0, 7), capital(m.metal), m.php_per_gram, m.index])
      },
      { name: 'What the data says', columns: ['Note'], rows: text.pricingNotes(data).map((n) => [n]) }
    ];
  }

  const fileName = (extension) => {
    const f = filters();
    const period = currentResult()?.period || {};
    const range = period.has_data ? `${period.from.slice(0, 7)}-to-${period.to.slice(0, 7)}` : 'no-data';
    const origin = { synthetic: 'simulated', live: 'real', both: 'simulated-and-real' }[f.origin];
    return `villwick-${activeTab}-${range}-${origin}.${extension}`;
  };

  function saveFile(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  // Text that starts like a formula is kept as text when a spreadsheet opens the file
  const csvCell = (value) => {
    if (typeof value === 'number') return String(value);
    let cell = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(cell)) cell = `'${cell}`;
    return /[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  };

  function toCsv(tables) {
    return tables.map((table) => [
      csvCell(table.name),
      table.columns.map(csvCell).join(','),
      ...table.rows.map((row) => row.map(csvCell).join(','))
    ].join('\r\n')).join('\r\n\r\n');
  }

  function notReady() {
    loadMessage.textContent = 'The numbers are still loading. Try the download again in a moment.';
    loadMessage.hidden = false;
  }

  downloadCsv?.addEventListener('click', () => {
    const tables = downloadTables();
    if (!tables) { notReady(); return; }
    // The byte order mark lets Excel read the peso sign and accents correctly
    saveFile(new Blob(['﻿', toCsv(tables)], { type: 'text/csv;charset=utf-8' }), fileName('csv'));
  });

  let sheetLoader = null;
  function loadSheetJs() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!sheetLoader) {
      sheetLoader = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SHEETJS.src;
        script.integrity = SHEETJS.integrity;
        script.crossOrigin = 'anonymous';
        script.referrerPolicy = 'no-referrer';
        script.onload = () => resolve(window.XLSX);
        script.onerror = () => { sheetLoader = null; reject(new Error('SheetJS did not load')); };
        document.head.appendChild(script);
      });
    }
    return sheetLoader;
  }

  downloadExcel?.addEventListener('click', async () => {
    const tables = downloadTables();
    if (!tables) { notReady(); return; }
    downloadExcel.disabled = true;
    try {
      const XLSX = await loadSheetJs();
      const book = XLSX.utils.book_new();
      // One sheet per table; sheet names are capped at 31 characters
      tables.forEach((table) => {
        const sheet = XLSX.utils.aoa_to_sheet([table.columns, ...table.rows]);
        sheet['!cols'] = table.columns.map((c, i) => ({ wch: Math.max(c.length, ...table.rows.map((r) => String(r[i] ?? '').length)) + 2 }));
        XLSX.utils.book_append_sheet(book, sheet, table.name.slice(0, 31));
      });
      XLSX.writeFile(book, fileName('xlsx'));
    } catch (e) {
      loadMessage.textContent = 'The Excel download could not start. Check the connection, or use CSV instead.';
      loadMessage.hidden = false;
    } finally {
      downloadExcel.disabled = false;
    }
  });

  // PDF uses the browser's print dialog ("Save as PDF") and the print styles in analytics.css
  downloadPdf?.addEventListener('click', () => {
    if (!currentResult()) { notReady(); return; }
    window.print();
  });

  // ==========================================
  // 13. Start
  // ==========================================
  admin.ready.then((staff) => {
    if (!staff || !admin.client) return;
    openTab(location.hash.replace('#', '') || 'summary');
  });
});
