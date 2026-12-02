// ==========================================
// Sign in, create account, email check and password reset pages (desktop and mobile)
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Page elements
  // ==========================================
  const signInForm = document.getElementById('signInForm');
  const registerForm = document.getElementById('registerForm');
  const verifyForm = document.getElementById('verifyForm');
  const formMessage = document.getElementById('formMessage');
  const verifyEmailText = document.getElementById('verifyEmailText');
  const verifyEmailField = document.getElementById('verifyEmailField');
  const resendButton = document.getElementById('resendButton');
  const resendNote = document.getElementById('resendNote');
  const verifyStep = document.getElementById('verifyStep');
  const verifyDone = document.getElementById('verifyDone');
  const forgotForm = document.getElementById('forgotForm');
  const forgotStep = document.getElementById('forgotStep');
  const forgotSent = document.getElementById('forgotSent');
  const forgotSentTitle = document.getElementById('forgotSentTitle');
  const forgotEmailText = document.getElementById('forgotEmailText');
  const resetForm = document.getElementById('resetForm');
  const resetStep = document.getElementById('resetStep');
  const resetChecking = document.getElementById('resetChecking');
  const resetExpired = document.getElementById('resetExpired');
  const resetDone = document.getElementById('resetDone');
  const resetDoneTitle = document.getElementById('resetDoneTitle');
  const resetEmail = document.getElementById('resetEmail');

  const { client } = window.villwick;

  const isMobile = location.pathname.includes('mobile-');
  const pages = {
    home: isMobile ? 'mobile-index.html' : 'index.html',
    signIn: isMobile ? 'mobile-signin.html' : 'signin.html',
    verify: isMobile ? 'mobile-verify.html' : 'verify.html',
    reset: isMobile ? 'mobile-reset-password.html' : 'reset-password.html'
  };
  const PENDING_KEY = 'vw-pending-email';
  const TERMS_VERSION = '2026-12-01';

  // ==========================================
  // 2. Small helpers
  // ==========================================
  function showMessage(text, kind = 'error') {
    if (!formMessage) return;
    formMessage.innerHTML = text;
    formMessage.classList.toggle('is-ok', kind === 'ok');
    formMessage.hidden = false;
    formMessage.focus();
  }

  function clearMessage() {
    if (formMessage) formMessage.hidden = true;
  }

  function setBusy(form, busy) {
    const button = form.querySelector('button[type="submit"]');
    if (!button) return;
    if (!button.dataset.label) button.dataset.label = button.textContent;
    button.disabled = busy;
    button.textContent = busy ? 'Please wait...' : button.dataset.label;
  }

  // Only allows going back to one of the shop's own pages
  function nextPage() {
    const next = new URLSearchParams(location.search).get('next') || '';
    return /^[a-z0-9-]+\.html(\?[^#<>"]*)?$/i.test(next) ? next : pages.home;
  }

  function pendingEmail() {
    try { return sessionStorage.getItem(PENDING_KEY) || ''; } catch (e) { return ''; }
  }

  function savePendingEmail(email) {
    try { sessionStorage.setItem(PENDING_KEY, email); } catch (e) { /* storage blocked */ }
  }

  function friendlyError(error) {
    const text = (error && error.message) || '';
    if (/invalid login credentials/i.test(text)) return 'The email or password is not right. Check both and try again.';
    if (/already registered|already exists/i.test(text)) return `An account with this email already exists. <a href="${pages.signIn}">Sign in instead</a>.`;
    if (/rate limit|too many/i.test(text)) return 'Too many emails were sent in the last hour. Wait a while, then try again.';
    if (/password/i.test(text)) return 'Choose a password with at least 8 characters, including a letter and a number.';
    if (/expired|invalid.*(otp|token)|token.*(expired|invalid)/i.test(text)) return 'That code is not right or has expired. Use the newest email, or send a new code.';
    if (/database error/i.test(text)) return 'The account could not be created. Check the details, or try another email address.';
    return 'Something went wrong. Check the connection and try again.';
  }

  if (!client && (signInForm || registerForm || verifyForm)) {
    showMessage('Sign-in is not connected yet. Add the Supabase address and public key to config.js.');
  }

  // ==========================================
  // 3. Show password buttons
  // ==========================================
  document.querySelectorAll('.show-password').forEach((button) => {
    const input = document.getElementById(button.getAttribute('aria-controls'));
    if (!input) return;
    button.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.innerHTML = `${show ? 'Hide' : 'Show'}<span class="sr-only"> password</span>`;
      button.setAttribute('aria-pressed', String(show));
    });
  });

  // ==========================================
  // 4. Field errors for screen readers
  // ==========================================
  // Errors only show after a field is left or the form is sent (CSS :user-invalid).
  // This keeps aria-invalid and the error text link in step with what is on screen.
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

  document.querySelectorAll('form input').forEach((field) => {
    field.setAttribute('aria-invalid', 'false');
    ['blur', 'input', 'change'].forEach((type) => field.addEventListener(type, () => syncField(field)));
    field.addEventListener('invalid', () => setTimeout(() => syncField(field), 0));
  });

  // Checks the form, and moves to the first problem so its error is read out
  function formIsReady(form) {
    if (form.checkValidity()) return true;
    form.querySelectorAll('input').forEach((field) => setTimeout(() => syncField(field), 0));
    form.reportValidity();
    return false;
  }

  // ==========================================
  // 5. Signed-in shoppers skip these pages
  // ==========================================
  if (signInForm || registerForm) {
    window.villwick.accountReady.then(() => {
      if (window.villwick.user) location.replace(nextPage());
    });
  }

  // ==========================================
  // 6. Sign in
  // ==========================================
  if (signInForm && client) {
    signInForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearMessage();
      if (!formIsReady(signInForm)) return;

      const email = signInForm.email.value.trim();
      setBusy(signInForm, true);
      const { error } = await client.auth.signInWithPassword({ email, password: signInForm.password.value });
      setBusy(signInForm, false);

      if (error) {
        if (/not confirmed/i.test(error.message)) {
          savePendingEmail(email);
          showMessage(`This email has not been confirmed yet. <a href="${pages.verify}">Enter the code from the email</a>.`);
          return;
        }
        showMessage(friendlyError(error));
        return;
      }
      location.href = nextPage();
    });
  }

  // ==========================================
  // 7. Create account
  // ==========================================
  if (registerForm && client) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearMessage();
      if (!formIsReady(registerForm)) return;

      const f = registerForm;
      const email = f.email.value.trim();
      setBusy(f, true);
      const { data, error } = await client.auth.signUp({
        email,
        password: f['new-password'].value,
        options: {
          emailRedirectTo: new URL(pages.verify, location.href).href,
          // Read by the database to create the customer record (migration 0013)
          data: {
            account_type: 'customer',
            first_name: f['given-name'].value.trim(),
            last_name: f['family-name'].value.trim(),
            mobile_number: f.tel.value.trim(),
            age_confirmed: f.age.checked,
            accepted_terms: f.terms.checked,
            terms_version: TERMS_VERSION,
            marketing_opt_in: f.marketing.checked
          }
        }
      });
      setBusy(f, false);

      if (error) {
        showMessage(friendlyError(error));
        return;
      }
      // Supabase hides whether an email is taken, and returns no identities when it is
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        showMessage(friendlyError({ message: 'already registered' }));
        return;
      }
      if (data.session) {
        location.href = nextPage();
        return;
      }
      savePendingEmail(email);
      location.href = pages.verify;
    });
  }

  // ==========================================
  // 8. Check your email
  // ==========================================
  function showConfirmed() {
    try { sessionStorage.removeItem(PENDING_KEY); } catch (e) { /* storage blocked */ }
    if (verifyStep) verifyStep.hidden = true;
    if (verifyDone) verifyDone.hidden = false;
    // The header switches to the signed-in name straight away
    window.villwick.refreshAccount();
  }

  function showEmailField() {
    if (!verifyEmailField || !verifyForm.email) return;
    verifyEmailField.hidden = false;
    verifyForm.email.required = true;
  }

  if (verifyForm && client) {
    const email = pendingEmail();
    if (email && verifyEmailText) verifyEmailText.textContent = email;
    // Without a saved address (a new tab, say) the page asks for it
    if (!email && verifyEmailField) showEmailField();

    const currentEmail = () => (pendingEmail() || (verifyForm.email ? verifyForm.email.value.trim() : ''));

    // Opening the link in the email lands here already signed in
    client.auth.onAuthStateChange((event, session) => {
      if (session && session.user && session.user.email_confirmed_at) showConfirmed();
    });

    verifyForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearMessage();
      if (verifyForm.email && !verifyEmailField.hidden && verifyForm.email.value) savePendingEmail(verifyForm.email.value.trim());
      if (!formIsReady(verifyForm)) return;

      setBusy(verifyForm, true);
      const { error } = await client.auth.verifyOtp({
        email: currentEmail(),
        token: verifyForm.otp.value.trim(),
        type: 'email'
      });
      setBusy(verifyForm, false);

      if (error) {
        showMessage(friendlyError({ message: `invalid token ${error.message}` }));
        return;
      }
      showConfirmed();
    });

    if (resendButton) {
      resendButton.addEventListener('click', async () => {
        const address = currentEmail();
        if (!address) {
          showEmailField();
          showMessage('Enter the email address used to create the account.');
          return;
        }
        resendButton.disabled = true;
        const { error } = await client.auth.resend({
          type: 'signup',
          email: address,
          options: { emailRedirectTo: new URL(pages.verify, location.href).href }
        });
        if (resendNote) resendNote.textContent = error ? friendlyError(error) : 'A new email is on its way.';
        // A short wait stops repeat clicks from using up the hourly email limit
        setTimeout(() => { resendButton.disabled = false; }, 60000);
      });
    }
  }

  // ==========================================
  // 9. Forgot password
  // ==========================================
  // The same message shows whether or not the email has an account,
  // so the page cannot be used to find out who is signed up
  if (forgotForm && client) {
    forgotForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearMessage();
      if (!formIsReady(forgotForm)) return;

      const email = forgotForm.email.value.trim();
      setBusy(forgotForm, true);
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: new URL(pages.reset, location.href).href
      });
      setBusy(forgotForm, false);

      if (error && /rate limit|too many/i.test(error.message || '')) {
        showMessage(friendlyError(error));
        return;
      }
      if (forgotEmailText) forgotEmailText.textContent = email;
      if (forgotStep) forgotStep.hidden = true;
      if (forgotSent) forgotSent.hidden = false;
      if (forgotSentTitle) forgotSentTitle.focus();
    });
  }

  // ==========================================
  // 10. Choose a new password
  // ==========================================
  // The link in the email signs the shopper in for this one step
  if (resetForm && client) {
    let ready = false;

    function showResetStep(user) {
      if (ready) return;
      ready = true;
      if (resetEmail && user && user.email) resetEmail.value = user.email;
      if (resetChecking) resetChecking.hidden = true;
      if (resetExpired) resetExpired.hidden = true;
      if (resetStep) resetStep.hidden = false;
    }

    function showExpired() {
      if (ready) return;
      if (resetChecking) resetChecking.hidden = true;
      if (resetExpired) resetExpired.hidden = false;
    }

    client.auth.onAuthStateChange((event, session) => {
      if (session && session.user && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) showResetStep(session.user);
    });

    // An error in the link (used or expired) comes back in the address
    const linkError = /error_code=|error=/.test(location.hash + location.search);
    window.villwick.accountReady.then(() => {
      if (linkError) return showExpired();
      if (window.villwick.user) return showResetStep(window.villwick.user);
      // Gives the client a moment to read the link before giving up
      setTimeout(() => (window.villwick.user ? showResetStep(window.villwick.user) : showExpired()), 1500);
    });

    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearMessage();
      if (!formIsReady(resetForm)) return;

      setBusy(resetForm, true);
      const { error } = await client.auth.updateUser({ password: resetForm['new-password'].value });
      setBusy(resetForm, false);

      if (error) {
        showMessage(/same|different/i.test(error.message || '')
          ? 'Choose a password different from the old one.'
          : friendlyError(error));
        return;
      }
      if (resetStep) resetStep.hidden = true;
      if (resetDone) resetDone.hidden = false;
      if (resetDoneTitle) resetDoneTitle.focus();
      window.villwick.refreshAccount();
    });
  }
});
