// Cart page (desktop and mobile): pieces, quantities, order summary and the way to checkout
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const cartLayout = document.getElementById('cartLayout');
  const cartList = document.getElementById('cartList');
  const emptyCart = document.getElementById('emptyCart');
  const itemCount = document.getElementById('itemCount');
  const subtotalValue = document.getElementById('subtotalValue');
  const shippingValue = document.getElementById('shippingValue');
  const totalValue = document.getElementById('totalValue');
  const discountRow = document.getElementById('discountRow');
  const discountLabel = document.getElementById('discountLabel');
  const discountValue = document.getElementById('discountValue');
  const freeShipNote = document.getElementById('freeShipNote');
  const checkoutButton = document.getElementById('checkoutButton');
  const checkoutMessage = document.getElementById('checkoutMessage');
  const signInNote = document.getElementById('signInNote');
  const cartStatus = document.getElementById('cartStatus');

  if (!cartLayout || !cartList || !emptyCart) return;

  const { client, formatPrice, escapeHtml, orderTotals, loadOffers } = window.villwick;
  const CART_KEY = 'vw-cart';
  const isMobile = location.pathname.includes('mobile-');
  const pagePrefix = isMobile ? 'mobile-' : '';

  const MAX_QTY = 5;

  // ==========================================
  // 2. Reading and saving the cart
  // ==========================================
  function readCart() {
    try {
      const items = JSON.parse(sessionStorage.getItem(CART_KEY)) || [];
      return Array.isArray(items) ? items.filter((i) => i && i.variant_id && Number(i.qty) > 0) : [];
    } catch (e) {
      return [];
    }
  }

  function saveCart(items) {
    try {
      sessionStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch (e) {
      // The page still works for this visit when storage is blocked
    }
    if (window.villwick.showCartCount) window.villwick.showCartCount();
  }

  let items = readCart();
  let unavailable = new Set();
  let sets = [];

  // ==========================================
  // 3. Current prices from the database
  // ==========================================
  // Prices saved in the browser can go stale, so the latest list price wins
  async function refreshPrices() {
    if (!client || items.length === 0) return;
    try {
      const ids = items.map((i) => i.variant_id);
      const { data, error } = await client
        .from('product_variants')
        .select('variant_id, list_price')
        .in('variant_id', ids);
      if (error || !Array.isArray(data)) return;
      const prices = new Map(data.map((v) => [v.variant_id, Number(v.list_price)]));
      unavailable = new Set(ids.filter((id) => !prices.has(id)));
      let changed = false;
      items.forEach((item) => {
        const latest = prices.get(item.variant_id);
        if (latest && latest !== Number(item.price)) {
          item.price = latest;
          changed = true;
        }
      });
      if (changed) {
        saveCart(items);
        if (cartStatus) cartStatus.textContent = 'Prices in your cart were updated to the latest prices.';
      }
    } catch (e) {
      // Keeps the saved prices when the database cannot be reached
    }
  }

  // ==========================================
  // 4. Drawing the cart
  // ==========================================
  function lineHtml(item, index) {
    const name = escapeHtml(item.name || 'Piece');
    const photo = item.image
      ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy">`
      : '<span class="cart-photo-empty" aria-hidden="true"></span>';
    const link = `${pagePrefix}product.html?id=${encodeURIComponent(item.product_id)}`;
    const qty = Number(item.qty);
    const gone = unavailable.has(item.variant_id);
    const lineTotal = gone ? 'No longer available' : formatPrice(Number(item.price) * qty);

    return `
      <li class="cart-line${gone ? ' is-gone' : ''}">
        <a href="${link}" class="cart-photo" tabindex="-1" aria-hidden="true">${photo}</a>
        <div class="cart-info">
          <h3 class="cart-name"><a href="${link}">${name}</a></h3>
          ${item.size ? `<p class="cart-meta">Size: ${escapeHtml(item.size)}</p>` : ''}
          <p class="cart-meta">${formatPrice(Number(item.price))} each</p>
          <button type="button" class="link-btn cart-remove" data-index="${index}" aria-label="Remove ${name}">Remove</button>
        </div>
        <div class="qty" role="group" aria-label="Quantity of ${name}">
          <button type="button" class="qty-btn" data-index="${index}" data-step="-1" aria-label="One less" ${qty <= 1 || gone ? 'disabled' : ''}>&minus;</button>
          <output class="qty-value" aria-live="polite">${qty}</output>
          <button type="button" class="qty-btn" data-index="${index}" data-step="1" aria-label="One more" ${qty >= MAX_QTY || gone ? 'disabled' : ''}>+</button>
        </div>
        <p class="cart-line-total">${lineTotal}</p>
      </li>`;
  }

  function render() {
    const hasItems = items.length > 0;
    cartLayout.hidden = !hasItems;
    emptyCart.hidden = hasItems;
    if (!hasItems) {
      if (itemCount) itemCount.textContent = '';
      return;
    }

    cartList.innerHTML = items.map(lineHtml).join('');

    const pieces = items.reduce((sum, i) => sum + Number(i.qty), 0);
    if (itemCount) itemCount.textContent = `${pieces} ${pieces === 1 ? 'piece' : 'pieces'}`;

    // Tax is added at checkout, so the cart shows totals before VAT
    const t = orderTotals(
      items.filter((i) => !unavailable.has(i.variant_id))
        .map((i) => ({ variant_id: i.variant_id, product_id: i.product_id, price: Number(i.price), qty: Number(i.qty) })),
      sets, false);

    if (subtotalValue) subtotalValue.textContent = formatPrice(t.subtotal);
    if (discountRow) discountRow.hidden = t.discount === 0;
    if (discountLabel) discountLabel.textContent = `Discounts${t.setNames.length ? ` (${t.setNames.join(', ')})` : ''}`;
    if (discountValue) discountValue.textContent = `\u2212${formatPrice(t.discount)}`;
    if (shippingValue) shippingValue.textContent = t.shipping === 0 ? 'Free' : formatPrice(t.shipping);
    if (totalValue) totalValue.textContent = formatPrice(t.total);
    if (freeShipNote) {
      freeShipNote.textContent = t.shipping === 0
        ? 'Your order ships free.'
        : `Add ${formatPrice(t.toFreeShipping)} more for free shipping.`;
    }
  }

  // ==========================================
  // 5. Quantity and remove buttons
  // ==========================================
  cartList.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-index]');
    if (!button) return;
    const index = Number(button.dataset.index);
    const item = items[index];
    if (!item) return;

    if (button.classList.contains('cart-remove')) {
      items.splice(index, 1);
      if (cartStatus) cartStatus.textContent = `${item.name} was removed from your cart.`;
    } else {
      const next = Number(item.qty) + Number(button.dataset.step);
      item.qty = Math.min(MAX_QTY, Math.max(1, next));
      if (cartStatus) cartStatus.textContent = `${item.name}: quantity ${item.qty}.`;
    }

    saveCart(items);
    render();
    // Keeps keyboard focus near where it was after the list redraws
    const again = cartList.querySelector(`button[data-index="${index}"][data-step="${button.dataset.step || ''}"]`)
      || cartList.querySelector('button[data-index]');
    if (again && !again.disabled) again.focus();
    else if (checkoutButton && items.length) checkoutButton.focus();
  });

  // Another tab changed the cart
  window.addEventListener('storage', (e) => {
    if (e.key !== CART_KEY) return;
    items = readCart();
    render();
  });

  // ==========================================
  // 6. Checkout button
  // ==========================================
  // Guests sign in first and land on checkout afterwards
  if (checkoutButton) {
    checkoutButton.addEventListener('click', async () => {
      await window.villwick.accountReady;
      const checkoutPage = `${pagePrefix}checkout.html`;
      if (items.some((i) => unavailable.has(i.variant_id)) && checkoutMessage) {
        checkoutMessage.textContent = 'Remove the pieces that are no longer available first.';
        checkoutMessage.hidden = false;
        return;
      }
      location.href = window.villwick.user
        ? checkoutPage
        : `${pagePrefix}signin.html?next=${encodeURIComponent(checkoutPage)}`;
    });
  }

  // Signed-in shoppers do not need the sign-in reminder
  window.villwick.accountReady.then(() => {
    if (signInNote && window.villwick.user) signInNote.hidden = true;
  });

  // ==========================================
  // 7. Start
  // ==========================================
  render();
  const productIds = [...new Set(items.map((i) => Number(i.product_id)))];
  Promise.all([refreshPrices(), loadOffers(productIds).then((o) => { sets = o; })]).then(render);
});
