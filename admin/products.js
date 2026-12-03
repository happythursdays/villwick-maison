// Products list (Super Admin and Admin): tabs, search, category filter, archive and restore
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const tabButtons = document.querySelectorAll('.tab-button');
  const countActive = document.getElementById('countActive');
  const countArchived = document.getElementById('countArchived');
  const countAll = document.getElementById('countAll');
  const productSearch = document.getElementById('productSearch');
  const categoryFilter = document.getElementById('categoryFilter');
  const listMessage = document.getElementById('listMessage');
  const productPanel = document.getElementById('productPanel');
  const productRows = document.getElementById('productRows');
  const showingText = document.getElementById('showingText');
  const pager = document.getElementById('pager');
  const emptyState = document.getElementById('emptyState');
  const emptyTitle = document.getElementById('emptyTitle');
  const emptyText = document.getElementById('emptyText');
  const clearFilters = document.getElementById('clearFilters');
  const archiveDialog = document.getElementById('archiveDialog');
  const archiveTitle = document.getElementById('archiveTitle');
  const archiveText = document.getElementById('archiveText');

  if (!productRows || !archiveDialog) return;

  const { client, ready, escapeHtml, friendlyError, formatPeso, photoFor } = window.villwickAdmin;
  const PAGE_SIZE = 20;
  const params = new URLSearchParams(location.search);
  let products = [];
  let state = {
    tab: ['active', 'archived', 'all'].includes(params.get('tab')) ? params.get('tab') : 'active',
    query: '',
    category: '',
    page: 1
  };
  let pending = null;
  let opener = null;

  // ==========================================
  // 2. Helpers
  // ==========================================
  function showMessage(text, kind) {
    listMessage.textContent = text;
    listMessage.hidden = !text;
    listMessage.classList.toggle('is-error', kind === 'error');
    listMessage.classList.toggle('is-ok', kind === 'ok');
  }

  const STATUS = {
    true: '<span class="chip is-active"><svg class="icon icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/></svg>Active</span>',
    false: '<span class="chip is-archived"><svg class="icon icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4"/></svg>Archived</span>'
  };

  // ==========================================
  // 3. Filter and draw
  // ==========================================
  function filtered() {
    const query = state.query.trim().toLowerCase();
    return products.filter((p) => {
      if (state.tab === 'active' && !p.is_active) return false;
      if (state.tab === 'archived' && p.is_active) return false;
      if (state.category && String(p.category_id) !== state.category) return false;
      if (query && !`${p.name} ${p.sku_base} ${p.set_name || ''}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }

  function rowHtml(p) {
    const name = escapeHtml(p.name);
    const photo = photoFor(p);
    const thumb = photo
      ? `<img class="product-thumb" src="${escapeHtml(photo)}" alt="" width="44" height="44" loading="lazy">`
      : '<span class="product-thumb" aria-hidden="true"></span>';
    const action = p.is_active
      ? `<button class="link-button is-danger" type="button" data-action="archive" data-id="${p.product_id}" data-name="${name}">Archive<span class="sr-only"> ${name}</span></button>`
      : `<button class="link-button" type="button" data-action="restore" data-id="${p.product_id}" data-name="${name}">Restore<span class="sr-only"> ${name}</span></button>`;
    const sizes = p.active_sizes === p.sizes ? `${p.sizes} ${p.sizes === 1 ? 'size' : 'sizes'}` : `${p.active_sizes} of ${p.sizes} sizes on`;
    return `<tr class="${p.is_active ? '' : 'is-archived'}">
      <td>${thumb}</td>
      <td><a class="product-name" href="product-edit.html?id=${p.product_id}">${name}</a>
          <span class="product-sku">${escapeHtml(p.sku_base)} · ${sizes}</span></td>
      <td>${escapeHtml(p.category)}</td>
      <td class="${p.set_name ? '' : 'cell-muted'}">${escapeHtml(p.set_name ? p.set_name.replace(/ Set$/, '') : 'None')}</td>
      <td class="cell-nowrap">${formatPeso(p.price)}</td>
      <td>${STATUS[p.is_active]}</td>
      <td class="cell-action"><a class="link-button" href="product-edit.html?id=${p.product_id}">Edit<span class="sr-only"> ${name}</span></a> ${action}</td>
    </tr>`;
  }

  function drawPager(total) {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    pager.hidden = pages === 1;
    pager.innerHTML = Array.from({ length: pages }, (_, i) => {
      const n = i + 1;
      return `<button class="pager-button" type="button" data-page="${n}"${n === state.page ? ' aria-current="page"' : ''}><span class="sr-only">Page </span>${n}</button>`;
    }).join('');
  }

  function draw() {
    tabButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === state.tab)));
    const active = products.filter((p) => p.is_active).length;
    countActive.textContent = `(${active})`;
    countArchived.textContent = `(${products.length - active})`;
    countAll.textContent = `(${products.length})`;

    const rows = filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    state.page = Math.min(state.page, pages);
    const start = (state.page - 1) * PAGE_SIZE;
    const shown = rows.slice(start, start + PAGE_SIZE);

    const none = rows.length === 0;
    productPanel.hidden = none;
    emptyState.hidden = !none;
    if (none) {
      const filtering = state.query || state.category;
      emptyTitle.textContent = filtering ? 'No products match' : (state.tab === 'archived' ? 'No archived products' : 'No products yet');
      emptyText.textContent = filtering
        ? 'Try another search or category.'
        : (state.tab === 'archived' ? 'Archived products show here. Nothing is ever deleted.' : 'Add the first product to start the catalog.');
      clearFilters.hidden = !filtering;
      return;
    }
    productRows.innerHTML = shown.map(rowHtml).join('');
    showingText.textContent = `Showing ${start + 1} to ${start + shown.length} of ${rows.length} ${rows.length === 1 ? 'product' : 'products'}`;
    drawPager(rows.length);
  }

  async function load() {
    productRows.setAttribute('aria-busy', 'true');
    const { data, error } = await client.rpc('staff_list_products');
    productRows.removeAttribute('aria-busy');
    if (error) {
      const missing = error.code === 'PGRST202' || error.code === '42883';
      productRows.innerHTML = `<tr><td colspan="7">${missing
        ? 'The product tools need migration 0019 in Supabase first.'
        : 'Products could not load. Refresh the page to try again.'}</td></tr>`;
      return;
    }
    products = data || [];
    draw();
  }

  // ==========================================
  // 4. Controls
  // ==========================================
  tabButtons.forEach((button) => button.addEventListener('click', () => {
    state = { ...state, tab: button.dataset.tab, page: 1 };
    draw();
  }));

  productSearch.addEventListener('input', () => {
    state = { ...state, query: productSearch.value, page: 1 };
    draw();
  });

  categoryFilter.addEventListener('change', () => {
    state = { ...state, category: categoryFilter.value, page: 1 };
    draw();
  });

  clearFilters.addEventListener('click', () => {
    productSearch.value = '';
    categoryFilter.value = '';
    state = { ...state, query: '', category: '', page: 1 };
    draw();
    productSearch.focus();
  });

  pager.addEventListener('click', (event) => {
    const button = event.target.closest('[data-page]');
    if (!button) return;
    state = { ...state, page: Number(button.dataset.page) };
    draw();
    productPanel.scrollIntoView({ block: 'start' });
  });

  // ==========================================
  // 5. Archive and restore
  // ==========================================
  async function setActive(id, name, active) {
    const { error } = await client.rpc('staff_set_product_active', { p_product_id: Number(id), p_active: active });
    if (error) {
      showMessage(friendlyError(error, 'The product could not be changed. Try again.'), 'error');
      return;
    }
    showMessage(active ? `${name} is restored and back in the store.` : `${name} is archived and hidden from the store.`, 'ok');
    await load();
  }

  productRows.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { id, name, action } = button.dataset;
    opener = button;
    if (action === 'restore') { setActive(id, name, true); return; }
    pending = { id, name };
    archiveTitle.textContent = `Archive ${name}?`;
    archiveText.textContent = 'Archiving hides it from the store. Orders, reports and history keep it, and it can be restored at any time.';
    archiveDialog.showModal();
  });

  archiveDialog.addEventListener('close', () => {
    const job = pending;
    pending = null;
    if (archiveDialog.returnValue === 'confirm' && job) setActive(job.id, job.name, false);
    else if (opener && opener.isConnected) opener.focus();
  });

  // ==========================================
  // 6. Start
  // ==========================================
  ready.then(async (staff) => {
    if (!staff) return;
    const { data: categories } = await client.from('categories').select('category_id, name').order('category_id');
    (categories || []).forEach((c) => {
      categoryFilter.insertAdjacentHTML('beforeend', `<option value="${c.category_id}">${escapeHtml(c.name)}</option>`);
    });
    const saved = params.get('saved');
    if (saved) showMessage(saved === 'archived' ? 'Product archived.' : 'Product saved.', 'ok');
    load();
  });
});
