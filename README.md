# Smart Select AI

Chrome 浏览器扩展（Manifest V3），选中网页上的文字即可获得 AI 回复，无需离开当前页面。

## 功能特性

- 选中任意文本，点击浮窗按钮即可提问
- 支持流式输出，实时显示 AI 回复
- 可拖拽、可调整大小的回复弹窗
- 自定义 Markdown 渲染（标题、加粗、代码块、列表等）
- 自动适配深色模式
- 一键复制回复内容
- 兼容所有 OpenAI 格式的 API（DeepSeek、OpenAI、本地模型等）

## 安装方法

1. 下载或克隆本仓库
2. 打开 Chrome 浏览器，访问 `chrome://extensions`
3. 开启右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择本项目的 `mouse` 目录
5. 安装完成后，点击扩展图标进行设置

## 使用方法

1. 首次使用需点击扩展图标，填写以下配置：
   - **API 地址**：OpenAI 兼容的 API 端点（默认为 DeepSeek）
   - **API Key**：你的 API 密钥
   - **模型名称**：使用的模型（如 `deepseek-chat`）
   - **系统提示词**：自定义 AI 的回答风格
2. 在任意网页上选中文本
3. 点击出现的「回复」按钮
4. 等待 AI 回复显示在弹窗中

## 项目结构

```
mouse/
├── manifest.json     # 扩展清单文件（MV3）
├── background.js     # Service Worker — 处理 AI API 请求与流式转发
├── content.js        # 内容脚本 — 选中文本、UI 弹窗、Markdown 渲染
├── popup.html        # 设置页面
└── popup.js          # 设置逻辑
```

## 配置说明

| 配置项 | 默认值 | 说明 |
|---|---|---|
| API 地址 | `https://api.deepseek.com` | OpenAI 兼容的 API 基础地址 |
| API Key | （空） | 你的 API 密钥，需自行填写 |
| 模型名称 | `deepseek-chat` | 使用的模型名称 |
| 系统提示词 | `一句话精准回答。` | 控制 AI 回答风格 |
| 最大 Token | `256` | 单次回复最大 token 数 |
| 思考模式 | `关闭` | 开启后禁用截断超时，适用于推理模型 |
| 截断超时 | `5 秒` | 非思考模式下，超时自动截断回复 |

## 技术要点

- **Shadow DOM 隔离**：UI 元素使用封闭的 Shadow DOM，与网页互不干扰
- **流式传输**：通过 SSE 解析 API 响应，逐字显示回复
- **Service Worker 保活**：使用长连接端口防止 Chrome 终止 Service Worker
- **请求去重**：快速连续提问时自动取消前一个请求

## 开发调试

- 修改代码后，在 `chrome://extensions` 页面点击扩展的刷新按钮
- 调试内容脚本：在目标网页上打开 DevTools 查看 Console
- 调试 Service Worker：在 `chrome://extensions` 页面点击「Service Worker」链接

## 隐私说明

- API Key 仅存储在浏览器本地（`chrome.storage.sync`），不会上传到任何第三方服务
- 扩展不会收集或存储用户的浏览数据
- 所有 AI 请求直接从浏览器发送到你配置的 API 端点

## 许可证

MIT License
