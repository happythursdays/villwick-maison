// ==========================================
// Home page (used by index.html and mobile-index.html)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Page elements
  // ==========================================
  const beltTrack = document.getElementById('beltTrack');
  const beltPause = document.getElementById('beltPause');
  const featuredLead = document.getElementById('featuredLead');
  const featuredGrid = document.getElementById('featuredGrid');
  const listForm = document.getElementById('listForm');
  const listEmail = document.getElementById('listEmail');
  const listNote = document.getElementById('listNote');

  const { loadCatalog, productCard, errorMessage } = window.villwick;

  // Picked to match the approved mockup. The first one is the large card.
  const FEATURED_NAMES = [
    'Etoile Diamond Ring',
    'Solene Solitaire Ring',
    'Perle Pearl Pendant',
    'Perle Drop Earrings',
    'Rosalie Heart Ring'
  ];
  const BELT_SIZE = 9;

  // ==========================================
  // 2. Choosing pieces
  // ==========================================
  function pickFeatured(products) {
    const byName = new Map(products.map((p) => [p.name, p]));
    const picked = FEATURED_NAMES.map((name) => byName.get(name)).filter(Boolean);
    // Fill any gap with Signature pieces so the section never looks empty
    for (const p of products) {
      if (picked.length >= FEATURED_NAMES.length) break;
      if (p.tier === 'Signature' && !picked.includes(p)) picked.push(p);
    }
    return picked;
  }

  // Takes pieces in turn from each category so the belt feels mixed, photos first
  function pickBelt(products) {
    const groups = new Map();
    const withPhotosFirst = [...products].sort((a, b) => Boolean(b.imageUrl) - Boolean(a.imageUrl));
    for (const p of withPhotosFirst) {
      if (!groups.has(p.category)) groups.set(p.category, []);
      groups.get(p.category).push(p);
    }
    const lists = [...groups.values()];
    const picked = [];
    for (let i = 0; picked.length < BELT_SIZE && lists.some((list) => list[i]); i++) {
      for (const list of lists) {
        if (list[i] && picked.length < BELT_SIZE) picked.push(list[i]);
      }
    }
    return picked;
  }

  // ==========================================
  // 3. Belt
  // ==========================================
  function showBelt(products) {
    if (!beltTrack) return;
    const pieces = pickBelt(products);
    // The second copy makes the loop seamless; screen readers skip it
    beltTrack.innerHTML =
      pieces.map((p) => productCard(p)).join('') +
      pieces.map((p) => productCard(p, { hidden: true })).join('');
    beltTrack.classList.add('is-moving');
    beltTrack.removeAttribute('aria-busy');
  }

  if (beltPause && beltTrack) {
    beltPause.addEventListener('click', () => {
      const paused = beltTrack.classList.toggle('is-paused');
      beltPause.setAttribute('aria-pressed', String(paused));
      beltPause.textContent = paused ? 'Play' : 'Pause';
    });
  }

  // ==========================================
  // 4. Featured pieces
  // ==========================================
  function showFeatured(products) {
    if (!featuredGrid) return;
    const picked = pickFeatured(products);

    if (featuredLead) {
      const [lead, ...rest] = picked;
      featuredLead.innerHTML = lead ? productCard(lead, { hideBadge: true }) : '';
      featuredGrid.innerHTML = rest.slice(0, 4).map((p) => productCard(p, { square: true })).join('');
    } else {
      featuredGrid.innerHTML = picked.slice(0, 4).map((p) => productCard(p)).join('');
    }
    featuredGrid.removeAttribute('aria-busy');
  }

  // ==========================================
  // 5. Load the catalog
  // ==========================================
  loadCatalog()
    .then((products) => {
      showBelt(products);
      showFeatured(products);
    })
    .catch((err) => {
      if (beltTrack) beltTrack.innerHTML = errorMessage(err);
      if (featuredGrid) featuredGrid.innerHTML = '';
      if (featuredLead) featuredLead.innerHTML = '';
      if (beltPause) beltPause.hidden = true;
    });

  // ==========================================
  // 6. Newsletter form
  // ==========================================
  // Sign-ups are not stored yet, so the form only checks the address
  if (listForm && listEmail && listNote) {
    listForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!listEmail.checkValidity()) {
        listNote.textContent = 'Enter a valid email address.';
        listEmail.focus();
        return;
      }
      listNote.textContent = 'Thank you. The Maison List opens soon.';
      listForm.reset();
    });
  }
});
