// Settings page (every staff role): own name, password and colour mode
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const profileForm = document.getElementById('profileForm');
  const profileName = document.getElementById('profileName');
  const profileEmail = document.getElementById('profileEmail');
  const profileButton = document.getElementById('profileButton');
  const profileMessage = document.getElementById('profileMessage');

  const passwordForm = document.getElementById('passwordForm');
  const passwordUsername = document.getElementById('passwordUsername');
  const currentPassword = document.getElementById('currentPassword');
  const newPassword = document.getElementById('newPassword');
  const confirmPassword = document.getElementById('confirmPassword');
  const passwordButton = document.getElementById('passwordButton');
  const passwordMessage = document.getElementById('passwordMessage');

  const accountRole = document.getElementById('accountRole');
  const accountCan = document.getElementById('accountCan');
  const accountSignIn = document.getElementById('accountSignIn');
  const accountSince = document.getElementById('accountSince');

  const themeChoices = document.getElementById('themeChoices');
  const themeNote = document.getElementById('themeNote');

  const chatPanel = document.getElementById('chatPanel');
  const chatAway = document.getElementById('chatAway');
  const chatAwayHelp = document.getElementById('chatAwayHelp');
  const chatAwayMessage = document.getElementById('chatAwayMessage');

  if (!profileForm || !passwordForm || !themeChoices) return;

  const { client, ready, friendlyError, setTheme, getTheme, fillShell, hidePasswords, ROLE_NAMES, DEMO_TEXT } = window.villwickAdmin;
  let me = null;

  // ==========================================
  // 2. Helpers
  // ==========================================
  function showStatus(box, text, kind) {
    box.textContent = text;
    box.classList.toggle('is-ok', kind === 'ok');
    box.classList.toggle('is-error', kind === 'error');
  }

  function setFieldError(input, text) {
    const error = document.getElementById(`${input.id}Error`);
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (error) { error.textContent = text; error.hidden = !text; }
    return !text;
  }

  // Missing database function means migration 0018 has not been run yet
  const notReady = (error) => error && (error.code === 'PGRST202' || error.code === '42883');

  // ==========================================
  // 3. Profile
  // ==========================================
  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showStatus(profileMessage, '');
    const name = profileName.value.trim().replace(/\s+/g, ' ');
    if (!setFieldError(profileName, name.length >= 2 ? '' : 'Enter a name of at least 2 characters.')) {
      profileName.focus();
      return;
    }

    profileButton.disabled = true;
    const { data, error } = await client.rpc('update_my_staff_name', { new_name: name });
    profileButton.disabled = false;

    if (error) {
      showStatus(profileMessage, notReady(error)
        ? 'Saving names needs migration 0018 in Supabase first.'
        : friendlyError(error, 'The name could not be saved. Try again.'), 'error');
      return;
    }
    me.display_name = data || name;
    profileName.value = me.display_name;
    fillShell(me);
    showStatus(profileMessage, 'Profile saved.', 'ok');
  });

  // ==========================================
  // 4. Password
  // ==========================================
  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showStatus(passwordMessage, '');
    const okCurrent = setFieldError(currentPassword, currentPassword.value ? '' : 'Enter the current password.');
    const okNew = setFieldError(newPassword, newPassword.value.length >= 10 ? '' : 'Use at least 10 characters.');
    const okConfirm = setFieldError(confirmPassword,
      confirmPassword.value === newPassword.value ? '' : 'The two passwords do not match.');
    const firstBad = [[okCurrent, currentPassword], [okNew, newPassword], [okConfirm, confirmPassword]].find(([ok]) => !ok);
    if (firstBad) { firstBad[1].focus(); return; }
    if (newPassword.value === currentPassword.value) {
      setFieldError(newPassword, 'Choose a password that is different from the current one.');
      newPassword.focus();
      return;
    }

    passwordButton.disabled = true;
    // Signing in again with the current password proves it is the same person at the keyboard
    const { error: checkError } = await client.auth.signInWithPassword({ email: me.email, password: currentPassword.value });
    if (checkError) {
      passwordButton.disabled = false;
      setFieldError(currentPassword, /invalid/i.test(checkError.message || '')
        ? 'The current password is not right.'
        : 'The current password could not be checked. Try again in a moment.');
      currentPassword.value = '';
      currentPassword.focus();
      return;
    }

    const { error } = await client.auth.updateUser({ password: newPassword.value });
    passwordButton.disabled = false;
    if (error) {
      showStatus(passwordMessage, 'The password could not be saved. Try a stronger one, or try again in a moment.', 'error');
      newPassword.focus();
      return;
    }
    passwordForm.reset();
    hidePasswords(passwordForm);
    [currentPassword, newPassword, confirmPassword].forEach((input) => setFieldError(input, ''));
    showStatus(passwordMessage, 'Password updated.', 'ok');
  });

  // ==========================================
  // 5. Appearance
  // ==========================================
  function markTheme(mode) {
    const input = themeChoices.querySelector(`input[value="${mode}"]`);
    if (input) input.checked = true;
  }

  themeChoices.addEventListener('change', async (event) => {
    const mode = event.target.value;
    const before = getTheme();
    // The colours change at once; the account copy follows
    setTheme(mode);
    if (me?.is_demo) {
      if (themeNote) themeNote.textContent = 'Saved in this browser only, because this is a demo account.';
      return;
    }
    const { error } = await client.rpc('set_my_staff_theme', { new_theme: mode });
    if (error && notReady(error)) {
      if (themeNote) themeNote.textContent = 'Saved in this browser only. Run migration 0018 in Supabase to save it to the account.';
      return;
    }
    if (error) {
      setTheme(before);
      markTheme(before);
      if (themeNote) themeNote.textContent = 'The choice could not be saved. Try again.';
      return;
    }
    if (themeNote) themeNote.textContent = 'Saved. The choice applies on every device this account signs in on.';
  });

  // ==========================================
  // 6. Account facts
  // ==========================================
  const ROLE_CAN = {
    super_admin: 'Manage products, answer help chats, read analytics, and add and change staff accounts.',
    admin: 'Add, edit and archive products, and answer help chats. No analytics or staff accounts.',
    data_scientist: 'Read analytics and download it, with no personal data. No product or staff changes.'
  };

  // Dates read in the store's time zone, like the rest of the admin site
  const when = (value, withTime) => (value
    ? new Intl.DateTimeFormat('en-PH', {
      dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}), timeZone: 'Asia/Manila'
    }).format(new Date(value))
    : '–');

  async function showAccount(staff) {
    if (!accountRole) return;
    accountRole.textContent = ROLE_NAMES[staff.role] || staff.role;
    accountCan.textContent = ROLE_CAN[staff.role] || '–';
    const { data: sessionData } = await client.auth.getSession();
    accountSignIn.textContent = when(sessionData?.session?.user?.last_sign_in_at, true);
    // Own staff row only, under row level security
    const { data } = await client.from('staff_profiles').select('created_at').maybeSingle();
    accountSince.textContent = when(data?.created_at, false);
  }

  // ==========================================
  // 7. Live chat away switch (Super Admin and Admin)
  // ==========================================
  function markAway(away) {
    chatAway.setAttribute('aria-checked', String(away));
  }

  async function showChat(staff) {
    if (!chatPanel || !chatAway || !['super_admin', 'admin'].includes(staff.role)) return;
    const { data, error } = await client.rpc('my_chat_away');
    // Before migration 0029 the panel stays hidden
    if (error) return;
    if (staff.role === 'super_admin') {
      chatAwayHelp.textContent = "Super Admins don't get new chats in turn. Turning this on moves any chats you took over to the next available Admin.";
    }
    markAway(Boolean(data));
    chatPanel.hidden = false;
    // The Messages page links here
    if (location.hash === '#chatAway') chatAway.focus();
    if (staff.is_demo) {
      chatAway.disabled = true;
      showStatus(chatAwayMessage, DEMO_TEXT, '');
    }
  }

  if (chatAway) {
    chatAway.addEventListener('click', async () => {
      const away = chatAway.getAttribute('aria-checked') !== 'true';
      chatAway.disabled = true;
      const { data, error } = await client.rpc('set_my_chat_away', { p_away: away });
      chatAway.disabled = false;
      if (error) {
        showStatus(chatAwayMessage, friendlyError(error, 'The setting could not be saved.'), 'error');
        return;
      }
      markAway(away);
      const moved = Number(data) || 0;
      const movedText = moved === 1 ? ' 1 open chat moved to another team member.' : moved ? ` ${moved} open chats moved to other team members.` : '';
      showStatus(chatAwayMessage, away
        ? `You're away.${movedText} Switch this off when you're back to get new chats again.`
        : "You're available. New chats can come to you again.", 'ok');
    });
  }

  // ==========================================
  // 8. Start
  // ==========================================
  ready.then((staff) => {
    if (!staff) return;
    me = staff;
    profileName.value = staff.display_name;
    profileEmail.value = staff.email;
    if (passwordUsername) passwordUsername.value = staff.email;
    markTheme(getTheme());
    showAccount(staff);
    showChat(staff);
    // Demo accounts can look at the forms, but saving is switched off
    if (staff.is_demo) {
      profileButton.disabled = true;
      passwordButton.disabled = true;
      showStatus(profileMessage, DEMO_TEXT, '');
      showStatus(passwordMessage, 'This is a demo account, so the password cannot be changed.', '');
    }
    // A link to #password opens with the password form ready
    if (location.hash === '#password') currentPassword.focus();
  });
});
