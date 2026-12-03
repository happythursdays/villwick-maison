// Staff page (Super Admin only): add staff, change roles, archive and restore
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const addForm = document.getElementById('addForm');
  const staffName = document.getElementById('staffName');
  const staffEmail = document.getElementById('staffEmail');
  const staffRole = document.getElementById('staffRole');
  const addButton = document.getElementById('addButton');
  const addMessage = document.getElementById('addMessage');

  const newAccount = document.getElementById('newAccount');
  const newName = document.getElementById('newName');
  const newEmail = document.getElementById('newEmail');
  const newRole = document.getElementById('newRole');
  const newPassword = document.getElementById('newPassword');
  const newLink = document.getElementById('newLink');
  const copyDetails = document.getElementById('copyDetails');
  const doneDetails = document.getElementById('doneDetails');
  const copyStatus = document.getElementById('copyStatus');

  const staffRows = document.getElementById('staffRows');
  const listMessage = document.getElementById('listMessage');
  const confirmDialog = document.getElementById('confirmDialog');
  const confirmTitle = document.getElementById('confirmTitle');
  const confirmText = document.getElementById('confirmText');

  if (!addForm || !staffRows || !newAccount || !confirmDialog) return;

  const { client, ready, ROLE_NAMES, escapeHtml, friendlyError } = window.villwickAdmin;
  const signinUrl = new URL('signin.html', location.href).href;
  let me = null;
  let pendingArchive = null;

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

  function statusFor(row) {
    if (!row.is_active) return '<span class="status-pill is-archived">Archived</span>';
    if (row.must_change_password) return '<span class="status-pill is-waiting">Waiting for first sign-in</span>';
    return '<span class="status-pill is-active">Active</span>';
  }

  // ==========================================
  // 3. Staff list
  // ==========================================
  function rowHtml(row) {
    const isMe = me && row.staff_id === me.staff_id;
    const canManage = !isMe && row.role !== 'super_admin';
    const name = escapeHtml(row.display_name);

    const role = canManage
      ? `<select class="select-input role-select" data-id="${row.staff_id}" data-name="${name}" aria-label="Role for ${name}">
           ${['admin', 'data_scientist'].map((r) => `<option value="${r}"${r === row.role ? ' selected' : ''}>${ROLE_NAMES[r]}</option>`).join('')}
         </select>`
      : escapeHtml(ROLE_NAMES[row.role] || row.role);

    const action = canManage
      ? `<button class="btn btn-small ${row.is_active ? 'btn-danger' : 'btn-quiet'}" type="button"
           data-action="${row.is_active ? 'archive' : 'restore'}" data-id="${row.staff_id}" data-name="${name}">
           ${row.is_active ? 'Archive' : 'Restore'}<span class="sr-only"> ${name}</span></button>`
      : '';

    return `<tr class="${row.is_active ? '' : 'is-archived'}">
      <td>${name}${isMe ? '<span class="you-tag">You</span>' : ''}</td>
      <td>${escapeHtml(row.email)}</td>
      <td>${role}</td>
      <td>${statusFor(row)}</td>
      <td class="${row.created_by_name ? '' : 'cell-muted'}">${escapeHtml(row.created_by_name || 'Set up by hand')}</td>
      <td class="${row.last_sign_in_at ? '' : 'cell-muted'}">${formatDate(row.last_sign_in_at)}</td>
      <td class="cell-action">${action}</td>
    </tr>`;
  }

  async function loadList() {
    staffRows.setAttribute('aria-busy', 'true');
    const { data, error } = await client.rpc('list_staff');
    staffRows.removeAttribute('aria-busy');
    if (error) {
      staffRows.innerHTML = '<tr><td colspan="7">The staff list could not load. Refresh the page to try again.</td></tr>';
      return;
    }
    staffRows.innerHTML = (data || []).map(rowHtml).join('')
      || '<tr><td colspan="7">No staff yet.</td></tr>';
  }

  // ==========================================
  // 4. Role changes, archive and restore
  // ==========================================
  staffRows.addEventListener('change', async (event) => {
    const select = event.target.closest('.role-select');
    if (!select) return;
    select.disabled = true;
    const { error } = await client.rpc('set_staff_role', { target: select.dataset.id, new_role: select.value });
    if (error) {
      showMessage(listMessage, friendlyError(error, 'The role could not be changed. Try again.'), 'error');
    } else {
      showMessage(listMessage, `${select.dataset.name} is now ${ROLE_NAMES[select.value]}.`, 'ok');
    }
    await loadList();
  });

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
    if (action === 'restore') { setActive(id, name, true); return; }
    pendingArchive = { id, name };
    confirmTitle.textContent = `Archive ${name}?`;
    confirmText.textContent = `${name} will not be able to sign in to the staff area. Nothing is deleted, and the account can be restored later.`;
    confirmDialog.showModal();
  });

  confirmDialog.addEventListener('close', () => {
    if (confirmDialog.returnValue === 'confirm' && pendingArchive) {
      setActive(pendingArchive.id, pendingArchive.name, false);
    }
    pendingArchive = null;
  });

  // ==========================================
  // 5. Add staff
  // ==========================================
  // The create-staff function sends back a JSON message for expected problems
  async function functionError(error) {
    try {
      const body = await error.context.json();
      return body;
    } catch (e) {
      return { error: 'The account could not be created. Check the connection and try again.' };
    }
  }

  addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    showMessage(addMessage, '');
    const okName = setFieldError(staffName, staffName.value.trim().length >= 2 ? '' : 'Enter the person’s name.');
    const okEmail = setFieldError(staffEmail, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(staffEmail.value.trim()) ? '' : 'Enter a valid email address.');
    const okRole = setFieldError(staffRole, staffRole.value ? '' : 'Choose a role.');
    const firstBad = [[okName, staffName], [okEmail, staffEmail], [okRole, staffRole]].find(([ok]) => !ok);
    if (firstBad) { firstBad[1].focus(); return; }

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
    copyStatus.textContent = '';
    newAccount.hidden = false;
    newAccount.focus();
    addForm.reset();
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
      `Email: ${newEmail.textContent}`,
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

  // The temporary password leaves the page once it has been passed on
  doneDetails.addEventListener('click', () => {
    newPassword.textContent = '';
    newAccount.hidden = true;
    staffName.focus();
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
