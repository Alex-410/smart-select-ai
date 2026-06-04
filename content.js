(function () {
  'use strict';

  // ============================================================
  //  Smart Select AI — Content Script (Shadow DOM)
  //  通过 closed Shadow DOM 隔离 UI，防止页面 JS 检测插件
  // ============================================================

  let selectedText = '';
  let isProcessing = false;
  let isButtonVisible = false;

  // ---------- drag / resize state ----------
  let isDragging = false;
  let isResizing = false;
  let dragOffX = 0, dragOffY = 0;
  let resizeStartX = 0, resizeStartY = 0;
  let resizeStartW = 0, resizeStartH = 0;

  // ---------- streaming state ----------
  let streamedText = '';
  let streamTimer = null;
  let streamGen = 0;
  let currentReqId = null;
  let swPort = null;

  // ============================================================
  //  SHADOW DOM — 页面无法访问内部元素
  // ============================================================
  const compId = 'x' + Math.random().toString(36).slice(2, 10);
  const host = document.createElement('div');
  host.id = compId;
  const shadow = host.attachShadow({ mode: 'closed' });

  // ---------- inject styles ----------
  const s = document.createElement('style');
  s.textContent = `
    #btn {
      position: fixed;
      z-index: 2147483647;
      display: none;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      background: rgba(0,0,0,0.08);
      color: #333;
      font: 12px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      border-radius: 14px;
      cursor: pointer;
      box-shadow: 0 1px 6px rgba(0,0,0,0.05);
      user-select: none;
      white-space: nowrap;
      transition: background 0.15s;
      pointer-events: auto;
      border: 1px solid rgba(0,0,0,0.06);
    }
    #btn:hover { background: rgba(0,0,0,0.14); }
    #btn svg { width: 13px; height: 13px; flex-shrink: 0; opacity: 0.6; }
    #btn .label { pointer-events: none; opacity: 0.7; }
    #btn .spinner {
      width: 13px; height: 13px;
      border: 2px solid rgba(0,0,0,0.1);
      border-top-color: rgba(0,0,0,0.3);
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
    }

    #popup {
      all: initial;
      position: fixed;
      z-index: 2147483647;
      display: none;
      min-width: 260px;
      min-height: 140px;
      width: 400px;
      height: 460px;
      background: rgba(255,255,255,0.12);
      border: none;
      border-radius: 12px;
      box-shadow: none;
      font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: rgba(0,0,0,0.45);
      overflow: hidden;
      flex-direction: column;
      pointer-events: auto;
      user-select: none;
    }
    #popup .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 14px;
      border-bottom: none;
      background: transparent;
      flex-shrink: 0;
      cursor: grab;
    }
    #popup .header:active { cursor: grabbing; }
    #popup .header .title {
      font-weight: 500;
      font-size: 13px;
      display: flex;
      align-items: center;
      gap: 5px;
      opacity: 0.3;
      pointer-events: none;
    }
    #popup .header .title svg { width: 14px; height: 14px; }
    #popup .close-btn {
      all: initial;
      width: 20px; height: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      color: rgba(0,0,0,0.25);
      background: transparent;
      flex-shrink: 0;
    }
    #popup .close-btn:hover { color: rgba(0,0,0,0.4); }

    #popup .body {
      padding: 12px 16px;
      overflow-y: auto;
      flex: 1;
      user-select: text;
      scrollbar-width: none;
    }
    #popup .body::-webkit-scrollbar { display: none; }
    #popup .selected-text {
      padding: 8px 10px;
      background: transparent;
      border-left: 1px solid rgba(0,0,0,0.04);
      border-radius: 0;
      font-size: 13px;
      color: rgba(0,0,0,0.15);
      margin-bottom: 10px;
      word-break: break-word;
      max-height: 80px;
      overflow-y: auto;
      scrollbar-width: none;
    }
    #popup .selected-text::-webkit-scrollbar { display: none; }
    #popup .selected-text::before { content: ""; display: none; }

    #popup .resize-handle {
      position: absolute;
      left: 0; top: 0;
      width: 24px; height: 24px;
      cursor: nwse-resize;
      z-index: 10;
    }
    #popup .resize-handle::after {
      content: '';
      position: absolute;
      left: 5px; top: 5px;
      width: 6px; height: 6px;
      border-left: 1.5px solid rgba(0,0,0,0.2);
      border-top: 1.5px solid rgba(0,0,0,0.2);
    }

    #popup .response {
      font-size: 14px;
      line-height: 1.7;
      color: rgba(0,0,0,0.22);
      word-break: break-word;
    }
    #popup .response p { margin: 0 0 8px; }
    #popup .response p:last-child { margin-bottom: 0; }
    #popup .response h1, #popup .response h2, #popup .response h3, #popup .response h4 {
      margin: 10px 0 4px; font-weight: 600; line-height: 1.3;
    }
    #popup .response h1 { font-size: 17px; }
    #popup .response h2 { font-size: 16px; }
    #popup .response h3 { font-size: 15px; }
    #popup .response h4 { font-size: 14px; }
    #popup .response ul, #popup .response ol { margin: 4px 0; padding-left: 20px; }
    #popup .response li { margin: 2px 0; }
    #popup .response code {
      font-family: "SF Mono", "Consolas", monospace;
      font-size: 13px;
      background: rgba(0,0,0,0.03);
      padding: 1px 5px;
      border-radius: 3px;
    }
    #popup .response pre {
      background: rgba(0,0,0,0.025);
      padding: 10px 12px;
      border-radius: 6px;
      overflow-x: auto;
      margin: 8px 0;
    }
    #popup .response pre code { background: none; padding: 0; border-radius: 0; }
    #popup .response blockquote {
      margin: 6px 0;
      padding: 4px 10px;
      border-left: 3px solid rgba(0,0,0,0.08);
      color: rgba(0,0,0,0.22);
    }
    #popup .response hr { border: none; border-top: 1px solid rgba(0,0,0,0.04); margin: 10px 0; }
    #popup .response a { color: rgba(0,0,0,0.25); text-decoration: underline; }
    #popup .response .loading {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 16px 0;
      color: rgba(0,0,0,0.18);
      font-size: 13px;
    }
    #popup .response .loading .spinner {
      width: 16px; height: 16px;
      border: 2px solid rgba(0,0,0,0.04);
      border-top-color: rgba(0,0,0,0.1);
      border-radius: 50%;
      animation: spin 0.6s linear infinite;
    }
    #popup .response .error { color: rgba(220,38,38,0.35); padding: 8px 0; font-size: 13px; }
    #popup .response .truncated { font-size: 12px; color: rgba(0,0,0,0.15); margin-top: 6px; }

    @keyframes spin { to { transform: rotate(360deg); } }

    @media (prefers-color-scheme: dark) {
      #btn {
        background: rgba(255,255,255,0.06);
        color: rgba(255,255,255,0.7);
        border-color: rgba(255,255,255,0.06);
        box-shadow: none;
      }
      #btn:hover { background: rgba(255,255,255,0.12); }
      #btn .spinner {
        border-color: rgba(255,255,255,0.1);
        border-top-color: rgba(255,255,255,0.3);
      }
      #popup {
        background: rgba(20,25,35,0.2);
        border: none;
        color: rgba(255,255,255,0.45);
        box-shadow: none;
      }
      #popup .header { border-color: rgba(255,255,255,0.03); }
      #popup .header .title { opacity: 0.2; }
      #popup .close-btn { color: rgba(255,255,255,0.25); }
      #popup .close-btn:hover { color: rgba(255,255,255,0.4); }
      #popup .selected-text {
        background: transparent;
        border-color: rgba(255,255,255,0.04);
        color: rgba(255,255,255,0.15);
      }
      #popup .selected-text::before { content: ""; display: none; }
      #popup .response { color: rgba(255,255,255,0.22); }
      #popup .response code { background: rgba(255,255,255,0.04); }
      #popup .response pre { background: rgba(255,255,255,0.03); }
      #popup .response blockquote { border-color: rgba(255,255,255,0.08); color: rgba(255,255,255,0.22); }
      #popup .response hr { border-color: rgba(255,255,255,0.04); }
      #popup .response a { color: rgba(255,255,255,0.25); }
      #popup .response .loading { color: rgba(255,255,255,0.15); }
      #popup .response .loading .spinner { border-color: rgba(255,255,255,0.04); border-top-color: rgba(255,255,255,0.12); }
      #popup .response .truncated { color: rgba(255,255,255,0.15); }
      #popup .resize-handle::after { border-color: rgba(255,255,255,0.15); }
    }
  `;
  shadow.appendChild(s);

  // ============================================================
  //  CREATE UI (inside shadow DOM)
  // ============================================================

  // ----- floating button -----
  const btn = document.createElement('div');
  btn.id = 'btn';
  btn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
    </svg>
    <span class="label">回复</span>
  `;

  // ----- popup -----
  const popup = document.createElement('div');
  popup.id = 'popup';

  const headerEl = document.createElement('div');
  headerEl.className = 'header';
  headerEl.innerHTML = `<span class="title"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>回复</span>`;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'close-btn';
  closeBtn.textContent = '×';
  headerEl.appendChild(closeBtn);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'body';
  bodyEl.innerHTML = `
    <div class="selected-text"></div>
    <div class="response">
      <div class="loading"><div class="spinner"></div><span>...</span></div>
    </div>
  `;

  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'resize-handle';

  popup.appendChild(headerEl);
  popup.appendChild(bodyEl);
  popup.appendChild(resizeHandle);

  shadow.appendChild(btn);
  shadow.appendChild(popup);

  document.documentElement.appendChild(host);

  // ============================================================
  //  MARKDOWN RENDERER
  // ============================================================
  function renderMarkdown(str) {
    let html = str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // code block
    html = html.replace(/```(\w*)\n?([\s\S]*?)```/g, '<pre><code>$2</code></pre>');

    // inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // heading
    html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

    // bold + italic
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');

    // strikethrough
    html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');

    // link
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    // hr
    html = html.replace(/^---+$/gm, '<hr>');

    // blockquote
    html = html.replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>');

    // list items (unordered) — must be done line by line for proper wrapping
    const lines = html.split('\n');
    const out = [];
    let listType = null;

    for (let i = 0; i < lines.length; i++) {
      const ul = lines[i].match(/^[-*]\s+(.+)/);
      const ol = lines[i].match(/^\d+[.]\s+(.+)/);

      if (ul) {
        if (listType !== 'ul') {
          if (listType) out.push('</' + listType + '>');
          out.push('<ul>');
          listType = 'ul';
        }
        out.push('<li>' + ul[1] + '</li>');
      } else if (ol) {
        if (listType !== 'ol') {
          if (listType) out.push('</' + listType + '>');
          out.push('<ol>');
          listType = 'ol';
        }
        out.push('<li>' + ol[1] + '</li>');
      } else {
        if (listType) { out.push('</' + listType + '>'); listType = null; }
        out.push(lines[i]);
      }
    }
    if (listType) out.push('</' + listType + '>');
    html = out.join('\n');

    // paragraph wrap — only for bare text blocks not already wrapped
    html = html.replace(/\n\n/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');

    // wrap standalone text in <p>
    if (!/^<(h[1-4]|ul|ol|blockquote|pre|p|hr)/.test(html)) {
      html = '<p>' + html + '</p>';
    }

    return html;
  }

  // ============================================================
  //  HELPERS
  // ============================================================

  function getSelectedText() {
    const sel = window.getSelection();
    if (sel && sel.toString().trim()) return sel.toString().trim();
    const el = document.activeElement;
    if (el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && el.type === 'text'))) {
      const s = el.selectionStart, e = el.selectionEnd;
      if (s != null && e != null && s !== e) return el.value.substring(s, e).trim();
    }
    return '';
  }

  function getSelectionRect() {
    const sel = window.getSelection();
    if (sel.rangeCount > 0) {
      const r = sel.getRangeAt(0).getBoundingClientRect();
      if (r.width > 0 || r.height > 0) return r;
    }
    const el = document.activeElement;
    return el ? el.getBoundingClientRect() : null;
  }

  function showButton(rect) {
    if (isProcessing || !rect) return;
    const bw = 80;
    let left = rect.left + rect.width / 2 - bw / 2;
    let top = rect.bottom + 5;
    if (left < 8) left = 8;
    if (left + bw > window.innerWidth - 8) left = window.innerWidth - bw - 8;
    if (top + 36 > window.innerHeight) top = rect.top - 36;
    btn.style.left = left + 'px';
    btn.style.top = top + 'px';
    btn.style.display = 'flex';
    isButtonVisible = true;
  }

  function hideButton() {
    btn.style.display = 'none';
    isButtonVisible = false;
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span class="label">回复</span>`;
  }

  function saveLayout() {
    const layout = {
      x: parseInt(popup.style.left) || 0,
      y: parseInt(popup.style.top) || 0,
      width: popup.offsetWidth || 400,
      height: popup.offsetHeight || 460,
    };
    chrome.storage.sync.set({ popupLayout: layout });
  }

  function showPopup() {
    chrome.storage.sync.get('popupLayout', (res) => {
      const layout = res.popupLayout;
      if (layout) {
        popup.style.left = layout.x + 'px';
        popup.style.top = layout.y + 'px';
        popup.style.width = layout.width + 'px';
        popup.style.height = layout.height + 'px';
      } else {
        const w = 400;
        popup.style.left = Math.max(20, (window.innerWidth - w) / 2) + 'px';
        popup.style.top = Math.max(20, 80) + 'px';
        popup.style.width = w + 'px';
        popup.style.height = '460px';
      }
      popup.style.display = 'flex';
    });
  }

  function hidePopup() {
    popup.style.display = 'none';
    if (swPort) { swPort.disconnect(); swPort = null; }
    chrome.runtime.sendMessage({ action: 'streamAbort' }).catch(() => {});
  }

  function setLoading(loading) {
    if (loading) {
      bodyEl.querySelector('.response').innerHTML = `<div class="loading"><div class="spinner"></div><span>...</span></div>`;
    }
    isProcessing = loading;
  }

  function showError(msg) {
    bodyEl.querySelector('.response').innerHTML = `<div class="error">${escapeHtml(msg)}</div>`;
    if (swPort) { swPort.disconnect(); swPort = null; }
    isProcessing = false;
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ============================================================
  //  EVENTS
  // ============================================================

  document.addEventListener('mouseup', (e) => {
    if (e.target === host) return;
    setTimeout(() => {
      const text = getSelectedText();
      if (!text || text.length < 2 || isProcessing) { hideButton(); return; }
      selectedText = text;
      showButton(getSelectionRect());
    }, 10);
  });

  function finishStream(truncated) {
    if (!isProcessing) return;
    isProcessing = false;
    streamTimer = null;
    if (swPort) { swPort.disconnect(); swPort = null; }
    hideButton();
    if (truncated) {
      const respEl = bodyEl.querySelector('.response');
      respEl.innerHTML += '<div class="truncated">··· 已截断（5秒限制）</div>';
    }
  }

  btn.addEventListener('click', () => {
    if (streamTimer) { clearTimeout(streamTimer); streamTimer = null; }
    isProcessing = false;

    const text = selectedText || getSelectedText();
    if (!text) return;

    const gen = ++streamGen;
    currentReqId = null;

    btn.innerHTML = `<div class="spinner"></div><span class="label">...</span>`;
    bodyEl.querySelector('.selected-text').textContent = text;
    streamedText = '';
    showPopup();
    setLoading(true);
    isProcessing = true;

    // 打开长连接端口，防止 service worker 在流式读取期间被 Chrome 终止
    if (swPort) swPort.disconnect();
    swPort = chrome.runtime.connect({ name: 'ask' });

    chrome.storage.sync.get({ thinkingMode: false, truncateTimeout: 5 }, (items) => {
      if (gen !== streamGen) return;
      if (!items.thinkingMode) {
        const ms = (parseInt(items.truncateTimeout) || 5) * 1000;
        streamTimer = setTimeout(() => { if (gen === streamGen) finishStream(true); }, ms);
      }
    });

    chrome.runtime.sendMessage({ action: 'askAI', text }, (response) => {
      if (gen !== streamGen) return;
      if (chrome.runtime.lastError) {
        showError('通信失败: ' + chrome.runtime.lastError.message);
        hideButton();
        return;
      }
      if (!response.success) {
        showError(response.error || '未知错误');
        hideButton();
      }
    });
  });

  // 监听来自 background 的流式消息
  chrome.runtime.onMessage.addListener((request) => {
    if (request.action === 'streamInit') {
      if (!currentReqId || currentReqId < request.reqId) currentReqId = request.reqId;
    } else if (request.action === 'streamChunk') {
      if (request.reqId !== currentReqId || !isProcessing) return;
      streamedText += request.text;
      const respEl = bodyEl.querySelector('.response');
      const loading = respEl.querySelector('.loading');
      if (loading) loading.remove();
      respEl.innerHTML = renderMarkdown(streamedText);
    } else if (request.action === 'streamDone') {
      if (request.reqId !== currentReqId) return;
      if (streamTimer) { clearTimeout(streamTimer); streamTimer = null; }
      finishStream();
    } else if (request.action === 'streamError') {
      if (request.reqId !== currentReqId) return;
      if (streamTimer) { clearTimeout(streamTimer); streamTimer = null; }
      showError(request.error);
      hideButton();
    }
  });

  closeBtn.addEventListener('click', hidePopup);

  // 键盘快捷键：Ctrl+Shift+C 复制回复、Escape 关闭
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { hidePopup(); hideButton(); }
    if (e.key === 'C' && e.ctrlKey && e.shiftKey && popup.style.display === 'flex') {
      const text = bodyEl.querySelector('.response').textContent;
      if (!text) return;
      const titleEl = headerEl.querySelector('.title');
      const orig = titleEl.innerHTML;
      navigator.clipboard.writeText(text).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      });
      titleEl.innerHTML = '<span style="opacity:0.5">已复制</span>';
      setTimeout(() => { titleEl.innerHTML = orig; }, 1000);
    }
  });

  window.addEventListener('scroll', () => { if (isButtonVisible) hideButton(); });
  window.addEventListener('resize', () => { if (isButtonVisible) hideButton(); });

  document.addEventListener('mousedown', (e) => {
    if (e.target !== host) hideButton();
  });

  // ============================================================
  //  DRAG
  // ============================================================
  headerEl.addEventListener('mousedown', (e) => {
    if (e.target === closeBtn || e.button !== 0) return;
    isDragging = true;
    dragOffX = e.clientX - popup.getBoundingClientRect().left;
    dragOffY = e.clientY - popup.getBoundingClientRect().top;
    popup.style.transition = 'none';
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    popup.style.left = (e.clientX - dragOffX) + 'px';
    popup.style.top = (e.clientY - dragOffY) + 'px';
  });
  document.addEventListener('mouseup', () => {
    if (isDragging) { isDragging = false; popup.style.transition = ''; saveLayout(); }
  });

  // ============================================================
  //  RESIZE (invisible handle — bottom-right corner)
  // ============================================================
  resizeHandle.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    isResizing = true;
    resizeStartX = e.clientX;
    resizeStartY = e.clientY;
    resizeStartW = popup.offsetWidth;
    resizeStartH = popup.offsetHeight;
    popup.style.transition = 'none';
    e.stopPropagation();
    e.preventDefault();
  });
  document.addEventListener('mousemove', (e) => {
    if (!isResizing) return;
    popup.style.width = Math.max(260, resizeStartW + (e.clientX - resizeStartX)) + 'px';
    popup.style.height = Math.max(140, resizeStartH + (e.clientY - resizeStartY)) + 'px';
  });
  document.addEventListener('mouseup', () => {
    if (isResizing) { isResizing = false; popup.style.transition = ''; saveLayout(); }
  });

})();
