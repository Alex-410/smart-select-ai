let reqCounter = 0;
const activeRequests = new Map();

// 长连接端口的存在可以防止 service worker 被 Chrome 终止
chrome.runtime.onConnect.addListener((port) => {
  // 只接受连接即可保持 service worker 存活
  port.onDisconnect.addListener(() => {});
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  const tabId = sender.tab?.id;

  if (request.action === 'askAI') {
    if (!tabId) { sendResponse({ success: false, error: '无法获取标签页 ID' }); return; }

    const prev = activeRequests.get(tabId);
    if (prev) prev.controller.abort();

    const reqId = ++reqCounter;
    const controller = new AbortController();
    activeRequests.set(tabId, { controller, reqId });

    // 先发 streamInit（同步执行，等会儿 streamChunk 按序到达）
    chrome.tabs.sendMessage(tabId, { action: 'streamInit', reqId }).catch(() => {});

    sendResponse({ success: true });

    askAIStream(request.text, tabId, reqId, controller.signal)
      .catch((err) => {
        if (err.name === 'AbortError') return;
        chrome.tabs.sendMessage(tabId, { action: 'streamError', error: err.message, reqId }).catch(() => {});
      })
      .finally(() => {
        if (activeRequests.get(tabId)?.reqId === reqId) {
          activeRequests.delete(tabId);
        }
      });

    return;
  }

  if (request.action === 'streamAbort' && tabId) {
    const entry = activeRequests.get(tabId);
    if (entry) entry.controller.abort();
  }
});

async function askAIStream(userText, tabId, reqId, signal) {
  const { apiEndpoint, apiKey, model, systemPrompt, maxTokens } = await chrome.storage.sync.get({
    apiEndpoint: 'https://api.deepseek.com',
    apiKey: '',
    model: 'deepseek-chat',
    systemPrompt: '一句话精准回答。',
    maxTokens: 256,
  });

  if (!apiKey) {
    throw new Error('请先在扩展设置中配置 API Key');
  }

  const baseUrl = apiEndpoint.replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    signal,
    body: JSON.stringify({
      model: model || 'deepseek-chat',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userText },
      ],
      stream: true,
      max_tokens: maxTokens || 256,
    }),
  });

  if (!response.ok) {
    let errMsg = '';
    try { const err = await response.json(); errMsg = err.error?.message || JSON.stringify(err); }
    catch { errMsg = await response.text(); }
    throw new Error(`API 请求失败 (${response.status}): ${errMsg}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const payload = line.slice(6).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const data = JSON.parse(payload);
        const delta = data.choices?.[0]?.delta?.content;
        if (delta) {
          chrome.tabs.sendMessage(tabId, { action: 'streamChunk', text: delta, reqId }).catch(() => {});
        }
      } catch {}
    }
  }

  chrome.tabs.sendMessage(tabId, { action: 'streamDone', reqId }).catch(() => {});
}
