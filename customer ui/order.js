// Order math shared by the cart and checkout pages. Mirrors app.place_order in
// supabase/migrations/0015_checkout.sql, which has the final say on every total.
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Order rules
  // ==========================================
  // Same values as the Shipping page and simulator/config/assumptions.yaml
  const RULES = { shippingFee: 250, freeShippingFrom: 10000, vatRate: 0.12 };

  const round2 = (n) => Math.round(n * 100) / 100;

  // ==========================================
  // 2. Sets that are on sale today
  // ==========================================
  async function loadSets() {
    const { client } = window.villwick;
    if (!client) return [];
    try {
      const [bundles, items] = await Promise.all([
        client.from('bundles').select('bundle_id, name, discount_pct, is_active, start_date, end_date'),
        client.from('bundle_items').select('bundle_id, product_id')
      ]);
      if (bundles.error || items.error) return [];
      const today = new Date().toISOString().slice(0, 10);
      return (bundles.data || [])
        .filter((b) => b.is_active !== false
          && (!b.start_date || b.start_date <= today)
          && (!b.end_date || b.end_date >= today))
        .map((b) => ({
          id: b.bundle_id,
          name: b.name,
          pct: Number(b.discount_pct),
          products: (items.data || []).filter((i) => i.bundle_id === b.bundle_id).map((i) => i.product_id)
        }))
        .filter((b) => b.products.length > 0);
    } catch (e) {
      return [];
    }
  }

  // ==========================================
  // 3. Totals
  // ==========================================
  // items: [{ variant_id, product_id, price, qty }], already checked for availability
  function orderTotals(items, sets, withVat) {
    const lines = items.map((i) => ({ ...i, setId: null, setDiscount: 0 }));

    // A set counts when every piece is in the cart; the cheapest size of each piece is used
    (sets || []).forEach((set) => {
      const picks = set.products.map((pid) => lines
        .filter((l) => Number(l.product_id) === Number(pid) && l.setId === null)
        .sort((a, b) => a.price - b.price)[0]);
      if (picks.some((p) => !p)) return;
      const count = Math.min(...picks.map((p) => p.qty));
      picks.forEach((p) => {
        p.setId = set.id;
        p.setName = set.name;
        p.setDiscount = round2(p.price * count * set.pct);
      });
    });

    const subtotal = round2(lines.reduce((s, l) => s + l.price * l.qty, 0));
    const discount = round2(lines.reduce((s, l) => s + l.setDiscount, 0));
    const net = round2(subtotal - discount);
    const shipping = net >= RULES.freeShippingFrom ? 0 : RULES.shippingFee;
    const tax = withVat ? round2(net * RULES.vatRate) : 0;
    const setNames = [...new Set(lines.filter((l) => l.setId).map((l) => l.setName))];

    return {
      lines, subtotal, discount, net, shipping, tax, setNames,
      total: round2(net + shipping + tax),
      toFreeShipping: Math.max(0, RULES.freeShippingFrom - net)
    };
  }

  window.villwick.orderRules = RULES;
  window.villwick.loadSets = loadSets;
  window.villwick.orderTotals = orderTotals;
});
