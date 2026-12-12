// Messages page (Super Admin and Admin): read and answer the shop's help chat
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const statusTabs = document.querySelectorAll('.tab-button[data-status]');
  const listMessage = document.getElementById('listMessage');
  const conversationList = document.getElementById('conversationList');
  const threadTitle = document.getElementById('threadTitle');
  const threadMeta = document.getElementById('threadMeta');
  const statusButton = document.getElementById('statusButton');
  const threadLog = document.getElementById('threadLog');
  const replyForm = document.getElementById('replyForm');
  const replyLabel = document.getElementById('replyLabel');
  const replyInput = document.getElementById('replyInput');
  const replyButton = document.getElementById('replyButton');
  const replyMessage = document.getElementById('replyMessage');
  if (!conversationList || !threadLog || !replyForm) return;

  const { client, ready, DEMO_TEXT, friendlyError } = window.villwickAdmin;

  const TOPICS = { shipping: 'Shipping and delivery', returns: 'Returns', sizing: 'Ring sizing', my_order: 'My order', other: 'Something else' };
  let status = 'open';
  let conversations = [];
  let current = null;
  let isDemo = false;

  // ==========================================
  // 2. Helpers
  // ==========================================
  const timeText = (iso) => new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const sinceText = (iso) => new Date(iso).toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });

  function showError(box, error, fallback) {
    box.textContent = friendlyError(error, fallback);
    box.hidden = false;
  }

  // ==========================================
  // 3. The list of conversations
  // ==========================================
  async function loadList(keepId) {
    listMessage.hidden = true;
    conversationList.setAttribute('aria-busy', 'true');
    const { data, error } = await client.rpc('staff_chats', { p_status: status });
    conversationList.setAttribute('aria-busy', 'false');
    if (error) {
      conversationList.innerHTML = '';
      showError(listMessage, error, 'Messages could not be loaded.');
      return;
    }
    conversations = data || [];
    drawList(keepId);
  }

  // Customer text goes in with textContent, so nothing typed can become HTML
  function drawList(selectedId) {
    conversationList.textContent = '';
    if (!conversations.length) {
      const empty = document.createElement('li');
      empty.className = 'inbox-empty';
      empty.textContent = status === 'open' ? 'No open messages. New ones show here.' : 'No resolved messages yet.';
      conversationList.append(empty);
      return;
    }
    conversations.forEach((c) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'conversation';
      if (c.conversation_id === selectedId) button.setAttribute('aria-current', 'true');
      button.innerHTML = `
        <span class="conversation-top"><span class="conversation-name"></span><span class="conversation-time"></span></span>
        <span class="conversation-topic"></span>
        <span class="conversation-last"></span>`;
      button.querySelector('.conversation-name').textContent = c.customer_name || 'Customer';
      button.querySelector('.conversation-time').textContent = timeText(c.last_message_at);
      button.querySelector('.conversation-topic').textContent = TOPICS[c.topic] || 'Something else';
      button.querySelector('.conversation-last').textContent = c.last_message || '';
      if (c.unread) {
        button.classList.add('is-unread');
        const label = document.createElement('span');
        label.className = 'sr-only';
        label.textContent = ', unread';
        button.querySelector('.conversation-name').append(label);
      }
      button.addEventListener('click', () => openConversation(c));
      item.append(button);
      conversationList.append(item);
    });
  }

  statusTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      status = tab.dataset.status;
      statusTabs.forEach((t) => t.setAttribute('aria-pressed', String(t === tab)));
      clearThread();
      loadList();
    });
  });

  // ==========================================
  // 4. One conversation
  // ==========================================
  function clearThread() {
    current = null;
    threadTitle.textContent = 'Choose a conversation';
    threadMeta.textContent = 'Pick one from the list to read it and reply.';
    threadLog.textContent = '';
    replyForm.hidden = true;
    statusButton.hidden = true;
  }

  async function openConversation(c) {
    current = c;
    const orders = Number(c.order_count) === 1 ? '1 order' : `${c.order_count} orders`;
    threadTitle.textContent = c.customer_name || 'Customer';
    threadMeta.textContent = `${TOPICS[c.topic] || 'Something else'} · Customer since ${sinceText(c.customer_since)} · ${orders}`;
    statusButton.textContent = c.status === 'open' ? 'Mark as resolved' : 'Open again';
    statusButton.hidden = false;
    replyLabel.textContent = `Reply to ${(c.customer_name || 'the customer').split(' ')[0]}`;
    replyForm.hidden = false;
    replyMessage.hidden = true;
    await drawMessages();
    drawList(c.conversation_id);
    threadTitle.focus();
  }

  async function drawMessages() {
    const { data, error } = await client.rpc('staff_chat_messages', { p_conversation_id: current.conversation_id });
    threadLog.textContent = '';
    if (error) {
      showError(listMessage, error, 'This conversation could not be loaded.');
      return;
    }
    (data || []).forEach((m) => {
      const wrap = document.createElement('div');
      wrap.className = `thread-msg ${m.sender === 'staff' ? 'from-staff' : 'from-customer'}`;
      const bubble = document.createElement('p');
      bubble.className = 'thread-bubble';
      bubble.textContent = m.body;
      const meta = document.createElement('p');
      meta.className = 'thread-time';
      meta.textContent = `${m.author} · ${timeText(m.created_at)}`;
      wrap.append(bubble, meta);
      threadLog.append(wrap);
    });
    threadLog.scrollTop = threadLog.scrollHeight;
    // Reading marks the messages as read, so the list and sidebar count update
    if (current.unread && !isDemo) {
      current.unread = false;
      if (window.villwickAdmin.refreshMessageCount) window.villwickAdmin.refreshMessageCount();
    }
  }

  // ==========================================
  // 5. Reply and resolve
  // ==========================================
  replyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!current) return;
    const body = replyInput.value.trim();
    if (!body) return;
    if (isDemo) { replyMessage.textContent = DEMO_TEXT; replyMessage.hidden = false; return; }
    replyButton.disabled = true;
    replyMessage.hidden = true;
    const { error } = await client.rpc('staff_chat_reply', { p_conversation_id: current.conversation_id, p_body: body });
    replyButton.disabled = false;
    if (error) { showError(replyMessage, error, 'The reply could not be sent.'); return; }
    replyInput.value = '';
    await drawMessages();
    await loadList(current.conversation_id);
  });

  statusButton.addEventListener('click', async () => {
    if (!current) return;
    if (isDemo) { replyMessage.textContent = DEMO_TEXT; replyMessage.hidden = false; return; }
    const next = current.status === 'open' ? 'resolved' : 'open';
    const { error } = await client.rpc('staff_chat_set_status', { p_conversation_id: current.conversation_id, p_status: next });
    if (error) { showError(replyMessage, error, 'The status could not be changed.'); return; }
    clearThread();
    await loadList();
  });

  // ==========================================
  // 6. Start
  // ==========================================
  ready.then((staff) => {
    if (!staff) return;
    isDemo = Boolean(staff.is_demo);
    loadList();
  });
});
