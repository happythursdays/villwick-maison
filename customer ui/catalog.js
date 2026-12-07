// ==========================================
// Catalog: loads products from Supabase and builds product cards
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Supabase client
  // ==========================================
  // The connection is made once in app.js
  const client = window.villwick.client;

  const { escapeHtml, formatPrice } = window.villwick;

  // ==========================================
  // 2. Product photos
  // ==========================================
  // Used until image_url is filled in the database. Close matches to each piece's type, metal and stone; Celeste Sapphire Pendant has none yet.
  // Photos live in the public Supabase Storage bucket (migration 0025)
  const PHOTO_FOLDER = `${VILLWICK_CONFIG.supabaseUrl}/storage/v1/object/public/product-photos/`;
  const PRODUCT_PHOTOS = {
    'Solene Solitaire Ring': 'web-solene-solitaire-ring.jpg',
    'Eloise Halo Ring': 'web-eloise-halo-ring.jpg',
    'Etoile Diamond Ring': 'web-etoile-diamond-ring.jpg',
    'Celeste Sapphire Ring': 'web-celeste-sapphire-ring.jpg',
    'Verde Emerald Ring': 'web-verde-emerald-ring.jpg',
    'Aube Diamond Band': 'web-3-rings.jpg',
    'Lune Signet Ring': 'web-lune-signet-ring.jpg',
    'Fil Stacking Ring': 'web-fil-stacking-ring.jpg',
    'Perle Pearl Ring': 'web-perle-pearl-ring.jpg',
    'Petite Silver Ring': 'web-petite-silver-ring.jpg',
    'Aria Silver Pearl Ring': 'web-aria-silver-pearl-ring.jpg',
    'Rosalie Heart Ring': 'web-rosalie-heart-ring.jpg',
    'Etoile Diamond Pendant': 'web-etoile-diamond-pendant.jpg',
    'Fil Chain Necklace': 'web-fil-chain-necklace.jpg',
    'Perle Pearl Pendant': 'web-perle-pearl-pendant.jpg',
    'Lune Crescent Pendant': 'web-lune-crescent-pendant.jpg',
    'Silver Chain Necklace': 'web-silver-chain-necklace.jpg',
    'Rosalie Heart Pendant': 'web-rosalie-heart-pendant.jpg',
    'Mother and Child Pendant': 'web-mother-and-child-pendant.jpg',
    'Noel Snowflake Pendant': 'web-noel-snowflake-pendant.jpg',
    'Riviere Diamond Necklace': 'web-riviere-diamond-necklace.jpg',
    'Fil Stud Earrings': 'web-fil-stud-earrings.jpg',
    'Etoile Diamond Studs': 'web-etoile-diamond-studs.jpg',
    'Perle Drop Earrings': 'web-perle-drop-earrings.jpg',
    'Fil Mini Hoop Earrings': 'web-fil-mini-hoop-earrings.jpg',
    'Silver Hoop Earrings': 'web-silver-hoop-earrings.jpg',
    'Silver Pearl Studs': 'web-silver-pearl-studs.jpg',
    'Celeste Sapphire Studs': 'web-celeste-sapphire-studs.jpg',
    'Aurore Chandelier Earrings': 'web-aurore-chandelier-earrings.jpg',
    'Rosalie Heart Studs': 'web-rosalie-heart-studs.jpg',
    'Bloom Pearl Earrings': 'web-bloom-pearl-earrings.jpg',
    'Fil Chain Bracelet': 'web-fil-chain-bracelet.jpg',
    'Riviere Tennis Bracelet': 'web-riviere-tennis-bracelet.jpg',
    'Lune Cuff': 'web-lune-cuff.jpg',
    'Perle Pearl Bracelet': 'web-perle-pearl-bracelet.jpg',
    'Silver Chain Bracelet': 'web-silver-chain-bracelet.jpg',
    'Noel Charm Bracelet': 'web-noel-charm-bracelet.jpg',
    'Noel Diamond Bangle': 'web-noel-diamond-bangle.jpg',
    'Lune Bangle': 'web-lune-bangle.jpg'
  };

  function photoFor(product) {
    if (product.image_url) return product.image_url;
    const file = PRODUCT_PHOTOS[product.name];
    return file ? encodeURI(PHOTO_FOLDER + file) : null;
  }

  // ==========================================
  // 3. Load the catalog once per page
  // ==========================================
  let catalogPromise = null;

  function loadCatalog() {
    if (!catalogPromise) catalogPromise = fetchCatalog();
    return catalogPromise;
  }

  async function fetchCatalog() {
    if (!client) {
      throw new Error('Add the Supabase address and public key to config.js.');
    }

    const [cats, cols, prods, vars, sets, setItems] = await Promise.all([
      client.from('categories').select('category_id, name'),
      client.from('collections').select('collection_id, name'),
      client.from('products').select('product_id, sku_base, name, description, category_id, collection_id, metal, primary_stone, stone_note, price_tier, image_url').order('product_id'),
      client.from('product_variants').select('variant_id, product_id, size_label, list_price').order('variant_id'),
      client.from('bundles').select('bundle_id, name, discount_pct'),
      client.from('bundle_items').select('bundle_id, product_id')
    ]);

    for (const result of [cats, cols, prods, vars, sets, setItems]) {
      if (result.error) throw result.error;
    }

    return buildProducts(cats.data, cols.data, prods.data, vars.data, sets.data, setItems.data);
  }

  // Joins the tables into one simple list the pages can filter
  function buildProducts(categories, collections, products, variants, sets, setItems) {
    const categoryName = new Map(categories.map((c) => [c.category_id, c.name]));
    const collectionName = new Map(collections.map((c) => [c.collection_id, c.name]));
    // Sets are stored as "Celeste Set", the pages only need "Celeste"
    const setName = new Map(sets.map((s) => [s.bundle_id, s.name.replace(/\s+set$/i, '')]));

    const variantsByProduct = new Map();
    for (const v of variants) {
      if (!variantsByProduct.has(v.product_id)) variantsByProduct.set(v.product_id, []);
      variantsByProduct.get(v.product_id).push({ id: v.variant_id, size: v.size_label, price: Number(v.list_price) });
    }

    const setByProduct = new Map();
    for (const item of setItems) {
      setByProduct.set(item.product_id, setName.get(item.bundle_id));
    }

    return products.map((p) => {
      const sizes = variantsByProduct.get(p.product_id) || [];
      const prices = sizes.map((v) => v.price);
      return {
        id: p.product_id,
        sku: p.sku_base,
        name: p.name,
        description: p.description,
        stoneNote: p.stone_note,
        sizes,
        category: categoryName.get(p.category_id),
        collection: collectionName.get(p.collection_id),
        metal: p.metal,
        stone: p.primary_stone,
        tier: p.price_tier,
        imageUrl: photoFor(p),
        set: setByProduct.get(p.product_id) || null,
        price: prices.length ? Math.min(...prices) : null,
        hasPriceRange: prices.length > 1 && Math.min(...prices) !== Math.max(...prices)
      };
    });
  }

  // ==========================================
  // 4. Product card markup
  // ==========================================
  function productMeta(p) {
    const stone = p.stone && p.stone !== 'None' ? p.stone.toLowerCase() : '';
    return stone ? `${p.metal}, ${stone}` : p.metal;
  }

  function productBadge(p) {
    if (p.set) return `${p.set} set`;
    if (p.collection && p.collection !== 'Everyday') return p.collection;
    return '';
  }

  function productCard(p, options = {}) {
    const link = `product.html?id=${p.id}`;
    const name = escapeHtml(p.name);
    const badge = options.hideBadge ? '' : productBadge(p);
    const photo = p.imageUrl ? `<img src="${escapeHtml(p.imageUrl)}" alt="" loading="lazy">` : '';
    const price = p.price == null ? '' : `${p.hasPriceRange ? 'From ' : ''}${formatPrice(p.price)}`;
    const hidden = options.hidden ? ' tabindex="-1"' : '';

    return `
      <article class="card"${options.hidden ? ' aria-hidden="true"' : ''}>
        <div class="photo card-photo${options.square ? ' is-square' : ''}">
          ${photo}
          ${badge ? `<span class="card-badge">${escapeHtml(badge)}</span>` : ''}
        </div>
        <div class="card-info">
          <h3 class="card-name"><a href="${link}"${hidden}>${name}</a></h3>
          <span class="card-meta">${escapeHtml(productMeta(p))}</span>
          ${price ? `<span class="card-price">${price}</span>` : ''}
        </div>
      </article>`;
  }

  // Grey stand-in cards shown while the catalog loads
  function skeletonCards(count, options = {}) {
    const card = `
      <div class="card skeleton-card" aria-hidden="true">
        <div class="skeleton card-photo${options.square ? ' is-square' : ''}"></div>
        <div class="skeleton skeleton-line"></div>
        <div class="skeleton skeleton-line is-short"></div>
      </div>`;
    return card.repeat(count);
  }

  // Shoppers get a plain message; the technical reason goes to the console
  function errorMessage(err) {
    console.warn('Catalog could not load:', err && err.message ? err.message : err);
    return `
      <div class="notice" role="alert">
        <h2>The collection could not be loaded</h2>
        <p>Check the connection, then refresh the page.</p>
      </div>`;
  }

  window.villwick.loadCatalog = loadCatalog;
  window.villwick.productCard = productCard;
  window.villwick.productMeta = productMeta;
  window.villwick.errorMessage = errorMessage;
  window.villwick.skeletonCards = skeletonCards;
});
