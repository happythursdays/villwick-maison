// Number formats and the rule-based "What the data says" text for the Analytics page.
// Every sentence comes from a fixed template filled with the numbers; nothing is written by AI.
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Number and date formats
  // ==========================================
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);

  const money = (value) => (isNumber(value)
    ? `₱${Math.round(value).toLocaleString('en-PH')}`
    : '–');

  // ₱36.7M and ₱980K for cards and chart labels
  const moneyShort = (value) => {
    if (!isNumber(value)) return '–';
    const sign = value < 0 ? '−' : '';
    const size = Math.abs(value);
    if (size >= 1e6) return `${sign}₱${(size / 1e6).toFixed(size >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')}M`;
    if (size >= 1e3) return `${sign}₱${Math.round(size / 1e3)}K`;
    return `${sign}₱${Math.round(size)}`;
  };

  const capitalize = (word) => (word ? word[0].toUpperCase() + word.slice(1) : '');

  const count = (value) => (isNumber(value) ? Math.round(value).toLocaleString('en-PH') : '–');

  const pct = (value, digits = 1) => (isNumber(value) ? `${value.toFixed(digits)}%` : '–');

  // Dates arrive as YYYY-MM-DD; reading the parts avoids time zone shifts
  const dateParts = (text) => String(text).split('-').map(Number);
  const monthName = (text, withYear = true) => {
    const [year, month] = dateParts(text);
    return withYear ? `${MONTHS[month - 1]} ${year}` : MONTHS[month - 1];
  };

  const dayName = (text) => {
    const [year, month, day] = dateParts(text);
    return `${day} ${MONTHS[month - 1]} ${year}`;
  };

  const rangeLabel = (from, to) => {
    if (!from || !to) return '';
    const [fy] = dateParts(from);
    const [ty] = dateParts(to);
    if (monthName(from) === monthName(to)) return monthName(from);
    return fy === ty ? `${monthName(from, false)} to ${monthName(to)}` : `${monthName(from)} to ${monthName(to)}`;
  };

  // ==========================================
  // 2. Changes between two periods
  // ==========================================
  // Percent change, or null when there is nothing fair to compare with
  const change = (now, before) => (isNumber(now) && isNumber(before) && before !== 0
    ? ((now - before) / Math.abs(before)) * 100
    : null);

  // Difference in percentage points, for rates
  const pointChange = (now, before) => (isNumber(now) && isNumber(before) ? now - before : null);

  const compareLabel = (period, compare) => {
    if (compare === 'last_year') return 'the same months last year';
    const months = period?.months;
    return months === 1 ? 'the month before' : `the ${months} months before`;
  };

  // Short list of names: "A", "A and B", "A, B and 2 more"
  const nameList = (names) => {
    const unique = [...new Set(names)];
    if (unique.length <= 2) return unique.join(' and ');
    return `${unique.slice(0, 2).join(', ')} and ${unique.length - 2} more`;
  };

  const promotionsIn = (trend) => (trend || [])
    .flatMap((month) => (month.promotions ? month.promotions.split(', ') : []));

  // ==========================================
  // 3. Shared sentences
  // ==========================================
  const SMALL_SAMPLE = 30;

  function sampleNote(orders) {
    if (!isNumber(orders) || orders >= SMALL_SAMPLE) return null;
    if (orders === 0) return 'No completed orders match these filters yet.';
    return `Only ${count(orders)} completed ${orders === 1 ? 'order matches' : 'orders match'} these filters, so the percentages can swing widely.`;
  }

  function revenueNote(data, compare) {
    const now = data.now?.revenue;
    const before = data.before?.revenue;
    const promos = promotionsIn(data.trend);
    const promoText = promos.length
      ? ` ${nameList(promos)} ran in this period, so any link to the change is an association, not proof of cause.`
      : '';
    const diff = change(now, before);
    if (diff === null) {
      return `Revenue for ${rangeLabel(data.period.from, data.period.to)} is ${moneyShort(now)}.`;
    }
    if (Math.abs(diff) < 3) {
      return `Revenue is about level with ${compareLabel(data.period, compare)} (${moneyShort(now)} against ${moneyShort(before)}).${promoText}`;
    }
    return `Revenue is ${Math.abs(diff).toFixed(0)}% ${diff > 0 ? 'above' : 'below'} ${compareLabel(data.period, compare)}.${promoText}`;
  }

  function pendingNote(now) {
    if (!isNumber(now?.pending_revenue) || now.pending_revenue <= 0) return null;
    return `${moneyShort(now.pending_revenue)} from recent deliveries is still inside the 7-day return window and is not counted yet.`;
  }

  // ==========================================
  // 4. Summary view
  // ==========================================
  const FUNNEL_STEPS = [
    { key: 'viewed', label: 'Product view' },
    { key: 'added_to_cart', label: 'Add to cart' },
    { key: 'began_checkout', label: 'Checkout started' },
    { key: 'purchased', label: 'Purchase completed' }
  ];

  function funnelNote(now) {
    if (!now || !(now.viewed > 0)) return null;
    let worst = null;
    for (let i = 1; i < FUNNEL_STEPS.length; i += 1) {
      const from = now[FUNNEL_STEPS[i - 1].key];
      const to = now[FUNNEL_STEPS[i].key];
      if (!(from > 0)) continue;
      const rate = (to / from) * 100;
      if (!worst || rate < worst.rate) worst = { rate, from: FUNNEL_STEPS[i - 1].label, to: FUNNEL_STEPS[i].label };
    }
    if (!worst) return null;
    const share = worst.rate < 50 ? `Fewer than half (${pct(worst.rate, 0)})` : `${pct(worst.rate, 0)}`;
    return `The largest drop is between ${worst.from} and ${worst.to}. ${share} of sessions at ${worst.from} reach the next step.`;
  }

  function rateNote(data) {
    const conv = pointChange(data.now?.conversion, data.before?.conversion);
    const cart = pointChange(data.now?.abandonment, data.before?.abandonment);
    const parts = [];
    if (conv !== null && Math.abs(conv) >= 0.2) {
      parts.push(`conversion moved from ${pct(data.before.conversion, 2)} to ${pct(data.now.conversion, 2)}`);
    }
    if (cart !== null && Math.abs(cart) >= 3) {
      parts.push(`cart abandonment moved from ${pct(data.before.abandonment)} to ${pct(data.now.abandonment)}`);
    }
    if (!parts.length) return null;
    const text = parts.join(', and ');
    return `${text[0].toUpperCase()}${text.slice(1)}.`;
  }

  function setNote(sets) {
    // Only sets with enough orders to say something
    const usable = (sets || []).filter((set) => set.orders >= 10);
    if (!usable.length) return null;
    const best = usable.reduce((a, b) => (b.set_orders / b.orders > a.set_orders / a.orders ? b : a));
    const share = (best.set_orders / best.orders) * 100;
    if (share === 0) return 'No set was bought as a full set in this period; set pieces sold one at a time.';
    return `The ${best.set_name.replace(/ Set$/, '')} set sells as a full set in ${pct(share, 0)} of the orders that include its pieces.`;
  }

  function deviceNote(devices) {
    const total = (devices || []).reduce((sum, d) => sum + d.orders, 0);
    if (total < SMALL_SAMPLE) return null;
    const top = devices[0];
    const share = (top.orders / total) * 100;
    if (share < 50) return null;
    return `${top.device[0].toUpperCase()}${top.device.slice(1)} accounts for ${pct(share, 0)} of completed orders.`;
  }

  function summaryNotes(data, compare) {
    if (!data?.period?.has_data) return ['No data matches this choice yet.'];
    const notes = [
      sampleNote(data.now?.orders),
      revenueNote(data, compare),
      funnelNote(data.now),
      rateNote(data),
      setNote(data.sets),
      deviceNote(data.devices),
      pendingNote(data.now)
    ].filter(Boolean);
    return notes.slice(0, 5);
  }

  // ==========================================
  // 5. Sales view
  // ==========================================
  function categoryNote(categories, revenue) {
    if (!categories?.length || !(revenue > 0)) return null;
    const top = categories[0];
    return `${top.category} bring in ${pct((top.revenue / revenue) * 100, 0)} of revenue.`;
  }

  function marginNote(categories) {
    const withMargin = (categories || []).filter((c) => c.revenue > 0);
    if (withMargin.length < 2) return null;
    const rate = (c) => (c.gross_margin / c.revenue) * 100;
    const sorted = [...withMargin].sort((a, b) => rate(b) - rate(a));
    const high = sorted[0];
    const low = sorted[sorted.length - 1];
    // A gap under 5 points is not worth a ranking
    if (rate(high) - rate(low) < 5) {
      return `Gross margin is similar across categories, between ${pct(rate(low), 0)} and ${pct(rate(high), 0)}.`;
    }
    return `${high.category} keep the highest gross margin (${pct(rate(high), 0)}) and ${low.category} the lowest (${pct(rate(low), 0)}).`;
  }

  function discountNote(now, before, period, compare) {
    if (!(now?.gross_sales > 0)) return null;
    const share = ((now.promotion_discount + now.set_discount) / now.gross_sales) * 100;
    let text = `Discounts took ${pct(share)} of gross sales`;
    if (before?.gross_sales > 0) {
      const old = ((before.promotion_discount + before.set_discount) / before.gross_sales) * 100;
      text += `, against ${pct(old)} in ${compareLabel(period, compare)}`;
    }
    return `${text}.`;
  }

  function refundNote(now) {
    if (!(now?.gross_sales > 0)) return null;
    const share = (now.refunds / now.gross_sales) * 100;
    if (share < 5) return null;
    return `Refunds took back ${pct(share)} of gross sales.`;
  }

  function bestMonthNote(trend) {
    const months = (trend || []).filter((m) => m.revenue > 0);
    if (months.length < 2) return null;
    const best = months.reduce((a, b) => (b.revenue > a.revenue ? b : a));
    const promo = best.promotions ? ` It overlapped ${nameList(best.promotions.split(', '))}, an association only.` : '';
    return `${monthName(best.month)} was the strongest month at ${moneyShort(best.revenue)}.${promo}`;
  }

  function setShareNote(sets) {
    const setRevenue = (sets || []).reduce((sum, s) => sum + s.set_revenue, 0);
    const total = (sets || []).reduce((sum, s) => sum + s.set_revenue + s.single_revenue, 0);
    if (!(total > 0)) return null;
    return `Of the revenue from set pieces, ${pct((setRevenue / total) * 100, 0)} came from full sets bought together.`;
  }

  function salesNotes(data, compare) {
    if (!data?.period?.has_data) return ['No data matches this choice yet.'];
    const notes = [
      sampleNote(data.now?.orders),
      revenueNote(data, compare),
      categoryNote(data.categories, data.now?.revenue),
      marginNote(data.categories),
      discountNote(data.now, data.before, data.period, compare),
      bestMonthNote(data.trend),
      setShareNote(data.sets),
      refundNote(data.now)
    ].filter(Boolean);
    return notes.slice(0, 5);
  }


  // ==========================================
  // 6. Funnel and carts view
  // ==========================================
  const rate = (part, whole) => (whole > 0 ? (part / whole) * 100 : null);
  const DEVICE_NAMES = { mobile: 'mobile', desktop: 'desktop', tablet: 'tablet' };
  const STEP_NAMES = { cart_review: 'cart review', shipping: 'shipping details', payment: 'payment', review: 'review', purchased: 'purchase' };
  const BAND_NAMES = {
    '1: under 10,000': 'under ₱10,000',
    '2: 10,000 to 30,000': '₱10,000 to ₱30,000',
    '3: 30,000 to 80,000': '₱30,000 to ₱80,000',
    '4: 80,000 and over': '₱80,000 and over'
  };

  function deviceGapNote(devices) {
    const usable = (devices || []).filter((d) => d.viewed >= 200);
    if (usable.length < 2) return null;
    const conv = (d) => rate(d.purchased, d.viewed);
    const sorted = [...usable].sort((a, b) => conv(b) - conv(a));
    const high = sorted[0];
    const low = sorted[sorted.length - 1];
    if (conv(high) - conv(low) < 0.5) return null;
    return `${capitalize(high.device)} converts at ${pct(conv(high), 2)} and ${low.device} at ${pct(conv(low), 2)}.`;
  }

  function checkoutNote(checkout) {
    if (!checkout || !(checkout.decided > 0)) return null;
    const steps = ['cart_review', 'shipping', 'payment', 'review', 'purchased'];
    let worst = null;
    for (let i = 1; i < steps.length; i += 1) {
      const lost = checkout[steps[i - 1]] - checkout[steps[i]];
      if (!worst || lost > worst.lost) worst = { lost, after: steps[i - 1] };
    }
    const share = rate(checkout.abandoned, checkout.decided);
    let text = `${pct(share, 0)} of checkouts ended without a purchase`;
    if (worst && worst.lost > 0) text += `; the most stopped at ${STEP_NAMES[worst.after]}`;
    return `${text}.`;
  }

  function signinNote(signin) {
    if (!signin || !(signin.prompted >= 20)) return null;
    let text = `${pct(rate(signin.dropped, signin.prompted), 0)} of guests asked to sign in at checkout left without signing in or signing up`;
    const devices = (signin.by_device || []).filter((d) => d.prompted >= 20);
    if (devices.length >= 2) {
      const worst = devices.reduce((a, b) => (rate(b.dropped, b.prompted) > rate(a.dropped, a.prompted) ? b : a));
      const best = devices.reduce((a, b) => (rate(b.dropped, b.prompted) < rate(a.dropped, a.prompted) ? b : a));
      if (rate(worst.dropped, worst.prompted) - rate(best.dropped, best.prompted) >= 5) {
        text += `, most often on ${DEVICE_NAMES[worst.device] || worst.device}`;
      }
    }
    return `${text}.`;
  }

  function bandNote(bands) {
    const usable = (bands || []).filter((b) => b.decided >= 30);
    if (usable.length < 2) return null;
    const first = usable[0];
    const last = usable[usable.length - 1];
    const a = rate(first.abandoned, first.decided);
    const b = rate(last.abandoned, last.decided);
    if (Math.abs(a - b) < 5) return `Cart abandonment is similar across cart values, about ${pct((a + b) / 2, 0)}.`;
    return `Carts of ${BAND_NAMES[last.band] || last.band} are abandoned ${pct(b, 0)} of the time, against ${pct(a, 0)} for carts ${BAND_NAMES[first.band] || first.band}.`;
  }

  function recoveryNote(recovery) {
    if (!recovery || !(recovery.abandoned > 0)) return null;
    if (recovery.recovered === 0) return 'No abandoned cart led to an order by the same customer within 7 days.';
    return `${pct(rate(recovery.recovered, recovery.abandoned))} of abandoned carts led to an order within 7 days.`;
  }

  function funnelTabNotes(data) {
    if (!data?.period?.has_data) return ['No data matches this choice yet.'];
    const visits = data.visits || {};
    const notes = [
      data.now?.viewed > 0 && data.now.viewed < 100 ? `Only ${count(data.now.viewed)} visits viewed a product, so the percentages can swing widely.` : null,
      funnelNote(data.now),
      deviceGapNote(visits.devices),
      checkoutNote(data.checkout),
      signinNote(visits.signin),
      bandNote(data.bands),
      recoveryNote(data.recovery)
    ].filter(Boolean);
    return notes.slice(0, 5);
  }

  // ==========================================
  // 7. Products view
  // ==========================================
  const MIN_VIEWS = 100;

  function productNotes(data) {
    if (!data?.period?.has_data) return ['No data matches this choice yet.'];
    const products = data.products || [];
    const total = products.reduce((sum, p) => sum + p.revenue, 0);
    const notes = [];
    if (total > 0) {
      const top = products.reduce((a, b) => (b.revenue > a.revenue ? b : a));
      notes.push(`${top.product_name} brings in ${pct(rate(top.revenue, total), 0)} of product revenue.`);
    }
    const viewed = products.filter((p) => p.viewed >= MIN_VIEWS);
    if (viewed.length >= 2) {
      const toCart = (p) => rate(p.added, p.viewed);
      const sorted = [...viewed].sort((a, b) => toCart(b) - toCart(a));
      notes.push(`${sorted[0].product_name} turns the most viewing visits into carts (${pct(toCart(sorted[0]))}) and ${sorted[sorted.length - 1].product_name} the fewest (${pct(toCart(sorted[sorted.length - 1]))}), among products with at least ${MIN_VIEWS} viewing visits.`);
    }
    const unsold = products.filter((p) => p.viewed >= MIN_VIEWS && p.units === 0).length;
    if (unsold > 0) notes.push(`${count(unsold)} ${unsold === 1 ? 'product was' : 'products were'} viewed in at least ${MIN_VIEWS} visits but had no completed sale.`);
    const saved = (data.wishlist || []).reduce((sum, w) => sum + w.saved, 0);
    const bought = (data.wishlist || []).reduce((sum, w) => sum + w.bought, 0);
    if (saved >= 20) {
      notes.push(`${pct(rate(bought, saved), 0)} of wishlist saves were bought by the same customer within 30 days. A low share is a question to investigate, not proof of a price or trust problem.`);
    }
    const ring = data.with_ring;
    if (ring && ring.orders >= 10) {
      notes.push(`${pct(rate(ring.pendant, ring.orders), 0)} of orders with a set ring also held the pendant of the same set.`);
    }
    return notes.slice(0, 5);
  }

  // ==========================================
  // 8. Pricing view
  // ==========================================
  function pricingNotes(data) {
    if (!data?.period?.has_data) return ['No data matches this choice yet.'];
    const notes = [];
    const months = (data.months || []).filter((m) => m.margin_pct !== null && m.margin_pct !== undefined);
    if (months.length >= 2) {
      const low = months.reduce((a, b) => (b.margin_pct < a.margin_pct ? b : a));
      const high = months.reduce((a, b) => (b.margin_pct > a.margin_pct ? b : a));
      let text = `Gross margin ranged from ${pct(low.margin_pct)} in ${monthName(low.month)} to ${pct(high.margin_pct)} in ${monthName(high.month)}`;
      const all = data.months || [];
      const index = all.findIndex((m) => m.month === low.month);
      if (index >= 0 && all[index + 1] && all[index + 1].increases > 0) text += '; the lowest month came just before a list-price increase';
      notes.push(`${text}.`);
    }
    const ups = (data.repricings || []).filter((r) => r.increases > 0 && r.days_before > 0 && r.days_after > 0 && r.units_before > 0);
    if (ups.length) {
      const changes = ups.map((r) => change(r.units_after / r.days_after, r.units_before / r.days_before));
      const average = changes.reduce((sum, c) => sum + c, 0) / changes.length;
      const overlap = ups.some((r) => r.promo_days_before > 0 || r.promo_days_after > 0);
      notes.push(`In the 30 days after a list-price increase, the repriced products sold ${Math.abs(average).toFixed(0)}% ${average < 0 ? 'fewer' : 'more'} units a day than in the 30 days before, on average over ${ups.length} ${ups.length === 1 ? 'increase' : 'increases'}.${overlap ? ' Promotions fall inside some of these windows, so this is an association, not proof of cause.' : ''}`);
    }
    const promo = (data.promo_days || []).find((d) => d.promotion);
    const other = (data.promo_days || []).find((d) => !d.promotion);
    if (promo && other && promo.days > 0 && other.days > 0) {
      notes.push(`Promotion days sold ${promo.units_per_day.toFixed(1)} units a day against ${other.units_per_day.toFixed(1)} on other days, at ${pct(promo.margin_pct)} margin against ${pct(other.margin_pct)}.`);
    }
    const tiers = data.tiers || [];
    const revenue = tiers.reduce((sum, t) => sum + t.revenue, 0);
    const units = tiers.reduce((sum, t) => sum + t.units, 0);
    if (revenue > 0 && units > 0) {
      const top = tiers.reduce((a, b) => (b.revenue > a.revenue ? b : a));
      notes.push(`${top.tier} pieces bring in ${pct(rate(top.revenue, revenue), 0)} of revenue from ${pct(rate(top.units, units), 0)} of units sold.`);
    }
    const metals = data.metals || [];
    const gold = metals.filter((m) => m.metal === 'gold');
    if (gold.length >= 2) {
      const last = gold[gold.length - 1];
      const diff = last.index - 100;
      if (Math.abs(diff) >= 1) notes.push(`Gold is ${Math.abs(diff).toFixed(0)}% ${diff > 0 ? 'above' : 'below'} its ${monthName(gold[0].month)} price per gram by ${monthName(last.month)}.`);
    }
    return notes.slice(0, 5);
  }

  window.villwickText = {
    money, moneyShort, count, pct, monthName, dayName, rangeLabel, change, pointChange, compareLabel,
    FUNNEL_STEPS, BAND_NAMES, summaryNotes, salesNotes, funnelTabNotes, productNotes, pricingNotes
  };
});
