// Staff overview: greeting, what the role can do, and links to the tools
document.addEventListener('DOMContentLoaded', () => {
  // ==========================================
  // 1. Elements
  // ==========================================
  const greetingText = document.getElementById('greeting');
  const deniedMessage = document.getElementById('deniedMessage');

  if (!greetingText) return;

  const { ready } = window.villwickAdmin;

  // ==========================================
  // 2. Role descriptions
  // ==========================================
  const ROLE_TEXT = {
    super_admin: 'Full access to products, analytics and the team.',
    admin: 'Access to products: add, edit and archive them.',
    data_scientist: 'Access to analytics and downloads, with no personal data and no catalog changes.'
  };

  // Greeting follows the store's clock (Manila), not the visitor's
  function greeting() {
    const hour = Number(new Intl.DateTimeFormat('en-PH', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Manila' }).format(new Date()));
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  // ==========================================
  // 3. Start
  // ==========================================
  ready.then((staff) => {
    if (!staff) return;
    const firstName = staff.display_name.split(' ')[0];
    greetingText.textContent = `${greeting()}, ${firstName}. ${ROLE_TEXT[staff.role] || ''}`;
    if (deniedMessage && new URLSearchParams(location.search).has('denied')) deniedMessage.hidden = false;
  });
});
