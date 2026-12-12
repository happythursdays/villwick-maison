// ==========================================
// Product page (used by product.html and mobile-product.html)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Page elements
  // ==========================================
  const productArea = document.getElementById('productArea');
  const crumbs = document.getElementById('crumbs');
  const relatedSection = document.getElementById('relatedSection');
  const relatedTitle = document.getElementById('relatedTitle');
  const relatedLead = document.getElementById('relatedLead');
  const relatedGrid = document.getElementById('relatedGrid');

  if (!productArea) return;

  const { loadCatalog, productCard, errorMessage, escapeHtml, formatPrice, addToCart } = window.villwick;

  const isMobile = location.pathname.includes('mobile-');
  const shopPage = isMobile ? 'mobile-shop.html' : 'shop.html';
  const homePage = isMobile ? 'mobile-index.html' : 'index.html';
  const pagePrefix = isMobile ? 'mobile-' : '';
  const productId = Number(new URLSearchParams(location.search).get('id'));

  // ==========================================
  // 2. Words and colors for each piece
  // ==========================================
  // Swatch colors live in style.css as .swatch-<name> classes
  const SWATCH_NAMES = ['18k white gold', '18k yellow gold', '18k rose gold', 'Platinum 950', 'Sterling silver 925', 'Diamond', 'Sapphire', 'Emerald', 'Freshwater pearl'];
  const SIZE_LABELS = { Rings: 'Ring size', Necklaces: 'Chain length', Bracelets: 'Length' };

  function shortDescription(p) {
    if (p.description) return p.description;
    if (p.stone && p.stone !== 'None') return `A ${p.stone.toLowerCase()} set in ${p.metal}.`;
    return `Made in ${p.metal}.`;
  }

  function swatch(name) {
    if (!SWATCH_NAMES.includes(name)) return '';
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return `<span class="swatch swatch-${slug}" aria-hidden="true"></span>`;
  }

  function detailsList(p) {
    const rows = [
      ['Metal', p.metal],
      ['Stone', p.stone === 'None' ? 'No stone' : p.stone],
      ['Stone detail', p.stoneNote],
      ['Collection', p.collection],
      ['Reference', p.sku]
    ].filter(([, value]) => value);
    return rows.map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value)}</dd>`).join('');
  }

  function careText(p) {
    const pearl = p.stone === 'Freshwater pearl'
      ? ' Put pearls on after perfume and lotion, and wipe them after each wear.'
      : '';
    return 'Store each piece on its own in a soft pouch so it does not scratch. Take it off before swimming, bathing or exercise, and clean it gently with a soft, dry cloth.' + pearl;
  }

  // ==========================================
  // 3. Building the page
  // ==========================================
  function sizePicker(p) {
    if (p.sizes.length <= 1) {
      const only = p.sizes[0] ? p.sizes[0].size : 'One size';
      return `<p class="one-size">Size: ${escapeHtml(only)}</p>`;
    }
    const label = SIZE_LABELS[p.category] || 'Size';
    const options = p.sizes
      .map((v) => `<option value="${v.id}">${escapeHtml(v.size)}</option>`)
      .join('');
    return `
      <label class="size-field">
        <span>${label}</span>
        <select id="sizeSelect" class="select-input">${options}</select>
      </label>${p.category === 'Rings' ? `
      <a class="text-link size-guide-link" href="${pagePrefix}size-guide.html">Ring size guide</a>` : ''}`;
  }

  function productHtml(p) {
    const photo = p.imageUrl
      ? `<img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" fetchpriority="high">`
      : '';
    const setNote = p.set
      ? `<p class="set-note">Part of the <a href="${shopPage}?set=${encodeURIComponent(p.set)}">${escapeHtml(p.set)} set</a>. Buy all three pieces together and save 10%.</p>`
      : '';
    const sizeGuide = p.category === 'Rings'
      ? `<details class="more">
           <summary>Ring size guide</summary>
           <p>Sizes follow US ring sizing, from 5 to 9. If you are between two sizes, choose the larger one.</p>
         </details>`
      : '';

    return `
      <section class="product-layout">
        <div class="photo product-photo">${photo}</div>
        <div class="product-info">
          <p class="eyebrow">${escapeHtml(p.collection || p.category)}</p>
          <h1>${escapeHtml(p.name)}</h1>
          <p class="product-price" id="productPrice">${p.price == null ? '' : formatPrice(p.price)}</p>
          <p class="product-desc">${escapeHtml(shortDescription(p))}</p>

          <dl class="product-facts">
            <div><dt>Metal</dt><dd>${swatch(p.metal)}${escapeHtml(p.metal)}</dd></div>
            <div><dt>Stone</dt><dd>${swatch(p.stone)}${escapeHtml(p.stone === 'None' ? 'No stone' : p.stone)}</dd></div>
          </dl>

          ${setNote}

          <form class="add-form" id="addForm">
            ${sizePicker(p)}
            <button type="submit" class="btn add-btn" id="addButton">Add to cart</button>
            <p class="add-note" id="addNote" role="status"></p>
          </form>

          <div class="more-list">
            <details class="more">
              <summary>Details and materials</summary>
              <dl class="details-list">${detailsList(p)}</dl>
            </details>
            <details class="more">
              <summary>Shipping and returns</summary>
              <p>Ships within the Philippines: free on orders of &#8369;10,000 or more, &#8369;250 below that. Returns are accepted within 7 days of delivery. Read the <a href="${pagePrefix}shipping.html">shipping</a> and <a href="${pagePrefix}returns.html">returns</a> policies.</p>
            </details>
            ${sizeGuide}
            <details class="more">
              <summary>Care</summary>
              <p>${careText(p)}</p>
            </details>
          </div>
        </div>
      </section>`;
  }

  function showCrumbs(p) {
    if (!crumbs) return;
    crumbs.innerHTML = `
      <a href="${homePage}">Home</a> /
      <a href="${shopPage}?category=${encodeURIComponent(p.category)}">${escapeHtml(p.category)}</a> /
      <span>${escapeHtml(p.name)}</span>`;
  }

  // ==========================================
  // 4. Matching set or similar pieces
  // ==========================================
  function showRelated(p, products) {
    if (!relatedSection || !relatedGrid) return;

    let picks;
    if (p.set) {
      picks = products.filter((x) => x.set === p.set && x.id !== p.id);
      if (relatedTitle) relatedTitle.textContent = `Complete the ${p.set} set`;
      if (relatedLead) relatedLead.textContent = 'Wear it with the matching pieces. All three together are 10% off.';
    } else {
      picks = products
        .filter((x) => x.category === p.category && x.id !== p.id)
        .sort((a, b) => Boolean(b.imageUrl) - Boolean(a.imageUrl))
        .slice(0, 4);
      if (relatedTitle) relatedTitle.textContent = 'You may also like';
      if (relatedLead) relatedLead.textContent = `More ${p.category.toLowerCase()} from the collection.`;
    }

    if (!picks.length) return;
    relatedGrid.innerHTML = picks.map((x) => productCard(x)).join('');
    relatedSection.hidden = false;
  }

  // ==========================================
  // 5. Size and add to cart
  // ==========================================
  function wireForm(p) {
    const addForm = document.getElementById('addForm');
    const sizeSelect = document.getElementById('sizeSelect');
    const productPrice = document.getElementById('productPrice');
    const addButton = document.getElementById('addButton');
    const addNote = document.getElementById('addNote');
    if (!addForm || !addButton) return;

    const chosenSize = () => {
      if (!sizeSelect) return p.sizes[0];
      return p.sizes.find((v) => String(v.id) === sizeSelect.value);
    };

    if (sizeSelect && productPrice) {
      sizeSelect.addEventListener('change', () => {
        const size = chosenSize();
        if (size) productPrice.textContent = formatPrice(size.price);
      });
    }

    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const size = chosenSize();
      if (!size) return;

      const saved = addToCart({
        variant_id: size.id,
        product_id: p.id,
        name: p.name,
        size: size.size,
        price: size.price,
        image: p.imageUrl
      });

      if (addNote) {
        addNote.innerHTML = saved
          ? `Added to your cart. <a href="${pagePrefix}cart.html">View cart</a>`
          : 'The cart could not be saved in this browser.';
      }
      addButton.textContent = 'Added';
      setTimeout(() => { addButton.textContent = 'Add to cart'; }, 1600);
    });
  }

  // ==========================================
  // 6. Start
  // ==========================================
  function showMissing() {
    productArea.removeAttribute('aria-busy');
    productArea.innerHTML = `
      <div class="notice" role="alert">
        <h2>This piece could not be found</h2>
        <p><a class="text-link" href="${shopPage}">Back to the shop</a></p>
      </div>`;
    if (crumbs) crumbs.innerHTML = `<a href="${homePage}">Home</a> / <span>Not found</span>`;
  }

  loadCatalog()
    .then((products) => {
      const product = products.find((p) => p.id === productId);
      if (!product) {
        showMissing();
        return;
      }
      document.title = `${product.name} | Maison Vill-Wick`;
      productArea.removeAttribute('aria-busy');
      productArea.innerHTML = productHtml(product);
      showCrumbs(product);
      wireForm(product);
      showRelated(product, products);
    })
    .catch((err) => {
      productArea.removeAttribute('aria-busy');
      productArea.innerHTML = errorMessage(err);
    });
});
