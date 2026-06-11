(function () {
  if (window.SupportCopilotWidgetLoaded) return;
  window.SupportCopilotWidgetLoaded = true;

  const script = document.currentScript;
  const baseUrl = (script?.dataset.supportCopilotUrl || window.SUPPORT_COPILOT_URL || 'http://localhost:3000').replace(/\/$/, '');
  const position = script?.dataset.position || 'right';
  const primary = script?.dataset.primary || '#6366f1';
  const title = script?.dataset.title || 'Support Copilot';
  const context = script?.dataset.context || '';

  const style = document.createElement('style');
  style.textContent = `
    #scw-bubble{position:fixed;bottom:24px;${position}:24px;width:62px;height:62px;border-radius:22px;border:1px solid rgba(255,255,255,.26);background:linear-gradient(135deg,${primary},#8b5cf6,#06b6d4);color:white;display:grid;place-items:center;cursor:pointer;z-index:2147483600;box-shadow:0 24px 60px rgba(79,70,229,.36);transition:transform .18s ease, box-shadow .18s ease}
    #scw-bubble:hover{transform:translateY(-2px) scale(1.03);box-shadow:0 30px 80px rgba(79,70,229,.46)}
    #scw-bubble svg{width:28px;height:28px}
    #scw-panel{position:fixed;bottom:98px;${position}:24px;width:min(420px,calc(100vw - 32px));height:min(680px,calc(100vh - 130px));border-radius:26px;overflow:hidden;background:#0f172a;box-shadow:0 32px 100px rgba(15,23,42,.42);z-index:2147483599;display:none;border:1px solid rgba(148,163,184,.28)}
    #scw-panel.open{display:block;animation:scw-pop .18s ease-out}
    #scw-top{height:48px;background:linear-gradient(135deg,#111827,#1e293b);color:#f8fafc;display:flex;align-items:center;justify-content:space-between;padding:0 12px 0 16px;font:600 14px Inter,system-ui,sans-serif;border-bottom:1px solid rgba(148,163,184,.2)}
    #scw-close{border:0;background:rgba(255,255,255,.08);color:white;border-radius:10px;padding:6px 9px;cursor:pointer}
    #scw-frame{width:100%;height:calc(100% - 48px);border:0;background:white}
    @keyframes scw-pop{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
    @media(max-width:520px){#scw-panel{bottom:0;${position}:0;width:100vw;height:100vh;border-radius:0}#scw-bubble{bottom:16px;${position}:16px}}
  `;
  document.head.appendChild(style);

  const bubble = document.createElement('button');
  bubble.id = 'scw-bubble';
  bubble.type = 'button';
  bubble.setAttribute('aria-label', 'Open support chat');
  bubble.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-5l-5 5v-5z"/></svg>';

  const panel = document.createElement('div');
  panel.id = 'scw-panel';
  panel.innerHTML = `<div id="scw-top"><span>${title}</span><button id="scw-close" type="button">Close</button></div>`;

  const iframe = document.createElement('iframe');
  iframe.id = 'scw-frame';
  iframe.allow = 'microphone; clipboard-write';
  const prompt = context ? `?prompt=${encodeURIComponent(context)}` : '';
  iframe.src = `${baseUrl}/chat${prompt}`;
  panel.appendChild(iframe);

  document.body.appendChild(bubble);
  document.body.appendChild(panel);

  function openPanel() {
    panel.classList.add('open');
    iframe.contentWindow?.postMessage({ type: 'support-copilot:open', context }, baseUrl);
    const token = localStorage.getItem('access_token');
    if (token) iframe.contentWindow?.postMessage({ type: 'support-copilot:token', token }, baseUrl);
  }
  function closePanel() { panel.classList.remove('open'); }

  bubble.addEventListener('click', () => panel.classList.contains('open') ? closePanel() : openPanel());
  panel.querySelector('#scw-close').addEventListener('click', closePanel);
  window.SupportCopilotWidget = { open: openPanel, close: closePanel, baseUrl };
})();
