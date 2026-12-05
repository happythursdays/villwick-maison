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

  const admin = window.villwickAdmin;
  const text = window.villwickText;
  const charts = window.villwickCharts;
  if (!admin || !text || !charts || !filterForm) return;

  // ==========================================
  // 2. Settings and state
  // ==========================================
  const TAB_LEADS = {
    summary: 'The summary page. A read-only view of the reporting data; source tables cannot be edited from here.',
    sales: 'Sales performance by period, category and set.'
  };
  const ORIGIN_NAMES = { synthetic: 'Simulated data', live: 'Real data', both: 'Simulated and real data' };
  const RPC = { summary: 'analytics_summary', sales: 'analytics_sales' };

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
      loadMessage.textContent = missing
        ? 'The dashboards need migration 0020 in Supabase first.'
        : admin.friendlyError(error, 'The numbers could not be loaded. Check the connection and try again.');
      loadMessage.hidden = false;
      return;
    }
    results[key] = data;
    show(tab, data, f);
  }

  function show(tab, data, f) {
    showShared(data, f);
    if (tab === 'summary') showSummary(data, f);
    else showSales(data, f);
  }

  // ==========================================
  // 4. Shared parts
  // ==========================================
  function showShared(data, f) {
    const period = data.period || {};
    const hasCompare = Boolean(data.before);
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
  // 7. Tabs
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
  // 8. Downloads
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
  // 9. Start
  // ==========================================
  admin.ready.then((staff) => {
    if (!staff || !admin.client) return;
    openTab(location.hash.replace('#', '') || 'summary');
  });
});
