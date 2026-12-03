// Add or edit a product (Super Admin and Admin)
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const editTitle = document.getElementById('editTitle');
  const editLead = document.getElementById('editLead');
  const topbarPage = document.getElementById('topbarPage');
  const saveMessage = document.getElementById('saveMessage');
  const productForm = document.getElementById('productForm');
  const productName = document.getElementById('productName');
  const productCategory = document.getElementById('productCategory');
  const productCategoryHint = document.getElementById('productCategoryHint');
  const productSet = document.getElementById('productSet');
  const productMetal = document.getElementById('productMetal');
  const productStone = document.getElementById('productStone');
  const productPrice = document.getElementById('productPrice');
  const productCollection = document.getElementById('productCollection');
  const reasonField = document.getElementById('reasonField');
  const priceReason = document.getElementById('priceReason');
  const stoneNote = document.getElementById('stoneNote');
  const productDescription = document.getElementById('productDescription');
  const sizeList = document.getElementById('sizeList');
  const sizesError = document.getElementById('sizesError');
  const metalWeight = document.getElementById('metalWeight');
  const stoneCost = document.getElementById('stoneCost');
  const laborCost = document.getElementById('laborCost');
  const costSummary = document.getElementById('costSummary');
  const saveButton = document.getElementById('saveButton');
  const photoFrame = document.getElementById('photoFrame');
  const statusPanel = document.getElementById('statusPanel');
  const statusChip = document.getElementById('statusChip');
  const statusText = document.getElementById('statusText');
  const archiveButton = document.getElementById('archiveButton');
  const archiveDialog = document.getElementById('archiveDialog');

  if (!productForm || !sizeList || !archiveDialog) return;

  const { client, ready, escapeHtml, friendlyError, formatPeso, photoFor } = window.villwickAdmin;
  const params = new URLSearchParams(location.search);
  const productId = /^\d+$/.test(params.get('id') || '') ? Number(params.get('id')) : null;
  let product = null;
  let costTimer = null;
  let unitCost = null;

  // ==========================================
  // 2. Helpers
  // ==========================================
  function showMessage(text, kind) {
    saveMessage.textContent = text;
    saveMessage.hidden = !text;
    saveMessage.classList.toggle('is-error', kind === 'error');
    saveMessage.classList.toggle('is-ok', kind === 'ok');
  }

  function setFieldError(input, text) {
    const error = document.getElementById(`${input.id}Error`);
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (error) { error.textContent = text; error.hidden = !text; }
    return !text;
  }

  // People type "112,500" or "₱112,500"; the database wants 112500
  const toNumber = (value) => {
    const clean = String(value || '').replace(/[₱,\s]/g, '');
    return clean === '' || !/^\d+(\.\d{1,2})?$/.test(clean) ? NaN : Number(clean);
  };

  const missingMigration = (error) => error && (error.code === 'PGRST202' || error.code === '42883');

  // ==========================================
  // 3. Sizes
  // ==========================================
  async function drawSizes(categoryId, existing = []) {
    if (!categoryId) {
      sizeList.innerHTML = '<p class="field-hint">Choose a category to see its sizes.</p>';
      return;
    }
    const { data, error } = await client.rpc('catalog_sizes', { p_category_id: Number(categoryId) });
    if (error) {
      sizeList.innerHTML = '<p class="field-hint">Sizes could not load. Refresh the page to try again.</p>';
      return;
    }
    const known = new Map(existing.map((s) => [s.size_label, s]));
    sizeList.innerHTML = (data || []).map((label, i) => {
      const found = known.get(label);
      // New products start with every size on; existing ones show what they have
      const on = found ? found.is_active : !productId;
      const note = found ? '' : (productId ? ' <span class="size-new">(new)</span>' : '');
      return `<label class="size-toggle"><input type="checkbox" name="size" value="${escapeHtml(label)}" id="size${i}"${on ? ' checked' : ''}> ${escapeHtml(label)}${note}</label>`;
    }).join('');
  }

  function chosenSizes() {
    return [...sizeList.querySelectorAll('input[name="size"]')].map((box) => ({ size_label: box.value, is_active: box.checked }));
  }

  // ==========================================
  // 4. Live unit cost, margin and price reason
  // ==========================================
  function drawCost() {
    const price = toNumber(productPrice.value);
    costSummary.classList.remove('is-warning');
    if (unitCost == null) {
      costSummary.textContent = 'Enter the metal weight to see the unit cost and margin.';
      return;
    }
    if (Number.isNaN(price) || price <= 0) {
      costSummary.textContent = `Unit cost ${formatPeso(unitCost)}, from the latest metal price.`;
      return;
    }
    if (price <= unitCost) {
      costSummary.textContent = `Unit cost ${formatPeso(unitCost)}, from the latest metal price. The price is below the unit cost.`;
      costSummary.classList.add('is-warning');
      return;
    }
    const margin = Math.round(((price - unitCost) / price) * 100);
    costSummary.textContent = `Unit cost ${formatPeso(unitCost)}, from the latest metal price. Margin ${margin}%.`;
  }

  function scheduleCost() {
    clearTimeout(costTimer);
    costTimer = setTimeout(async () => {
      const weight = toNumber(metalWeight.value);
      if (Number.isNaN(weight) || weight <= 0) { unitCost = null; drawCost(); return; }
      const { data, error } = await client.rpc('staff_unit_cost', {
        p_metal: productMetal.value,
        p_weight: weight,
        p_stone_cost: Number.isNaN(toNumber(stoneCost.value)) ? 0 : toNumber(stoneCost.value),
        p_labor_cost: Number.isNaN(toNumber(laborCost.value)) ? 0 : toNumber(laborCost.value)
      });
      unitCost = error ? null : data;
      drawCost();
    }, 250);
  }

  // A reason is needed when an existing product's price moves
  function showReason() {
    const price = toNumber(productPrice.value);
    const changed = !!product && !Number.isNaN(price) && product.sizes.some((s) => Number(s.list_price) !== price);
    reasonField.hidden = !changed;
    if (!changed) { priceReason.value = ''; setFieldError(priceReason, ''); }
  }

  [metalWeight, stoneCost, laborCost].forEach((input) => input.addEventListener('input', scheduleCost));
  productMetal.addEventListener('change', scheduleCost);
  productPrice.addEventListener('input', () => { drawCost(); showReason(); });
  productCategory.addEventListener('change', () => drawSizes(productCategory.value));

  // ==========================================
  // 5. Fill the form
  // ==========================================
  function drawStatus() {
    if (!product) { statusPanel.hidden = true; return; }
    statusPanel.hidden = false;
    statusChip.innerHTML = product.is_active
      ? '<span class="chip is-active">Active</span>'
      : '<span class="chip is-archived">Archived</span>';
    statusText.textContent = product.is_active
      ? 'Archiving hides the product from the store. Orders, reports and history keep it, and it can be restored at any time.'
      : 'This product is hidden from the store. Restoring puts it back on sale with its switched-on sizes.';
    archiveButton.textContent = product.is_active ? 'Archive product' : 'Restore product';
  }

  function drawPhoto(item) {
    const photo = item ? photoFor(item) : null;
    photoFrame.innerHTML = photo
      ? `<img src="${escapeHtml(photo)}" alt="${escapeHtml(item.name)}">`
      : '<p>No photo yet</p>';
  }

  async function fill(data) {
    product = data;
    const name = data.name;
    editTitle.textContent = 'Edit product';
    editLead.textContent = `${name}, ${data.sku_base}. Price tier: ${data.price_tier}.`;
    if (topbarPage) topbarPage.textContent = `Products / ${name}`;
    document.title = `${name} | Maison Vill-Wick Admin`;
    productName.value = name;
    productCategory.value = String(data.category_id);
    productCategory.disabled = true;
    productSet.value = data.set_name || 'None';
    productMetal.value = data.metal;
    productStone.value = data.primary_stone;
    productPrice.value = Number(data.price).toLocaleString('en-PH', { maximumFractionDigits: 2 });
    productCollection.value = String(data.collection_id);
    stoneNote.value = data.stone_note || '';
    productDescription.value = data.description || '';
    metalWeight.value = data.metal_weight_g ?? '';
    stoneCost.value = data.stone_cost ?? 0;
    laborCost.value = data.labor_cost ?? 0;
    unitCost = data.unit_cost;
    priceReason.value = '';
    reasonField.hidden = true;
    await drawSizes(data.category_id, data.sizes || []);
    drawCost();
    scheduleCost();
    drawStatus();
    drawPhoto(data);
  }

  function startNew() {
    editTitle.textContent = 'Add product';
    editLead.textContent = 'New products go on sale as soon as they are saved, with the sizes that are switched on.';
    if (topbarPage) topbarPage.textContent = 'Products / Add product';
    document.title = 'Add product | Maison Vill-Wick Admin';
    productCategoryHint.textContent = 'Fixed once the product is saved, because its code and sizes depend on it.';
    saveButton.textContent = 'Add product';
    drawCost();
    drawPhoto(null);
  }

  // ==========================================
  // 6. Save
  // ==========================================
  productForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showMessage('');
    const price = toNumber(productPrice.value);
    const weight = toNumber(metalWeight.value);
    const stone = toNumber(stoneCost.value || '0');
    const labor = toNumber(laborCost.value || '0');
    const sizes = chosenSizes();

    const checks = [
      [productName, productName.value.trim().length >= 2 ? '' : 'Enter a product name.'],
      [productCategory, productCategory.value ? '' : 'Choose a category.'],
      [productPrice, !Number.isNaN(price) && price > 0 ? '' : 'Enter a price in pesos, like 112,500.'],
      [productCollection, productCollection.value ? '' : 'Choose a collection.'],
      [priceReason, reasonField.hidden || priceReason.value ? '' : 'Choose why the price is changing.'],
      [metalWeight, !Number.isNaN(weight) && weight > 0 ? '' : 'Enter the metal weight in grams, like 3.4.'],
      [stoneCost, !Number.isNaN(stone) ? '' : 'Enter a number, or 0.'],
      [laborCost, !Number.isNaN(labor) ? '' : 'Enter a number, or 0.']
    ];
    const bad = checks.filter(([input, text]) => !setFieldError(input, text));
    const anySize = sizes.some((s) => s.is_active);
    sizesError.textContent = anySize ? '' : 'Turn on at least one size.';
    sizesError.hidden = anySize;
    if (bad.length) { bad[0][0].focus(); return; }
    if (!anySize) { const first = sizeList.querySelector('input'); if (first) first.focus(); return; }

    saveButton.disabled = true;
    const { data, error } = await client.rpc('staff_save_product', {
      p: {
        product_id: productId,
        name: productName.value,
        description: productDescription.value,
        category_id: productCategory.value,
        collection_id: productCollection.value,
        metal: productMetal.value,
        primary_stone: productStone.value,
        stone_note: stoneNote.value,
        price: String(price),
        price_reason: reasonField.hidden ? null : priceReason.value,
        metal_weight_g: String(weight),
        stone_cost: String(stone),
        labor_cost: String(labor),
        sizes
      }
    });
    saveButton.disabled = false;

    if (error) {
      showMessage(missingMigration(error)
        ? 'Saving products needs migration 0019 in Supabase first.'
        : friendlyError(error, 'The product could not be saved. Check the form and try again.'), 'error');
      return;
    }
    if (!productId) {
      location.replace(`product-edit.html?id=${data}&saved=1`);
      return;
    }
    await loadProduct();
    showMessage('Changes saved.', 'ok');
  });

  // ==========================================
  // 7. Archive and restore
  // ==========================================
  async function setActive(active) {
    const { error } = await client.rpc('staff_set_product_active', { p_product_id: productId, p_active: active });
    if (error) {
      showMessage(friendlyError(error, 'The product could not be changed. Try again.'), 'error');
      return;
    }
    product.is_active = active;
    drawStatus();
    showMessage(active ? 'Restored. The product is back in the store.' : 'Archived. The product is hidden from the store.', 'ok');
    archiveButton.focus();
  }

  archiveButton.addEventListener('click', () => {
    if (!product) return;
    if (product.is_active) archiveDialog.showModal();
    else setActive(true);
  });

  archiveDialog.addEventListener('close', () => {
    if (archiveDialog.returnValue === 'confirm') setActive(false);
    else archiveButton.focus();
  });

  // ==========================================
  // 8. Start
  // ==========================================
  async function loadProduct() {
    const { data, error } = await client.rpc('staff_get_product', { p_product_id: productId });
    if (error) {
      editLead.textContent = missingMigration(error)
        ? 'The product tools need migration 0019 in Supabase first.'
        : friendlyError(error, 'This product could not load. Go back to Products and try again.');
      productForm.hidden = true;
      return;
    }
    await fill(data);
  }

  ready.then(async (staff) => {
    if (!staff) return;
    const [categories, collections] = await Promise.all([
      client.from('categories').select('category_id, name').order('category_id'),
      client.from('collections').select('collection_id, name').order('collection_id')
    ]);
    (categories.data || []).forEach((c) => productCategory.insertAdjacentHTML('beforeend', `<option value="${c.category_id}">${escapeHtml(c.name)}</option>`));
    (collections.data || []).forEach((c) => productCollection.insertAdjacentHTML('beforeend', `<option value="${c.collection_id}">${escapeHtml(c.name)}</option>`));

    if (productId) {
      await loadProduct();
      if (params.has('saved')) showMessage('Product added. It is now in the store.', 'ok');
    } else {
      startNew();
    }
  });
});
