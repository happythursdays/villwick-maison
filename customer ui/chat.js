// ==========================================
// Help chat: set answers for common topics, and messages to the team
// for signed-in customers. Loaded on every shop page after app.js.
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Build the chat once, the same on every page
  // ==========================================
  document.body.insertAdjacentHTML('beforeend', `
    <button type="button" class="help-button" id="helpButton" aria-expanded="false" aria-controls="helpPanel">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>
      <span>Help</span>
      <span class="help-dot" id="helpDot" hidden><span class="sr-only">, new reply</span></span>
    </button>
    <section class="help-panel" id="helpPanel" role="dialog" aria-modal="false" aria-labelledby="helpTitle" hidden>
      <div class="help-head">
        <div>
          <h2 class="help-title" id="helpTitle" tabindex="-1">Vill-Wick help</h2>
          <p class="help-sub" id="helpSub">Quick answers now, or chat with our team.</p>
        </div>
        <button type="button" class="help-close" id="helpClose" aria-label="Close help">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="help-body" id="helpBody">
        <div class="help-log" id="helpLog" aria-live="polite"></div>
        <div class="help-choices" id="helpChoices"></div>
      </div>
      <form class="help-form" id="helpForm" hidden>
        <label for="helpInput" class="help-label" id="helpLabel">Your message</label>
        <div class="help-row">
          <textarea id="helpInput" rows="2" maxlength="2000" required></textarea>
          <button type="submit" class="btn help-send" id="helpSend">Send</button>
        </div>
        <p class="help-error" id="helpError" role="alert" hidden></p>
      </form>
      <p class="help-note">Demo store. Please don't share real personal details.</p>
    </section>`);

  const helpButton = document.getElementById('helpButton');
  const helpDot = document.getElementById('helpDot');
  const helpPanel = document.getElementById('helpPanel');
  const helpTitle = document.getElementById('helpTitle');
  const helpSub = document.getElementById('helpSub');
  const helpClose = document.getElementById('helpClose');
  const helpBody = document.getElementById('helpBody');
  const helpLog = document.getElementById('helpLog');
  const helpChoices = document.getElementById('helpChoices');
  const helpForm = document.getElementById('helpForm');
  const helpLabel = document.getElementById('helpLabel');
  const helpInput = document.getElementById('helpInput');
  const helpSend = document.getElementById('helpSend');
  const helpError = document.getElementById('helpError');
  const openMessagesButton = document.getElementById('openMessages');
  if (!helpButton || !helpPanel) return;

  const client = window.villwick && window.villwick.client;
  const isMobile = location.pathname.includes('mobile-');
  const page = (name) => (isMobile ? `mobile-${name}` : name);

  // Brings the shopper back to this page after signing in
  const pageName = location.pathname.split('/').pop() || 'index';
  const here = (pageName.endsWith('.html') ? pageName : `${pageName}.html`) + location.search;
  const signInHref = `${page('signin.html')}?next=${encodeURIComponent(here)}`;
  const registerHref = `${page('register.html')}?next=${encodeURIComponent(here)}`;

  // ==========================================
  // 2. Topics and their answers (match the Shipping and Returns pages)
  // ==========================================
  const TOPICS = [
    { key: 'shipping', label: 'Shipping and delivery',
      answer: 'Orders ship 1 to 3 days after payment. Delivery after that takes:\n• Metro Manila: 2 to 4 days\n• Rest of Luzon (such as Baguio, Pampanga, Batangas, Naga): 3 to 5 days\n• Visayas (such as Cebu, Iloilo, Bacolod, Tacloban): 4 to 6 days\n• Mindanao (such as Davao, Cagayan de Oro, General Santos, Zamboanga): 5 to 7 days\nShipping is ₱250, and free from ₱10,000. We ship within the Philippines only; international shipping is not available yet.',
      link: { text: 'Read the shipping details', href: page('shipping.html') } },
    { key: 'returns', label: 'Returns',
      answer: 'Unworn pieces can be returned within 7 days of delivery, in their original box with its pouch and certificate. Worn, resized or engraved pieces cannot be returned.\nTo return a piece:\n1. Sign in and open Orders in your account.\n2. Choose the order and the pieces to return, with a reason.\n3. Send the request before the 7 days are up.\n4. Pack each piece in its box and hand it to the courier on the pickup date.',
      link: { text: 'Read the returns policy', href: page('returns.html') } },
    { key: 'sizing', label: 'Ring sizing',
      answer: 'Vill-Wick rings come in US sizes 5 to 10. The ring size guide shows two ways to measure at home, with a size chart.',
      link: { text: 'Open the ring size guide', href: page('size-guide.html') } },
    { key: 'my_order', label: 'My order', answer: null },
    { key: 'other', label: 'Something else', answer: 'Our team can help with that.' }
  ];
  const topicLabel = (key) => (TOPICS.find((t) => t.key === key) || TOPICS[4]).label;

  // ==========================================
  // 3. Small drawing helpers
  // ==========================================
  let topic = null;
  let conversationId = null;
  let pollTimer = null;

  function signedIn() {
    return Boolean(window.villwick && window.villwick.user);
  }

  function clearChat() {
    helpLog.textContent = '';
    helpChoices.textContent = '';
    helpForm.hidden = true;
    helpError.hidden = true;
    stopPolling();
  }

  // Text always goes in with textContent, so nothing typed can become HTML
  function say(text, who = 'team', meta = '') {
    const wrap = document.createElement('div');
    wrap.className = `help-msg help-msg-${who === 'me' ? 'me' : 'team'}`;
    const bubble = document.createElement('p');
    bubble.className = 'help-bubble';
    bubble.textContent = text;
    wrap.append(bubble);
    if (meta) {
      const small = document.createElement('p');
      small.className = 'help-meta';
      small.textContent = meta;
      wrap.append(small);
    }
    helpLog.append(wrap);
    return bubble;
  }

  // The link sits on its own line so it stands out from the answer
  function addLink(bubble, text, href) {
    const link = document.createElement('a');
    link.className = 'help-link';
    link.href = href;
    link.textContent = text;
    bubble.append(link);
  }

  function choice(label, onPick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'help-choice';
    button.textContent = label;
    button.addEventListener('click', async () => {
      await onPick();
      keepFocus();
    });
    helpChoices.append(button);
  }

  // The pressed button is often redrawn, so focus moves to the first new choice
  function keepFocus() {
    if (helpPanel.hidden || helpPanel.contains(document.activeElement)) return;
    const first = helpChoices.querySelector('button, a');
    (first || helpTitle).focus({ preventScroll: true });
  }

  function linkChoice(label, href, primary) {
    const link = document.createElement('a');
    link.className = primary ? 'btn help-link-btn' : 'help-choice';
    link.href = href;
    link.textContent = label;
    helpChoices.append(link);
  }

  function scrollDown() {
    helpBody.scrollTop = helpBody.scrollHeight;
  }

  function scrollToShow(element) {
    const gap = element.getBoundingClientRect().top - helpBody.getBoundingClientRect().top;
    helpBody.scrollTop += gap - 12;
  }

  function timeText(iso) {
    return new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  // ==========================================
  // 4. Screens
  // ==========================================
  async function showTopics() {
    clearChat();
    topic = null;
    conversationId = null;
    helpSub.textContent = 'Quick answers now, or chat with our team.';
    say('Hello. What can we help with?');
    TOPICS.forEach((t) => choice(t.label, () => showAnswer(t)));
    // Customers who already wrote to the team can go back to it
    if (signedIn() && client) {
      const { data } = await client.rpc('my_chats');
      if (data && data.length && topic === null && !conversationId) {
        const unread = data.some((c) => c.unread);
        choice(unread ? 'Your messages (new reply)' : 'Your messages', showConversations);
      }
    }
  }

  function showAnswer(t) {
    clearChat();
    topic = t.key;
    say('Hello. What can we help with?');
    const asked = say(t.label, 'me');
    if (t.key === 'my_order') {
      // Phones show a person icon at the top instead of the name
      const accountStep = isMobile ? 'Tap the person icon at the top right.' : 'Select your name at the top right ("Hi, …").';
      if (signedIn()) {
        addLink(say(`To see your orders and where each one is:\n1. ${accountStep}\n2. Open the Orders tab.\n3. Choose an order to see its status and pieces.`), 'Open your orders', page('orders.html'));
      } else {
        addLink(say(`To see your orders and where each one is:\n1. Sign in.\n2. ${accountStep}\n3. Open the Orders tab, then choose an order to see its status and pieces.`), 'Sign in', signInHref);
      }
    } else {
      const bubble = say(t.answer);
      if (t.link) addLink(bubble, t.link.text, t.link.href);
    }
    if (t.key === 'other') {
      choice('Talk to a person', showPerson);
    } else {
      say('Did that answer it?');
      choice('Yes, thanks', () => {
        say('Yes, thanks', 'me');
        say('Glad that helped.');
        helpChoices.textContent = '';
        choice('Ask something else', showTopics);
      });
      choice('Talk to a person', showPerson);
    }
    choice('Back to topics', showTopics);
    // Long answers start at the top, just under the question
    scrollToShow(asked);
  }

  function showPerson() {
    say('Talk to a person', 'me');
    helpChoices.textContent = '';
    if (!signedIn()) {
      say('Sign in to message our team, so they know which account and orders to look at.');
      linkChoice('Sign in', signInHref, true);
      linkChoice('Create an account', registerHref, false);
      choice('Back to topics', showTopics);
      scrollDown();
      return;
    }
    say('Write your message below. A team member will reply here in a few minutes.');
    showForm();
  }

  function showForm() {
    helpLabel.textContent = 'Your message';
    helpForm.hidden = false;
    choice('Back to topics', showTopics);
    scrollDown();
    helpInput.focus();
  }

  // A closed chat stays closed, so writing again starts a new one
  function startNewChat() {
    clearChat();
    stopPolling();
    conversationId = null;
    helpSub.textContent = `About: ${topicLabel(topic)}`;
    say('Write your message below. A team member will reply here in a few minutes.');
    showForm();
  }

  async function showConversations() {
    clearChat();
    helpSub.textContent = 'Your messages with our team.';
    const { data, error } = await client.rpc('my_chats');
    if (error || !data) {
      say('Your messages could not be loaded. Please try again.');
    } else {
      data.forEach((c) => {
        const label = `${topicLabel(c.topic)} · ${timeText(c.last_message_at)}${c.unread ? ' · new reply' : ''}${c.status === 'open' ? '' : ' · closed'}`;
        choice(label, () => openConversation(c.conversation_id, c.topic));
      });
    }
    choice('Back to topics', showTopics);
  }

  async function openConversation(id, topicKey) {
    clearChat();
    conversationId = id;
    topic = topicKey;
    helpSub.textContent = `About: ${topicLabel(topicKey)}`;
    const open = await drawMessages();
    if (open) {
      helpLabel.textContent = 'Your message';
      helpForm.hidden = false;
      choice('Back to topics', showTopics);
      startPolling();
    }
  }

  // Returns false once the chat has closed
  async function drawMessages() {
    const [messages, chats] = await Promise.all([
      client.rpc('my_chat_messages', { p_conversation_id: conversationId }),
      client.rpc('my_chats'),
    ]);
    if (messages.error || !messages.data) return true;
    helpLog.textContent = '';
    messages.data.forEach((m) => {
      const who = m.sender === 'customer' ? 'me' : 'team';
      say(m.body, who, `${m.author} · ${timeText(m.created_at)}`);
    });
    const chat = (chats.data || []).find((c) => c.conversation_id === conversationId);
    const open = !chat || chat.status === 'open';
    if (!open) showClosed(chat);
    scrollDown();
    refreshDot();
    return open;
  }

  function showClosed(chat) {
    stopPolling();
    helpForm.hidden = true;
    helpChoices.textContent = '';
    say(`This chat was closed${chat.closed_at ? ` at ${timeText(chat.closed_at)}` : ''}. Message us again anytime.`).parentElement.classList.add('help-msg-note');
    choice('Start a new chat', startNewChat);
    choice('Back to topics', showTopics);
    keepFocus();
  }

  // New replies show while the conversation is open
  function startPolling() {
    stopPolling();
    pollTimer = setInterval(() => { if (!helpPanel.hidden && conversationId) drawMessages(); }, 20000);
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  // ==========================================
  // 5. Sending
  // ==========================================
  helpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = helpInput.value.trim();
    if (!body || !client) return;
    helpSend.disabled = true;
    helpError.hidden = true;
    let result;
    if (conversationId) {
      result = await client.rpc('chat_send', { p_conversation_id: conversationId, p_body: body });
    } else {
      result = await client.rpc('chat_start', { p_topic: topic || 'other', p_body: body });
      if (!result.error) conversationId = result.data;
    }
    helpSend.disabled = false;
    if (result.error && result.error.code === '55000') {
      // The chat closed while the customer was typing
      await openConversation(conversationId, topic);
      return;
    }
    if (result.error) {
      helpError.textContent = result.error.message || 'The message could not be sent. Please try again.';
      helpError.hidden = false;
      return;
    }
    helpInput.value = '';
    await openConversation(conversationId, topic);
    helpInput.focus();
  });

  // ==========================================
  // 6. Opening and closing
  // ==========================================
  function openHelp() {
    helpPanel.hidden = false;
    helpButton.setAttribute('aria-expanded', 'true');
    document.body.classList.add('help-open');
    if (!helpLog.childElementCount) showTopics();
    helpTitle.focus();
  }

  function closeHelp() {
    helpPanel.hidden = true;
    helpButton.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('help-open');
    stopPolling();
    helpButton.focus();
  }

  helpButton.addEventListener('click', () => (helpPanel.hidden ? openHelp() : closeHelp()));
  if (helpClose) helpClose.addEventListener('click', closeHelp);
  helpPanel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeHelp();
  });

  // Other pages (like the account page) can open the chat on the messages list
  window.villwick = window.villwick || {};
  window.villwick.openMessages = async () => {
    openHelp();
    if (signedIn() && client) await showConversations();
  };

  // ==========================================
  // 7. A dot on the Help button when the team has replied
  // ==========================================
  async function refreshDot() {
    if (!signedIn() || !client) {
      helpDot.hidden = true;
      return;
    }
    const { data } = await client.rpc('my_chats');
    helpDot.hidden = !(data && data.some((c) => c.unread));
  }

  // The account page's Messages button
  if (openMessagesButton) openMessagesButton.addEventListener('click', window.villwick.openMessages);

  if (window.villwick.accountReady) window.villwick.accountReady.then(refreshDot);
});
