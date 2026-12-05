// Tests for the rule-based Analytics text. Run from the admin folder with Node 18 or later:
//   node --test analytics-text.test.js
// No install is needed; node:test and node:assert come with Node.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// analytics-text.js runs inside DOMContentLoaded, so a stand-in document runs it at once
globalThis.window = globalThis;
globalThis.document = { addEventListener: (event, run) => run() };
require(path.join(__dirname, 'analytics-text.js'));
const text = globalThis.villwickText;

const period = { has_data: true, months: 6, from: '2026-05-01', to: '2026-10-31' };

function summary(overrides = {}) {
  return {
    period,
    now: {
      revenue: 3_600_000, orders: 300, viewed: 10000, added_to_cart: 1000, began_checkout: 450,
      purchased: 300, conversion: 3.0, abandonment: 55, pending_revenue: 0
    },
    before: { revenue: 3_000_000, orders: 280, conversion: 2.5, abandonment: 54 },
    trend: [{ month: '2026-05-01', revenue: 600000, promotions: null }],
    sets: [],
    devices: [],
    ...overrides
  };
}

// ==========================================
// 1. Formats
// ==========================================
test('money formats', () => {
  assert.equal(text.moneyShort(36_675_337.5), '₱36.7M');
  assert.equal(text.moneyShort(1_180_500), '₱1.18M');
  assert.equal(text.moneyShort(980_000), '₱980K');
  assert.equal(text.moneyShort(-212_000), '−₱212K');
  assert.equal(text.moneyShort(null), '–');
  assert.equal(text.money(108828.89), '₱108,829');
});

test('month names ignore time zones', () => {
  assert.equal(text.monthName('2026-05-01'), 'May 2026');
  assert.equal(text.rangeLabel('2026-05-01', '2026-10-31'), 'May to Oct 2026');
  assert.equal(text.rangeLabel('2025-11-01', '2026-04-30'), 'Nov 2025 to Apr 2026');
});

test('change is null without a fair base', () => {
  assert.equal(text.change(10, 0), null);
  assert.equal(text.change(10, null), null);
  assert.equal(text.change(12, 10), 20);
  assert.equal(text.pointChange(2.33, 2.7).toFixed(2), '-0.37');
});

// ==========================================
// 2. Summary rules
// ==========================================
test('revenue rise is reported with its size', () => {
  const notes = text.summaryNotes(summary(), 'previous');
  assert.ok(notes.includes('Revenue is 20% above the 6 months before.'));
});

test('small changes read as level', () => {
  const notes = text.summaryNotes(summary({ before: { revenue: 3_550_000 } }), 'previous');
  assert.match(notes.join(' '), /about level with the 6 months before/);
});

test('promotions turn the revenue change into an association', () => {
  const notes = text.summaryNotes(summary({
    trend: [{ month: '2026-06-01', revenue: 1, promotions: 'Midyear Sale 2026' }]
  }), 'last_year');
  const line = notes.find((n) => n.startsWith('Revenue'));
  assert.match(line, /the same months last year/);
  assert.match(line, /Midyear Sale 2026 ran in this period/);
  assert.match(line, /association, not proof of cause/);
});

test('no comparison states the amount only', () => {
  const notes = text.summaryNotes(summary({ before: null }), 'none');
  assert.ok(notes.includes('Revenue for May to Oct 2026 is ₱3.6M.'));
});

test('the funnel note names the weakest step', () => {
  const notes = text.summaryNotes(summary(), 'previous');
  assert.ok(notes.includes('The largest drop is between Product view and Add to cart. Fewer than half (10%) of sessions at Product view reach the next step.'));
});

test('rate changes need a meaningful move', () => {
  const notes = text.summaryNotes(summary(), 'previous');
  assert.ok(notes.includes('Conversion moved from 2.50% to 3.00%.'));
  assert.ok(!notes.join(' ').includes('cart abandonment moved'));
});

