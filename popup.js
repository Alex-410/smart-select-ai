const $ = (id) => document.getElementById(id);

// 加载已保存的设置
chrome.storage.sync.get(
  { apiEndpoint: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat', systemPrompt: '一句话精准回答。', thinkingMode: false, maxTokens: 256, truncateTimeout: 5 },
  (items) => {
    $('apiEndpoint').value = items.apiEndpoint;
    $('apiKey').value = items.apiKey;
    $('model').value = items.model;
    $('systemPrompt').value = items.systemPrompt;
    $('thinkingMode').checked = items.thinkingMode;
    $('maxTokens').value = items.maxTokens;
    $('truncateTimeout').value = items.truncateTimeout;
  }
);

function showStatus(msg, type) {
  const el = $('status');
  el.textContent = msg;
  el.className = 'status ' + type;
}

// 保存设置
$('saveBtn').addEventListener('click', () => {
  const data = {
    apiEndpoint: $('apiEndpoint').value.trim() || 'https://api.deepseek.com',
    apiKey: $('apiKey').value.trim(),
    model: $('model').value.trim() || 'deepseek-chat',
    systemPrompt: $('systemPrompt').value.trim(),
    thinkingMode: $('thinkingMode').checked,
    maxTokens: parseInt($('maxTokens').value) || 256,
    truncateTimeout: parseInt($('truncateTimeout').value) || 5,
  };

  if (!data.apiKey) {
    showStatus('请输入 API Key', 'error');
    return;
  }

  chrome.storage.sync.set(data, () => {
    showStatus('设置已保存 ✓', 'success');
  });
});

// 测试连接
$('testBtn').addEventListener('click', async () => {
  const btn = $('testBtn');
  btn.disabled = true;
  showStatus('测试中...', 'loading');

  try {
    const baseUrl = ($('apiEndpoint').value.trim() || 'https://api.deepseek.com').replace(/\/+$/, '');
    const apiKey = $('apiKey').value.trim();
    const model = $('model').value.trim() || 'deepseek-chat';

    if (!apiKey) {
      showStatus('请先输入 API Key', 'error');
      btn.disabled = false;
      return;
    }

    const res = await fetch(`${baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: '回复"你好"即可' }],
      }),
    });

    if (!res.ok) {
      let msg = '';
      try { const d = await res.json(); msg = d.error?.message || JSON.stringify(d); }
      catch { msg = await res.text(); }
      throw new Error(msg);
    }

    showStatus('连接成功 ✓ AI 接口正常工作', 'success');
  } catch (err) {
    showStatus(`连接失败: ${err.message}`, 'error');
  } finally {
    btn.disabled = false;
  }
});
