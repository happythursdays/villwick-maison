// Staff sign-in and the first-time password change
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const signinForm = document.getElementById('signinForm');
  const signinEmail = document.getElementById('signinEmail');
  const signinPassword = document.getElementById('signinPassword');
  const signinButton = document.getElementById('signinButton');
  const signinMessage = document.getElementById('signinMessage');

  const changeForm = document.getElementById('changeForm');
  const changeUsername = document.getElementById('changeUsername');
  const newPassword = document.getElementById('newPassword');
  const confirmPassword = document.getElementById('confirmPassword');
  const changeButton = document.getElementById('changeButton');
  const changeMessage = document.getElementById('changeMessage');
  const changeLead = document.getElementById('changeLead');
  const changeTitle = document.getElementById('changeTitle');
  const changeBack = document.getElementById('changeBack');
  const changeSignOut = document.getElementById('changeSignOut');

  const { client, ready, safeNext, loadStaff, signOut } = window.villwickAdmin;
  const params = new URLSearchParams(location.search);

  // ==========================================
  // 2. Messages
  // ==========================================
  const REASONS = {
    'not-staff': 'That account is not a staff account. Staff sign in with the account a Super Admin created for them.',
    archived: 'That staff account is archived. Ask a Super Admin to turn it back on.'
  };

  function showMessage(box, text) {
    if (!box) return;
    box.textContent = text;
    box.hidden = !text;
  }

  function setFieldError(input, text) {
    const error = document.getElementById(`${input.id}Error`);
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (error) { error.textContent = text; error.hidden = !text; }
    return !text;
  }

  // ==========================================
  // 3. Sign in
  // ==========================================
  async function startSignin() {
    if (REASONS[params.get('reason')]) showMessage(signinMessage, REASONS[params.get('reason')]);
    // Already signed in as active staff: skip the form
    const staff = await loadStaff().catch(() => null);
    if (staff && !staff.notStaff && staff.is_active) {
      location.replace(staff.must_change_password ? 'change-password.html' : safeNext(params.get('next')));
    }
  }

  if (signinForm && signinEmail && signinPassword && signinButton) {
    startSignin();

    signinForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      showMessage(signinMessage, '');
      const email = signinEmail.value.trim();
      const okEmail = setFieldError(signinEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : 'Enter the email for the staff account.');
      const okPassword = setFieldError(signinPassword, signinPassword.value ? '' : 'Enter the password.');
      if (!okEmail) { signinEmail.focus(); return; }
      if (!okPassword) { signinPassword.focus(); return; }
      if (!client) { showMessage(signinMessage, 'The staff area could not connect. Refresh the page and try again.'); return; }

      signinButton.disabled = true;
      signinButton.textContent = 'Signing in…';
      const { error } = await client.auth.signInWithPassword({ email, password: signinPassword.value });

      if (error) {
        signinButton.disabled = false;
        signinButton.textContent = 'Sign in';
        showMessage(signinMessage, /invalid/i.test(error.message || '')
          ? 'The email or password is not right. Check both and try again.'
          : 'Signing in did not work. Try again in a moment.');
        signinPassword.value = '';
        signinPassword.focus();
        return;
      }

      const staff = await loadStaff().catch(() => null);
      if (!staff || staff.notStaff) { await signOut('not-staff'); return; }
      if (!staff.is_active) { await signOut('archived'); return; }
      location.replace(staff.must_change_password ? 'change-password.html' : safeNext(params.get('next')));
    });
  }

  // ==========================================
  // 4. Choose a new password
  // ==========================================
  if (changeForm && newPassword && confirmPassword && changeButton) {
    ready.then(async (staff) => {
      if (!staff) return;
      // Opened from the account menu rather than at first sign-in
      if (!staff.must_change_password) {
        if (changeTitle) changeTitle.textContent = 'Change your password';
        if (changeLead) changeLead.textContent = 'Choose a new password for this staff account.';
        if (changeBack) changeBack.hidden = false;
        if (changeSignOut) changeSignOut.hidden = true;
      }
      // Demo accounts keep their published password
      if (staff.is_demo) {
        changeButton.disabled = true;
        if (changeLead) changeLead.textContent = 'This is a demo account, so the password cannot be changed.';
      }
      // Lets password managers save the new password under the right account
      const { data } = await client.auth.getUser();
      if (changeUsername && data?.user?.email) changeUsername.value = data.user.email;
    });

    changeForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      showMessage(changeMessage, '');
      const okNew = setFieldError(newPassword, newPassword.value.length >= 10 ? '' : 'Use at least 10 characters.');
      const okConfirm = setFieldError(confirmPassword,
        confirmPassword.value === newPassword.value ? '' : 'The two passwords do not match.');
      if (!okNew) { newPassword.focus(); return; }
      if (!okConfirm) { confirmPassword.focus(); return; }

      changeButton.disabled = true;
      changeButton.textContent = 'Saving…';
      const { error } = await client.auth.updateUser({ password: newPassword.value });

      if (error) {
        changeButton.disabled = false;
        changeButton.textContent = 'Save password';
        const same = error.code === 'same_password' || /different from the old/i.test(error.message || '');
        showMessage(changeMessage, same
          ? 'Choose a password that is different from the temporary one.'
          : 'The password could not be saved. Try a stronger one, or try again in a moment.');
        newPassword.focus();
        return;
      }

      // The database clears the temporary-password flag when the password changes
      location.replace('index.html');
    });
  }

  if (changeSignOut) changeSignOut.addEventListener('click', () => signOut());
});