test('sets with too few orders are skipped', () => {
  const few = text.summaryNotes(summary({ sets: [{ set_name: 'Perle Set', set_orders: 3, orders: 5 }] }), 'previous');
  assert.ok(!few.join(' ').includes('Perle'));
  const enough = text.summaryNotes(summary({
    sets: [{ set_name: 'Perle Set', set_orders: 7, orders: 47 }, { set_name: 'Etoile Set', set_orders: 4, orders: 18 }]
  }), 'previous');
  assert.ok(enough.includes('The Etoile set sells as a full set in 22% of the orders that include its pieces.'));
});

test('a small sample is flagged first', () => {
  const notes = text.summaryNotes(summary({ now: { ...summary().now, orders: 4 } }), 'previous');
  assert.equal(notes[0], 'Only 4 completed orders match these filters, so the percentages can swing widely.');
});

test('pending revenue is mentioned', () => {
  const notes = text.summaryNotes(summary({ now: { ...summary().now, pending_revenue: 1_180_500 } }), 'previous');
  assert.match(notes.join(' '), /₱1.18M from recent deliveries is still inside the 7-day return window/);
});

test('empty data says so', () => {
  assert.deepEqual(text.summaryNotes({ period: { has_data: false } }), ['No data matches this choice yet.']);
});

test('never more than five notes', () => {
  const busy = summary({
    now: { ...summary().now, orders: 12, pending_revenue: 5000, abandonment: 70 },
    sets: [{ set_name: 'Perle Set', set_orders: 7, orders: 47 }],
    devices: [{ device: 'mobile', orders: 40 }, { device: 'desktop', orders: 5 }]
  });
  assert.ok(text.summaryNotes(busy, 'previous').length <= 5);
});

// ==========================================
// 3. Sales rules
// ==========================================
function sales(overrides = {}) {
  return {
    period,
    now: {
      revenue: 1_000_000, orders: 100, gross_sales: 1_200_000, promotion_discount: 60_000,
      set_discount: 30_000, refunds: 110_000
    },
    before: { revenue: 900_000, gross_sales: 1_000_000, promotion_discount: 20_000, set_discount: 10_000 },
    trend: [
      { month: '2026-05-01', revenue: 100_000, promotions: null },
      { month: '2026-06-01', revenue: 400_000, promotions: 'Midyear Sale 2026' }
    ],
    categories: [
      { category: 'Rings', revenue: 500_000, gross_margin: 250_000 },
      { category: 'Earrings', revenue: 300_000, gross_margin: 180_000 },
      { category: 'Bracelets', revenue: 200_000, gross_margin: 60_000 }
    ],
    sets: [{ set_name: 'Perle Set', set_revenue: 25_000, single_revenue: 75_000 }],
    ...overrides
  };
}

test('sales notes cover category, margin, discounts and the best month', () => {
  const notes = text.salesNotes(sales(), 'previous');
  assert.ok(notes.includes('Rings bring in 50% of revenue.'));
  assert.ok(notes.includes('Earrings keep the highest gross margin (60%) and Bracelets the lowest (30%).'));
  assert.ok(notes.includes('Discounts took 7.5% of gross sales, against 3.0% in the 6 months before.'));
  assert.equal(notes.length, 5);
});

test('close margins are not ranked', () => {
  const notes = text.salesNotes(sales({
    categories: [
      { category: 'Earrings', revenue: 100, gross_margin: 58 },
      { category: 'Rings', revenue: 100, gross_margin: 57 }
    ]
  }), 'previous');
  assert.ok(notes.includes('Gross margin is similar across categories, between 57% and 58%.'));
});

test('best month mentions an overlapping promotion as an association', () => {
  const notes = text.salesNotes(sales({ before: null, categories: [] }), 'none');
  assert.ok(notes.includes('Jun 2026 was the strongest month at ₱400K. It overlapped Midyear Sale 2026, an association only.'));
  assert.ok(notes.includes('Of the revenue from set pieces, 25% came from full sets bought together.'));
});

test('refunds show only when they are large', () => {
  const notes = text.salesNotes(sales({ before: null, categories: [], trend: [], sets: [] }), 'none');
  assert.ok(notes.includes('Refunds took back 9.2% of gross sales.'));
  const small = text.salesNotes(sales({ now: { ...sales().now, refunds: 1000 } }), 'none');
  assert.ok(!small.join(' ').includes('Refunds'));
});
