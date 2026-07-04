const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const sync = require('./sync');

let DATA_DIR = path.join(app.getPath('home'), 'NoteMark');
let NOTES_DIR = path.join(DATA_DIR, 'notes');
const SYNC_CONFIG_PATH = path.join(DATA_DIR, 'sync-config.json');
const CATEGORIES_PATH = path.join(DATA_DIR, 'categories.json');
let pendingOpenFilePath = null;
const authorizedLocalFilePaths = new Set();
const MAX_TEXT_FILE_BYTES = 10 * 1024 * 1024;

const CONTEXT_MENU_EXTENSIONS = [
  'md', 'markdown', 'mdown', 'mkd',
  'txt', 'log', 'json', 'js', 'jsx', 'ts', 'tsx',
  'html', 'htm', 'css', 'scss', 'xml', 'yaml', 'yml',
  'toml', 'ini', 'conf', 'py', 'java', 'c', 'cpp', 'h',
  'hpp', 'cs', 'php', 'rb', 'go', 'rs', 'sh', 'bat',
  'ps1', 'sql'
];

const DEFAULT_CATEGORIES = [
  { id: 'work', name: '工作', color: '#7C3AED', icon: '💼', isPreset: true, order: 0 },
  { id: 'life', name: '生活', color: '#10B981', icon: '🏠', isPreset: true, order: 1 },
  { id: 'study', name: '学习', color: '#3B82F6', icon: '📚', isPreset: true, order: 2 },
  { id: 'idea', name: '创意', color: '#F59E0B', icon: '💡', isPreset: true, order: 3 },
  { id: 'project', name: '项目', color: '#EF4444', icon: '🎯', isPreset: true, order: 4 }
];

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (event, argv) => {
    const filePath = findTextFileArg(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    if (filePath) sendOpenLocalMarkdown(filePath);
  });
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getMarkdownTitle(filePath, content) {
  const firstHeading = content.split(/\r?\n/).find(line => /^#\s+/.test(line));
  if (firstHeading) {
    return firstHeading.replace(/^#\s+/, '').trim();
  }
  return path.basename(filePath, path.extname(filePath));
}

function isMarkdownFilePath(filePath) {
  return /\.(md|markdown|mdown|mkd)$/i.test(filePath || '');
}

function isImportableSyncFilePath(filePath) {
  return /\.(md|markdown|mdown|mkd|txt|html|htm|json)$/i.test(filePath || '');
}

function isInternalDataFile(filePath) {
  return ['sync-config.json', 'categories.json'].includes(path.basename(filePath || '').toLowerCase());
}

function isTextLikeFilePath(filePath) {
  return /\.(md|markdown|mdown|mkd|txt|log|json|js|jsx|ts|tsx|html|htm|css|scss|xml|yaml|yml|toml|ini|conf|py|java|c|cpp|h|hpp|cs|php|rb|go|rs|sh|bat|ps1|sql)$/i.test(filePath || '');
}

function getLocalFileKind(filePath) {
  if (isMarkdownFilePath(filePath)) return { fileType: 'markdown', language: 'markdown' };
  const ext = path.extname(filePath || '').slice(1).toLowerCase();
  const languageMap = {
    js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
    html: 'html', htm: 'html', css: 'css', scss: 'scss',
    json: 'json', py: 'python', java: 'java', c: 'c', cpp: 'cpp',
    h: 'c', hpp: 'cpp', cs: 'csharp', php: 'php', rb: 'ruby',
    go: 'go', rs: 'rust', sh: 'bash', bat: 'batch', ps1: 'powershell',
    sql: 'sql', xml: 'xml', yaml: 'yaml', yml: 'yaml', toml: 'toml',
    ini: 'ini', conf: 'text', txt: 'text', log: 'text'
  };
  const language = languageMap[ext] || 'text';
  return { fileType: language === 'text' ? 'text' : 'code', language };
}

function findTextFileArg(argv) {
  return argv.find(arg => isTextLikeFilePath(arg) && fs.existsSync(arg));
}

function stableNoteIdFromSource(sourceKey) {
  return `sync-${crypto.createHash('sha1').update(sourceKey).digest('hex').slice(0, 24)}`;
}

function safeReadJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderSafeExportHtml(note) {
  const title = escapeHtml(note.title || 'Untitled');
  const body = escapeHtml(note.content || '')
    .replace(/\n/g, '<br>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>${title}</title>
<style>body{font-family:Microsoft YaHei,Arial,sans-serif;padding:20px;max-width:800px;margin:0 auto;line-height:1.8}code{background:#f6f8fa;padding:2px 4px;border-radius:4px}</style>
</head>
<body>
<h1>${title}</h1>
${body}
</body>
</html>`;
}

function resolveTextFilePath(filePath) {
  if (!filePath || typeof filePath !== 'string') throw new Error('Missing file path');
  const resolved = path.resolve(filePath);
  if (!isTextLikeFilePath(resolved)) throw new Error('Only text-like files are supported');
  if (!fs.existsSync(resolved)) throw new Error('File does not exist');
  const stat = fs.statSync(resolved);
  if (!stat.isFile()) throw new Error('Only files can be opened');
  if (stat.size > MAX_TEXT_FILE_BYTES) throw new Error('File is larger than 10MB');
  return resolved;
}

function authorizeLocalFilePath(filePath) {
  const resolved = resolveTextFilePath(filePath);
  authorizedLocalFilePaths.add(resolved);
  return resolved;
}

function requireAuthorizedLocalFilePath(filePath) {
  const resolved = resolveTextFilePath(filePath);
  if (!authorizedLocalFilePaths.has(resolved)) {
    throw new Error('File is not authorized. Open it first.');
  }
  return resolved;
}

function addRegistryValue(key, valueName, type, value) {
  const args = ['add', key, '/f'];
  if (valueName) args.push('/v', valueName);
  else args.push('/ve');
  args.push('/t', type, '/d', value);
  execFileSync('reg.exe', args, { windowsHide: true, stdio: 'ignore' });
}

function deleteRegistryKey(key) {
  try {
    execFileSync('reg.exe', ['delete', key, '/f'], { windowsHide: true, stdio: 'ignore' });
  } catch {}
}

function registerWindowsContextMenu() {
  if (process.platform !== 'win32') return;
  const exePath = app.isPackaged ? process.execPath : process.argv[0];
  const command = `"${exePath}" "%1"`;
  deleteRegistryKey('HKCU\\Software\\Classes\\*\\shell\\NoteMark.Open');

  try {
    for (const ext of CONTEXT_MENU_EXTENSIONS) {
      const shellKey = `HKCU\\Software\\Classes\\.${ext}\\shell\\NoteMark.Open`;
      addRegistryValue(shellKey, null, 'REG_SZ', '用 ZM墨记 打开');
      addRegistryValue(shellKey, 'Icon', 'REG_SZ', exePath);
      addRegistryValue(`${shellKey}\\command`, null, 'REG_SZ', command);
    }
    addRegistryValue('HKCU\\Software\\Classes\\*\\shell\\NoteMark.Open', null, 'REG_SZ', '用 ZM墨记 打开');
    addRegistryValue('HKCU\\Software\\Classes\\*\\shell\\NoteMark.Open', 'Icon', 'REG_SZ', exePath);
    addRegistryValue('HKCU\\Software\\Classes\\*\\shell\\NoteMark.Open\\command', null, 'REG_SZ', command);
  } catch (e) {
    console.error('Failed to register Windows context menu:', e);
  }
  deleteRegistryKey('HKCU\\Software\\Classes\\*\\shell\\NoteMark.Open');
}

function readLocalMarkdownFile(filePath) {
  if (!filePath) throw new Error('缺少文件路径');
  if (!fs.existsSync(filePath)) throw new Error('文件不存在');
  const resolved = authorizeLocalFilePath(filePath);
  const content = fs.readFileSync(resolved, 'utf8');
  const stat = fs.statSync(resolved);
  return {
    id: `local:${resolved}`,
    path: resolved,
    title: getMarkdownTitle(resolved, content),
    content,
    ...getLocalFileKind(resolved),
    updatedAt: stat.mtime.toISOString()
  };
}

function sendOpenLocalMarkdown(filePath) {
  if (!filePath) return;
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('open_local_markdown_file', filePath);
  } else {
    pendingOpenFilePath = filePath;
  }
}

function looksLikeOpenAIChatResponse(data) {
  return data && Array.isArray(data.choices) && data.choices.length > 0;
}

function getResponseText(data) {
  if (looksLikeOpenAIChatResponse(data)) {
    const choice = data.choices.find(item => item?.message?.content || item?.delta?.content || item?.text) || data.choices[0];
    const messageContent = choice?.message?.content;
    if (typeof messageContent === 'string') return messageContent.trim();
    if (Array.isArray(messageContent)) {
      const chunks = messageContent
        .map(item => item?.text || item?.content || item?.value || item?.input_text || item?.output_text || '')
        .filter(Boolean);
      if (chunks.length) return chunks.join('\n').trim();
    }
    if (typeof choice?.text === 'string') return choice.text.trim();
    if (typeof choice?.delta?.content === 'string') return choice.delta.content.trim();
  }
  if (typeof data.output_text === 'string') {
    return data.output_text.trim();
  }
  if (typeof data.text === 'string') {
    return data.text.trim();
  }
  if (typeof data.content === 'string') {
    return data.content.trim();
  }
  if (typeof data.message === 'string') {
    return data.message.trim();
  }
  if (typeof data.result === 'string') {
    return data.result.trim();
  }
  if (typeof data.response === 'string') {
    return data.response.trim();
  }
  if (typeof data.answer === 'string') {
    return data.answer.trim();
  }
  if (typeof data.output === 'string') {
    return data.output.trim();
  }
  if (data.data) {
    const nested = getResponseText(data.data);
    if (nested) return nested;
  }
  if (Array.isArray(data.output)) {
    const chunks = [];
    for (const item of data.output) {
      if (Array.isArray(item.content)) {
        for (const contentItem of item.content) {
          if (typeof contentItem.text === 'string') chunks.push(contentItem.text);
        }
      }
    }
    if (chunks.length) return chunks.join('\n').trim();
  }
  return '';
}

function getChatCompletionsUrl(baseUrl) {
  const input = (baseUrl || 'https://api.openai.com/v1').trim();
  if (!input) throw new Error('模型接口地址不能为空');

  const withProtocol = /^https?:\/\//i.test(input)
    ? input
    : /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::|\/|$)/i.test(input)
      ? `http://${input}`
      : `https://${input}`;

  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    throw new Error(`模型接口地址格式不正确：${input}`);
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('模型接口地址只支持 http 或 https');
  }

  const trimmed = parsed.toString().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(trimmed)) return trimmed;
  if (/\/v1$/i.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

function formatAgentRequestError(error, requestUrl) {
  const message = error?.message || '智能体请求失败';
  const causeMessage = error?.cause?.message || '';
  const causeCode = error?.cause?.code || error?.code || '';
  const detail = [causeCode, causeMessage].filter(Boolean).join('：');

  if (/fetch failed/i.test(message)) {
    const suffix = detail ? `（${detail}）` : '';
    return `模型请求无法连接：${requestUrl}${suffix}。请检查这台电脑的网络、代理/VPN、防火墙，以及模型接口地址是否能在浏览器中访问。`;
  }
  if (/parse url|invalid url/i.test(message)) {
    return `模型接口地址格式不正确：${requestUrl || message}`;
  }
  if (/aborted|timeout/i.test(message)) {
    return `模型请求超时：${requestUrl}。请检查网络连通性或稍后重试。`;
  }
  return message;
}

async function requestModelChatCompletion(config = {}, messages = [], timeoutMs = 60000) {
  const apiKey = String(config.apiKey || process.env.OPENAI_API_KEY || '').trim();
  const model = String(config.model || 'gpt-4o-mini').trim();
  const requestUrl = getChatCompletionsUrl(config.baseUrl);
  const temperature = typeof config.temperature === 'number' ? config.temperature : 0.3;

  if (!apiKey) {
    throw new Error('请先在模型配置里填写 API Key');
  }
  if (!model) {
    throw new Error('请先在模型配置里填写模型名称');
  }

  const response = await fetch(requestUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      stream: false
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });

  const rawText = await response.text();
  const contentType = response.headers.get('content-type') || '';
  const parsed = parseModelResponse(rawText, contentType);
  const data = parsed.data;
  const text = parsed.text || getResponseText(data);

  return { response, rawText, data, text, requestUrl, model };
}

function parseSseText(rawText) {
  const chunks = [];
  let doneCount = 0;
  let eventCount = 0;
  for (const line of rawText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    eventCount += 1;
    const payload = trimmed.replace(/^data:\s*/, '');
    if (!payload) continue;
    if (payload === '[DONE]') {
      doneCount += 1;
      continue;
    }
    try {
      const parsed = JSON.parse(payload);
      const text = getResponseText(parsed);
      if (text) chunks.push(text);
    } catch {
      chunks.push(payload);
    }
  }
  return { text: chunks.join('').trim(), doneOnly: eventCount > 0 && doneCount === eventCount };
}

function parseModelResponse(rawText, contentType) {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return { data: {}, text: '' };

  if (trimmed.startsWith('data:')) {
    const parsedSse = parseSseText(trimmed);
    return { data: { raw: trimmed, sseDoneOnly: parsedSse.doneOnly }, text: parsedSse.text };
  }

  const shouldTryJson = contentType.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[');
  if (shouldTryJson) {
    try {
      const data = JSON.parse(trimmed);
      return { data, text: getResponseText(data) };
    } catch {}
  }

  return { data: { raw: trimmed }, text: trimmed };
}

function buildDocumentContext(meta, content) {
  const title = meta?.title || '未命名文档';
  const source = meta?.source === 'localFile' ? '本地 Markdown 文件' : '同步文档';
  const filePath = meta?.path ? `\n文件路径：${meta.path}` : '';
  return `文档来源：${source}\n文档标题：${title}${filePath}\n\n文档内容：\n${content}`;
}

function buildAgentMessages(action, content, instruction, meta = {}) {
  const systemByAction = {
    summarize: '你是 Markdown 笔记助手。请用中文总结内容，保留关键结论、待办事项和重要细节。',
    polish: '你是 Markdown 编辑助手。请在不改变事实的前提下润色文本，保持 Markdown 结构清晰。',
    continue: '你是 Markdown 写作助手。请基于已有内容自然续写，保持原有语气和结构。',
    chat: '你是 ZM墨记 的文档智能体。你可以和用户自然对话，理解当前 Markdown 文档，回答问题、提出修改建议、生成可直接追加或替换的内容。请优先使用清晰的 Markdown 排版输出，例如二级/三级标题、短段落、项目符号、表格或任务列表。除非用户明确要求全文重写，否则不要擅自输出完整替换版。',
    custom: '你是 Markdown 文件智能体。请严格根据用户指令处理内容，返回可直接使用的 Markdown 或说明。'
  };

  const label = action === 'summarize' ? '请总结以下 Markdown：'
    : action === 'polish' ? '请润色以下 Markdown：'
      : action === 'continue' ? '请续写以下 Markdown：'
        : action === 'chat' ? `用户消息：${instruction || '请分析当前文档'}\n\n当前 Markdown 文档：`
        : `用户指令：${instruction || '请处理以下 Markdown'}\n\nMarkdown 内容：`;

  return [
    { role: 'system', content: systemByAction[action] || systemByAction.chat },
    { role: 'user', content: `${label}\n\n${buildDocumentContext(meta, content)}` }
  ];
}

ensureDir(DATA_DIR);

let mainWindow;
let autoSyncInterval = null;

function setupAutoSync(intervalMs) {
  if (autoSyncInterval) {
    clearInterval(autoSyncInterval);
    autoSyncInterval = null;
  }
  if (intervalMs > 0) {
    autoSyncInterval = setInterval(async () => {
      const config = readSyncConfig();
      if (config.mode === 'webdav' && config.webdav?.url) {
        console.log('Auto sync triggered...');
        try {
          await syncWebdavAndImportExternal(config.webdav);
          if (mainWindow) {
            mainWindow.webContents.send('sync_result', { success: true, message: '自动同步成功' });
          }
        } catch (e) {
          console.error('Auto sync failed:', e);
          if (mainWindow) {
            mainWindow.webContents.send('sync_result', { success: false, message: e.message });
          }
        }
      }
    }, intervalMs * 1000);
  }
}

function readSyncConfig() {
  try {
    if (fs.existsSync(SYNC_CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(SYNC_CONFIG_PATH, 'utf8'));
    }
  } catch (e) {
    console.error('Failed to read sync config:', e);
  }
  return { mode: 'local' };
}

function readCategories() {
  try {
    if (fs.existsSync(CATEGORIES_PATH)) {
      const categories = JSON.parse(fs.readFileSync(CATEGORIES_PATH, 'utf8'));
      if (Array.isArray(categories) && categories.length > 0) {
        return categories.map(category => ({ ...category, parentId: category.parentId || null }));
      }
    }
  } catch (e) {
    console.error('Failed to read categories:', e);
  }
  fs.writeFileSync(CATEGORIES_PATH, JSON.stringify(DEFAULT_CATEGORIES, null, 2));
  return DEFAULT_CATEGORIES;
}

function writeCategories(categories) {
  try {
    fs.writeFileSync(CATEGORIES_PATH, JSON.stringify(categories, null, 2));
    return categories;
  } catch (e) {
    console.error('Failed to write categories:', e);
    throw e;
  }
}

function writeSyncConfig(config) {
  try {
    fs.writeFileSync(SYNC_CONFIG_PATH, JSON.stringify(config, null, 2));
    if (config.mode === 'folder' && config.folderSyncPath) {
      DATA_DIR = config.folderSyncPath;
      NOTES_DIR = path.join(DATA_DIR, 'notes');
      ensureDir(NOTES_DIR);
      importExternalFilesFromDirectory(DATA_DIR, NOTES_DIR);
    }
    if (config.mode === 'webdav' && config.autoSync) {
      setupAutoSync(config.syncInterval || 300);
    } else {
      setupAutoSync(0);
    }
  } catch (e) {
    console.error('Failed to write sync config:', e);
    throw e;
  }
}

function setupApplicationMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        { label: '退出', role: 'quit' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '重新加载', role: 'reload' },
        { label: '强制重新加载', role: 'forceReload' },
        { type: 'separator' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { label: '实际大小', role: 'resetZoom' },
        { type: 'separator' },
        { label: '全屏', role: 'togglefullscreen' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { label: '最小化', role: 'minimize' },
        { label: '关闭窗口', role: 'close' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于 ZM墨记',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于 ZM墨记',
              message: 'ZM墨记',
              detail: 'Markdown 记事本、备忘录与智能文档工具'
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupChineseApplicationMenu() {
  const template = [
    {
      label: '\u6587\u4ef6',
      submenu: [
        { label: '\u9000\u51fa', role: 'quit' }
      ]
    },
    {
      label: '\u7f16\u8f91',
      submenu: [
        { label: '\u64a4\u9500', role: 'undo' },
        { label: '\u91cd\u505a', role: 'redo' },
        { type: 'separator' },
        { label: '\u526a\u5207', role: 'cut' },
        { label: '\u590d\u5236', role: 'copy' },
        { label: '\u7c98\u8d34', role: 'paste' },
        { label: '\u5168\u9009', role: 'selectAll' }
      ]
    },
    {
      label: '\u89c6\u56fe',
      submenu: [
        { label: '\u91cd\u65b0\u52a0\u8f7d', role: 'reload' },
        { label: '\u5f3a\u5236\u91cd\u65b0\u52a0\u8f7d', role: 'forceReload' },
        { type: 'separator' },
        { label: '\u653e\u5927', role: 'zoomIn' },
        { label: '\u7f29\u5c0f', role: 'zoomOut' },
        { label: '\u5b9e\u9645\u5927\u5c0f', role: 'resetZoom' },
        { type: 'separator' },
        { label: '\u5168\u5c4f', role: 'togglefullscreen' }
      ]
    },
    {
      label: '\u7a97\u53e3',
      submenu: [
        { label: '\u6700\u5c0f\u5316', role: 'minimize' },
        { label: '\u5173\u95ed\u7a97\u53e3', role: 'close' }
      ]
    },
    {
      label: '\u5e2e\u52a9',
      submenu: [
        {
          label: '\u5173\u4e8e ZM\u58a8\u8bb0',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '\u5173\u4e8e ZM\u58a8\u8bb0',
              message: 'ZM\u58a8\u8bb0',
              detail: 'Markdown \u8bb0\u4e8b\u672c\u3001\u5907\u5fd8\u5f55\u4e0e\u667a\u80fd\u6587\u6863\u5de5\u5177'
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  setupChineseApplicationMenu();

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    title: 'ZM墨记',
    icon: path.join(__dirname, '../build/icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (process.env.NODE_ENV === 'development' || process.argv.includes('--dev')) {
    console.log('Loading dev URL: http://localhost:1420');
    mainWindow.loadURL('http://localhost:1420');
    mainWindow.webContents.openDevTools();
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    console.log('Loading production file:', indexPath);
    mainWindow.loadFile(indexPath);
  }

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.error('Failed to load:', errorCode, errorDescription);
  });

  mainWindow.webContents.on('did-finish-load', () => {
    console.log('Page loaded successfully');
    const initialFilePath = pendingOpenFilePath || findTextFileArg(process.argv);
    if (initialFilePath) {
      pendingOpenFilePath = null;
      sendOpenLocalMarkdown(initialFilePath);
    }
  });
}

app.whenReady().then(() => {
  ensureDir(NOTES_DIR);
  registerWindowsContextMenu();
  createWindow();

  const config = readSyncConfig();
  if (config.mode === 'folder' && config.folderSyncPath) {
    DATA_DIR = config.folderSyncPath;
    NOTES_DIR = path.join(DATA_DIR, 'notes');
    ensureDir(NOTES_DIR);
    importExternalFilesFromDirectory(DATA_DIR, NOTES_DIR);
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Note IPC Handlers
console.log('Registering IPC handlers...');

ipcMain.handle('get_notes', async () => {
  try {
    console.log('IPC: get_notes called, dir:', NOTES_DIR);
    ensureDir(NOTES_DIR);
    const config = readSyncConfig();
    if (config.mode === 'folder' && config.folderSyncPath) {
      importExternalFilesFromDirectory(config.folderSyncPath, NOTES_DIR);
    }
    const files = fs.readdirSync(NOTES_DIR).filter(f => f.endsWith('.json'));
    const notes = files.map(file => {
      const content = fs.readFileSync(path.join(NOTES_DIR, file), 'utf-8');
      return JSON.parse(content);
    });
    notes.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    console.log(`IPC: get_notes returning ${notes.length} notes`);
    return notes;
  } catch (e) {
    console.error('get_notes error:', e);
    return [];
  }
});

ipcMain.handle('save_note', async (event, note) => {
  try {
    ensureDir(NOTES_DIR);
    const filePath = path.join(NOTES_DIR, `${note.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(note, null, 2));
    return note;
  } catch (e) {
    console.error('save_note error:', e);
    throw e;
  }
});

ipcMain.handle('delete_note', async (event, id) => {
  try {
    const filePath = path.join(NOTES_DIR, `${id}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    return true;
  } catch (e) {
    console.error('delete_note error:', e);
    throw e;
  }
});

ipcMain.handle('create_note', async (event, noteType) => {
  try {
    console.log('IPC: create_note called with type:', noteType);
    ensureDir(NOTES_DIR);
    const now = new Date().toISOString();
    const note = {
      id: require('crypto').randomUUID(),
      type: noteType,
      title: '',
      content: '',
      tags: [],
      priority: null,
      due_date: null,
      completed: false,
      category: 'work',
      createdAt: now,
      updatedAt: now
    };
    const filePath = path.join(NOTES_DIR, `${note.id}.json`);
    fs.writeFileSync(filePath, JSON.stringify(note, null, 2));
    console.log('IPC: create_note created note:', note.id);
    return note;
  } catch (e) {
    console.error('create_note error:', e);
    throw e;
  }
});

ipcMain.handle('get_data_dir', async () => {
  return NOTES_DIR;
});

// Sync IPC Handlers
ipcMain.handle('get_sync_config', async () => {
  return readSyncConfig();
});

ipcMain.handle('set_sync_config', async (event, config) => {
  writeSyncConfig(config);
  return readSyncConfig();
});

ipcMain.handle('select_directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择云盘同步目录',
    properties: ['openDirectory', 'createDirectory'],
    message: '选择一个云盘（如 OneDrive/百度网盘）的同步目录，笔记数据将存储在此处'
  });
  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('check_webdav_connection', async (event, webdavConfig) => {
  return await sync.testConnection(webdavConfig);
});

ipcMain.handle('sync_to_webdav', async (event, webdavConfig) => {
  try {
    const result = await syncWebdavAndImportExternal(webdavConfig);
    return result;
  } catch (e) {
    console.error('sync_to_webdav error:', e);
    return { success: false, message: e.message, stats: {} };
  }
});

// Category IPC Handlers
ipcMain.handle('get_categories', async () => {
  return readCategories();
});

ipcMain.handle('save_category', async (event, category) => {
  const categories = readCategories();
  const existingIndex = categories.findIndex(c => c.id === category.id);
  if (existingIndex >= 0) {
    categories[existingIndex] = category;
  } else {
    categories.push(category);
  }
  categories.sort((a, b) => a.order - b.order);
  return writeCategories(categories);
});

ipcMain.handle('delete_category', async (event, categoryId) => {
  const categories = readCategories();
  const deletedIds = new Set([categoryId]);
  let changed = true;
  while (changed) {
    changed = false;
    categories.forEach(category => {
      if (category.parentId && deletedIds.has(category.parentId) && !deletedIds.has(category.id)) {
        deletedIds.add(category.id);
        changed = true;
      }
    });
  }
  const filtered = categories.filter(c => !deletedIds.has(c.id));
  return writeCategories(filtered);
});

ipcMain.handle('reorder_categories', async (event, categoryIds) => {
  const categories = readCategories();
  const reordered = categoryIds.map((id, index) => {
    const cat = categories.find(c => c.id === id);
    return { ...cat, order: index };
  });
  return writeCategories(reordered);
});

// Export handlers
ipcMain.handle('export_note', async (event, note, format) => {
  try {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出笔记',
      defaultPath: `${note.title || '无标题笔记'}.${format}`,
      filters: [
        { name: format.toUpperCase(), extensions: [format === 'markdown' ? 'md' : format] }
      ]
    });
    if (result.canceled || !result.filePath) return { success: false, message: '已取消' };

    let content = '';
    if (format === 'markdown') {
      content = `# ${note.title || '无标题笔记'}\n\n${note.content}`;
    } else if (format === 'html') {
      content = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>${note.title || '无标题笔记'}</title>
<style>body{font-family:Microsoft YaHei;padding:20px;max-width:800px;margin:0 auto;line-height:1.8}</style>
</head>
<body>
<h1>${note.title || '无标题笔记'}</h1>
${note.content.replace(/\n/g, '<br>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>')}
</body>
</html>`;
    } else if (format === 'txt') {
      content = `${note.title || '无标题笔记'}\n\n${note.content}`;
    } else if (format === 'json') {
      content = JSON.stringify(note, null, 2);
    }

    fs.writeFileSync(result.filePath, format === 'html' ? renderSafeExportHtml(note) : content, 'utf8');
    return { success: true, message: '导出成功', path: result.filePath };
  } catch (e) {
    console.error('export_note error:', e);
    return { success: false, message: e.message };
  }
});

ipcMain.handle('export_notes', async (event, notes, format) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择导出目录',
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) return { success: false, message: '已取消' };

    const exportDir = result.filePaths[0];
    let count = 0;

    for (const note of notes) {
      const filename = `${note.title || '无标题笔记'}_${note.id.substring(0, 8)}.${format === 'markdown' ? 'md' : format}`;
      const filePath = path.join(exportDir, filename);

      let content = '';
      if (format === 'markdown') {
        content = `# ${note.title || '无标题笔记'}\n\n${note.content}`;
      } else if (format === 'html') {
        content = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>${note.title || '无标题笔记'}</title>
<style>body{font-family:Microsoft YaHei;padding:20px;max-width:800px;margin:0 auto;line-height:1.8}</style>
</head>
<body>
<h1>${note.title || '无标题笔记'}</h1>
${note.content.replace(/\n/g, '<br>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\*([^*]+)\*/g, '<em>$1</em>')}
</body>
</html>`;
      } else if (format === 'txt') {
        content = `${note.title || '无标题笔记'}\n\n${note.content}`;
      } else if (format === 'json') {
        content = JSON.stringify(note, null, 2);
      }

      fs.writeFileSync(filePath, format === 'html' ? renderSafeExportHtml(note) : content, 'utf8');
      count++;
    }

    return { success: true, message: `已导出 ${count} 个文件到 ${exportDir}`, count };
  } catch (e) {
    console.error('export_notes error:', e);
    return { success: false, message: e.message };
  }
});

// Import handlers
function parseImportFile(filePath, content, options = {}) {
  const ext = path.extname(filePath).toLowerCase();
  const basename = path.basename(filePath, ext);
  const now = options.updatedAt || new Date().toISOString();
  const id = options.id || crypto.randomUUID();

  let title = basename;
  let noteContent = '';
  let type = 'note';

  if (['.md', '.markdown', '.mdown', '.mkd'].includes(ext)) {
    const lines = content.split('\n');
    if (lines[0] && lines[0].startsWith('# ')) {
      title = lines[0].replace(/^#+\s*/, '').trim();
      noteContent = lines.slice(1).join('\n').trim();
    } else {
      noteContent = content;
    }
  } else if (ext === '.html' || ext === '.htm') {
    const titleMatch = content.match(/<title[^>]*>([^<]*)<\/title>/i);
    if (titleMatch) title = titleMatch[1].trim();
    const bodyMatch = content.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    let htmlBody = bodyMatch ? bodyMatch[1] : content;
    htmlBody = htmlBody.replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/h[1-6]>/gi, '\n\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<li>/gi, '- ')
      .replace(/<h([1-6])[^>]*>/gi, (_, level) => '#'.repeat(parseInt(level)) + ' ')
      .replace(/<strong[^>]*>([^<]*)<\/strong>/gi, '**$1**')
      .replace(/<b[^>]*>([^<]*)<\/b>/gi, '**$1**')
      .replace(/<em[^>]*>([^<]*)<\/em>/gi, '*$1*')
      .replace(/<i[^>]*>([^<]*)<\/i>/gi, '*$1*')
      .replace(/<code[^>]*>([^<]*)<\/code>/gi, '`$1`')
      .replace(/<a[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/gi, '[$2]($1)')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .trim();
    noteContent = htmlBody;
  } else if (ext === '.txt') {
    const lines = content.split('\n');
    if (lines[0] && lines[0].trim().length > 0) {
      title = lines[0].trim().substring(0, 100);
      noteContent = lines.slice(1).join('\n').trim();
    } else {
      noteContent = content;
    }
  } else if (ext === '.json') {
    try {
      const parsed = JSON.parse(content);
      if (parsed.id && parsed.content !== undefined) {
        return {
          id: parsed.id || id,
          type: parsed.type || 'note',
          title: parsed.title || basename,
          content: parsed.content || '',
          tags: parsed.tags || [],
          priority: parsed.priority || null,
          due_date: parsed.due_date || null,
          completed: parsed.completed || false,
          category: parsed.category || '',
          createdAt: parsed.createdAt || now,
          updatedAt: options.updatedAt || parsed.updatedAt || now,
          sourcePath: options.sourcePath || parsed.sourcePath,
          sourceType: options.sourceType || parsed.sourceType,
          sourceMtime: options.sourceMtime || parsed.sourceMtime
        };
      }
      if (parsed.title || parsed.text || parsed.body) {
        title = parsed.title || basename;
        noteContent = parsed.text || parsed.body || parsed.content || JSON.stringify(parsed, null, 2);
      } else {
        noteContent = JSON.stringify(parsed, null, 2);
      }
    } catch (e) {
      noteContent = content;
    }
  } else {
    noteContent = content;
  }

  return {
    id, type, title, content: noteContent,
    tags: [], priority: null, due_date: null,
    completed: false, category: '',
    createdAt: options.createdAt || now,
    updatedAt: now,
    sourcePath: options.sourcePath,
    sourceType: options.sourceType,
    sourceMtime: options.sourceMtime
  };
}

function importExternalSyncItems(items, notesDir, defaults = {}) {
  ensureDir(notesDir);
  const stats = { imported: 0, updated: 0, skipped: 0 };

  for (const item of items) {
    try {
      if (!isImportableSyncFilePath(item.path)) {
        stats.skipped++;
        continue;
      }
      const ext = path.extname(item.path).toLowerCase();
      if (ext === '.json') {
        try {
          const parsed = JSON.parse(item.content);
          if (parsed.id && parsed.content !== undefined) {
            stats.skipped++;
            continue;
          }
        } catch {}
      }

      const sourceType = item.sourceType || defaults.sourceType || 'folder';
      const sourcePath = item.sourcePath || item.path;
      const sourceRoot = item.sourceRoot || defaults.sourceRoot || '';
      const sourceKey = `${sourceType}:${sourceRoot}:${sourcePath}`;
      const id = stableNoteIdFromSource(sourceKey);
      const notePath = path.join(notesDir, `${id}.json`);
      const existing = safeReadJson(notePath);
      const sourceMtime = item.mtime || item.updatedAt || new Date().toISOString();

      if (existing?.sourceMtime && new Date(existing.sourceMtime).getTime() >= new Date(sourceMtime).getTime()) {
        stats.skipped++;
        continue;
      }

      const note = parseImportFile(item.path, item.content, {
        id,
        createdAt: existing?.createdAt,
        updatedAt: sourceMtime,
        sourcePath,
        sourceType,
        sourceMtime
      });
      note.category = existing?.category || note.category || '';
      note.tags = existing?.tags || note.tags || [];
      note.priority = existing?.priority || note.priority || null;
      note.completed = existing?.completed || note.completed || false;
      note.due_date = existing?.due_date || note.due_date || null;

      fs.writeFileSync(notePath, JSON.stringify(note, null, 2), 'utf8');
      if (existing) stats.updated++;
      else stats.imported++;
    } catch (e) {
      console.error(`Failed to import sync item ${item.path}:`, e);
      stats.skipped++;
    }
  }

  return stats;
}

function collectExternalFilesFromDirectory(rootDir, notesDir) {
  const items = [];
  const notesDirResolved = path.resolve(notesDir);

  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    const resolved = path.resolve(dir);
    if (resolved === notesDirResolved || resolved.startsWith(notesDirResolved + path.sep)) return;

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const entryPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(entryPath);
      } else if (entry.isFile() && isImportableSyncFilePath(entryPath) && !isInternalDataFile(entryPath)) {
        const stat = fs.statSync(entryPath);
        items.push({
          path: entryPath,
          sourcePath: path.relative(rootDir, entryPath).replace(/\\/g, '/'),
          sourceType: 'folder',
          mtime: stat.mtime.toISOString(),
          content: fs.readFileSync(entryPath, 'utf8')
        });
      }
    }
  };

  walk(rootDir);
  return items;
}

function importExternalFilesFromDirectory(rootDir, notesDir) {
  if (!rootDir || !fs.existsSync(rootDir)) return { imported: 0, updated: 0, skipped: 0 };
  const items = collectExternalFilesFromDirectory(rootDir, notesDir);
  return importExternalSyncItems(items, notesDir, { sourceType: 'folder', sourceRoot: rootDir });
}

async function syncWebdavAndImportExternal(webdavConfig) {
  const result = await sync.fullSync(webdavConfig, NOTES_DIR);
  const externalFiles = await sync.getRemoteExternalFiles(webdavConfig);
  const externalStats = importExternalSyncItems(externalFiles, NOTES_DIR, {
    sourceType: 'webdav',
    sourceRoot: webdavConfig.remotePath || '/NoteMark/'
  });
  result.stats.imported = externalStats.imported;
  result.stats.updated = externalStats.updated;
  result.stats.skippedExternal = externalStats.skipped;
  result.message = `${result.message}，导入资料 ${externalStats.imported}，更新资料 ${externalStats.updated}`;
  return result;
}

ipcMain.handle('import_files', async (event) => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '导入文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '支持的文件', extensions: ['md', 'markdown', 'txt', 'html', 'htm', 'json'] },
        { name: 'Markdown', extensions: ['md', 'markdown'] },
        { name: '文本文件', extensions: ['txt'] },
        { name: 'HTML', extensions: ['html', 'htm'] },
        { name: 'JSON', extensions: ['json'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths.length) return { success: false, message: '已取消', notes: [] };

    ensureDir(NOTES_DIR);
    const importedNotes = [];

    for (const filePath of result.filePaths) {
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const note = parseImportFile(filePath, content);
        const notePath = path.join(NOTES_DIR, `${note.id}.json`);
        fs.writeFileSync(notePath, JSON.stringify(note, null, 2));
        importedNotes.push(note);
      } catch (e) {
        console.error(`Failed to import ${filePath}:`, e);
      }
    }

    return {
      success: true,
      message: `成功导入 ${importedNotes.length} 个文件`,
      notes: importedNotes
    };
  } catch (e) {
    console.error('import_files error:', e);
    return { success: false, message: e.message, notes: [] };
  }
});

// Local Markdown handlers
ipcMain.handle('open_local_markdown', async () => {
  try {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '打开本地 Markdown 文件',
      properties: ['openFile'],
      filters: [
        { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd'] },
        { name: '文本和代码文件', extensions: ['txt', 'log', 'json', 'js', 'jsx', 'ts', 'tsx', 'html', 'htm', 'css', 'scss', 'xml', 'yaml', 'yml', 'toml', 'ini', 'conf', 'py', 'java', 'c', 'cpp', 'h', 'hpp', 'cs', 'php', 'rb', 'go', 'rs', 'sh', 'bat', 'ps1', 'sql'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths.length) {
      return { success: false, message: '已取消' };
    }

    return { success: true, file: readLocalMarkdownFile(result.filePaths[0]) };
  } catch (e) {
    console.error('open_local_markdown error:', e);
    return { success: false, message: e.message || '打开失败' };
  }
});

ipcMain.handle('open_local_markdown_path', async (event, filePath) => {
  try {
    return { success: true, file: readLocalMarkdownFile(filePath) };
  } catch (e) {
    console.error('open_local_markdown_path error:', e);
    return { success: false, message: e.message || '打开失败' };
  }
});

ipcMain.handle('save_local_markdown', async (event, filePath, content) => {
  try {
    if (!filePath) throw new Error('缺少文件路径');
    const resolved = requireAuthorizedLocalFilePath(filePath);
    fs.writeFileSync(resolved, content, 'utf8');
    const stat = fs.statSync(resolved);
    return {
      success: true,
      message: '本地文件已保存',
      file: {
        id: `local:${resolved}`,
        path: resolved,
        title: getMarkdownTitle(resolved, content),
        content,
        ...getLocalFileKind(resolved),
        updatedAt: stat.mtime.toISOString()
      }
    };
  } catch (e) {
    console.error('save_local_markdown error:', e);
    return { success: false, message: e.message || '保存失败' };
  }
});

ipcMain.handle('delete_local_markdown', async (event, filePath) => {
  try {
    if (!filePath) throw new Error('缺少文件路径');
    const resolved = requireAuthorizedLocalFilePath(filePath);
    const result = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      buttons: ['取消', '彻底删除'],
      defaultId: 0,
      cancelId: 0,
      title: '彻底删除本地 Markdown',
      message: '确定要删除这个源文件吗？',
      detail: `${filePath}\n\n此操作会删除磁盘中的文件，无法从 ZM墨记 内撤销。`
    });
    if (result.response !== 1) {
      return { success: false, canceled: true, message: '已取消删除' };
    }
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
      authorizedLocalFilePaths.delete(resolved);
    }
    return { success: true, message: '源文件已彻底删除' };
  } catch (e) {
    console.error('delete_local_markdown error:', e);
    return { success: false, message: e.message || '删除失败' };
  }
});

// Agent handlers
ipcMain.handle('test_agent_config', async (event, config = {}) => {
  let requestUrl = '';
  try {
    const result = await requestModelChatCompletion(config, [
      { role: 'system', content: '你是模型连接测试助手。' },
      { role: 'user', content: '请只回复 OK。' }
    ], 30000);
    requestUrl = result.requestUrl;

    if (!result.response.ok) {
      const detail = result.data.error?.message || result.data.message || result.rawText.slice(0, 300) || `${result.response.status} ${result.response.statusText}`;
      return { success: false, message: `模型连接失败：${detail}` };
    }
    if (!result.text) {
      return { success: false, message: '模型连接成功，但没有返回可用文本。请检查该服务是否兼容 Chat Completions 非流式响应。' };
    }
    return { success: true, message: `模型连接成功：${result.model}` };
  } catch (e) {
    console.error('test_agent_config error:', e);
    return { success: false, message: formatAgentRequestError(e, requestUrl) };
  }
});

ipcMain.handle('run_agent_action', async (event, payload) => {
  let requestUrl = '';
  try {
    const { config = {}, action, content = '', instruction = '', meta = {} } = payload || {};
    if (!content.trim()) {
      return { success: false, message: '当前文档没有可处理的内容' };
    }

    const result = await requestModelChatCompletion(
      config,
      buildAgentMessages(action, content, instruction, meta),
      60000
    );
    requestUrl = result.requestUrl;

    if (!result.response.ok) {
      const detail = result.data.error?.message || result.data.message || result.rawText.slice(0, 300) || `${result.response.status} ${result.response.statusText}`;
      return { success: false, message: `模型请求失败：${detail}` };
    }

    const text = result.text;
    if (!text) {
      if (result.data?.sseDoneOnly) {
        return {
          success: false,
          message: '模型接口只返回了流式结束标记 [DONE]，没有返回内容。请检查模型配置是否为 Chat Completions 接口，或换成完整的 /v1/chat/completions 地址；如果该服务强制流式输出，请确认它会返回 choices[].delta.content。'
        };
      }
      const keys = result.data && typeof result.data === 'object' ? Object.keys(result.data).join(', ') : typeof result.data;
      const preview = result.rawText ? `，响应预览：${result.rawText.slice(0, 120)}` : '';
      return { success: false, message: `模型没有返回可用文本（返回字段：${keys || '空'}${preview}）` };
    }
    return { success: true, message: '智能体处理完成', text };
  } catch (e) {
    console.error('run_agent_action error:', e);
    return { success: false, message: formatAgentRequestError(e, requestUrl) };
  }
});
