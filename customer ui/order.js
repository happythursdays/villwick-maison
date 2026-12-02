// Order math shared by the cart and checkout pages. Mirrors app.place_order in
// supabase/migrations/0015_checkout.sql, which has the final say on every total.
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Order rules
  // ==========================================
  // Same values as the Shipping page and simulator/config/assumptions.yaml
  const RULES = { shippingFee: 250, freeShippingFrom: 10000, vatRate: 0.12 };

  const round2 = (n) => Math.round(n * 100) / 100;

  // Today's date in Manila, the same day the database uses
  function manilaToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
  }

  // ==========================================
  // 2. Sets and promotions running today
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
      const today = manilaToday();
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

  // Promotions running today, with the categories of the given products
  async function loadPromotions(productIds) {
    const { client } = window.villwick;
    if (!client || !productIds.length) return { promos: [], categories: new Map() };
    try {
      const today = manilaToday();
      const [promos, targets, products] = await Promise.all([
        client.from('promotions').select('promotion_id, name, discount_type, discount_value, start_date, end_date, min_order_value')
          .lte('start_date', today).gte('end_date', today),
        client.from('promotion_targets').select('promotion_id, category_id, product_id'),
        client.from('products').select('product_id, category_id').in('product_id', productIds)
      ]);
      if (promos.error || targets.error || products.error) return { promos: [], categories: new Map() };
      return {
        promos: (promos.data || [])
          .filter((p) => Number(p.discount_value) > 0 && p.start_date <= today && p.end_date >= today)
          .map((p) => ({
            ...p,
            targets: (targets.data || []).filter((t) => t.promotion_id === p.promotion_id)
          })),
        categories: new Map((products.data || []).map((p) => [Number(p.product_id), Number(p.category_id)]))
      };
    } catch (e) {
      return { promos: [], categories: new Map() };
    }
  }

  // Both kinds of offer, in one call
  async function loadOffers(productIds) {
    const [sets, promoInfo] = await Promise.all([loadSets(), loadPromotions(productIds)]);
    return { sets, ...promoInfo };
  }

  // ==========================================
  // 3. Totals
  // ==========================================
  // items: [{ variant_id, product_id, price, qty }], already checked for availability
  // offers: from loadOffers (an array of sets also works, for no promotions)
  function orderTotals(items, offers, withVat) {
    const sets = Array.isArray(offers) ? offers : (offers && offers.sets) || [];
    const promos = Array.isArray(offers) ? [] : (offers && offers.promos) || [];
    const categories = Array.isArray(offers) ? new Map() : (offers && offers.categories) || new Map();
    const lines = items.map((i) => ({ ...i, setId: null, setDiscount: 0, promoName: null, unitDiscount: 0 }));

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

    // Pieces not in a set get the best promotion that targets them
    lines.filter((l) => l.setId === null).forEach((l) => {
      let best = 0;
      let bestName = null;
      promos.forEach((p) => {
        if (p.min_order_value != null && subtotal < Number(p.min_order_value)) return;
        const targeted = p.targets.length === 0 || p.targets.some((t) =>
          (t.product_id != null && Number(t.product_id) === Number(l.product_id))
          || (t.category_id != null && Number(t.category_id) === categories.get(Number(l.product_id))));
        if (!targeted) return;
        const off = Math.min(l.price, p.discount_type === 'percent'
          ? round2(l.price * Number(p.discount_value))
          : round2(Number(p.discount_value)));
        if (off > best) { best = off; bestName = p.name; }
      });
      l.unitDiscount = best;
      l.promoName = bestName;
    });

    const discount = round2(lines.reduce((s, l) => s + l.setDiscount + l.unitDiscount * l.qty, 0));
    const net = round2(subtotal - discount);
    const shipping = net >= RULES.freeShippingFrom ? 0 : RULES.shippingFee;
    const tax = withVat ? round2(net * RULES.vatRate) : 0;
    const setNames = [...new Set([
      ...lines.filter((l) => l.setId).map((l) => l.setName),
      ...lines.filter((l) => l.promoName).map((l) => l.promoName)
    ])];

    return {
      lines, subtotal, discount, net, shipping, tax, setNames,
      total: round2(net + shipping + tax),
      toFreeShipping: Math.max(0, RULES.freeShippingFrom - net)
    };
  }

  window.villwick.orderRules = RULES;
  window.villwick.loadSets = loadSets;
  window.villwick.loadOffers = loadOffers;
  window.villwick.orderTotals = orderTotals;
});
