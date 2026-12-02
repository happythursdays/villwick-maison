// Checkout page (desktop and mobile): address, simulated payment and Place order
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const checkoutForm = document.getElementById('checkoutForm');
  const formMessage = document.getElementById('formMessage');
  const contactLine = document.getElementById('contactLine');
  const recipient = document.getElementById('recipient');
  const line1 = document.getElementById('line1');
  const line2 = document.getElementById('line2');
  const barangay = document.getElementById('barangay');
  const city = document.getElementById('city');
  const province = document.getElementById('province');
  const region = document.getElementById('region');
  const postal = document.getElementById('postal');
  const cardPanel = document.getElementById('cardPanel');
  const ewalletPanel = document.getElementById('ewalletPanel');
  const codPanel = document.getElementById('codPanel');
  const cardName = document.getElementById('cardName');
  const cardNumber = document.getElementById('cardNumber');
  const cardExpiry = document.getElementById('cardExpiry');
  const cardCvc = document.getElementById('cardCvc');
  const placeOrderButton = document.getElementById('placeOrderButton');
  const summaryItems = document.getElementById('summaryItems');
  const subtotalValue = document.getElementById('subtotalValue');
  const discountRow = document.getElementById('discountRow');
  const discountLabel = document.getElementById('discountLabel');
  const discountValue = document.getElementById('discountValue');
  const shippingValue = document.getElementById('shippingValue');
  const taxValue = document.getElementById('taxValue');
  const totalValue = document.getElementById('totalValue');

  if (!checkoutForm || !placeOrderButton) return;

  const { client, formatPrice, escapeHtml, orderTotals, loadSets } = window.villwick;
  const CART_KEY = 'vw-cart';
  const isMobile = location.pathname.includes('mobile-');
  const pagePrefix = isMobile ? 'mobile-' : '';
  const cardFields = [cardName, cardNumber, cardExpiry, cardCvc].filter(Boolean);

  let items = [];
  let totals = null;
  // Kept after a declined test card so the retry continues the same checkout
  let checkoutId = null;

  // ==========================================
  // 2. Test cards (the safety net)
  // ==========================================
  // Card details never leave this page: the inputs have no name, nothing is
  // stored, and only the payment result (succeeded or failed) is sent.
  const TEST_CARDS = {
    '4242424242424242': { outcome: 'succeeded' },
    '4000000000000002': { outcome: 'failed', reason: 'The card was declined (test card 4000 0000 0000 0002).' },
    '4000000000009995': { outcome: 'failed', reason: 'The card was declined: not enough funds (test card 4000 0000 0000 9995).' }
  };

  // Checksum every real card number passes, used to spot real cards
  function passesLuhn(digits) {
    let sum = 0;
    for (let i = 0; i < digits.length; i += 1) {
      let d = Number(digits[digits.length - 1 - i]);
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    return sum % 10 === 0;
  }

  function clearCardFields() {
    cardFields.forEach((field) => {
      field.value = '';
      field.setCustomValidity('');
    });
  }

  // Shows a field's problem in its red error line
  function setFieldError(field, message) {
    field.setCustomValidity(message || '');
    const errorEl = document.getElementById(field.dataset.error);
    const text = errorEl && errorEl.querySelector('.error-text');
    if (text && message) text.textContent = message;
  }

  // Remembers that a real-looking number was wiped, so that message stays up
  let realCardCleared = false;
  const REAL_CARD_MESSAGE = 'That looks like a real card number, so it was cleared. This demo only takes test cards, like 4242 4242 4242 4242.';

  function checkCardNumber() {
    const digits = cardNumber.value.replace(/[\s-]/g, '');
    if (!digits && realCardCleared) return setFieldError(cardNumber, REAL_CARD_MESSAGE);
    if (!digits) return setFieldError(cardNumber, 'Enter a test card number, like 4242 4242 4242 4242.');
    if (!/^\d+$/.test(digits)) return setFieldError(cardNumber, 'Use digits only.');
    if (TEST_CARDS[digits]) return setFieldError(cardNumber, '');
    if (digits.length >= 13 && digits.length <= 19 && passesLuhn(digits)) {
      // Looks like a real card: wipe it at once
      cardNumber.value = '';
      realCardCleared = true;
      return setFieldError(cardNumber, REAL_CARD_MESSAGE);
    }
    if (digits.length < 16) return setFieldError(cardNumber, 'The card number is too short. Test cards have 16 digits.');
    return setFieldError(cardNumber, 'This card number is not valid. Check the digits, or use 4242 4242 4242 4242.');
  }

  function checkExpiry() {
    const match = cardExpiry.value.trim().match(/^(\d{2})\s*\/\s*(\d{2})$/);
    if (!match) return setFieldError(cardExpiry, 'Enter the expiry date as MM/YY, like 12/30.');
    const month = Number(match[1]);
    const year = 2000 + Number(match[2]);
    if (month < 1 || month > 12) return setFieldError(cardExpiry, 'The month must be from 01 to 12.');
    const now = new Date();
    const endOfMonth = new Date(year, month, 1);
    if (endOfMonth <= now) return setFieldError(cardExpiry, 'This card has expired. Use a future date.');
    return setFieldError(cardExpiry, '');
  }

  function checkCvc() {
    return setFieldError(cardCvc, /^\d{3}$/.test(cardCvc.value) ? '' : 'Enter the 3 digits on the back of the card.');
  }

  function checkCardName() {
    return setFieldError(cardName, cardName.value.trim() ? '' : 'Enter the name on the card.');
  }

  // Spaces the number in groups of four while typing
  if (cardNumber) {
    cardNumber.addEventListener('input', () => {
      const digits = cardNumber.value.replace(/\D/g, '').slice(0, 19);
      if (digits) realCardCleared = false;
      cardNumber.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
      if (cardNumber.validationMessage) checkCardNumber();
    });
    cardNumber.addEventListener('blur', checkCardNumber);
  }
  if (cardExpiry) {
    cardExpiry.addEventListener('input', () => {
      const digits = cardExpiry.value.replace(/\D/g, '').slice(0, 4);
      cardExpiry.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
      if (cardExpiry.validationMessage) checkExpiry();
    });
    cardExpiry.addEventListener('blur', checkExpiry);
  }
  if (cardCvc) {
    cardCvc.addEventListener('input', () => {
      cardCvc.value = cardCvc.value.replace(/\D/g, '').slice(0, 3);
      if (cardCvc.validationMessage) checkCvc();
    });
    cardCvc.addEventListener('blur', checkCvc);
  }
  if (cardName) cardName.addEventListener('blur', checkCardName);

  // Card details are wiped when the shopper leaves the page
  window.addEventListener('pagehide', clearCardFields);

  // ==========================================
  // 3. Field errors for screen readers
  // ==========================================
  function syncField(field) {
    const invalid = field.matches(':user-invalid');
    field.setAttribute('aria-invalid', String(invalid));
    const errorId = field.dataset.error;
    if (!errorId) return;
    const ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errorId);
    if (invalid) ids.push(errorId);
    if (ids.length) field.setAttribute('aria-describedby', ids.join(' '));
    else field.removeAttribute('aria-describedby');
  }

  checkoutForm.querySelectorAll('input, select').forEach((field) => {
    field.setAttribute('aria-invalid', 'false');
    ['blur', 'input', 'change'].forEach((type) => field.addEventListener(type, () => syncField(field)));
    field.addEventListener('invalid', () => setTimeout(() => syncField(field), 0));
  });

  // ==========================================
  // 4. Payment method
  // ==========================================
  function chosenMethod() {
    const checked = checkoutForm.querySelector('input[name="payment"]:checked');
    return checked ? checked.value : 'card';
  }

  function showMethod() {
    const method = chosenMethod();
    if (cardPanel) cardPanel.hidden = method !== 'card';
    if (ewalletPanel) ewalletPanel.hidden = method !== 'ewallet';
    if (codPanel) codPanel.hidden = method !== 'cash_on_delivery';
    cardFields.forEach((field) => { field.required = method === 'card'; });
    if (method !== 'card') clearCardFields();
  }

  checkoutForm.querySelectorAll('input[name="payment"]').forEach((radio) => radio.addEventListener('change', showMethod));
  showMethod();

  // ==========================================
  // 5. Order summary
  // ==========================================
  function readCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY)) || [];
      return Array.isArray(saved) ? saved.filter((i) => i && i.variant_id && Number(i.qty) > 0) : [];
    } catch (e) {
      return [];
    }
  }

  function renderSummary() {
    if (!totals) return;
    summaryItems.innerHTML = totals.lines.map((line) => {
      const item = items.find((i) => i.variant_id === line.variant_id) || {};
      const photo = item.image ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy">` : '';
      return `
        <li class="summary-item">
          <span class="summary-photo" aria-hidden="true">${photo}</span>
          <span class="summary-item-text">
            <span class="summary-item-name">${escapeHtml(item.name || 'Piece')}</span>
            <span class="summary-item-meta">${item.size ? `${escapeHtml(item.size)} &middot; ` : ''}Qty ${line.qty}</span>
          </span>
          <span class="summary-item-price">${formatPrice(line.price * line.qty)}</span>
        </li>`;
    }).join('');

    subtotalValue.textContent = formatPrice(totals.subtotal);
    discountRow.hidden = totals.discount === 0;
    discountLabel.textContent = `Set discount${totals.setNames.length ? ` (${totals.setNames.join(', ')})` : ''}`;
    discountValue.textContent = `−${formatPrice(totals.discount)}`;
    shippingValue.textContent = totals.shipping === 0 ? 'Free' : formatPrice(totals.shipping);
    taxValue.textContent = formatPrice(totals.tax);
    totalValue.textContent = formatPrice(totals.total);
    placeOrderButton.textContent = `Place order · ${formatPrice(totals.total)}`;
  }

  // Latest prices, the same way the cart page checks them
  async function loadPrices() {
    const ids = items.map((i) => i.variant_id);
    const { data, error } = await client.from('product_variants').select('variant_id, list_price').in('variant_id', ids);
    if (error || !Array.isArray(data)) throw new Error('prices');
    const prices = new Map(data.map((v) => [v.variant_id, Number(v.list_price)]));
    if (ids.some((id) => !prices.has(id))) return false;
    items.forEach((i) => { i.price = prices.get(i.variant_id); });
    return true;
  }

  // ==========================================
  // 6. Saved details
  // ==========================================
  async function fillSavedDetails(user) {
    const { data: customer } = await client
      .from('customers')
      .select('first_name, last_name, email, mobile_number')
      .maybeSingle();

    const name = customer ? `${customer.first_name} ${customer.last_name}`.trim() : '';
    if (contactLine) {
      contactLine.innerHTML = `${escapeHtml(name || 'Signed in')}<br>${escapeHtml((customer && customer.email) || user.email || '')}`;
    }
    if (recipient && !recipient.value) recipient.value = name;

    const { data: address } = await client
      .from('customer_addresses')
      .select('recipient_name, line1, line2, barangay, city, province, region, postal_code')
      .eq('address_type', 'shipping')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (address) {
      recipient.value = address.recipient_name || recipient.value;
      line1.value = address.line1 || '';
      line2.value = address.line2 || '';
      barangay.value = address.barangay || '';
      city.value = address.city || '';
      province.value = address.province || '';
      if ([...region.options].some((o) => o.value === address.region)) region.value = address.region;
      postal.value = address.postal_code || '';
    }
  }

  // ==========================================
  // 7. Place order
  // ==========================================
  function showMessage(html, ok) {
    formMessage.innerHTML = html;
    formMessage.classList.toggle('is-ok', Boolean(ok));
    formMessage.hidden = false;
    formMessage.focus();
  }

  function friendlyError(error) {
    const code = (error && error.code) || '';
    const text = (error && error.message) || '';
    // Only messages written in place_order are shown as they are
    if (['P0001', '22023', '28000'].includes(code) && text.length < 160) return escapeHtml(text);
    // The database function is missing or not loaded yet (migration 0015)
    if (code === 'PGRST202' || /schema cache/i.test(text)) {
      console.warn('place_order not found: run supabase/migrations/0015_checkout.sql, then reload the schema cache.');
      return '<strong>Checkout is not available right now.</strong> Nothing was charged, and the cart is still saved. Try again later.';
    }
    return 'The order could not be placed, and nothing was charged. Check the connection and try again.';
  }

  function deviceType() {
    if (isMobile) return 'mobile';
    return window.matchMedia('(max-width: 63.9375em)').matches ? 'tablet' : 'desktop';
  }

  checkoutForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    formMessage.hidden = true;

    const method = chosenMethod();
    let outcome = 'succeeded';
    let declineReason = '';

    if (method === 'card') {
      checkCardName();
      checkCardNumber();
      checkExpiry();
      checkCvc();
    }

    if (!checkoutForm.checkValidity()) {
      checkoutForm.querySelectorAll('input, select').forEach((field) => setTimeout(() => syncField(field), 0));
      checkoutForm.reportValidity();
      return;
    }

    if (method === 'card') {
      const test = TEST_CARDS[cardNumber.value.replace(/\s/g, '')];
      outcome = test.outcome;
      declineReason = test.reason || '';
    }

    placeOrderButton.disabled = true;
    placeOrderButton.textContent = 'Placing order…';

    const payload = {
      p_items: items.map((i) => ({ variant_id: i.variant_id, qty: Number(i.qty) })),
      p_address: {
        recipient_name: recipient.value,
        line1: line1.value,
        line2: line2.value,
        barangay: barangay.value,
        city: city.value,
        province: province.value,
        region: region.value,
        postal_code: postal.value
      },
      p_payment_method: method,
      p_payment_outcome: outcome,
      p_device: deviceType(),
      p_checkout_id: checkoutId
    };

    try {
      const { data, error } = await client.rpc('place_order', payload);
      if (error) throw error;

      if (!data || !data.ok) {
        checkoutId = data ? data.checkout_id : checkoutId;
        // Number and CVC are wiped; name and expiry stay for the next try
        [cardNumber, cardCvc].forEach((field) => { field.value = ''; });
        setFieldError(cardNumber, declineReason);
        checkCvc();
        showMessage(`<strong>Payment declined.</strong> ${escapeHtml(declineReason)} Nothing was charged. Try again or choose another payment method.`);
        return;
      }

      clearCardFields();
      try { localStorage.removeItem(CART_KEY); } catch (err) { /* storage blocked */ }
      if (window.villwick.showCartCount) window.villwick.showCartCount();
      location.href = `${pagePrefix}confirmation.html?order=${encodeURIComponent(data.order_id)}`;
    } catch (err) {
      showMessage(friendlyError(err));
    } finally {
      placeOrderButton.disabled = false;
      renderSummary();
    }
  });

  // ==========================================
  // 8. Start
  // ==========================================
  async function start() {
    await window.villwick.accountReady;
    const user = window.villwick.user;
    if (!user) {
      location.replace(`${pagePrefix}signin.html?next=${encodeURIComponent(`${pagePrefix}checkout.html`)}`);
      return;
    }

    items = readCart();
    if (items.length === 0 || !client) {
      location.replace(`${pagePrefix}cart.html`);
      return;
    }

    try {
      const allThere = await loadPrices();
      if (!allThere) {
        location.replace(`${pagePrefix}cart.html`);
        return;
      }
      const sets = await loadSets();
      totals = orderTotals(
        items.map((i) => ({ variant_id: i.variant_id, product_id: i.product_id, price: Number(i.price), qty: Number(i.qty) })),
        sets, true);
      renderSummary();
    } catch (err) {
      showMessage('The order summary could not load. Check the connection and refresh the page.');
      placeOrderButton.disabled = true;
    }

    fillSavedDetails(user).catch(() => {});
  }

  start();
});
