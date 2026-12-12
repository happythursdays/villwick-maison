// Messages page (Super Admin and Admin): answer the live help chats assigned to you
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
  const awayStatus = document.getElementById('awayStatus');
  const awayText = document.getElementById('awayText');
  if (!conversationList || !threadLog || !replyForm) return;

  const { client, ready, DEMO_TEXT, friendlyError } = window.villwickAdmin;

  const TOPICS = { shipping: 'Shipping and delivery', returns: 'Returns', sizing: 'Ring sizing', my_order: 'My order', other: 'Something else' };
  let status = 'open';
  let conversations = [];
  let current = null;
  let isDemo = false;
  let isSuperAdmin = false;
  let myFirstName = '';

  // ==========================================
  // 2. Helpers
  // ==========================================
  const timeText = (iso) => new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const clockText = (iso) => new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  const minutesLeft = (iso) => Math.max(0, Math.ceil((new Date(iso) - Date.now()) / 60000));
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
      empty.textContent = status === 'open' ? 'No open chats. New ones show here.' : 'No closed chats yet.';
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
      button.querySelector('.conversation-topic').textContent = topicLine(c);
      button.querySelector('.conversation-last').textContent = c.last_sender === 'staff' ? `You: ${c.last_message || ''}` : (c.last_message || '');
      if (!c.assigned_name && c.status === 'open') button.classList.add('is-waiting');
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

  // Topic, plus who has it (Super Admins), a move, or the closing timer
  function topicLine(c) {
    const parts = [TOPICS[c.topic] || 'Something else'];
    if (isSuperAdmin) parts.push(c.assigned_name ? `Assigned to ${c.assigned_name}` : 'Unassigned');
    if (c.moved_from_name) parts.push(`moved from ${c.moved_from_name}`);
    if (c.closes_at) parts.push(`closes in ${minutesLeft(c.closes_at)} min`);
    return parts.join(' · ');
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
    threadTitle.textContent = 'Choose a chat';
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
    // A closed chat is read only; the customer starts a new one to write again
    const open = c.status === 'open';
    statusButton.hidden = !open;
    const firstName = (c.customer_name || 'the customer').split(' ')[0];
    replyLabel.textContent = myFirstName
      ? `Reply to ${firstName} · they see it from "${myFirstName} · Vill-Wick team"`
      : `Reply to ${firstName}`;
    replyForm.hidden = !open;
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
      if (m.sender === 'note') {
        const note = document.createElement('p');
        note.className = 'thread-note';
        note.textContent = `${m.body} (${clockText(m.created_at)})`;
        threadLog.append(note);
        return;
      }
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
    if (current.status !== 'open' && current.closed_at) {
      const note = document.createElement('p');
      note.className = 'thread-note';
      const why = current.closed_reason === 'quiet' ? 'the customer did not reply for 15 minutes' : 'closed by the team';
      note.textContent = `Chat closed at ${timeText(current.closed_at)}, ${why}.`;
      threadLog.append(note);
    }
    threadLog.scrollTop = threadLog.scrollHeight;
    // Reading marks the messages as read, so the list and sidebar count update
    if (current.unread && !isDemo) {
      current.unread = false;
      if (window.villwickAdmin.refreshMessageCount) window.villwickAdmin.refreshMessageCount();
    }
  }

  // New chats, replies and timers show without reloading the page
  async function refresh() {
    if (document.hidden) return;
    const openId = current && current.conversation_id;
    await loadList(openId);
    if (!openId) return;
    const fresh = conversations.find((c) => c.conversation_id === openId);
    if (!fresh) {
      // Closed by the timer or moved to someone else
      if (status === 'open') { clearThread(); threadMeta.textContent = 'That chat was closed or moved, so it left this list.'; }
      return;
    }
    if (fresh.last_message_at !== current.last_message_at || fresh.unread) {
      current = fresh;
      await drawMessages();
    }
  }

  // ==========================================
  // 5. Reply and close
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
    const { error } = await client.rpc('staff_chat_set_status', { p_conversation_id: current.conversation_id, p_status: 'resolved' });
    if (error) { showError(replyMessage, error, 'The chat could not be closed.'); return; }
    clearThread();
    await loadList();
  });

  // ==========================================
  // 6. Start
  // ==========================================
  async function showAway() {
    const { data, error } = await client.rpc('my_chat_away');
    if (error) return;
    awayText.textContent = data ? 'Away' : 'Available';
    awayStatus.classList.toggle('is-away', Boolean(data));
    awayStatus.hidden = false;
  }

  ready.then((staff) => {
    if (!staff) return;
    isDemo = Boolean(staff.is_demo);
    isSuperAdmin = staff.role === 'super_admin';
    myFirstName = (staff.display_name || '').trim().split(' ')[0];
    loadList();
    showAway();
    setInterval(refresh, 20000);
  });
});
