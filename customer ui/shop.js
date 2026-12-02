// ==========================================
// Shop page (used by shop.html and mobile-shop.html)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Page elements
  // ==========================================
  const shopTitle = document.getElementById('shopTitle');
  const shopCount = document.getElementById('shopCount');
  const crumbCurrent = document.getElementById('crumbCurrent');
  const chipRow = document.getElementById('chipRow');
  const shopSearch = document.getElementById('shopSearch');
  const sortSelect = document.getElementById('sortSelect');
  const filterForm = document.getElementById('filterForm');
  const filterGroups = document.getElementById('filterGroups');
  const resultsTitle = document.getElementById('resultsTitle');
  const activeFilters = document.getElementById('activeFilters');
  const productGrid = document.getElementById('productGrid');
  const mainNav = document.getElementById('mainNav');
  // Mobile only: filters sit in a pop-up panel
  const filterButton = document.getElementById('filterButton');
  const filterDialog = document.getElementById('filterDialog');
  const filterClose = document.getElementById('filterClose');
  const filterDone = document.getElementById('filterDone');

  if (!productGrid) return;

  const { loadCatalog, productCard, errorMessage, escapeHtml } = window.villwick;

  // ==========================================
  // 2. Filter settings
  // ==========================================
  const PRICE_RANGES = [
    { key: 'under-50k', label: 'Under ₱50,000', test: (p) => p < 50000 },
    { key: '50k-150k', label: '₱50,000 to ₱150,000', test: (p) => p >= 50000 && p <= 150000 },
    { key: 'over-150k', label: 'Over ₱150,000', test: (p) => p > 150000 }
  ];

  // Groups shown in the side panel, in the mockup's order
  const GROUPS = [
    { key: 'metal', label: 'Metal', field: 'metal',
      order: ['18k white gold', '18k yellow gold', '18k rose gold', 'Platinum 950', 'Sterling silver 925'] },
    { key: 'stone', label: 'Stone', field: 'stone',
      order: ['Diamond', 'Sapphire', 'Emerald', 'Freshwater pearl', 'None'] },
    { key: 'collection', label: 'Collection', field: 'collection', order: [] },
    { key: 'price', label: 'Price', field: null, order: [] }
  ];

  const SORTS = {
    featured: (a, b) => a.id - b.id,
    'price-asc': (a, b) => (a.price ?? 0) - (b.price ?? 0),
    'price-desc': (a, b) => (b.price ?? 0) - (a.price ?? 0),
    name: (a, b) => a.name.localeCompare(b.name)
  };

  // ==========================================
  // 3. Reading and saving the filters in the address bar
  // ==========================================
  // Keeping filters in the link means a filtered page can be shared or bookmarked
  const params = new URLSearchParams(location.search);
  const listParam = (name) => (params.get(name) || '').split(',').map((v) => v.trim()).filter(Boolean);

  const state = {
    category: listParam('category'),
    view: params.get('view') || '',
    set: params.get('set') || '',
    metal: listParam('metal'),
    stone: listParam('stone'),
    collection: listParam('collection'),
    price: listParam('price'),
    q: params.get('q') || '',
    sort: SORTS[params.get('sort')] ? params.get('sort') : 'featured'
  };

  function saveToAddressBar() {
    const next = new URLSearchParams();
    if (state.category.length) next.set('category', state.category.join(','));
    if (state.view) next.set('view', state.view);
    if (state.set) next.set('set', state.set);
    for (const key of ['metal', 'stone', 'collection', 'price']) {
      if (state[key].length) next.set(key, state[key].join(','));
    }
    if (state.q) next.set('q', state.q);
    if (state.sort !== 'featured') next.set('sort', state.sort);
    const query = next.toString();
    history.replaceState(null, '', query ? `?${query}` : location.pathname);
  }

  // ==========================================
  // 4. Filtering
  // ==========================================
  function inScope(p) {
    if (state.set) return p.set === state.set;
    if (state.view === 'sets') return Boolean(p.set);
    return !state.category.length || state.category.includes(p.category);
  }

  function matchesPanel(p) {
    if (state.metal.length && !state.metal.includes(p.metal)) return false;
    if (state.stone.length && !state.stone.includes(p.stone)) return false;
    if (state.collection.length && !state.collection.includes(p.collection)) return false;
    if (state.price.length) {
      const ranges = PRICE_RANGES.filter((r) => state.price.includes(r.key));
      if (p.price == null || !ranges.some((r) => r.test(p.price))) return false;
    }
    return true;
  }

  function matchesSearch(p) {
    const q = state.q.trim().toLowerCase();
    if (!q) return true;
    const text = [p.name, p.category, p.collection, p.metal, p.stone, p.set].join(' ').toLowerCase();
    return q.split(/\s+/).every((word) => text.includes(word));
  }

  function filteredProducts(products) {
    return products
      .filter((p) => inScope(p) && matchesPanel(p) && matchesSearch(p))
      .sort(SORTS[state.sort]);
  }

  // ==========================================
  // 5. Building the side panel
  // ==========================================
  function optionsFor(group, products) {
    if (group.key === 'price') return PRICE_RANGES.map((r) => ({ value: r.key, label: r.label }));
    const found = [...new Set(products.map((p) => p[group.field]).filter(Boolean))];
    found.sort((a, b) => {
      const ia = group.order.indexOf(a);
      const ib = group.order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
    return found.map((v) => ({ value: v, label: v === 'None' ? 'No stone' : v }));
  }

  function countFor(group, value, products) {
    const scoped = products.filter(inScope);
    if (group.key === 'price') {
      const range = PRICE_RANGES.find((r) => r.key === value);
      return scoped.filter((p) => p.price != null && range.test(p.price)).length;
    }
    return scoped.filter((p) => p[group.field] === value).length;
  }

  function buildPanel(products) {
    const panel = filterGroups || filterForm;
    if (!panel) return;
    panel.innerHTML = GROUPS.map((group) => {
      const options = optionsFor(group, products).map((opt) => `
        <label class="filter-option">
          <input type="checkbox" name="${group.key}" value="${escapeHtml(opt.value)}"${state[group.key].includes(opt.value) ? ' checked' : ''}>
          <span>${escapeHtml(opt.label)}</span>
          <span class="filter-count">${countFor(group, opt.value, products)}</span>
        </label>`).join('');
      return `<fieldset class="filter-group"><legend>${group.label}</legend>${options}</fieldset>`;
    }).join('');
  }

  // ==========================================
  // 6. Showing the results
  // ==========================================
  function pageTitle() {
    if (state.set) return `${state.set} set`;
    if (state.view === 'sets') return 'Sets';
    if (state.category.length === 1) return state.category[0];
    if (state.category.length > 1) {
      const names = state.category.map((c, i) => (i ? c.toLowerCase() : c));
      return names.join(' and ');
    }
    if (state.collection.length === 1) return `${state.collection[0]} Collection`;
    return 'Shop all';
  }

  function markChips() {
    if (chipRow) {
      const active = state.set || state.view === 'sets' ? 'sets'
        : state.category.length === 1 ? state.category[0]
        : state.category.length === 0 ? 'all' : '';
      chipRow.querySelectorAll('.chip').forEach((chip) => {
        chip.setAttribute('aria-pressed', String(chip.dataset.chip === active));
      });
    }
    if (mainNav) {
      // Matches each link's data-category, including the seasonal link's query
      const current = state.view === 'sets' || state.set ? 'sets'
        : state.category.length > 1 ? `category=${state.category.join(',')}`
        : state.category.length === 1 ? state.category[0]
        : state.collection.length === 1 ? `collection=${state.collection[0]}`
        : '';
      mainNav.querySelectorAll('a').forEach((link) => {
        if (link.dataset.category === current) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      });
    }
  }

  function showActiveFilters() {
    const chosen = [];
    for (const group of GROUPS) {
      for (const value of state[group.key]) {
        const label = group.key === 'price'
          ? (PRICE_RANGES.find((r) => r.key === value) || {}).label || value
          : value;
        chosen.push({ key: group.key, value, label });
      }
    }
    if (state.q) chosen.push({ key: 'q', value: state.q, label: `“${state.q}”` });

    if (filterButton) {
      filterButton.textContent = chosen.length ? `Filters (${chosen.length})` : 'Filters';
    }
    if (!activeFilters) return;

    activeFilters.innerHTML = chosen.length
      ? chosen.map((c) => `
          <button type="button" class="remove-chip" data-key="${c.key}" data-value="${escapeHtml(c.value)}">
            ${escapeHtml(c.label)} <span aria-hidden="true">&times;</span><span class="sr-only">, remove filter</span>
          </button>`).join('') +
        '<button type="button" class="clear-all" id="clearAll">Clear all</button>'
      : '';
  }

  function render(products) {
    const shown = filteredProducts(products);
    const title = pageTitle();

    if (shopTitle) shopTitle.textContent = title;
    if (crumbCurrent) crumbCurrent.textContent = title;
    document.title = `${title} | Maison Vill-Wick`;
    if (shopCount) shopCount.textContent = `${shown.length} ${shown.length === 1 ? 'piece' : 'pieces'}`;
    if (filterDone) filterDone.textContent = `Show ${shown.length} ${shown.length === 1 ? 'piece' : 'pieces'}`;

    productGrid.removeAttribute('aria-busy');
    productGrid.innerHTML = shown.length
      ? shown.map((p) => productCard(p)).join('')
      : `<div class="empty-state">
           <h2>No pieces match</h2>
           <p>Try removing a filter or searching for something else.</p>
           <button type="button" class="btn btn-outline" id="emptyClear">Clear filters</button>
         </div>`;

    markChips();
    showActiveFilters();
    saveToAddressBar();
  }

  function clearPanelAndSearch() {
    for (const group of GROUPS) state[group.key] = [];
    state.q = '';
    if (shopSearch) shopSearch.value = '';
  }

  // ==========================================
  // 7. Events
  // ==========================================
  function wireEvents(products) {
    if (chipRow) {
      chipRow.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip');
        if (!chip) return;
        const choice = chip.dataset.chip;
        state.set = '';
        state.view = choice === 'sets' ? 'sets' : '';
        state.category = choice === 'all' || choice === 'sets' ? [] : [choice];
        buildPanel(products);
        render(products);
      });
    }

    if (filterForm) {
      filterForm.addEventListener('change', (e) => {
        const box = e.target;
        if (!box.name || !state[box.name]) return;
        state[box.name] = box.checked
          ? [...state[box.name], box.value]
          : state[box.name].filter((v) => v !== box.value);
        render(products);
      });
    }

    if (shopSearch) {
      shopSearch.value = state.q;
      // Waits for a short pause in typing before filtering
      let timer = null;
      shopSearch.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          state.q = shopSearch.value;
          render(products);
        }, 200);
      });
    }

    if (sortSelect) {
      sortSelect.value = state.sort;
      sortSelect.addEventListener('change', () => {
        state.sort = sortSelect.value;
        render(products);
      });
    }

    // Removing one chosen filter, or all of them
    document.addEventListener('click', (e) => {
      const chip = e.target.closest('.remove-chip');
      if (chip) {
        const { key, value } = chip.dataset;
        if (key === 'q') {
          state.q = '';
          if (shopSearch) shopSearch.value = '';
        } else {
          state[key] = state[key].filter((v) => v !== value);
        }
        buildPanel(products);
        render(products);
        return;
      }
      if (e.target.id === 'clearAll' || e.target.id === 'emptyClear') {
        clearPanelAndSearch();
        buildPanel(products);
        render(products);
      }
    });

    if (filterButton && filterDialog) {
      filterButton.addEventListener('click', () => filterDialog.showModal());
      if (filterClose) filterClose.addEventListener('click', () => filterDialog.close());
    }

    // Filters apply as soon as they change; the submit button closes the panel
    // on phones and takes keyboard users to the results
    if (filterForm) {
      filterForm.addEventListener('submit', (e) => {
        e.preventDefault();
        if (filterDialog && filterDialog.open) filterDialog.close();
        if (resultsTitle) resultsTitle.focus();
      });
    }
  }

  // ==========================================
  // 8. Start
  // ==========================================
  markChips();
  if (shopSearch && location.hash === '#shopSearch') shopSearch.focus();

  loadCatalog()
    .then((products) => {
      buildPanel(products);
      render(products);
      wireEvents(products);
    })
    .catch((err) => {
      productGrid.removeAttribute('aria-busy');
      productGrid.innerHTML = errorMessage(err);
      if (shopCount) shopCount.textContent = '';
    });
});
