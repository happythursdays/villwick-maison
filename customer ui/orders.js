// Orders page (desktop and mobile): the signed-in shopper's past orders
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const orderList = document.getElementById('orderList');

  if (!orderList) return;

  const { client, formatPrice, escapeHtml } = window.villwick;
  const isMobile = location.pathname.includes('mobile-');
  const pagePrefix = isMobile ? 'mobile-' : '';

  const STATUSES = {
    placed: 'Placed', paid: 'Paid', shipped: 'Shipped', delivered: 'Delivered',
    completed: 'Completed', cancelled: 'Cancelled', return_requested: 'Return requested', refunded: 'Refunded'
  };

  // ==========================================
  // 2. Order list
  // ==========================================
  async function loadOrders() {
    const { data, error } = await client
      .from('orders')
      .select('order_id, placed_at, order_status, order_total, payment_method')
      .order('placed_at', { ascending: false })
      .limit(50);
    orderList.removeAttribute('aria-busy');
    if (error) {
      orderList.innerHTML = '<p class="account-note">Orders could not load. Refresh the page to try again.</p>';
      return;
    }
    if (!data || data.length === 0) {
      orderList.innerHTML = `<p class="account-note">No orders yet.</p><a href="${pagePrefix}shop.html" class="text-link">Start shopping</a>`;
      return;
    }
    orderList.innerHTML = `
      <ul class="order-list">
        ${data.map((o) => {
          const placed = new Date(o.placed_at).toLocaleDateString('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' });
          return `
            <li class="order-row">
              <a href="${pagePrefix}confirmation.html?order=${o.order_id}&amp;from=orders" class="order-link">Order #${o.order_id}</a>
              <span class="order-date">${escapeHtml(placed)}</span>
              <span class="order-status">${escapeHtml(STATUSES[o.order_status] || o.order_status)}</span>
              <span class="order-total">${formatPrice(Number(o.order_total))}</span>
            </li>`;
        }).join('')}
      </ul>`;
  }

  // ==========================================
  // 3. Start
  // ==========================================
  async function start() {
    await window.villwick.accountReady;
    if (!window.villwick.user || !client) {
      location.replace(`${pagePrefix}signin.html?next=${encodeURIComponent(`${pagePrefix}orders.html`)}`);
      return;
    }
    // Row level security returns only this shopper's orders
    await loadOrders().catch(() => {
      orderList.removeAttribute('aria-busy');
      orderList.innerHTML = '<p class="account-note">Orders could not load. Refresh the page to try again.</p>';
    });
  }

  start();
});
