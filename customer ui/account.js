// Account page (desktop and mobile): profile, dark mode and password
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const accountTitle = document.getElementById('accountTitle');
  const accountEmail = document.getElementById('accountEmail');
  const profileForm = document.getElementById('profileForm');
  const profileMessage = document.getElementById('profileMessage');
  const savedAddress = document.getElementById('savedAddress');
  const savedAddressText = document.getElementById('savedAddressText');
  const themeStatus = document.getElementById('themeStatus');
  const passwordForm = document.getElementById('passwordForm');
  const passwordMessage = document.getElementById('passwordMessage');
  const passwordEmail = document.getElementById('passwordEmail');
  const accountSignOut = document.getElementById('accountSignOut');

  if (!profileForm) return;

  const { client, escapeHtml, setAccountTheme } = window.villwick;
  const isMobile = location.pathname.includes('mobile-');
  const pagePrefix = isMobile ? 'mobile-' : '';
  const themeRadios = [...document.querySelectorAll('input[name="theme"]')];

  let customerId = null;

  // ==========================================
  // 2. Helpers
  // ==========================================
  function showNote(el, html, ok) {
    if (!el) return;
    el.innerHTML = html;
    el.classList.toggle('is-ok', Boolean(ok));
    el.hidden = false;
    el.focus();
  }

  // Same field error handling as the sign-in pages (CSS :user-invalid)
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

  document.querySelectorAll('.account-form input').forEach((field) => {
    field.setAttribute('aria-invalid', 'false');
    ['blur', 'input', 'change'].forEach((type) => field.addEventListener(type, () => syncField(field)));
    field.addEventListener('invalid', () => setTimeout(() => syncField(field), 0));
  });

  function formIsReady(form) {
    if (form.checkValidity()) return true;
    form.querySelectorAll('input').forEach((field) => setTimeout(() => syncField(field), 0));
    form.reportValidity();
    return false;
  }

  document.querySelectorAll('.show-password').forEach((button) => {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    if (!input) return;
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(show));
      button.innerHTML = `${show ? 'Hide' : 'Show'}<span class="sr-only"> password</span>`;
    });
  });

  // ==========================================
  // 3. Profile and saved address
  // ==========================================
  async function loadProfile(user) {
    // Row level security returns only this shopper's row
    const { data: c } = await client
      .from('customers')
      .select('customer_id, first_name, last_name, email, mobile_number, theme_preference')
      .maybeSingle();
    if (!c) return;
    customerId = c.customer_id;
    accountTitle.textContent = `Hello, ${c.first_name}`;
    accountEmail.textContent = c.email || user.email || '';
    if (passwordEmail) passwordEmail.value = c.email || user.email || '';
    profileForm['given-name'].value = c.first_name || '';
    profileForm['family-name'].value = c.last_name || '';
    profileForm.tel.value = c.mobile_number || '';
    themeRadios.forEach((r) => { r.checked = r.value === (c.theme_preference || 'light'); });

    const { data: a } = await client
      .from('customer_addresses')
      .select('recipient_name, line1, line2, barangay, city, province, region, postal_code')
      .eq('address_type', 'shipping')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (a && savedAddress && savedAddressText) {
      savedAddressText.innerHTML = [a.recipient_name, a.line1, a.line2, a.barangay, `${a.city}, ${a.province} ${a.postal_code || ''}`.trim(), a.region]
        .filter(Boolean).map(escapeHtml).join('<br>');
      savedAddress.hidden = false;
    }
  }

  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    profileMessage.hidden = true;
    if (!formIsReady(profileForm) || !customerId) return;
    const button = profileForm.querySelector('button[type="submit"]');
    button.disabled = true;
    const { error } = await client
      .from('customers')
      .update({
        first_name: profileForm['given-name'].value.trim(),
        last_name: profileForm['family-name'].value.trim(),
        mobile_number: profileForm.tel.value.trim() || null
      })
      .eq('customer_id', customerId);
    button.disabled = false;
    if (error) {
      showNote(profileMessage, 'The profile could not be saved. Check the connection and try again.');
      return;
    }
    accountTitle.textContent = `Hello, ${profileForm['given-name'].value.trim()}`;
    showNote(profileMessage, 'Profile saved.', true);
    window.villwick.refreshAccount();
  });

  // ==========================================
  // 4. Dark mode
  // ==========================================
  // Changes at once, then saves to the account so other devices follow
  themeRadios.forEach((radio) => {
    radio.addEventListener('change', async () => {
      if (!radio.checked || !customerId) return;
      const theme = radio.value;
      setAccountTheme(theme);
      if (themeStatus) themeStatus.textContent = 'Saving…';
      const { error } = await client.from('customers').update({ theme_preference: theme }).eq('customer_id', customerId);
      if (themeStatus) themeStatus.textContent = error ? 'Could not save. The choice applies in this browser only.' : `${theme === 'dark' ? 'Dark' : 'Light'} mode saved.`;
    });
  });

  // ==========================================
  // 5. Password and sign out
  // ==========================================
  if (passwordForm) {
    passwordForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      passwordMessage.hidden = true;
      if (!formIsReady(passwordForm)) return;
      const button = passwordForm.querySelector('button[type="submit"]');
      button.disabled = true;
      const { error } = await client.auth.updateUser({ password: passwordForm['new-password'].value });
      button.disabled = false;
      if (error) {
        showNote(passwordMessage, /same|different/i.test(error.message || '')
          ? 'Choose a password different from the current one.'
          : 'The password could not be changed. Try again, or use Forgot password on the sign-in page.');
        return;
      }
      passwordForm['new-password'].value = '';
      showNote(passwordMessage, 'Password changed.', true);
    });
  }

  if (accountSignOut) accountSignOut.addEventListener('click', () => window.villwick.signOut());

  // ==========================================
  // 6. Start
  // ==========================================
  async function start() {
    await window.villwick.accountReady;
    const user = window.villwick.user;
    if (!user || !client) {
      location.replace(`${pagePrefix}signin.html?next=${encodeURIComponent(`${pagePrefix}account.html`)}`);
      return;
    }
    await loadProfile(user).catch(() => {});
  }

  start();
});
