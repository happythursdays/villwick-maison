// Order confirmation (desktop and mobile): reads the shopper's own order
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const confirmTitle = document.getElementById('confirmTitle');
  const confirmLead = document.getElementById('confirmLead');
  const confirmLayout = document.getElementById('confirmLayout');
  const confirmItems = document.getElementById('confirmItems');
  const confirmTotals = document.getElementById('confirmTotals');
  const confirmDetails = document.getElementById('confirmDetails');
  const confirmEyebrow = document.getElementById('confirmEyebrow');

  if (!confirmTitle || !confirmLead || !confirmLayout) return;

  const { client, formatPrice, escapeHtml } = window.villwick;
  const isMobile = location.pathname.includes('mobile-');
  const pagePrefix = isMobile ? 'mobile-' : '';
  const params = new URLSearchParams(location.search);
  const orderId = params.get('order');
  // Opened from the Orders page, not straight after checkout ('account' is the old link)
  const fromAccount = ['orders', 'account'].includes(params.get('from'));

  const METHODS = { card: 'Test card', ewallet: 'E-wallet', cash_on_delivery: 'Cash on delivery' };
  const STATUSES = { placed: 'Placed, to be paid on delivery', paid: 'Paid (simulated)' };

  // ==========================================
  // 2. Helpers
  // ==========================================
  function row(label, value) {
    return `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  }

  function showProblem(text) {
    confirmTitle.textContent = 'Order not found';
    confirmLead.textContent = text;
  }

  // ==========================================
  // 3. Load the order
  // ==========================================
  async function start() {
    await window.villwick.accountReady;
    const user = window.villwick.user;
    if (!user) {
      location.replace(`${pagePrefix}signin.html`);
      return;
    }
    if (!orderId || !/^\d+$/.test(orderId) || !client) {
      showProblem('This page needs an order number.');
      return;
    }

    try {
      const { data: order, error } = await client
        .from('orders')
        .select('order_id, order_status, placed_at, subtotal_list, discount_total, shipping_fee, tax, order_total, payment_method, shipping_address_id')
        .eq('order_id', orderId)
        .maybeSingle();
      if (error) throw error;
      if (!order) {
        showProblem('This order is not on this account.');
        return;
      }

      const [lines, address] = await Promise.all([
        client.from('order_items')
          .select('variant_id, product_id, quantity, unit_list_price, unit_discount, bundle_discount, line_net_total')
          .eq('order_id', order.order_id),
        client.from('customer_addresses')
          .select('recipient_name, line1, line2, barangay, city, province, region, postal_code')
          .eq('address_id', order.shipping_address_id)
          .maybeSingle()
      ]);
      const items = lines.data || [];

      const productIds = [...new Set(items.map((i) => i.product_id))];
      const variantIds = items.map((i) => i.variant_id);
      const [products, variants] = await Promise.all([
        client.from('products').select('product_id, name').in('product_id', productIds),
        client.from('product_variants').select('variant_id, size_label').in('variant_id', variantIds)
      ]);
      const names = new Map((products.data || []).map((p) => [p.product_id, p.name]));
      const sizes = new Map((variants.data || []).map((v) => [v.variant_id, v.size_label]));

      // ==========================================
      // 4. Show it
      // ==========================================
      const firstName = user.user_metadata && user.user_metadata.first_name;
      if (fromAccount) {
        if (confirmEyebrow) confirmEyebrow.textContent = 'Order details';
        confirmTitle.textContent = `Order #${order.order_id}`;
        confirmLead.textContent = STATUSES[order.order_status] || '';
        document.title = `Order #${order.order_id} | Maison Vill-Wick`;
      } else {
        confirmTitle.textContent = firstName ? `Thank you, ${firstName}` : 'Thank you';
        confirmLead.textContent = `Order #${order.order_id} is placed. A copy is saved in Orders, under My account.`;
      }

      confirmItems.innerHTML = items.map((i) => `
        <li class="summary-item">
          <span class="summary-item-text">
            <a class="summary-item-name" href="${pagePrefix}product.html?id=${i.product_id}">${escapeHtml(names.get(i.product_id) || 'Piece')}</a>
            <span class="summary-item-meta">${sizes.get(i.variant_id) ? `${escapeHtml(sizes.get(i.variant_id))} &middot; ` : ''}Qty ${i.quantity}${Number(i.bundle_discount) > 0 ? ' &middot; set price' : ''}${Number(i.unit_discount) > 0 ? ' &middot; sale price' : ''}</span>
          </span>
          <span class="summary-item-price">${formatPrice(Number(i.line_net_total))}</span>
        </li>`).join('');

      confirmTotals.innerHTML = [
        row('Subtotal', formatPrice(Number(order.subtotal_list))),
        Number(order.discount_total) > 0 ? row('Discounts', `−${formatPrice(Number(order.discount_total))}`) : '',
        row('Shipping', Number(order.shipping_fee) === 0 ? 'Free' : formatPrice(Number(order.shipping_fee))),
        row('VAT (12%)', formatPrice(Number(order.tax))),
        `<div class="summary-total"><dt>Total</dt><dd>${formatPrice(Number(order.order_total))}</dd></div>`
      ].join('');

      const a = address.data;
      const addressText = a
        ? [a.recipient_name, a.line1, a.line2, a.barangay, `${a.city}, ${a.province} ${a.postal_code || ''}`.trim(), a.region]
          .filter(Boolean).map(escapeHtml).join('<br>')
        : '';
      const placed = new Date(order.placed_at).toLocaleString('en-PH', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila' });

      confirmDetails.innerHTML = [
        row('Order number', `#${order.order_id}`),
        row('Placed', escapeHtml(placed)),
        row('Payment', `${METHODS[order.payment_method] || ''}<br>${STATUSES[order.order_status] || escapeHtml(order.order_status)}`),
        a ? row('Ship to', addressText) : '',
        row('Delivery', 'Demo store: nothing ships. A real order would arrive in 2 to 7 days.')
      ].join('');

      confirmLayout.hidden = false;
    } catch (err) {
      showProblem('The order could not load. Check the connection and refresh the page.');
    }
  }

  start();
});
