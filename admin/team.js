// Team page (Super Admin only): add staff, change roles, archive and restore
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const addOpen = document.getElementById('addOpen');
  const addDialog = document.getElementById('addDialog');
  const addStep = document.getElementById('addStep');
  const doneStep = document.getElementById('doneStep');
  const addForm = document.getElementById('addForm');
  const addCancel = document.getElementById('addCancel');
  const staffName = document.getElementById('staffName');
  const staffEmail = document.getElementById('staffEmail');
  const staffRole = document.getElementById('staffRole');
  const addButton = document.getElementById('addButton');
  const addMessage = document.getElementById('addMessage');

  const newName = document.getElementById('newName');
  const newEmail = document.getElementById('newEmail');
  const newRole = document.getElementById('newRole');
  const newPassword = document.getElementById('newPassword');
  const newLink = document.getElementById('newLink');
  const copyDetails = document.getElementById('copyDetails');
  const doneDetails = document.getElementById('doneDetails');
  const copyStatus = document.getElementById('copyStatus');

  const staffRows = document.getElementById('staffRows');
  const staffCount = document.getElementById('staffCount');
  const listMessage = document.getElementById('listMessage');

  const roleDialog = document.getElementById('roleDialog');
  const roleTitle = document.getElementById('roleTitle');
  const roleSelect = document.getElementById('roleSelect');
  const confirmDialog = document.getElementById('confirmDialog');
  const confirmTitle = document.getElementById('confirmTitle');
  const confirmText = document.getElementById('confirmText');

  if (!addDialog || !addForm || !staffRows || !roleDialog || !confirmDialog) return;

  const { client, ready, ROLE_NAMES, escapeHtml, friendlyError } = window.villwickAdmin;
  const signinUrl = new URL('signin.html', location.href).href;
  let me = null;
  let pending = null;
  let opener = null;

  // ==========================================
  // 2. Helpers
  // ==========================================
  function showMessage(box, text, kind) {
    box.textContent = text;
    box.hidden = !text;
    box.classList.toggle('is-error', kind === 'error');
    box.classList.toggle('is-ok', kind === 'ok');
  }

  function setFieldError(input, text) {
    const error = document.getElementById(`${input.id}Error`);
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (error) { error.textContent = text; error.hidden = !text; }
    return !text;
  }

  const formatDate = (value) => (value
    ? new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' }).format(new Date(value))
    : 'Never');

  const CHECK = '<svg class="icon icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/></svg>';
  const CLOCK = '<svg class="icon icon-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
  const BOX = '<svg class="icon icon-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v4H3zM5 9v10h14V9M10 13h4"/></svg>';

  function statusFor(row) {
    if (!row.is_active) return `<span class="chip is-archived">${BOX}Archived</span>`;
    if (row.must_change_password) return `<span class="chip is-waiting">${CLOCK}Waiting for first sign-in</span>`;
    return `<span class="chip is-active">${CHECK}Active</span>`;
  }

  // ==========================================
  // 3. Staff list
  // ==========================================
  function rowHtml(row) {
    const isMe = me && row.staff_id === me.staff_id;
    const canManage = !isMe && row.role !== 'super_admin';
    const name = escapeHtml(row.display_name);
    const role = escapeHtml(ROLE_NAMES[row.role] || row.role);

    const actions = canManage
      ? `<button class="link-button" type="button" data-action="role" data-id="${row.staff_id}" data-name="${name}" data-role="${row.role}">Change role<span class="sr-only"> for ${name}</span></button>
         <button class="link-button${row.is_active ? ' is-danger' : ''}" type="button" data-action="${row.is_active ? 'archive' : 'restore'}" data-id="${row.staff_id}" data-name="${name}">${row.is_active ? 'Archive' : 'Restore'}<span class="sr-only"> ${name}</span></button>`
      : '';

    return `<tr class="${row.is_active ? '' : 'is-archived'}">
      <td>${name}${isMe ? '<span class="you-tag">You</span>' : ''}</td>
      <td class="cell-nowrap">${escapeHtml(row.email)}</td>
      <td><span class="chip">${role}</span></td>
      <td>${statusFor(row)}</td>
      <td class="cell-nowrap${row.last_sign_in_at ? '' : ' cell-muted'}">${formatDate(row.last_sign_in_at)}</td>
      <td class="cell-action">${actions}</td>
    </tr>`;
  }

  async function loadList() {
    staffRows.setAttribute('aria-busy', 'true');
    const { data, error } = await client.rpc('list_staff');
    staffRows.removeAttribute('aria-busy');
    if (error) {
      staffRows.innerHTML = '<tr><td colspan="6">The staff list could not load. Refresh the page to try again.</td></tr>';
      if (staffCount) staffCount.textContent = '';
      return;
    }
    const rows = data || [];
    staffRows.innerHTML = rows.map(rowHtml).join('') || '<tr><td colspan="6">No staff yet.</td></tr>';
    if (staffCount) staffCount.textContent = `${rows.length} ${rows.length === 1 ? 'person' : 'people'}`;
  }

  // ==========================================
  // 4. Change role, archive and restore
  // ==========================================
  async function setActive(id, name, active) {
    const { error } = await client.rpc('set_staff_active', { target: id, active });
    if (error) {
      showMessage(listMessage, friendlyError(error, 'The account could not be changed. Try again.'), 'error');
    } else {
      showMessage(listMessage, active
        ? `${name} is restored and can sign in again.`
        : `${name} is archived and can no longer sign in.`, 'ok');
    }
    await loadList();
  }

  staffRows.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { id, name, action } = button.dataset;
    opener = button;
    pending = { id, name };
    if (action === 'restore') { setActive(id, name, true); return; }
    if (action === 'role') {
      roleTitle.textContent = `Change role for ${name}`;
      roleSelect.value = button.dataset.role;
      roleDialog.showModal();
      return;
    }
    confirmTitle.textContent = `Archive ${name}?`;
    confirmText.textContent = `${name} will not be able to sign in to the staff area. Nothing is deleted, and the account can be restored later.`;
    confirmDialog.showModal();
  });

  roleDialog.addEventListener('close', async () => {
    const job = pending;
    pending = null;
    if (roleDialog.returnValue !== 'confirm' || !job) return;
    const { error } = await client.rpc('set_staff_role', { target: job.id, new_role: roleSelect.value });
    if (error) {
      showMessage(listMessage, friendlyError(error, 'The role could not be changed. Try again.'), 'error');
    } else {
      showMessage(listMessage, `${job.name} is now ${ROLE_NAMES[roleSelect.value]}.`, 'ok');
    }
    await loadList();
  });

  confirmDialog.addEventListener('close', () => {
    const job = pending;
    pending = null;
    if (confirmDialog.returnValue === 'confirm' && job) setActive(job.id, job.name, false);
  });

  // ==========================================
  // 5. Add staff
  // ==========================================
  function resetAddDialog() {
    addForm.reset();
    [staffName, staffEmail, staffRole].forEach((input) => setFieldError(input, ''));
    showMessage(addMessage, '');
    newPassword.textContent = '';
    copyStatus.textContent = '';
    addStep.hidden = false;
    doneStep.hidden = true;
  }

  if (addOpen) {
    addOpen.addEventListener('click', () => {
      resetAddDialog();
      addDialog.showModal();
      staffName.focus();
    });
  }
  if (addCancel) addCancel.addEventListener('click', () => addDialog.close());

  // The temporary password leaves the page whenever the dialog closes
  addDialog.addEventListener('close', () => {
    newPassword.textContent = '';
    if (addOpen) addOpen.focus();
  });

  // The create-staff function sends back a JSON message for expected problems
  async function functionError(error) {
    try {
      return await error.context.json();
    } catch (e) {
      return { error: 'The account could not be created. Check the connection and try again.' };
    }
  }

  addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showMessage(addMessage, '');
    const okName = setFieldError(staffName, staffName.value.trim().length >= 2 ? '' : 'Enter the person’s full name.');
    const okEmail = setFieldError(staffEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(staffEmail.value.trim()) ? '' : 'Enter a valid email address.');
    const okRole = setFieldError(staffRole, staffRole.value ? '' : 'Choose a role.');
    const firstBad = [[okName, staffName], [okEmail, staffEmail], [okRole, staffRole]].find(([ok]) => !ok);
    if (firstBad) { firstBad[1].focus(); return; }

    // A demo Super Admin can fill in the form, but no account is made
    if (window.villwickAdmin.staff?.is_demo) {
      showMessage(addMessage, window.villwickAdmin.DEMO_TEXT, 'error');
      return;
    }

    addButton.disabled = true;
    addButton.textContent = 'Creating…';
    const { data, error } = await client.functions.invoke('create-staff', {
      body: { displayName: staffName.value.trim(), email: staffEmail.value.trim(), role: staffRole.value }
    });
    addButton.disabled = false;
    addButton.textContent = 'Create account';

    if (error || !data?.temporaryPassword) {
      const problem = error ? await functionError(error) : { error: 'The account could not be created. Try again.' };
      const fields = { email: staffEmail, displayName: staffName, role: staffRole };
      if (problem.field && fields[problem.field]) {
        setFieldError(fields[problem.field], problem.error);
        fields[problem.field].focus();
      } else {
        showMessage(addMessage, problem.error || 'The account could not be created. Try again.', 'error');
      }
      return;
    }

    newName.textContent = data.displayName;
    newEmail.textContent = data.email;
    newRole.textContent = ROLE_NAMES[data.role] || data.role;
    newPassword.textContent = data.temporaryPassword;
    newLink.href = signinUrl;
    newLink.textContent = signinUrl;
    addStep.hidden = true;
    doneStep.hidden = false;
    doneStep.focus();
    loadList();
  });

  // ==========================================
  // 6. Copy and close the new account details
  // ==========================================
  copyDetails.addEventListener('click', async () => {
    const text = [
      `Maison Vill-Wick staff account for ${newName.textContent}`,
      `Role: ${newRole.textContent}`,
      `Sign in: ${newLink.textContent}`,
      `Work email: ${newEmail.textContent}`,
      `Temporary password: ${newPassword.textContent}`,
      'A new password must be chosen at first sign-in.'
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      copyStatus.textContent = 'Copied.';
    } catch (e) {
      copyStatus.textContent = 'Copying is blocked here. Select the details and copy them by hand.';
    }
  });

  doneDetails.addEventListener('click', () => addDialog.close());

  // Focus returns to the button that opened a dialog
  [roleDialog, confirmDialog].forEach((dialog) => {
    dialog.addEventListener('close', () => { if (opener && opener.isConnected) opener.focus(); });
  });

  // ==========================================
  // 7. Start
  // ==========================================
  ready.then((staff) => {
    if (!staff) return;
    me = staff;
    loadList();
  });
});
