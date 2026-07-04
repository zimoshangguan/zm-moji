import { useState, useEffect, useCallback, useMemo, useRef, type CSSProperties } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { ghcolors, okaidia, oneDark, vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import CodeMirror from '@uiw/react-codemirror';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { languages } from '@codemirror/language-data';
import { tags as t } from '@lezer/highlight';
import { Capacitor } from '@capacitor/core';

interface Note {
  id: string;
  type: 'note' | 'memo' | 'todo';
  title: string;
  content: string;
  tags: string[];
  priority: 'high' | 'medium' | 'low' | null;
  due_date: string | null;
  completed: boolean;
  category: string;
  createdAt: string;
  updatedAt: string;
}

interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  parentId?: string | null;
  isPreset?: boolean;
  order: number;
}

interface LocalMarkdownFile {
  id: string;
  path: string;
  title: string;
  content: string;
  fileType?: 'markdown' | 'text' | 'code';
  language?: string;
  updatedAt: string;
  dirty?: boolean;
}

type TabType = 'note' | 'memo' | 'todo';
type ViewMode = 'edit' | 'preview' | 'split';
type WorkspaceMode = 'synced' | 'localFile';
type AgentOutputMode = 'chat' | 'append' | 'replace';
type CodeThemeId = 'github' | 'sublime' | 'vscode' | 'cursor';

interface AgentConfig {
  id?: string;
  name?: string;
  provider?: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

interface PreviewHighlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface SyncConfig {
  mode: 'local' | 'folder' | 'webdav';
  folderSyncPath?: string;
  webdav?: { url: string; username: string; password: string; remotePath: string; };
  autoSync?: boolean;
  syncInterval?: number;
}

interface PlatformAPI {
  getNotes: () => Promise<Note[]>;
  saveNote: (note: Note) => Promise<Note>;
  deleteNote: (id: string) => Promise<void>;
  createNote: (type: string) => Promise<Note>;
  getDataDir: () => Promise<string>;
  getSyncConfig?: () => Promise<SyncConfig>;
  setSyncConfig?: (config: SyncConfig) => Promise<SyncConfig>;
  selectDirectory?: () => Promise<string | null>;
  checkWebDAVConnection?: (config: { url: string; username: string; password: string }) => Promise<{ success: boolean; message: string }>;
  syncToWebDAV?: (config: { url: string; username: string; password: string; remotePath: string }) => Promise<{ success: boolean; message: string; stats: { uploaded: number; downloaded: number; imported?: number; updated?: number } }>;
  onSyncResult?: (callback: (result: { success: boolean; message: string }) => void) => void;
  getCategories?: () => Promise<Category[]>;
  saveCategory?: (category: Category) => Promise<Category[]>;
  deleteCategory?: (categoryId: string) => Promise<Category[]>;
  exportNote?: (note: Note, format: string) => Promise<{ success: boolean; message: string }>;
  exportNotes?: (notes: Note[], format: string) => Promise<{ success: boolean; message: string }>;
  importFiles?: () => Promise<{ success: boolean; message: string; notes: Note[] }>;
  openLocalMarkdown?: () => Promise<{ success: boolean; message: string; file?: LocalMarkdownFile }>;
  openLocalMarkdownPath?: (filePath: string) => Promise<{ success: boolean; message: string; file?: LocalMarkdownFile }>;
  saveLocalMarkdown?: (filePath: string, content: string) => Promise<{ success: boolean; message: string; file?: LocalMarkdownFile }>;
  deleteLocalMarkdown?: (filePath: string) => Promise<{ success: boolean; canceled?: boolean; message: string }>;
  onOpenLocalMarkdownFile?: (callback: (filePath: string) => void) => (() => void) | void;
  testAgentConfig?: (config: AgentConfig) => Promise<{ success: boolean; message: string }>;
  runAgentAction?: (payload: {
    config: AgentConfig;
    action: string;
    content: string;
    instruction?: string;
    meta?: { title: string; source: WorkspaceMode; path?: string };
  }) => Promise<{ success: boolean; message: string; text?: string }>;
}

const createEditorTheme = (dark: boolean, colors: {
  background: string;
  foreground: string;
  gutterBackground: string;
  gutterForeground: string;
  activeLine: string;
  selection: string;
  cursor: string;
  panelBackground: string;
  border: string;
}) => EditorView.theme({
  '&': {
    backgroundColor: colors.background,
    color: colors.foreground
  },
  '.cm-content': {
    caretColor: colors.cursor
  },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: colors.cursor
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: colors.selection
  },
  '.cm-gutters': {
    backgroundColor: colors.gutterBackground,
    color: colors.gutterForeground,
    borderRight: `1px solid ${colors.border}`
  },
  '.cm-scroller': {
    backgroundColor: colors.background
  },
  '.cm-line': {
    color: colors.foreground
  },
  '.cm-activeLine': {
    backgroundColor: colors.activeLine
  },
  '.cm-activeLineGutter': {
    backgroundColor: colors.activeLine,
    color: colors.foreground
  },
  '.cm-panels': {
    backgroundColor: colors.panelBackground,
    color: colors.foreground
  },
  '.cm-tooltip': {
    backgroundColor: colors.panelBackground,
    borderColor: colors.border
  }
}, { dark });

const createHighlightTheme = (colors: {
  keyword: string;
  atom: string;
  string: string;
  number: string;
  comment: string;
  variable: string;
  function: string;
  type: string;
  tag: string;
  link: string;
  heading: string;
  emphasis: string;
  strong: string;
}) => syntaxHighlighting(HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.operatorKeyword], color: colors.keyword },
  { tag: [t.atom, t.bool, t.special(t.variableName)], color: colors.atom },
  { tag: [t.string, t.special(t.string), t.regexp], color: colors.string },
  { tag: [t.number, t.integer, t.float], color: colors.number },
  { tag: [t.comment, t.lineComment, t.blockComment], color: colors.comment, fontStyle: 'italic' },
  { tag: [t.variableName, t.propertyName], color: colors.variable },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.definition(t.variableName)], color: colors.function },
  { tag: [t.typeName, t.className], color: colors.type },
  { tag: [t.tagName, t.angleBracket], color: colors.tag },
  { tag: [t.link, t.url], color: colors.link, textDecoration: 'underline' },
  { tag: [t.heading], color: colors.heading, fontWeight: '700' },
  { tag: [t.emphasis], color: colors.emphasis, fontStyle: 'italic' },
  { tag: [t.strong], color: colors.strong, fontWeight: '700' },
  { tag: [t.meta, t.processingInstruction], color: colors.comment }
]));

const CODE_THEMES: Record<CodeThemeId, {
  label: string;
  description: string;
  appClass: string;
  editor: ReturnType<typeof createEditorTheme>;
  highlight: ReturnType<typeof createHighlightTheme>;
  syntax: Record<string, CSSProperties>;
}> = {
  github: {
    label: 'GitHub',
    description: '清爽浅色',
    appClass: 'theme-github',
    editor: createEditorTheme(false, {
      background: '#ffffff',
      foreground: '#24292f',
      gutterBackground: '#f6f8fa',
      gutterForeground: '#6e7781',
      activeLine: '#f6f8fa',
      selection: '#0969da33',
      cursor: '#0969da',
      panelBackground: '#ffffff',
      border: '#d0d7de'
    }),
    highlight: createHighlightTheme({
      keyword: '#cf222e',
      atom: '#0550ae',
      string: '#0a3069',
      number: '#0550ae',
      comment: '#6e7781',
      variable: '#24292f',
      function: '#8250df',
      type: '#953800',
      tag: '#116329',
      link: '#0969da',
      heading: '#0969da',
      emphasis: '#24292f',
      strong: '#24292f'
    }),
    syntax: ghcolors
  },
  sublime: {
    label: 'Sublime Text',
    description: '高对比暖暗',
    appClass: 'theme-sublime',
    editor: createEditorTheme(true, {
      background: '#272822',
      foreground: '#f8f8f2',
      gutterBackground: '#20211c',
      gutterForeground: '#90908a',
      activeLine: '#3e3d32',
      selection: '#49483e',
      cursor: '#f8f8f0',
      panelBackground: '#20211c',
      border: '#3e3d32'
    }),
    highlight: createHighlightTheme({
      keyword: '#f92672',
      atom: '#ae81ff',
      string: '#e6db74',
      number: '#ae81ff',
      comment: '#75715e',
      variable: '#f8f8f2',
      function: '#a6e22e',
      type: '#66d9ef',
      tag: '#f92672',
      link: '#66d9ef',
      heading: '#a6e22e',
      emphasis: '#fd971f',
      strong: '#f8f8f2'
    }),
    syntax: okaidia
  },
  vscode: {
    label: 'VS Code',
    description: '经典深色',
    appClass: 'theme-vscode',
    editor: createEditorTheme(true, {
      background: '#1e1e1e',
      foreground: '#d4d4d4',
      gutterBackground: '#252526',
      gutterForeground: '#858585',
      activeLine: '#2a2d2e',
      selection: '#264f78',
      cursor: '#aeafad',
      panelBackground: '#252526',
      border: '#3c3c3c'
    }),
    highlight: createHighlightTheme({
      keyword: '#c586c0',
      atom: '#569cd6',
      string: '#ce9178',
      number: '#b5cea8',
      comment: '#6a9955',
      variable: '#9cdcfe',
      function: '#dcdcaa',
      type: '#4ec9b0',
      tag: '#569cd6',
      link: '#4fc1ff',
      heading: '#4fc1ff',
      emphasis: '#d7ba7d',
      strong: '#ffffff'
    }),
    syntax: vscDarkPlus
  },
  cursor: {
    label: 'Cursor',
    description: '低调智能暗色',
    appClass: 'theme-cursor',
    editor: createEditorTheme(true, {
      background: '#181818',
      foreground: '#d6d6d6',
      gutterBackground: '#202020',
      gutterForeground: '#8a8a8a',
      activeLine: '#262626',
      selection: '#3f638b',
      cursor: '#ffffff',
      panelBackground: '#202020',
      border: '#303030'
    }),
    highlight: createHighlightTheme({
      keyword: '#c792ea',
      atom: '#82aaff',
      string: '#c3e88d',
      number: '#f78c6c',
      comment: '#6b7280',
      variable: '#d6deeb',
      function: '#82aaff',
      type: '#89ddff',
      tag: '#f07178',
      link: '#7dd3fc',
      heading: '#82aaff',
      emphasis: '#ffcb6b',
      strong: '#ffffff'
    }),
    syntax: oneDark
  }
};

const getSavedCodeTheme = (): CodeThemeId => {
  try {
    const saved = localStorage.getItem('codeTheme');
    return saved && saved in CODE_THEMES ? saved as CodeThemeId : 'vscode';
  } catch {
    return 'vscode';
  }
};

declare global {
  interface Window {
    electronAPI?: PlatformAPI;
    Capacitor?: any;
    __TAURI__?: any;
  }
}

function getPlatformAPI(): PlatformAPI {
  if (window.electronAPI) return window.electronAPI;

  if (Capacitor.isNativePlatform()) {
    const NOTES_DIR = 'notes';
    const CATEGORIES_KEY = 'categories';
    const SYNC_CONFIG_KEY = 'sync_config';

    const loadFS = async () => await import('@capacitor/filesystem');
    const loadPrefs = async () => await import('@capacitor/preferences');
    const loadShare = async () => await import('@capacitor/share');

    const readCategories = async (): Promise<Category[]> => {
      const defaultCategories: Category[] = [
        { id: 'work', name: '工作', color: '#7C3AED', icon: '💼', isPreset: true, order: 0 },
        { id: 'life', name: '生活', color: '#10B981', icon: '🏠', isPreset: true, order: 1 },
        { id: 'study', name: '学习', color: '#3B82F6', icon: '📚', isPreset: true, order: 2 },
        { id: 'idea', name: '创意', color: '#F59E0B', icon: '💡', isPreset: true, order: 3 },
        { id: 'project', name: '项目', color: '#EF4444', icon: '🎯', isPreset: true, order: 4 }
      ];
      try {
        const { Preferences } = await loadPrefs();
        const result = await Preferences.get({ key: CATEGORIES_KEY });
        return result.value ? JSON.parse(result.value) : defaultCategories;
      } catch { return defaultCategories; }
    };

    const ensureNotesDir = async () => {
      try {
        const { Filesystem, Directory } = await loadFS();
        await Filesystem.mkdir({ path: NOTES_DIR, directory: Directory.Data, recursive: true });
      } catch {}
    };

    const api: PlatformAPI = {
      getNotes: async (): Promise<Note[]> => {
        try {
          const { Filesystem, Directory, Encoding } = await loadFS();
          await ensureNotesDir();
          const result = await Filesystem.readdir({ path: NOTES_DIR, directory: Directory.Data });
          const notes: Note[] = [];
          for (const file of result.files) {
            if (file.name.endsWith('.json')) {
              try {
                const content = await Filesystem.readFile({ path: `${NOTES_DIR}/${file.name}`, directory: Directory.Data, encoding: Encoding.UTF8 });
                notes.push(JSON.parse(content.data as string));
              } catch (e) { console.error('Failed to read note:', e); }
            }
          }
          notes.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          return notes;
        } catch { return []; }
      },

      saveNote: async (note: Note): Promise<Note> => {
        const { Filesystem, Directory, Encoding } = await loadFS();
        await ensureNotesDir();
        await Filesystem.writeFile({ path: `${NOTES_DIR}/${note.id}.json`, data: JSON.stringify(note, null, 2), directory: Directory.Data, encoding: Encoding.UTF8 });
        return note;
      },

      deleteNote: async (id: string): Promise<void> => {
        try {
          const { Filesystem, Directory } = await loadFS();
          await Filesystem.deleteFile({ path: `${NOTES_DIR}/${id}.json`, directory: Directory.Data });
        } catch (e) { console.error(e); }
      },

      createNote: async (noteType: string): Promise<Note> => {
        const { Filesystem, Directory, Encoding } = await loadFS();
        const now = new Date().toISOString();
        const note: Note = { id: crypto.randomUUID(), type: noteType as 'note' | 'memo' | 'todo', title: '', content: '', tags: [], priority: null, due_date: null, completed: false, category: '', createdAt: now, updatedAt: now };
        await ensureNotesDir();
        await Filesystem.writeFile({ path: `${NOTES_DIR}/${note.id}.json`, data: JSON.stringify(note, null, 2), directory: Directory.Data, encoding: Encoding.UTF8 });
        return note;
      },

      getDataDir: async (): Promise<string> => 'App Data',

      getSyncConfig: async (): Promise<SyncConfig> => {
        try {
          const { Preferences } = await loadPrefs();
          const result = await Preferences.get({ key: SYNC_CONFIG_KEY });
          return result.value ? JSON.parse(result.value) : { mode: 'local' };
        } catch { return { mode: 'local' }; }
      },

      setSyncConfig: async (config: SyncConfig): Promise<SyncConfig> => {
        const { Preferences } = await loadPrefs();
        await Preferences.set({ key: SYNC_CONFIG_KEY, value: JSON.stringify(config) });
        return config;
      },

      getCategories: readCategories,

      saveCategory: async (category: Category): Promise<Category[]> => {
        const { Preferences } = await loadPrefs();
        const categories = await readCategories();
        const idx = categories.findIndex(c => c.id === category.id);
        if (idx >= 0) categories[idx] = category; else categories.push(category);
        categories.sort((a, b) => a.order - b.order);
        await Preferences.set({ key: CATEGORIES_KEY, value: JSON.stringify(categories) });
        return categories;
      },

      deleteCategory: async (categoryId: string): Promise<Category[]> => {
        const { Preferences } = await loadPrefs();
        const filtered = (await readCategories()).filter(c => c.id !== categoryId);
        await Preferences.set({ key: CATEGORIES_KEY, value: JSON.stringify(filtered) });
        return filtered;
      },

      exportNote: async (note: Note, format: string): Promise<{ success: boolean; message: string }> => {
        try {
          let content = '';
          if (format === 'markdown') content = `# ${note.title || '无标题笔记'}\n\n${note.content}`;
          else if (format === 'txt') content = `${note.title || '无标题笔记'}\n\n${note.content}`;
          else if (format === 'json') content = JSON.stringify(note, null, 2);
          else content = note.content;
          const { Share } = await loadShare();
          await Share.share({ title: note.title || '导出笔记', text: content, dialogTitle: '导出笔记' });
          return { success: true, message: '已分享' };
        } catch (e: any) { return { success: false, message: e.message || '导出取消' }; }
      },

      exportNotes: async (notes: Note[], format: string): Promise<{ success: boolean; message: string }> => {
        if (notes.length > 0) return api.exportNote!(notes[0], format);
        return { success: false, message: '没有笔记可导出' };
      },

      importFiles: async (): Promise<{ success: boolean; message: string; notes: Note[] }> => {
        return { success: false, message: '移动端暂不支持导入文件', notes: [] };
      },

      checkWebDAVConnection: async (config: { url: string; username: string; password: string }): Promise<{ success: boolean; message: string }> => {
        try {
          const response = await fetch(config.url, {
            method: 'PROPFIND',
            headers: {
              'Authorization': 'Basic ' + btoa(config.username + ':' + config.password),
              'Content-Type': 'application/xml',
              'Depth': '0'
            }
          });
          if (response.ok) return { success: true, message: '连接成功' };
          return { success: false, message: '连接失败: ' + response.status };
        } catch (e: any) {
          return { success: false, message: e.message || '连接失败' };
        }
      },

      syncToWebDAV: async (config: { url: string; username: string; password: string; remotePath: string }): Promise<{ success: boolean; message: string; stats: { uploaded: number; downloaded: number } }> => {
        const stats = { uploaded: 0, downloaded: 0 };
        try {
          const { Filesystem, Directory, Encoding } = await loadFS();
          const auth = 'Basic ' + btoa(config.username + ':' + config.password);
          const remoteBase = config.remotePath || '/NoteMark/';

          // Ensure remote directory exists
          try {
            await fetch(config.url + remoteBase, {
              method: 'MKCOL',
              headers: { 'Authorization': auth }
            });
          } catch {}

          // Get local files
          const localFiles: Record<string, Note> = {};
          try {
            const result = await Filesystem.readdir({ path: NOTES_DIR, directory: Directory.Data });
            for (const file of result.files) {
              if (file.name.endsWith('.json')) {
                const content = await Filesystem.readFile({ path: `${NOTES_DIR}/${file.name}`, directory: Directory.Data, encoding: Encoding.UTF8 });
                localFiles[file.name] = JSON.parse(content.data as string);
              }
            }
          } catch {}

          // Get remote files
          const remoteFiles: Record<string, Note> = {};
          try {
            const response = await fetch(config.url + remoteBase, {
              method: 'PROPFIND',
              headers: { 'Authorization': auth, 'Depth': '1' }
            });
            if (response.ok) {
              const text = await response.text();
              const fileNames = text.match(/<d:href>[^<]*\/([^/]+\.json)<\/d:href>/g) || [];
              for (const match of fileNames) {
                const fileName = match.replace(/<[^>]+>/g, '').split('/').pop() || '';
                if (fileName) {
                  const fileResponse = await fetch(config.url + remoteBase + fileName, {
                    method: 'GET',
                    headers: { 'Authorization': auth }
                  });
                  if (fileResponse.ok) {
                    const content = await fileResponse.text();
                    remoteFiles[fileName] = JSON.parse(content);
                  }
                }
              }
            }
          } catch {}

          // Sync logic
          const allFiles = new Set([...Object.keys(localFiles), ...Object.keys(remoteFiles)]);
          for (const fileName of allFiles) {
            const local = localFiles[fileName];
            const remote = remoteFiles[fileName];

            if (local && !remote) {
              // Upload local to remote
              await fetch(config.url + remoteBase + fileName, {
                method: 'PUT',
                headers: { 'Authorization': auth, 'Content-Type': 'application/json' },
                body: JSON.stringify(local, null, 2)
              });
              stats.uploaded++;
            } else if (!local && remote) {
              // Download remote to local
              await Filesystem.writeFile({
                path: `${NOTES_DIR}/${fileName}`,
                data: JSON.stringify(remote, null, 2),
                directory: Directory.Data,
                encoding: Encoding.UTF8
              });
              stats.downloaded++;
            } else if (local && remote) {
              // Compare timestamps
              const localTime = new Date(local.updatedAt).getTime();
              const remoteTime = new Date(remote.updatedAt).getTime();
              if (localTime > remoteTime) {
                await fetch(config.url + remoteBase + fileName, {
                  method: 'PUT',
                  headers: { 'Authorization': auth, 'Content-Type': 'application/json' },
                  body: JSON.stringify(local, null, 2)
                });
                stats.uploaded++;
              } else if (remoteTime > localTime) {
                await Filesystem.writeFile({
                  path: `${NOTES_DIR}/${fileName}`,
                  data: JSON.stringify(remote, null, 2),
                  directory: Directory.Data,
                  encoding: Encoding.UTF8
                });
                stats.downloaded++;
              }
            }
          }

          return { success: true, message: `同步完成：上传 ${stats.uploaded}，下载 ${stats.downloaded}`, stats };
        } catch (e: any) {
          return { success: false, message: e.message || '同步失败', stats };
        }
      }
    };

    return api;
  }

  if (window.__TAURI__) {
    const { invoke } = window.__TAURI__;
    return {
      getNotes: () => invoke('get_notes'),
      saveNote: (note: Note) => invoke('save_note', { note }),
      deleteNote: (id: string) => invoke('delete_note', { id }),
      createNote: (type: string) => invoke('create_note', { noteType: type }),
      getDataDir: () => invoke('get_data_dir')
    };
  }
  throw new Error('No supported platform API found');
}

const CATEGORY_COLORS = ['#7C3AED', '#10B981', '#3B82F6', '#F59E0B', '#EF4444', '#EC4899', '#06B6D4', '#84CC16', '#F97316', '#8B5CF6'];
const CATEGORY_ICONS = ['💼', '🏠', '📚', '💡', '🎯', '🎮', '🎵', '📷', '✈️', '❤️', '⭐', '🔧', '📝', '🏷️', '📌'];
const DEFAULT_AGENT_CONFIG: AgentConfig = {
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.3
};

const normalizeAgentConfig = (config: AgentConfig): AgentConfig => ({
  ...DEFAULT_AGENT_CONFIG,
  ...config,
  baseUrl: (config.baseUrl || DEFAULT_AGENT_CONFIG.baseUrl).trim(),
  apiKey: (config.apiKey || '').trim(),
  model: (config.model || DEFAULT_AGENT_CONFIG.model).trim(),
  temperature: Number.isFinite(config.temperature) ? config.temperature : DEFAULT_AGENT_CONFIG.temperature
});

const MAX_CATEGORY_DEPTH = 3;

const updateMarkdownTitle = (content: string, title: string) => {
  const normalizedTitle = title.trim() || '未命名 Markdown';
  const lines = content.split(/\r?\n/);
  const headingIndex = lines.findIndex(line => /^#\s+/.test(line));
  if (headingIndex >= 0) {
    lines[headingIndex] = `# ${normalizedTitle}`;
    return lines.join('\n');
  }
  return `# ${normalizedTitle}\n\n${content}`;
};

const cleanMarkdownSelectionText = (text: string) => text
  .replace(/```[\s\S]*?```/g, block => block.replace(/^```[^\n]*\n?/, '').replace(/\n?```$/, ''))
  .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/^#{1,6}\s+/gm, '')
  .replace(/^\s*[-*+]\s+/gm, '')
  .replace(/^\s*\d+\.\s+/gm, '')
  .replace(/^\s*>\s?/gm, '')
  .replace(/[*_~`]/g, '')
  .trim();

const normalizeSelectionText = (text: string) => text.replace(/\s+/g, ' ').trim();

const buildNormalizedIndex = (text: string) => {
  let normalized = '';
  const map: number[] = [];
  let lastWasSpace = true;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (/\s/.test(char)) {
      if (!lastWasSpace) {
        normalized += ' ';
        map.push(i);
        lastWasSpace = true;
      }
    } else {
      normalized += char;
      map.push(i);
      lastWasSpace = false;
    }
  }
  if (normalized.endsWith(' ')) {
    normalized = normalized.slice(0, -1);
    map.pop();
  }
  return { normalized, map };
};

const findNormalizedTextRange = (haystack: string, needle: string) => {
  const normalizedNeedle = normalizeSelectionText(needle);
  if (!normalizedNeedle) return null;

  const directStart = haystack.indexOf(needle);
  if (directStart >= 0) return { start: directStart, end: directStart + needle.length };

  const index = buildNormalizedIndex(haystack);
  const normalizedStart = index.normalized.indexOf(normalizedNeedle);
  if (normalizedStart < 0) return null;

  const normalizedEnd = normalizedStart + normalizedNeedle.length - 1;
  const start = index.map[normalizedStart];
  const last = index.map[Math.min(normalizedEnd, index.map.length - 1)];
  if (start === undefined || last === undefined) return null;
  return { start, end: last + 1 };
};

const buildPlainTextIndex = (source: string) => {
  let plain = '';
  const map: number[] = [];
  let i = 0;

  const push = (text: string, sourceStart: number) => {
    for (let j = 0; j < text.length; j += 1) {
      plain += text[j];
      map.push(sourceStart + j);
    }
  };

  while (i < source.length) {
    if (source.startsWith('```', i)) {
      const lineEnd = source.indexOf('\n', i);
      const codeStart = lineEnd >= 0 ? lineEnd + 1 : i + 3;
      const fenceEnd = source.indexOf('```', codeStart);
      if (fenceEnd >= 0) {
        push(source.slice(codeStart, fenceEnd), codeStart);
        i = fenceEnd + 3;
        continue;
      }
    }

    const remainingLine = source.slice(i, source.indexOf('\n', i) >= 0 ? source.indexOf('\n', i) : source.length);
    const linePrefix = remainingLine.match(/^(#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/);
    if (linePrefix) {
      i += linePrefix[0].length;
      continue;
    }

    const image = source.slice(i).match(/^!\[([^\]]*)\]\([^)]+\)/);
    if (image) {
      push(image[1], i + 2);
      i += image[0].length;
      continue;
    }

    const link = source.slice(i).match(/^\[([^\]]+)\]\([^)]+\)/);
    if (link) {
      push(link[1], i + 1);
      i += link[0].length;
      continue;
    }

    if ('*_~`'.includes(source[i])) {
      i += 1;
      continue;
    }

    push(source[i], i);
    i += 1;
  }

  return { plain, map };
};

const isPreviewIgnoredTextNode = (node: Node) => {
  const parent = node.parentElement;
  return Boolean(parent?.closest('button, input, textarea, select, script, style'));
};

const buildPreviewTextIndex = (root: HTMLElement) => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      return isPreviewIgnoredTextNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
    }
  });
  let text = '';
  const positions: Array<{ node: Text; offset: number }> = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    for (let i = 0; i < node.data.length; i += 1) {
      text += node.data[i];
      positions.push({ node, offset: i });
    }
  }
  return { text, positions };
};

const getPreviewSelectionRects = (range: Range, preview: HTMLElement): PreviewHighlightRect[] => {
  const previewRect = preview.getBoundingClientRect();
  return Array.from(range.getClientRects())
    .filter(rect => rect.width > 0 && rect.height > 0)
    .map(rect => ({
      top: rect.top - previewRect.top + preview.scrollTop,
      left: rect.left - previewRect.left + preview.scrollLeft,
      width: rect.width,
      height: rect.height
    }));
};

const getCategoryDepth = (category: Category, categories: Category[]) => {
  let depth = 1;
  let parentId = category.parentId || null;
  const visited = new Set<string>([category.id]);
  while (parentId) {
    const parent = categories.find(c => c.id === parentId);
    if (!parent || visited.has(parent.id)) break;
    visited.add(parent.id);
    depth += 1;
    parentId = parent.parentId || null;
  }
  return depth;
};

const flattenCategoryTree = (categories: Category[]) => {
  const byParent = new Map<string, Category[]>();
  categories.forEach(cat => {
    const parentKey = cat.parentId || 'root';
    const list = byParent.get(parentKey) || [];
    list.push(cat);
    byParent.set(parentKey, list);
  });
  byParent.forEach(list => list.sort((a, b) => a.order - b.order));

  const result: Array<Category & { depth: number }> = [];
  const walk = (parentId: string, depth: number) => {
    for (const cat of byParent.get(parentId) || []) {
      result.push({ ...cat, depth });
      if (depth < MAX_CATEGORY_DEPTH) walk(cat.id, depth + 1);
    }
  };
  walk('root', 1);
  return result;
};

const flattenVisibleCategoryTree = (categories: Category[], collapsedIds: Set<string>) => {
  const byParent = new Map<string, Category[]>();
  categories.forEach(cat => {
    const parentKey = cat.parentId || 'root';
    const list = byParent.get(parentKey) || [];
    list.push(cat);
    byParent.set(parentKey, list);
  });
  byParent.forEach(list => list.sort((a, b) => a.order - b.order));

  const result: Array<Category & { depth: number; hasChildren: boolean }> = [];
  const walk = (parentId: string, depth: number) => {
    for (const cat of byParent.get(parentId) || []) {
      const children = byParent.get(cat.id) || [];
      result.push({ ...cat, depth, hasChildren: children.length > 0 });
      if (depth < MAX_CATEGORY_DEPTH && children.length > 0 && !collapsedIds.has(cat.id)) {
        walk(cat.id, depth + 1);
      }
    }
  };
  walk('root', 1);
  return result;
};

const getDescendantCategoryIds = (categoryId: string, categories: Category[]) => {
  const ids = new Set<string>([categoryId]);
  let changed = true;
  while (changed) {
    changed = false;
    categories.forEach(cat => {
      if (cat.parentId && ids.has(cat.parentId) && !ids.has(cat.id)) {
        ids.add(cat.id);
        changed = true;
      }
    });
  }
  return Array.from(ids);
};

const normalizePlainTextTables = (content: string) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const result: string[] = [];
  let i = 0;
  const splitRow = (line: string) => line.trim().split(/\s{2,}|\t+/).map(cell => cell.trim()).filter(Boolean);
  while (i < lines.length) {
    const first = splitRow(lines[i]);
    const second = splitRow(lines[i + 1] || '');
    if (!lines[i].includes('|') && first.length >= 2 && second.length === first.length) {
      const rows = [first, second];
      let j = i + 2;
      while (j < lines.length) {
        const row = splitRow(lines[j]);
        if (row.length !== first.length) break;
        rows.push(row);
        j += 1;
      }
      if (rows.length >= 2) {
        result.push(`| ${rows[0].join(' | ')} |`);
        result.push(`| ${rows[0].map(() => '---').join(' | ')} |`);
        rows.slice(1).forEach(row => result.push(`| ${row.join(' | ')} |`));
        i = j;
        continue;
      }
    }
    result.push(lines[i]);
    i += 1;
  }
  return result.join('\n');
};

const normalizeMarkdownForRender = (content: string) => normalizePlainTextTables(content)
  .replace(/([^\n])\n(\|[^\n]+\|)\n(\|[\s:|-]+\|)/g, '$1\n\n$2\n$3')
  .replace(/(\|[^\n]+\|)\n(\|[\s:|-]+\|)\n([^\n|])/g, '$1\n$2\n\n$3')
  .trim();

const getLocalFileLanguage = (filePath = '') => {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
    html: 'html', htm: 'html', css: 'css', scss: 'scss',
    json: 'json', py: 'python', java: 'java', c: 'c', cpp: 'cpp',
    cs: 'csharp', php: 'php', rb: 'ruby', go: 'go', rs: 'rust',
    sh: 'bash', bat: 'batch', ps1: 'powershell', sql: 'sql',
    xml: 'xml', yaml: 'yaml', yml: 'yaml', toml: 'toml',
    txt: 'text', log: 'text'
  };
  return map[ext] || 'text';
};

const isMarkdownLocalFile = (file?: LocalMarkdownFile | null) => {
  if (!file) return true;
  return file.fileType === 'markdown' || /\.(md|markdown|mdown|mkd)$/i.test(file.path);
};

const isHtmlLocalFile = (file?: LocalMarkdownFile | null) => {
  if (!file) return false;
  return /\.(html|htm)$/i.test(file.path);
};

const App = () => {
  const [notes, setNotes] = useState<Note[]>([]);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('synced');
  const [localFiles, setLocalFiles] = useState<LocalMarkdownFile[]>([]);
  const [selectedLocalFile, setSelectedLocalFile] = useState<LocalMarkdownFile | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>('note');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [searchQuery, setSearchQuery] = useState('');
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'error'>('synced');
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showSyncSettings, setShowSyncSettings] = useState(false);
  const [showAgentPanel, setShowAgentPanel] = useState(false);
  const [showAgentSettings, setShowAgentSettings] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [dataDir, setDataDir] = useState('');
  const [collapsedCategory, setCollapsedCategory] = useState(false);
  const [collapsedSidebar, setCollapsedSidebar] = useState(false);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [api, setApi] = useState<PlatformAPI | null>(null);

  // Sync state
  const [syncConfig, setSyncConfig] = useState<SyncConfig>({ mode: 'local' });
  const [syncMessage, setSyncMessage] = useState('');
  const [webdavTesting, setWebdavTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  // Category state
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<string[]>([]);
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLORS[0]);
  const [newCatIcon, setNewCatIcon] = useState(CATEGORY_ICONS[0]);
  const [newCatParentId, setNewCatParentId] = useState<string>('');

  // Export state
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportMessage, setExportMessage] = useState('');

  // Import state
  const [importMessage, setImportMessage] = useState('');
  const [localFileMessage, setLocalFileMessage] = useState('');

  // Agent state
  const [agentConfig, setAgentConfig] = useState<AgentConfig>(() => {
    try {
      const saved = localStorage.getItem('agentConfig');
      return saved ? normalizeAgentConfig({ ...DEFAULT_AGENT_CONFIG, ...JSON.parse(saved) }) : DEFAULT_AGENT_CONFIG;
    } catch { return DEFAULT_AGENT_CONFIG; }
  });
  const [agentInput, setAgentInput] = useState('');
  const [agentMessages, setAgentMessages] = useState<AgentChatMessage[]>([]);
  const [agentDraft, setAgentDraft] = useState('');
  const [agentMessage, setAgentMessage] = useState('');
  const [agentTestMessage, setAgentTestMessage] = useState('');
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentTesting, setAgentTesting] = useState(false);
  const [agentOutputMode, setAgentOutputMode] = useState<AgentOutputMode>('chat');
  const [agentRenderMode, setAgentRenderMode] = useState<'markdown' | 'source'>('markdown');
  const [previewHighlightRects, setPreviewHighlightRects] = useState<PreviewHighlightRect[]>([]);

  // Font size state
  const [editorFontSize, setEditorFontSize] = useState(() => {
    try { return parseInt(localStorage.getItem('editorFontSize') || '14'); } catch { return 14; }
  });
  const [codeTheme, setCodeTheme] = useState<CodeThemeId>(getSavedCodeTheme);
  const selectedCodeTheme = CODE_THEMES[codeTheme];

  useEffect(() => {
    try { localStorage.setItem('editorFontSize', String(editorFontSize)); } catch {}
  }, [editorFontSize]);

  useEffect(() => {
    try { localStorage.setItem('codeTheme', codeTheme); } catch {}
  }, [codeTheme]);

  useEffect(() => {
    try { localStorage.setItem('agentConfig', JSON.stringify(agentConfig)); } catch {}
  }, [agentConfig]);

  useEffect(() => () => {
    editorWheelCleanupRef.current?.();
  }, []);

  useEffect(() => {
    try {
      setApi(getPlatformAPI());
    } catch (e) {
      console.error('Platform not supported:', e);
    }
  }, []);

  useEffect(() => {
    if (api) {
      loadNotes();
      getDataDirectory();
      loadSyncConfig();
      loadCategories();
      if (api.onSyncResult) {
        api.onSyncResult((result) => {
          if (result.success) { setSyncStatus('synced'); loadNotes(); }
          else { setSyncStatus('error'); }
          setSyncMessage(result.message);
          setLastSyncTime(new Date().toLocaleTimeString());
        });
      }
    }
  }, [api]);

  const loadCategories = async () => {
    if (!api?.getCategories) return;
    try {
      const cats = await api.getCategories();
      setCategories(cats.map(cat => ({ ...cat, parentId: cat.parentId || null })));
    } catch (e) { console.error('Failed to load categories:', e); }
  };

  const loadSyncConfig = async () => {
    if (!api?.getSyncConfig) return;
    try { setSyncConfig(await api.getSyncConfig()); } catch (e) { console.error(e); }
  };

  const getDataDirectory = async () => {
    if (!api) return;
    try { const dir = await api.getDataDir(); setDataDir(dir); setLastSyncTime(new Date().toLocaleTimeString()); } catch (e) { console.error(e); }
  };

  const loadNotes = async () => {
    if (!api) return;
    try {
      setSyncStatus('syncing');
      const loadedNotes = await api.getNotes();
      setNotes(loadedNotes);
      setSyncStatus('synced');
      setLastSyncTime(new Date().toLocaleTimeString());
    } catch (e) { console.error(e); setSyncStatus('error'); }
  };

  const createNote = async (type: TabType) => {
    if (!api) return;
    try {
      const newNote = await api.createNote(type);
      const categorized = { ...newNote, category: activeCategory !== 'all' ? activeCategory : (newNote.category || 'work') };
      await api.saveNote(categorized);
      setNotes(prev => [categorized, ...prev]);
      setSelectedNote(categorized);
      setSelectedLocalFile(null);
      setWorkspaceMode('synced');
      setActiveTab(type);
    } catch (e) { console.error(e); }
  };

  const saveNote = useCallback(async (note: Note) => {
    if (!api) return;
    try {
      setSyncStatus('syncing');
      const updatedNote = await api.saveNote(note);
      setNotes(prev => prev.map(n => n.id === updatedNote.id ? updatedNote : n));
      if (selectedNote?.id === updatedNote.id) setSelectedNote(updatedNote);
      setSyncStatus('synced');
      setLastSyncTime(new Date().toLocaleTimeString());
    } catch (e) { console.error(e); setSyncStatus('error'); }
  }, [api, selectedNote]);

  const autoSave = useCallback((note: Note) => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => saveNote(note), 2000);
  }, [saveNote]);

  const saveLocalFile = useCallback(async (file: LocalMarkdownFile) => {
    if (!api?.saveLocalMarkdown) return;
    try {
      const result = await api.saveLocalMarkdown(file.path, file.content);
      if (result.success && result.file) {
        const saved = { ...result.file, dirty: false };
        setLocalFiles(prev => prev.map(item => item.path === saved.path ? saved : item));
        setSelectedLocalFile(prev => prev?.path === saved.path ? saved : prev);
        setLocalFileMessage(result.message);
      } else {
        setLocalFileMessage(result.message || '保存失败');
      }
    } catch (e) {
      setLocalFileMessage('保存失败: ' + (e as Error).message);
    }
    setTimeout(() => setLocalFileMessage(''), 3000);
  }, [api]);

  const autoSaveLocalFile = useCallback((file: LocalMarkdownFile) => {
    if (localSaveTimeoutRef.current) clearTimeout(localSaveTimeoutRef.current);
    localSaveTimeoutRef.current = setTimeout(() => saveLocalFile(file), 1200);
  }, [saveLocalFile]);

  const handleContentChange = (content: string) => {
    if (workspaceMode === 'localFile') {
      if (!selectedLocalFile) return;
      const updated = { ...selectedLocalFile, content, dirty: true, updatedAt: new Date().toISOString() };
      setSelectedLocalFile(updated);
      setLocalFiles(prev => prev.map(file => file.path === updated.path ? updated : file));
      autoSaveLocalFile(updated);
      return;
    }
    if (!selectedNote) return;
    const updated = { ...selectedNote, content, updatedAt: new Date().toISOString() };
    setSelectedNote(updated);
    autoSave(updated);
  };

  const handleTitleChange = (title: string) => {
    if (workspaceMode === 'localFile') {
      if (!selectedLocalFile) return;
      const updated = {
        ...selectedLocalFile,
        title: title || '未命名 Markdown',
        content: updateMarkdownTitle(selectedLocalFile.content, title),
        dirty: true,
        updatedAt: new Date().toISOString()
      };
      setSelectedLocalFile(updated);
      setLocalFiles(prev => prev.map(file => file.path === updated.path ? updated : file));
      autoSaveLocalFile(updated);
      return;
    }
    if (!selectedNote) return;
    const updated = { ...selectedNote, title: title || '无标题笔记', updatedAt: new Date().toISOString() };
    setSelectedNote(updated);
    autoSave(updated);
  };

  const handleCategoryChange = (categoryId: string) => {
    if (!selectedNote) return;
    const updated = { ...selectedNote, category: categoryId, updatedAt: new Date().toISOString() };
    setSelectedNote(updated);
    autoSave(updated);
  };

  const toggleNoteSelection = (noteId: string) => {
    setSelectedNoteIds(prev => prev.includes(noteId) ? prev.filter(id => id !== noteId) : [...prev, noteId]);
  };

  const toggleSelectFilteredNotes = () => {
    setSelectedNoteIds(prev => {
      if (allFilteredSelected) return prev.filter(id => !filteredNoteIds.includes(id));
      return Array.from(new Set([...prev, ...filteredNoteIds]));
    });
  };

  const moveSelectedNotesToCategory = async (categoryId: string) => {
    if (!api || selectedNoteIds.length === 0) return;
    const selectedSet = new Set(selectedNoteIds);
    const now = new Date().toISOString();
    const updatedNotes = notes.map(note => selectedSet.has(note.id) ? { ...note, category: categoryId, updatedAt: now } : note);
    setNotes(updatedNotes);
    if (selectedNote && selectedSet.has(selectedNote.id)) {
      setSelectedNote({ ...selectedNote, category: categoryId, updatedAt: now });
    }
    try {
      await Promise.all(updatedNotes.filter(note => selectedSet.has(note.id)).map(note => api.saveNote(note)));
      setExportMessage(`已移动 ${selectedNoteIds.length} 个文档`);
      setSelectedNoteIds([]);
    } catch (e) {
      setExportMessage('移动失败: ' + (e as Error).message);
    }
    setTimeout(() => setExportMessage(''), 4000);
  };

  const handlePriorityChange = (priority: string | null) => {
    if (!selectedNote) return;
    const updated = { ...selectedNote, priority: priority as any, updatedAt: new Date().toISOString() };
    setSelectedNote(updated);
    autoSave(updated);
  };

  const handleDueDateChange = (due_date: string | null) => {
    if (!selectedNote) return;
    const updated = { ...selectedNote, due_date, updatedAt: new Date().toISOString() };
    setSelectedNote(updated);
    autoSave(updated);
  };

  const handleCompletedChange = () => {
    if (!selectedNote) return;
    const updated = { ...selectedNote, completed: !selectedNote.completed, updatedAt: new Date().toISOString() };
    setSelectedNote(updated);
    autoSave(updated);
  };

  const deleteNote = async () => {
    if (!api || !selectedNote) return;
    try {
      await api.deleteNote(selectedNote.id);
      setNotes(prev => prev.filter(n => n.id !== selectedNote.id));
      setSelectedNote(null);
      setShowDeleteDialog(false);
    } catch (e) { console.error(e); }
  };

  const openLocalFileInWorkspace = (file: LocalMarkdownFile, message = '已打开本地 Markdown') => {
    const opened = { ...file, dirty: false };
    setLocalFiles(prev => [opened, ...prev.filter(item => item.path !== opened.path)]);
    setSelectedLocalFile(opened);
    setSelectedNote(null);
    setWorkspaceMode('localFile');
    setLocalFileMessage(message);
    setTimeout(() => setLocalFileMessage(''), 4000);
  };

  const handleOpenLocalMarkdown = async () => {
    if (!api?.openLocalMarkdown) {
      setLocalFileMessage('当前平台暂不支持直接打开本地文件');
      setTimeout(() => setLocalFileMessage(''), 3000);
      return;
    }
    try {
      const result = await api.openLocalMarkdown();
      if (result.success && result.file) {
        openLocalFileInWorkspace(result.file);
      } else if (result.message && result.message !== '已取消') {
        setLocalFileMessage(result.message);
      }
    } catch (e) {
      setLocalFileMessage('打开失败: ' + (e as Error).message);
    }
    setTimeout(() => setLocalFileMessage(''), 4000);
  };

  useEffect(() => {
    if (!api?.onOpenLocalMarkdownFile || !api?.openLocalMarkdownPath) return;
    const unsubscribe = api.onOpenLocalMarkdownFile(async (filePath) => {
      try {
        const result = await api.openLocalMarkdownPath!(filePath);
        if (result.success && result.file) openLocalFileInWorkspace(result.file, '已通过系统打开 Markdown');
        else setLocalFileMessage(result.message || '打开失败');
      } catch (e) {
        setLocalFileMessage('打开失败: ' + (e as Error).message);
      }
    });
    return () => { if (typeof unsubscribe === 'function') unsubscribe(); };
  }, [api]);

  const handleSaveCurrentLocalFile = async () => {
    if (selectedLocalFile) await saveLocalFile(selectedLocalFile);
  };

  const selectSyncedNote = (note: Note) => {
    setWorkspaceMode('synced');
    setSelectedLocalFile(null);
    setSelectedNote(note);
  };

  const selectLocalFile = (file: LocalMarkdownFile) => {
    setWorkspaceMode('localFile');
    setSelectedNote(null);
    setSelectedLocalFile(file);
  };

  const removeLocalFileFromList = (filePath: string) => {
    setLocalFiles(prev => prev.filter(file => file.path !== filePath));
    if (selectedLocalFile?.path === filePath) {
      const nextFile = localFiles.find(file => file.path !== filePath) || null;
      setSelectedLocalFile(nextFile);
      if (!nextFile) setWorkspaceMode('localFile');
    }
    setLocalFileMessage('已从列表移除，原文件仍保留在目录中');
    setTimeout(() => setLocalFileMessage(''), 3000);
  };

  const deleteLocalFileSource = async (filePath: string) => {
    if (!api?.deleteLocalMarkdown) {
      setLocalFileMessage('当前平台暂不支持删除本地源文件');
      setTimeout(() => setLocalFileMessage(''), 3000);
      return;
    }
    try {
      const result = await api.deleteLocalMarkdown(filePath);
      if (result.success) {
        setLocalFiles(prev => prev.filter(file => file.path !== filePath));
        if (selectedLocalFile?.path === filePath) {
          const nextFile = localFiles.find(file => file.path !== filePath) || null;
          setSelectedLocalFile(nextFile);
        }
      }
      setLocalFileMessage(result.message);
    } catch (e) {
      setLocalFileMessage('删除失败: ' + (e as Error).message);
    }
    setTimeout(() => setLocalFileMessage(''), 4000);
  };

  // Sync handlers
  const handleSelectFolder = async () => {
    if (!api?.selectDirectory) return;
    const dir = await api.selectDirectory();
    if (dir) setSyncConfig(prev => ({ ...prev, mode: 'folder', folderSyncPath: dir }));
  };

  const handleSaveSyncConfig = async () => {
    if (!api?.setSyncConfig) return;
    try {
      setSyncConfig(await api.setSyncConfig(syncConfig));
      setSyncMessage('同步设置已保存');
      await loadNotes();
      await getDataDirectory();
      setTimeout(() => setSyncMessage(''), 3000);
    } catch (e) { setSyncMessage('保存失败: ' + (e as Error).message); }
  };

  const handleTestWebDAV = async () => {
    if (!api?.checkWebDAVConnection || !syncConfig.webdav) return;
    setWebdavTesting(true);
    setSyncMessage('正在测试连接...');
    try { setSyncMessage((await api.checkWebDAVConnection(syncConfig.webdav)).message); } catch (e) { setSyncMessage('连接失败'); }
    setWebdavTesting(false);
  };

  const handleTestAgentConfig = async () => {
    if (!api?.testAgentConfig) {
      setAgentTestMessage('当前平台暂不支持模型连接测试');
      return;
    }
    const requestConfig = normalizeAgentConfig(agentConfig);
    setAgentConfig(requestConfig);
    if (!requestConfig.baseUrl) {
      setAgentTestMessage('请先填写接口地址');
      return;
    }
    if (!requestConfig.apiKey) {
      setAgentTestMessage('请先填写 API Key。智能体配置只保存在本机，换电脑后需要重新填写。');
      return;
    }
    if (!requestConfig.model) {
      setAgentTestMessage('请先填写模型名称');
      return;
    }

    setAgentTesting(true);
    setAgentTestMessage('正在测试模型连接...');
    try {
      const result = await api.testAgentConfig(requestConfig);
      setAgentTestMessage(result.message);
    } catch (e) {
      setAgentTestMessage('模型连接测试失败: ' + (e as Error).message);
    } finally {
      setAgentTesting(false);
    }
  };

  const handleSyncNow = async () => {
    if (!api?.syncToWebDAV || !syncConfig.webdav) return;
    setSyncing(true);
    setSyncStatus('syncing');
    setSyncMessage('正在同步...');
    try {
      const result = await api.syncToWebDAV(syncConfig.webdav);
      setSyncMessage(result.message);
      if (result.success) { setSyncStatus('synced'); await loadNotes(); } else { setSyncStatus('error'); }
    } catch (e) { setSyncMessage('同步失败'); setSyncStatus('error'); }
    setLastSyncTime(new Date().toLocaleTimeString());
    setSyncing(false);
    setTimeout(() => setSyncMessage(''), 5000);
  };

  // Category handlers
  const handleSaveCategory = async () => {
    if (!api?.saveCategory || !newCatName.trim()) return;
    const parentId = newCatParentId || null;
    const parent = parentId ? categories.find(c => c.id === parentId) : null;
    if (parent && getCategoryDepth(parent, categories) >= MAX_CATEGORY_DEPTH) return;
    if (editingCategory && parentId) {
      const blockedParentIds = getDescendantCategoryIds(editingCategory.id, categories);
      if (blockedParentIds.includes(parentId)) return;
    }
    const cat: Category = editingCategory
      ? { ...editingCategory, name: newCatName.trim(), color: newCatColor, icon: newCatIcon, parentId }
      : { id: 'cat_' + Date.now(), name: newCatName.trim(), color: newCatColor, icon: newCatIcon, parentId, order: categories.length };
    try {
      const updated = await api.saveCategory(cat);
      setCategories(updated.map(item => ({ ...item, parentId: item.parentId || null })));
      resetCategoryForm();
    } catch (e) { console.error(e); }
  };

  const handleDeleteCategory = async (id: string) => {
    if (!api?.deleteCategory) return;
    const deletedIds = getDescendantCategoryIds(id, categories);
    if (!confirm(`确定删除这个分类及其子分类吗？${deletedIds.length > 1 ? '子分类会一起移除，' : ''}分类下的笔记不会被删除，会移动到未分类。`)) return;
    try {
      const updated = await api.deleteCategory(id);
      const notesToMove = notes.filter(note => deletedIds.includes(note.category));
      const updatedNotes = notes.map(note => deletedIds.includes(note.category) ? { ...note, category: '', updatedAt: new Date().toISOString() } : note);
      setNotes(updatedNotes);
      await Promise.all(notesToMove.map(note => api.saveNote({ ...note, category: '', updatedAt: new Date().toISOString() })));
      setCategories(updated.map(item => ({ ...item, parentId: item.parentId || null })));
      if (deletedIds.includes(activeCategory)) setActiveCategory('all');
    } catch (e) { console.error(e); }
  };

  // Export handlers
  const handleExportNote = async (format: string) => {
    if (!api?.exportNote || !selectedNote) return;
    setShowExportMenu(false);
    try {
      const result = await api.exportNote(selectedNote, format);
      setExportMessage(result.message);
      setTimeout(() => setExportMessage(''), 5000);
    } catch (e) {
      setExportMessage('导出失败: ' + (e as Error).message);
      setTimeout(() => setExportMessage(''), 5000);
    }
  };

  const handleExportNotes = async (format: string) => {
    if (!api?.exportNotes) return;
    setShowExportMenu(false);

    const notesToExport = selectedNotes.length > 0 ? selectedNotes : filteredNotes;
    if (notesToExport.length === 0) {
      setExportMessage('没有笔记可导出');
      setTimeout(() => setExportMessage(''), 3000);
      return;
    }

    try {
      const result = await api.exportNotes(notesToExport, format);
      setExportMessage(result.message);
      setTimeout(() => setExportMessage(''), 5000);
    } catch (e) {
      setExportMessage('导出失败: ' + (e as Error).message);
      setTimeout(() => setExportMessage(''), 5000);
    }
  };

  // Import handler
  const handleImportFiles = async () => {
    if (!api?.importFiles) return;
    try {
      const result = await api.importFiles();
      if (result.success && result.notes.length > 0) {
        const importedIds = result.notes.map((n: Note) => n.id);
        setNotes(prev => [...result.notes, ...prev]);
        setNotes(prev => {
          const updated = [...result.notes, ...prev.filter((n, i, arr) =>
            arr.findIndex(x => x.id === n.id) === i && !importedIds.includes(n.id)
          )];
          return updated;
        });
        setImportMessage(result.message);
        setTimeout(() => setImportMessage(''), 5000);
      } else if (result.success) {
        setImportMessage('没有导入任何文件');
        setTimeout(() => setImportMessage(''), 3000);
      } else {
        setImportMessage(result.message);
        setTimeout(() => setImportMessage(''), 5000);
      }
    } catch (e) {
      setImportMessage('导入失败: ' + (e as Error).message);
      setTimeout(() => setImportMessage(''), 5000);
    }
  };

  const startEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setNewCatName(cat.name);
    setNewCatColor(cat.color);
    setNewCatIcon(cat.icon);
    setNewCatParentId(cat.parentId || '');
  };

  const resetCategoryForm = () => {
    setEditingCategory(null);
    setNewCatName('');
    setNewCatColor(CATEGORY_COLORS[0]);
    setNewCatIcon(CATEGORY_ICONS[0]);
    setNewCatParentId('');
  };

  const expandCategoryAncestors = (categoryId: string) => {
    const idsToOpen = new Set<string>();
    let current = categories.find(cat => cat.id === categoryId);
    while (current?.parentId) {
      idsToOpen.add(current.parentId);
      current = categories.find(cat => cat.id === current?.parentId);
    }
    if (idsToOpen.size > 0) {
      setCollapsedCategoryIds(prev => prev.filter(id => !idsToOpen.has(id)));
    }
  };

  const selectCategory = (categoryId: string) => {
    if (categoryId !== 'all') expandCategoryAncestors(categoryId);
    setActiveCategory(categoryId);
  };

  const toggleCategoryNode = (categoryId: string) => {
    setCollapsedCategoryIds(prev => prev.includes(categoryId) ? prev.filter(id => id !== categoryId) : [...prev, categoryId]);
  };

  const flatCategories = useMemo(() => flattenCategoryTree(categories), [categories]);
  const collapsedCategoryIdSet = useMemo(() => new Set(collapsedCategoryIds), [collapsedCategoryIds]);
  const visibleCategories = useMemo(() => flattenVisibleCategoryTree(categories, collapsedCategoryIdSet), [categories, collapsedCategoryIdSet]);
  const activeCategoryIds = useMemo(
    () => activeCategory === 'all' ? null : new Set(getDescendantCategoryIds(activeCategory, categories)),
    [activeCategory, categories]
  );
  const categoryDescendantMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    categories.forEach(cat => map.set(cat.id, new Set(getDescendantCategoryIds(cat.id, categories))));
    return map;
  }, [categories]);
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const selectedNoteIdSet = useMemo(() => new Set(selectedNoteIds), [selectedNoteIds]);

  const availableParentCategories = flatCategories.filter(cat => {
    if (cat.depth >= MAX_CATEGORY_DEPTH) return false;
    if (!editingCategory) return true;
    return !getDescendantCategoryIds(editingCategory.id, categories).includes(cat.id);
  });

  const getCategoryNoteCount = (catId: string) => {
    const ids = categoryDescendantMap.get(catId);
    if (!ids) return 0;
    return notes.reduce((count, note) => count + (ids.has(note.category) ? 1 : 0), 0);
  };

  const filteredNotes = useMemo(() => notes.filter(note => {
    if (activeCategoryIds && !activeCategoryIds.has(note.category)) return false;
    if (note.type !== activeTab) return false;
    if (!normalizedSearchQuery) return true;
    return note.title.toLowerCase().includes(normalizedSearchQuery) || note.content.toLowerCase().includes(normalizedSearchQuery);
  }), [notes, activeCategoryIds, activeTab, normalizedSearchQuery]);
  const selectedNotes = useMemo(() => notes.filter(note => selectedNoteIdSet.has(note.id)), [notes, selectedNoteIdSet]);
  const filteredNoteIds = useMemo(() => filteredNotes.map(note => note.id), [filteredNotes]);
  const allFilteredSelected = filteredNoteIds.length > 0 && filteredNoteIds.every(id => selectedNoteIdSet.has(id));

  const filteredLocalFiles = useMemo(() => localFiles.filter(file => {
    if (!normalizedSearchQuery) return true;
    return file.title.toLowerCase().includes(normalizedSearchQuery) || file.path.toLowerCase().includes(normalizedSearchQuery) || file.content.toLowerCase().includes(normalizedSearchQuery);
  }), [localFiles, normalizedSearchQuery]);

  const currentDocument = workspaceMode === 'localFile' ? selectedLocalFile : selectedNote;
  const currentContent = currentDocument?.content || '';
  const currentTitle = currentDocument?.title || '';
  const currentDocumentMeta = {
    title: currentTitle || '未命名文档',
    source: workspaceMode,
    path: workspaceMode === 'localFile' ? selectedLocalFile?.path : undefined
  };
  const canEditMetadata = workspaceMode === 'synced';

  useEffect(() => {
    setPreviewHighlightRects(prev => prev.length > 0 ? [] : prev);
  }, [currentDocument?.id, currentContent]);

  const formatDate = (dateStr: string) => new Date(dateStr).toLocaleDateString('zh-CN');

  const formatDueDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const due = new Date(date);
    due.setHours(0, 0, 0, 0);
    if (due < today) return { text: date.toLocaleDateString('zh-CN'), overdue: true };
    if (due.getTime() === today.getTime()) return { text: '今天', overdue: false };
    return { text: date.toLocaleDateString('zh-CN'), overdue: false };
  };

  const cmRef = useRef<{ view?: EditorView }>({});
  const previewRef = useRef<HTMLDivElement | null>(null);
  const selectionSyncRef = useRef<'editor' | 'preview' | null>(null);
  const editorWheelCleanupRef = useRef<(() => void) | null>(null);

  const highlightPreviewText = useCallback((selectedText: string) => {
    const preview = previewRef.current;
    if (!preview) return;

    const previewIndex = buildPreviewTextIndex(preview);
    const visibleText = previewIndex.text;
    const cleanedText = cleanMarkdownSelectionText(selectedText);
    const match = findNormalizedTextRange(visibleText, cleanedText || selectedText);
    if (!match) {
      setPreviewHighlightRects([]);
      return;
    }

    const startPosition = previewIndex.positions[match.start];
    const endPosition = previewIndex.positions[Math.max(match.start, match.end - 1)];
    if (!startPosition || !endPosition) {
      setPreviewHighlightRects([]);
      return;
    }
    const range = document.createRange();
    range.setStart(startPosition.node, startPosition.offset);
    range.setEnd(endPosition.node, endPosition.offset + 1);

    const rects = getPreviewSelectionRects(range, preview);
    setPreviewHighlightRects(rects);
    if (rects.length === 0) return;
    requestAnimationFrame(() => {
      const firstRect = rects[0];
      if (firstRect.top < preview.scrollTop || firstRect.top + firstRect.height > preview.scrollTop + preview.clientHeight) {
        const targetTop = firstRect.top - preview.clientHeight / 3;
        preview.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
    });
  }, []);

  const syncEditorSelectionToPreview = useCallback((view: EditorView) => {
    if (selectionSyncRef.current === 'preview') return;
    const selection = view.state.selection.main;
    if (selection.empty) {
      setPreviewHighlightRects(prev => prev.length > 0 ? [] : prev);
      return;
    }
    const selectedText = view.state.doc.sliceString(selection.from, selection.to);
    highlightPreviewText(selectedText);
  }, [highlightPreviewText]);

  const editorExtensions = useMemo(() => [
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    selectedCodeTheme.highlight,
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.selectionSet) syncEditorSelectionToPreview(update.view);
    }),
  ], [selectedCodeTheme.highlight, syncEditorSelectionToPreview]);

  const syncPreviewSelectionToEditor = useCallback(() => {
    const view = cmRef.current.view;
    const preview = previewRef.current;
    const selection = window.getSelection();
    if (!view || !preview || !selection || selection.isCollapsed || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (!preview.contains(range.commonAncestorContainer)) return;

    const selectedText = selection.toString();
    const source = view.state.doc.toString();
    const directRange = findNormalizedTextRange(source, selectedText);

    let from = directRange?.start ?? -1;
    let to = directRange?.end ?? -1;
    if (!directRange) {
      const plainIndex = buildPlainTextIndex(source);
      const plainRange = findNormalizedTextRange(plainIndex.plain, selectedText);
      if (plainRange) {
        from = plainIndex.map[plainRange.start] ?? -1;
        to = (plainIndex.map[Math.max(plainRange.start, plainRange.end - 1)] ?? -1) + 1;
      }
    }
    if (from < 0 || to <= from) return;

    selectionSyncRef.current = 'preview';
    view.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
    view.focus();
    setTimeout(() => { selectionSyncRef.current = null; }, 0);
  }, []);

  const insertMarkdown = (syntax: string, wrap: boolean = false) => {
    if (!currentDocument || !cmRef.current?.view) return;
    const view = cmRef.current.view;
    const state = view.state;
    const selection = state.selection.main;
    const selectedText = state.doc.sliceString(selection.from, selection.to);

    let newText: string;
    let newCursorPos: number;
    if (wrap && selectedText) {
      newText = syntax + selectedText + syntax;
      newCursorPos = selection.from + newText.length;
    } else if (wrap) {
      newText = syntax + syntax;
      newCursorPos = selection.from + syntax.length;
    } else {
      newText = syntax;
      newCursorPos = selection.from + syntax.length;
    }

    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert: newText },
      selection: { anchor: newCursorPos, head: newCursorPos },
    });
    view.focus();
  };

  const insertAtLineStart = (prefix: string) => {
    if (!currentDocument || !cmRef.current?.view) return;
    const view = cmRef.current.view;
    const state = view.state;
    const selection = state.selection.main;
    const line = state.doc.lineAt(selection.from);
    const lineText = state.doc.sliceString(line.from, line.to);

    // 检查当前行是否已经有列表前缀，如果有则替换
    const existingPrefix = lineText.match(/^(\s*)([-*+]|\d+\.)\s/);
    if (existingPrefix) {
      const existingLen = existingPrefix[0].length;
      view.dispatch({
        changes: { from: line.from, to: line.from + existingLen, insert: prefix },
        selection: { anchor: line.from + prefix.length, head: line.from + prefix.length },
      });
    } else {
      view.dispatch({
        changes: { from: line.from, to: line.from, insert: prefix },
        selection: { anchor: line.from + prefix.length, head: line.from + prefix.length },
      });
    }
    view.focus();
  };

  const toggleUnorderedList = () => {
    if (!currentDocument || !cmRef.current?.view) return;
    const view = cmRef.current.view;
    const state = view.state;
    const selection = state.selection.main;
    const line = state.doc.lineAt(selection.from);
    const lineText = state.doc.sliceString(line.from, line.to);

    const existingPrefix = lineText.match(/^(\s*)([-*+]|\d+\.)\s(.*)/);
    if (existingPrefix) {
      const content = existingPrefix[3];
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: `- ${content}` },
        selection: { anchor: line.from + 2, head: line.from + 2 + content.length },
      });
    } else {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: `- ${lineText}` },
        selection: { anchor: line.from + 2, head: line.from + 2 + lineText.length },
      });
    }
    view.focus();
  };

  const toggleOrderedList = () => {
    if (!currentDocument || !cmRef.current?.view) return;
    const view = cmRef.current.view;
    const state = view.state;
    const selection = state.selection.main;
    const line = state.doc.lineAt(selection.from);
    const lineText = state.doc.sliceString(line.from, line.to);

    // 计算前面有多少个有序列表项
    let startNum = 1;
    let checkLine = line.number - 1;
    while (checkLine >= 1) {
      const prevLineText = state.doc.line(checkLine).text;
      const m = prevLineText.match(/^(\d+)\.\s/);
      if (m) {
        startNum = parseInt(m[1]) + 1;
        break;
      }
      if (!prevLineText.match(/^\s*$/)) break;
      checkLine--;
    }

    const existingPrefix = lineText.match(/^(\s*)([-*+]|\d+\.)\s(.*)/);
    if (existingPrefix) {
      const content = existingPrefix[3];
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: `${startNum}. ${content}` },
        selection: { anchor: line.from + `${startNum}. `.length, head: line.from + `${startNum}. `.length + content.length },
      });
    } else {
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: `${startNum}. ${lineText}` },
        selection: { anchor: line.from + `${startNum}. `.length, head: line.from + `${startNum}. `.length + lineText.length },
      });
    }
    view.focus();
  };

  const wrapLine = (prefix: string, suffix: string, placeholder: string = '') => {
    if (!currentDocument || !cmRef.current?.view) return;
    const view = cmRef.current.view;
    const state = view.state;
    const selection = state.selection.main;
    const selectedText = state.doc.sliceString(selection.from, selection.to);
    const text = selectedText || placeholder;
    const insert = prefix + text + suffix;
    const cursorOffset = selectedText ? insert.length : prefix.length + text.length;
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert },
      selection: { anchor: selection.from + prefix.length, head: selection.from + cursorOffset },
    });
    view.focus();
  };

  const insertBlock = (block: string) => {
    if (!currentDocument || !cmRef.current?.view) return;
    const view = cmRef.current.view;
    const state = view.state;
    const selection = state.selection.main;
    const beforeText = state.doc.sliceString(Math.max(0, selection.from - 1), selection.from);
    const needNewline = beforeText && beforeText !== '\n';
    const insert = (needNewline ? '\n' : '') + block;
    view.dispatch({
      changes: { from: selection.from, to: selection.to, insert },
      selection: { anchor: selection.from + insert.length, head: selection.from + insert.length },
    });
    view.focus();
  };

  const insertTable = () => {
    const table = '\n| 列1 | 列2 | 列3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n';
    insertBlock(table);
  };

  const insertCodeBlock = () => {
    const block = '\n```语言\n代码内容\n```\n';
    insertBlock(block);
  };

  const insertTaskList = () => {
    if (!currentDocument || !cmRef.current?.view) return;
    const view = cmRef.current.view;
    const state = view.state;
    const selection = state.selection.main;
    const line = state.doc.lineAt(selection.from);
    const beforeText = state.doc.sliceString(Math.max(0, line.from - 1), line.from);
    const prefix = (beforeText && beforeText !== '\n') ? '\n' : '';
    const insert = `${prefix}- [ ] 待办事项\n`;
    view.dispatch({
      changes: { from: line.from, to: line.from, insert },
      selection: { anchor: line.from + insert.length, head: line.from + insert.length },
    });
    view.focus();
  };

  const replaceCurrentContent = (content: string) => {
    if (workspaceMode === 'localFile') {
      if (!selectedLocalFile) return;
      const updated = { ...selectedLocalFile, content, dirty: true, updatedAt: new Date().toISOString() };
      setSelectedLocalFile(updated);
      setLocalFiles(prev => prev.map(file => file.path === updated.path ? updated : file));
      autoSaveLocalFile(updated);
      return;
    }
    if (!selectedNote) return;
    const updated = { ...selectedNote, content, updatedAt: new Date().toISOString() };
    setSelectedNote(updated);
    autoSave(updated);
  };

  const appendToCurrentContent = (content: string) => {
    const separator = currentContent.trim() ? '\n\n' : '';
    replaceCurrentContent(`${currentContent}${separator}${content}`);
  };

  const getAgentModeInstruction = (userText: string, mode: AgentOutputMode) => {
    if (mode === 'replace') {
      return `${userText}\n\n请直接返回修改后的完整 Markdown 文档正文，不要添加解释、寒暄或代码围栏。`;
    }
    if (mode === 'append') {
      return `${userText}\n\n请只返回适合追加到当前 Markdown 文档末尾的内容片段，不要添加解释、寒暄或代码围栏。`;
    }
    return userText;
  };

  const applyAgentTextToDocument = (text: string, mode: AgentOutputMode) => {
    if (!text.trim() || mode === 'chat') return;
    if (mode === 'replace') {
      replaceCurrentContent(text);
      setAgentMessage('智能体已直接替换当前文档内容');
    } else {
      appendToCurrentContent(text);
      setAgentMessage('智能体已直接追加到当前文档');
    }
  };

  const sendAgentMessage = async (message?: string, mode: AgentOutputMode = agentOutputMode) => {
    if (!api?.runAgentAction) {
      setAgentMessage('当前平台暂不支持智能体');
      return;
    }
    if (!currentDocument) {
      setAgentMessage('请先选择或打开一个文档');
      return;
    }
    const userText = (message ?? agentInput).trim();
    if (!userText) return;
    const requestConfig = normalizeAgentConfig(agentConfig);
    if (!requestConfig.baseUrl) {
      setAgentMessage('请先在模型配置里填写接口地址');
      return;
    }
    if (!requestConfig.apiKey) {
      setAgentMessage('请先在模型配置里填写 API Key。智能体配置只保存在本机，换电脑后需要重新填写。');
      return;
    }
    if (!requestConfig.model) {
      setAgentMessage('请先在模型配置里填写模型名称');
      return;
    }

    const userMessage: AgentChatMessage = { id: 'user_' + Date.now(), role: 'user', content: userText };
    setAgentMessages(prev => [...prev, userMessage]);
    setAgentInput('');
    setAgentRunning(true);
    setAgentMessage(mode === 'chat' ? '智能体正在思考...' : '智能体正在生成并准备写入当前文档...');
    try {
      const result = await api.runAgentAction({
        config: requestConfig,
        action: 'chat',
        content: currentContent,
        instruction: getAgentModeInstruction(userText, mode),
        meta: currentDocumentMeta
      });
      if (result.success && result.text) {
        const assistantMessage: AgentChatMessage = { id: 'assistant_' + Date.now(), role: 'assistant', content: result.text };
        setAgentMessages(prev => [...prev, assistantMessage]);
        setAgentDraft(result.text);
        if (mode === 'chat') setAgentMessage(result.message);
        else applyAgentTextToDocument(result.text, mode);
      } else {
        setAgentMessage(result.message || '处理失败');
      }
    } catch (e) {
      setAgentMessage('处理失败: ' + (e as Error).message);
    }
    setAgentRunning(false);
  };

  const applyAgentResult = (mode: 'replace' | 'append', text = agentDraft) => {
    if (!text.trim()) return;
    if (mode === 'replace') replaceCurrentContent(text);
    else appendToCurrentContent(text);
    setAgentDraft(text);
    setAgentMessage(mode === 'replace' ? '已替换当前文档内容' : '已追加到当前文档');
  };

  const renderAgentMarkdown = (content: string) => (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code({ className, children, ...props }) {
          const match = /language-(\w+)/.exec(className || '');
          const codeString = String(children).replace(/\n$/, '');
          const isInline = !match && !codeString.includes('\n');
          if (isInline) return <code className="agent-inline-code" {...props}>{children}</code>;
          return (
            <div className="agent-code-block">
              {match && <div className="agent-code-lang">{match[1]}</div>}
              <SyntaxHighlighter style={selectedCodeTheme.syntax} language={match ? match[1] : 'text'} PreTag="div" customStyle={{ margin: 0, borderRadius: '6px', fontSize: '12px', lineHeight: '1.55' } as Record<string, unknown>}>
                {codeString}
              </SyntaxHighlighter>
              <button className="agent-code-copy" onClick={() => navigator.clipboard.writeText(codeString)}>复制</button>
            </div>
          );
        },
        p({ children }) { return <p className="agent-md-p">{children}</p>; },
        h1({ children }) { return <h1 className="agent-md-h1">{children}</h1>; },
        h2({ children }) { return <h2 className="agent-md-h2">{children}</h2>; },
        h3({ children }) { return <h3 className="agent-md-h3">{children}</h3>; },
        h4({ children }) { return <h4 className="agent-md-h4">{children}</h4>; },
        h5({ children }) { return <h5 className="agent-md-h5">{children}</h5>; },
        h6({ children }) { return <h6 className="agent-md-h6">{children}</h6>; },
        ul({ children }) { return <ul className="agent-md-list">{children}</ul>; },
        ol({ children }) { return <ol className="agent-md-list agent-md-list-ordered">{children}</ol>; },
        li({ children, ...props }) {
          const isChecked = (props as Record<string, unknown>).checked;
          if (isChecked !== undefined && isChecked !== null) return <li className="agent-md-task"><input type="checkbox" checked={isChecked as boolean} readOnly /><span>{children}</span></li>;
          return <li className="agent-md-li">{children}</li>;
        },
        blockquote({ children }) { return <blockquote className="agent-md-blockquote">{children}</blockquote>; },
        table({ children }) { return <div className="agent-md-table-wrap"><table className="agent-md-table">{children}</table></div>; },
        thead({ children }) { return <thead className="agent-md-thead">{children}</thead>; },
        tbody({ children }) { return <tbody className="agent-md-tbody">{children}</tbody>; },
        tr({ children }) { return <tr className="agent-md-tr">{children}</tr>; },
        th({ children }) { return <th className="agent-md-th">{children}</th>; },
        td({ children }) { return <td className="agent-md-td">{children}</td>; },
        a({ href, children }) { return <a className="agent-md-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>; },
        img({ src, alt }) { return <img className="agent-md-img" src={src} alt={alt} loading="lazy" />; },
        strong({ children }) { return <strong className="agent-md-strong">{children}</strong>; },
        em({ children }) { return <em className="agent-md-em">{children}</em>; },
        hr() { return <hr className="agent-md-hr" />; },
      }}
    >
      {normalizeMarkdownForRender(content)}
    </ReactMarkdown>
  );

  const syncModeLabel = syncConfig.mode === 'local' ? '本地' : syncConfig.mode === 'folder' ? '文件夹同步' : 'WebDAV';
  const activeCatObj = categories.find(c => c.id === activeCategory);

  return (
    <div className={`app ${selectedCodeTheme.appClass}`}>
      {/* Category Sidebar */}
      <div className={`category-sidebar ${collapsedCategory ? 'collapsed' : ''}`}>
        <div className="category-header">
          {!collapsedCategory && <span>分类</span>}
          <button className="collapse-btn" onClick={() => setCollapsedCategory(!collapsedCategory)} title={collapsedCategory ? '展开分类' : '收起分类'}>
            {collapsedCategory ? '▶' : '◀'}
          </button>
        </div>
        {!collapsedCategory && (
          <>
            <div className="category-list">
              <div className={`category-item ${activeCategory === 'all' ? 'active' : ''}`} onClick={() => selectCategory('all')}>
                <span className="category-icon">📋</span>
                <span className="category-name">全部笔记</span>
                <span className="category-count">{notes.length}</span>
              </div>
              <div className="category-divider" />
              {visibleCategories.map(cat => (
                <div
                  key={cat.id}
                  className={`category-item depth-${cat.depth} ${activeCategory === cat.id ? 'active' : ''}`}
                  onClick={() => selectCategory(cat.id)}
                  onContextMenu={(e) => { e.preventDefault(); startEditCategory(cat); setShowCategoryManager(true); }}
                >
                  <button
                    className={`category-tree-toggle ${cat.hasChildren ? '' : 'empty'}`}
                    onClick={(e) => { e.stopPropagation(); if (cat.hasChildren) toggleCategoryNode(cat.id); }}
                    title={cat.hasChildren ? (collapsedCategoryIdSet.has(cat.id) ? '展开子分类' : '收起子分类') : ''}
                    aria-label={cat.hasChildren ? (collapsedCategoryIdSet.has(cat.id) ? '展开子分类' : '收起子分类') : '无子分类'}
                  >
                    {cat.hasChildren ? (collapsedCategoryIdSet.has(cat.id) ? '▶' : '▼') : ''}
                  </button>
                  <span className="category-icon">{cat.icon}</span>
                  <span className="category-name">{cat.name}</span>
                  <span className="category-count">{getCategoryNoteCount(cat.id)}</span>
                  <span className="category-dot" style={{ background: cat.color }} />
                </div>
              ))}
            </div>
            <div className="category-footer">
              <button className="category-add-btn full-width" onClick={() => {
                resetCategoryForm();
                const activeCategoryItem = categories.find(cat => cat.id === activeCategory);
                setNewCatParentId(activeCategoryItem && getCategoryDepth(activeCategoryItem, categories) < MAX_CATEGORY_DEPTH ? activeCategory : '');
                setShowCategoryManager(true);
              }} title="管理分类">+ 项目/分类</button>
            </div>
          </>
        )}
      </div>

      {/* Note Sidebar */}
      <div className={`sidebar ${collapsedSidebar ? 'collapsed' : ''}`}>
        {collapsedSidebar ? (
          <div className="sidebar-collapsed-content">
            <button className="collapse-btn sidebar-expand-btn" onClick={() => setCollapsedSidebar(false)} title="展开列表">▶</button>
          </div>
        ) : (
          <>
            <div className="sidebar-header">
              <div className="sidebar-title-row">
                <div className="app-title">
                  ZM墨记
                  {workspaceMode === 'synced' && activeCatObj && <span className="active-category-label" style={{ color: activeCatObj.color }}>{activeCatObj.icon} {activeCatObj.name}</span>}
                </div>
                <button className="collapse-btn" onClick={() => setCollapsedSidebar(true)} title="收起列表">◀</button>
              </div>
              <div className="workspace-switch">
                <button className={`workspace-tab ${workspaceMode === 'synced' ? 'active' : ''}`} onClick={() => { setWorkspaceMode('synced'); setSelectedLocalFile(null); }}>同步文档</button>
                <button className={`workspace-tab ${workspaceMode === 'localFile' ? 'active' : ''}`} onClick={() => { setWorkspaceMode('localFile'); setSelectedNote(null); }}>本地文件</button>
              </div>
              {workspaceMode === 'synced' ? (
                <>
                  <div className="new-buttons">
                    <button className="new-btn note" onClick={() => createNote('note')}>+ 记事</button>
                    <button className="new-btn memo" onClick={() => createNote('memo')}>+ 备忘</button>
                    <button className="new-btn todo" onClick={() => createNote('todo')}>+ 待办</button>
                  </div>
                  <div className="import-section">
                    <button className="import-btn" onClick={handleImportFiles}>📥 导入到同步文档</button>
                    {importMessage && <span className="import-message">{importMessage}</span>}
                  </div>
                </>
              ) : (
                <div className="import-section">
                  <button className="import-btn" onClick={handleOpenLocalMarkdown}>📂 打开本地 Markdown</button>
                  {localFileMessage && <span className="import-message">{localFileMessage}</span>}
                </div>
              )}
            </div>
            <div className="search-box">
              <input type="text" className="search-input" placeholder={workspaceMode === 'synced' ? '搜索同步文档...' : '搜索已打开的本地文件...'} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
            </div>
            {workspaceMode === 'synced' && (
              <div className="tabs">
                <button className={`tab ${activeTab === 'note' ? 'active' : ''}`} onClick={() => setActiveTab('note')}>记事</button>
                <button className={`tab ${activeTab === 'memo' ? 'active' : ''}`} onClick={() => setActiveTab('memo')}>备忘</button>
                <button className={`tab ${activeTab === 'todo' ? 'active' : ''}`} onClick={() => setActiveTab('todo')}>待办</button>
              </div>
            )}
            {workspaceMode === 'synced' && (
              <div className="bulk-bar">
                <label className="bulk-check">
                  <input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectFilteredNotes} />
                  <span>{selectedNoteIds.length > 0 ? `已选 ${selectedNoteIds.length}` : '全选当前列表'}</span>
                </label>
                {selectedNoteIds.length > 0 && (
                  <>
                    <select className="bulk-select" defaultValue="" onChange={e => { moveSelectedNotesToCategory(e.target.value); e.currentTarget.value = ''; }}>
                      <option value="">移动到未分类</option>
                      {flatCategories.map(cat => <option key={cat.id} value={cat.id}>{'　'.repeat(cat.depth - 1)}{cat.icon} {cat.name}</option>)}
                    </select>
                    <button className="bulk-link" onClick={() => setSelectedNoteIds([])}>清空</button>
                  </>
                )}
              </div>
            )}
            <div className="note-list">
              {workspaceMode === 'synced' ? (
                filteredNotes.map(note => (
                  <div key={note.id} className={`note-item ${selectedNote?.id === note.id ? 'active' : ''}`} onClick={() => selectSyncedNote(note)}>
                    <div className="note-item-title-row">
                      <input
                        type="checkbox"
                        className="note-select-checkbox"
                        checked={selectedNoteIds.includes(note.id)}
                        onChange={(e) => { e.stopPropagation(); toggleNoteSelection(note.id); }}
                        onClick={e => e.stopPropagation()}
                      />
                      <div className={`note-item-title ${!note.title ? 'untitled' : ''} ${note.completed ? 'completed-indicator' : ''}`}>
                      {note.title || '无标题笔记'}
                    </div>
                    </div>
                    <div className="note-item-meta">
                      <span className={`note-type-badge ${note.type}`}>{note.type === 'note' ? '记事' : note.type === 'memo' ? '备忘' : '待办'}</span>
                      <span>{formatDate(note.updatedAt)}</span>
                      {note.priority && note.type === 'todo' && <span className={`priority-indicator ${note.priority}`} />}
                    </div>
                  </div>
                ))
              ) : (
                <>
                  {filteredLocalFiles.map(file => (
                    <div key={file.path} className={`note-item ${selectedLocalFile?.path === file.path ? 'active' : ''}`} onClick={() => selectLocalFile(file)}>
                      <div className="note-item-title-row">
                        <div className={`note-item-title ${!file.title ? 'untitled' : ''}`}>
                          {file.dirty ? '• ' : ''}{file.title || '未命名 Markdown'}
                        </div>
                        <div className="local-file-actions">
                          <button className="local-action-btn" title="从列表移除，源文件保留" onClick={(e) => { e.stopPropagation(); removeLocalFileFromList(file.path); }}>移出</button>
                          <button className="local-action-btn danger" title="彻底删除磁盘中的源文件" onClick={(e) => { e.stopPropagation(); deleteLocalFileSource(file.path); }}>删除</button>
                        </div>
                      </div>
                      <div className="note-item-meta local-path">
                        <span className="note-type-badge local">{isMarkdownLocalFile(file) ? 'MD' : file.fileType === 'code' ? 'CODE' : 'TXT'}</span>
                        <span title={file.path}>{file.path}</span>
                      </div>
                    </div>
                  ))}
                  {filteredLocalFiles.length === 0 && (
                    <div className="empty-list-hint">打开本地 Markdown 后会显示在这里。</div>
                  )}
                </>
              )}
            </div>
            <div className="sidebar-footer">
              <button className="sync-settings-btn" onClick={() => setShowSyncSettings(true)}>
                <span className={`sync-dot ${syncStatus}`} />
                {syncModeLabel} | {syncStatus === 'synced' ? '已同步' : syncStatus === 'syncing' ? '同步中' : '错误'}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Main Content */}
      <div className="main-content">
        {currentDocument ? (
          <>
            <div className="editor-toolbar">
              <div className="toolbar-left">
                <button className="toolbar-btn" onClick={() => insertMarkdown('**', true)} title="加粗 (Ctrl+B)"><b>B</b></button>
                <button className="toolbar-btn" onClick={() => insertMarkdown('*', true)} title="斜体 (Ctrl+I)"><i>I</i></button>
                <button className="toolbar-btn" onClick={() => wrapLine('~~', '~~', '删除线')} title="删除线"><s>S</s></button>
                <div className="toolbar-separator" />
                <button className="toolbar-btn" onClick={() => insertAtLineStart('# ')} title="一级标题">H1</button>
                <button className="toolbar-btn" onClick={() => insertAtLineStart('## ')} title="二级标题">H2</button>
                <button className="toolbar-btn" onClick={() => insertAtLineStart('### ')} title="三级标题">H3</button>
                <div className="toolbar-separator" />
                <button className="toolbar-btn" onClick={toggleUnorderedList} title="无序列表（切换）">• 无序</button>
                <button className="toolbar-btn" onClick={toggleOrderedList} title="有序列表（自动编号）">1. 有序</button>
                <button className="toolbar-btn" onClick={insertTaskList} title="任务列表">☑ 任务</button>
                <div className="toolbar-separator" />
                <button className="toolbar-btn" onClick={() => insertMarkdown('`', true)} title="行内代码">&lt;/&gt;</button>
                <button className="toolbar-btn" onClick={insertCodeBlock} title="代码块">代码块</button>
                <button className="toolbar-btn" onClick={() => insertAtLineStart('> ')} title="引用块">引用</button>
                <div className="toolbar-separator" />
                <button className="toolbar-btn" onClick={() => wrapLine('[', '](url)', '链接文字')} title="链接">🔗</button>
                <button className="toolbar-btn" onClick={() => wrapLine('![', '](url)', '图片描述')} title="图片">🖼</button>
                <button className="toolbar-btn" onClick={insertTable} title="表格">表格</button>
                <button className="toolbar-btn" onClick={() => insertBlock('\n---\n')} title="分隔线">水平线</button>
                <div className="toolbar-separator" />
                <button className="toolbar-btn font-size-btn" onClick={() => setEditorFontSize(p => Math.min(32, p + 1))} title="增大字号">A+</button>
                <button className="toolbar-btn font-size-btn" onClick={() => setEditorFontSize(p => Math.max(10, p - 1))} title="减小字号">A-</button>
                <span className="font-size-label">{editorFontSize}px</span>
                <label className="toolbar-select-label" title="代码主题">
                  <span>主题</span>
                  <select className="toolbar-select" value={codeTheme} onChange={e => setCodeTheme(e.target.value as CodeThemeId)}>
                    {Object.entries(CODE_THEMES).map(([id, theme]) => (
                      <option key={id} value={id}>{theme.label} - {theme.description}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="toolbar-right">
                {workspaceMode === 'synced' ? (
                  <div className="sync-status">
                    <span className={`sync-dot ${syncStatus}`} />
                    <span>{syncStatus === 'synced' ? '已同步' : syncStatus === 'syncing' ? '同步中...' : '同步错误'}</span>
                  </div>
                ) : (
                  <div className="sync-status">
                    <span className={`sync-dot ${selectedLocalFile?.dirty ? 'syncing' : 'synced'}`} />
                    <span>{selectedLocalFile?.dirty ? '本地保存中...' : '本地已保存'}</span>
                  </div>
                )}
                {exportMessage && <span className="export-message">{exportMessage}</span>}
                {workspaceMode === 'synced' && (
                  <div className="export-menu-container">
                    <button className="toolbar-btn" onClick={() => setShowExportMenu(!showExportMenu)}>导出</button>
                    {showExportMenu && (
                      <div className="export-menu">
                        <div className="export-menu-section">
                          <div className="export-menu-title">当前笔记</div>
                          {selectedNote && ['markdown', 'html', 'txt', 'json'].map(f => (
                            <button key={f} className="export-menu-item" onClick={() => handleExportNote(f)}>{f === 'markdown' ? 'Markdown' : f.toUpperCase()}</button>
                          ))}
                          {!selectedNote && <div className="export-menu-empty">未选择笔记</div>}
                        </div>
                        <div className="export-menu-divider" />
                        <div className="export-menu-section">
                          <div className="export-menu-title">批量导出 ({filteredNotes.length})</div>
                          {['markdown', 'html', 'txt', 'json'].map(f => (
                            <button key={f} className="export-menu-item" onClick={() => handleExportNotes(f)}>{f === 'markdown' ? 'Markdown' : f.toUpperCase()}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {workspaceMode === 'localFile' && <button className="toolbar-btn" onClick={handleSaveCurrentLocalFile}>保存</button>}
                <button className={`toolbar-btn ${viewMode === 'edit' ? 'active' : ''}`} onClick={() => setViewMode('edit')}>编辑</button>
                <button className={`toolbar-btn ${viewMode === 'split' ? 'active' : ''}`} onClick={() => setViewMode('split')}>分屏</button>
                <button className={`toolbar-btn ${viewMode === 'preview' ? 'active' : ''}`} onClick={() => setViewMode('preview')}>预览</button>
                {workspaceMode === 'synced' && <button className="delete-btn" onClick={() => setShowDeleteDialog(true)}>删除</button>}
              </div>
            </div>

            <div className="metadata-section">
              <div className="metadata-top-row">
                <input type="text" className="title-input" placeholder={workspaceMode === 'localFile' ? '本地 Markdown 标题...' : '输入标题...'} value={currentTitle === '无标题笔记' ? '' : currentTitle} onChange={e => handleTitleChange(e.target.value)} />
                {canEditMetadata ? (
                  <select className="category-select" value={selectedNote?.category || ''} onChange={e => handleCategoryChange(e.target.value)}>
                    <option value="">未分类</option>
                    {flatCategories.map(cat => <option key={cat.id} value={cat.id}>{'　'.repeat(cat.depth - 1)}{cat.icon} {cat.name}</option>)}
                  </select>
                ) : (
                  <div className="local-file-pill" title={selectedLocalFile?.path}>{selectedLocalFile?.path}</div>
                )}
              </div>
              <div className="metadata-row">
                {workspaceMode === 'synced' && selectedNote?.type === 'todo' && (
                  <>
                    <div className="metadata-item">
                      <span className="metadata-label">优先级</span>
                      <select className="metadata-select" value={selectedNote.priority || ''} onChange={e => handlePriorityChange(e.target.value || null)}>
                        <option value="">无</option><option value="high">高</option><option value="medium">中</option><option value="low">低</option>
                      </select>
                    </div>
                    <div className="metadata-item">
                      <span className="metadata-label">到期日期</span>
                      <input type="date" className="metadata-input" value={selectedNote.due_date || ''} onChange={e => handleDueDateChange(e.target.value || null)} />
                    </div>
                    <div className="metadata-item">
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <input type="checkbox" className="todo-checkbox" checked={selectedNote.completed} onChange={handleCompletedChange} />
                        <span>已完成</span>
                      </label>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="editor-container" style={{ '--editor-font-size': editorFontSize + 'px' } as React.CSSProperties}>
              {(viewMode === 'edit' || viewMode === 'split') && (
                <div className="editor-wrapper">
                  <CodeMirror
                    value={currentContent}
                    height="100%"
                    theme={selectedCodeTheme.editor}
                    extensions={editorExtensions}
                    onChange={(value) => handleContentChange(value)}
                    onCreateEditor={(view) => {
                      cmRef.current.view = view;
                      editorWheelCleanupRef.current?.();
                      // Alt+滚轮缩放 - 监听CodeMirror内部滚动容器
                      const scroller = view.scrollDOM;
                      const handleWheel = (e: WheelEvent) => {
                        if (e.altKey) {
                          e.preventDefault();
                          setEditorFontSize(prev => Math.min(32, Math.max(10, prev + (e.deltaY < 0 ? 1 : -1))));
                        }
                      };
                      scroller.addEventListener('wheel', handleWheel, { passive: false });
                      editorWheelCleanupRef.current = () => scroller.removeEventListener('wheel', handleWheel);
                    }}
                    className="editor-codemirror"
                  />
                </div>
              )}
              {(viewMode === 'preview' || viewMode === 'split') && (
                <div
                  className="preview"
                  ref={previewRef}
                  onMouseUp={syncPreviewSelectionToEditor}
                  onKeyUp={syncPreviewSelectionToEditor}
                >
                  {previewHighlightRects.map((rect, index) => (
                    <span
                      key={`${index}-${rect.top}-${rect.left}`}
                      className="preview-selection-overlay"
                      style={{
                        top: rect.top,
                        left: rect.left,
                        width: rect.width,
                        height: rect.height
                      }}
                    />
                  ))}
                  {workspaceMode === 'synced' && selectedNote?.type === 'todo' && (
                    <div className="todo-item">
                      <input type="checkbox" className="todo-checkbox" checked={selectedNote.completed} onChange={handleCompletedChange} />
                      <div className="todo-content">
                        <div className={`todo-title ${selectedNote.completed ? 'completed' : ''}`}>{selectedNote.title || '无标题待办'}</div>
                        {selectedNote.due_date && <div className={`todo-due ${formatDueDate(selectedNote.due_date).overdue ? 'overdue' : ''}`}>📅 {formatDueDate(selectedNote.due_date).text}</div>}
                      </div>
                    </div>
                  )}
                  {workspaceMode === 'localFile' && isHtmlLocalFile(selectedLocalFile) ? (
                    <div className="html-preview-shell">
                      <div className="code-preview-lang">HTML Preview</div>
                      <iframe
                        className="html-preview-frame"
                        sandbox=""
                        srcDoc={currentContent || ''}
                        title="HTML Preview"
                      />
                    </div>
                  ) : workspaceMode === 'localFile' && !isMarkdownLocalFile(selectedLocalFile) ? (
                    <div className="code-preview-block">
                      <div className="code-preview-lang">{selectedLocalFile?.language || getLocalFileLanguage(selectedLocalFile?.path)}</div>
                      <SyntaxHighlighter style={selectedCodeTheme.syntax} language={selectedLocalFile?.language || getLocalFileLanguage(selectedLocalFile?.path)} PreTag="div" customStyle={{ margin: 0, borderRadius: '6px', fontSize: '13px', lineHeight: '1.65' } as Record<string, unknown>}>
                        {currentContent || ''}
                      </SyntaxHighlighter>
                    </div>
                  ) : (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        code({ className, children, ...props }) {
                          const match = /language-(\w+)/.exec(className || '');
                          const codeString = String(children).replace(/\n$/, '');
                          const isInline = !match && !codeString.includes('\n');
                          if (isInline) return <code className="inline-code" {...props}>{children}</code>;
                          return (
                            <div className="code-block-wrapper">
                              {match && <div className="code-block-lang">{match[1]}</div>}
                              <SyntaxHighlighter style={selectedCodeTheme.syntax} language={match ? match[1] : 'text'} PreTag="div" customStyle={{ margin: 0, borderRadius: '6px', fontSize: '13px', lineHeight: '1.6' } as Record<string, unknown>}>
                                {codeString}
                              </SyntaxHighlighter>
                              <button className="code-copy-btn" onClick={() => navigator.clipboard.writeText(codeString)} title="复制代码">复制</button>
                            </div>
                          );
                        },
                        p({ children }) { return <p className="md-p">{children}</p>; },
                        h1({ children }) { return <h1 className="md-h1">{children}</h1>; },
                        h2({ children }) { return <h2 className="md-h2">{children}</h2>; },
                        h3({ children }) { return <h3 className="md-h3">{children}</h3>; },
                        h4({ children }) { return <h4 className="md-h4">{children}</h4>; },
                        h5({ children }) { return <h5 className="md-h5">{children}</h5>; },
                        h6({ children }) { return <h6 className="md-h6">{children}</h6>; },
                        blockquote({ children }) { return <blockquote className="md-blockquote">{children}</blockquote>; },
                        a({ href, children }) { return <a className="md-link" href={href} target="_blank" rel="noopener noreferrer">{children}</a>; },
                        table({ children }) { return <div className="md-table-wrapper"><table className="md-table">{children}</table></div>; },
                        thead({ children }) { return <thead className="md-thead">{children}</thead>; },
                        tbody({ children }) { return <tbody className="md-tbody">{children}</tbody>; },
                        th({ children }) { return <th className="md-th">{children}</th>; },
                        td({ children }) { return <td className="md-td">{children}</td>; },
                        ul({ children }) { return <ul className="md-list">{children}</ul>; },
                        ol({ children }) { return <ol className="md-list md-list-ordered">{children}</ol>; },
                        li({ children, ...props }) {
                          const isChecked = (props as Record<string, unknown>).checked;
                          if (isChecked !== undefined && isChecked !== null) return <li className="md-task-item"><input type="checkbox" className="md-task-checkbox" checked={isChecked as boolean} readOnly /><span className="md-task-text">{children}</span></li>;
                          return <li className="md-list-item">{children}</li>;
                        },
                        hr() { return <hr className="md-hr" />; },
                        img({ src, alt }) { return <img className="md-img" src={src} alt={alt} loading="lazy" />; },
                        strong({ children }) { return <strong className="md-strong">{children}</strong>; },
                        em({ children }) { return <em className="md-em">{children}</em>; },
                        del({ children }) { return <del className="md-del">{children}</del>; },
                        pre({ children }) { return <div className="md-pre-wrapper">{children}</div>; },
                        br() { return <br className="md-br" />; },
                      }}
                    >
                      {normalizeMarkdownForRender(currentContent || '*空内容，点击编辑开始写作*')}
                    </ReactMarkdown>
                  )}
                </div>
              )}
            </div>
            <div className="status-bar">
              <span>{workspaceMode === 'localFile' ? `本地文件: ${selectedLocalFile?.path || ''}` : `数据目录: ${dataDir}`}</span>
              <span>{workspaceMode === 'localFile' ? (selectedLocalFile?.dirty ? '保存中' : '已保存') : `最后同步: ${lastSyncTime}`}</span>
            </div>
          </>
        ) : (
          <div className="empty-state">
            <div className="empty-state-icon">📝</div>
            <div className="empty-state-text">{workspaceMode === 'localFile' ? '打开一个本地 Markdown 文件' : '选择一个笔记或创建新的'}</div>
            <div className="empty-state-hint">{workspaceMode === 'localFile' ? '本地文件不会并入同步文档，保存时直接写回原文件。' : '点击上方按钮创建记事、备忘或待办'}</div>
          </div>
        )}
      </div>

      {/* Delete Dialog */}
      {showDeleteDialog && (
        <div className="dialog-overlay" onClick={() => setShowDeleteDialog(false)}>
          <div className="dialog" onClick={e => e.stopPropagation()}>
            <div className="dialog-title">确认删除</div>
            <div className="dialog-message">确定要删除这个笔记吗？此操作无法撤销。</div>
            <div className="dialog-buttons">
              <button className="dialog-btn cancel" onClick={() => setShowDeleteDialog(false)}>取消</button>
              <button className="dialog-btn confirm" onClick={deleteNote}>删除</button>
            </div>
          </div>
        </div>
      )}

      <button className={`agent-float-btn ${showAgentPanel ? 'active' : ''}`} onClick={() => setShowAgentPanel(p => !p)} title="智能体">
        AI
      </button>

      {showAgentPanel && (
        <div className="agent-float-panel">
          <div className="agent-header">
            <div>
              <div className="agent-title">文档智能体</div>
              <div className="agent-subtitle">{currentDocument ? currentTitle || '当前文档' : '未选择文档'} · {agentConfig.model || '未配置模型'}</div>
            </div>
            <div className="agent-header-actions">
              <button className="toolbar-btn" onClick={() => setShowAgentSettings(true)}>模型配置</button>
              <button className="toolbar-btn" onClick={() => setShowAgentPanel(false)}>关闭</button>
            </div>
          </div>
          <div className="agent-context-card">
            <div className="agent-context-main">
              <span className="agent-context-label">{workspaceMode === 'localFile' ? '本地文件' : '同步文档'}</span>
              <span className="agent-context-title">{currentDocument ? currentTitle || '未命名文档' : '未选择文档'}</span>
            </div>
            <div className="agent-context-meta">{currentDocument ? `${currentContent.length} 字符` : '先在左侧选择或打开 Markdown 文档'}</div>
          </div>
          <div className="agent-mode-tabs">
            <button className={`agent-mode-tab ${agentOutputMode === 'chat' ? 'active' : ''}`} onClick={() => setAgentOutputMode('chat')}>只回复</button>
            <button className={`agent-mode-tab ${agentOutputMode === 'append' ? 'active' : ''}`} onClick={() => setAgentOutputMode('append')}>直接追加</button>
            <button className={`agent-mode-tab ${agentOutputMode === 'replace' ? 'active' : ''}`} onClick={() => setAgentOutputMode('replace')}>直接替换</button>
          </div>
          <div className="agent-quick-row">
            <button className="agent-chip" disabled={agentRunning} onClick={() => sendAgentMessage('总结当前文档，列出重点和待办', 'chat')}>总结</button>
            <button className="agent-chip" disabled={agentRunning} onClick={() => sendAgentMessage('帮我润色当前文档，保持 Markdown 结构', agentOutputMode)}>润色</button>
            <button className="agent-chip" disabled={agentRunning} onClick={() => sendAgentMessage('根据当前内容继续写一段', agentOutputMode === 'replace' ? 'append' : agentOutputMode)}>续写</button>
          </div>
          <div className="agent-view-tabs">
            <button className={`agent-view-tab ${agentRenderMode === 'markdown' ? 'active' : ''}`} onClick={() => setAgentRenderMode('markdown')}>Markdown 渲染</button>
            <button className={`agent-view-tab ${agentRenderMode === 'source' ? 'active' : ''}`} onClick={() => setAgentRenderMode('source')}>源文</button>
          </div>
          <div className="agent-chat-list">
            {agentMessages.length === 0 ? (
              <div className="agent-empty">
                <div className="agent-empty-title">可以直接和当前文档对话</div>
                <div>例如：“这篇笔记讲了什么？”、“整理成会议纪要”、“把选中文档改成更清晰的结构”。</div>
              </div>
            ) : (
              agentMessages.map(message => (
                <div key={message.id} className={`agent-chat-message ${message.role}`}>
                  <div className="agent-chat-role">{message.role === 'user' ? '我' : '智能体'}</div>
                  <div className="agent-chat-content">
                    {message.role === 'assistant'
                      ? agentRenderMode === 'markdown'
                        ? <div className="agent-markdown-body">{renderAgentMarkdown(message.content)}</div>
                        : <pre className="agent-source-body">{message.content}</pre>
                      : message.content}
                  </div>
                  {message.role === 'assistant' && (
                    <div className="agent-message-actions">
                      <button className="agent-mini-btn" onClick={() => navigator.clipboard.writeText(message.content)}>复制</button>
                      <button className="agent-mini-btn" onClick={() => applyAgentResult('append', message.content)}>追加到文档</button>
                      <button className="agent-mini-btn danger" onClick={() => applyAgentResult('replace', message.content)}>替换文档</button>
                    </div>
                  )}
                </div>
              ))
            )}
            {agentRunning && <div className="agent-empty">智能体正在思考...</div>}
          </div>
          {agentMessage && <div className="agent-message">{agentMessage}</div>}
          <div className="agent-input-area">
            <textarea
              className="agent-chat-input"
              value={agentInput}
              onChange={e => setAgentInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  sendAgentMessage();
                }
              }}
              placeholder={agentOutputMode === 'chat' ? '用自然语言和当前文档对话，Ctrl+Enter 发送...' : agentOutputMode === 'append' ? '描述要生成并追加到文档的内容...' : '描述要如何修改并替换当前文档...'}
            />
          </div>
          <div className="agent-apply-row">
            <button className="dialog-btn cancel" disabled={!agentDraft.trim()} onClick={() => applyAgentResult('append')}>追加上一条回复</button>
            <button className="dialog-btn cancel" disabled={!agentDraft.trim()} onClick={() => applyAgentResult('replace')}>替换为上一条回复</button>
            <button className="dialog-btn confirm save-btn" disabled={agentRunning || !agentInput.trim()} onClick={() => sendAgentMessage()}>{agentRunning ? '发送中...' : agentOutputMode === 'chat' ? '发送' : '发送并写入'}</button>
          </div>
        </div>
      )}

      {/* Sync Settings Dialog */}
      {showSyncSettings && (
        <div className="dialog-overlay" onClick={() => setShowSyncSettings(false)}>
          <div className="sync-dialog" onClick={e => e.stopPropagation()}>
            <div className="dialog-title">同步设置</div>
            <div className="sync-mode-tabs">
              <button className={`sync-mode-tab ${syncConfig.mode === 'local' ? 'active' : ''}`} onClick={() => setSyncConfig(p => ({ ...p, mode: 'local' }))}>本地存储</button>
              <button className={`sync-mode-tab ${syncConfig.mode === 'folder' ? 'active' : ''}`} onClick={() => setSyncConfig(p => ({ ...p, mode: 'folder' }))}>文件夹同步</button>
              <button className={`sync-mode-tab ${syncConfig.mode === 'webdav' ? 'active' : ''}`} onClick={() => setSyncConfig(p => ({ ...p, mode: 'webdav' }))}>WebDAV</button>
            </div>
            {syncConfig.mode === 'local' && (
              <div className="sync-section">
                <p className="sync-description">数据保存在本地目录，不进行云同步。</p>
                <p className="sync-description">当前数据目录：<code>{dataDir}</code></p>
              </div>
            )}
            {syncConfig.mode === 'folder' && (
              <div className="sync-section">
                <p className="sync-description">选择云盘的本地同步文件夹，数据将自动同步到云端。</p>
                <div className="sync-field"><label>同步目录</label>
                  <div className="folder-path-row">
                    <input type="text" className="sync-input" value={syncConfig.folderSyncPath || ''} readOnly placeholder="点击浏览选择云盘目录..." />
                    <button className="sync-browse-btn" onClick={handleSelectFolder}>浏览</button>
                  </div>
                </div>
                <div className="sync-hint"><p>常用云盘目录：</p><ul><li>OneDrive: C:\Users\用户名\OneDrive\NoteMark</li><li>百度网盘: D:\BaiduNetdisk\NoteMark</li><li>坚果云: C:\Users\用户名\Nutstore\NoteMark</li></ul></div>
              </div>
            )}
            {syncConfig.mode === 'webdav' && (
              <div className="sync-section">
                <p className="sync-description">通过 WebDAV 协议同步到坚果云、NextCloud 等服务。</p>
                <div className="sync-field"><label>服务器地址</label><input type="text" className="sync-input" placeholder="https://dav.jianguoyun.com/dav/" value={syncConfig.webdav?.url || ''} onChange={e => setSyncConfig(p => ({ ...p, webdav: { ...p.webdav!, url: e.target.value, username: p.webdav?.username || '', password: p.webdav?.password || '', remotePath: p.webdav?.remotePath || '/NoteMark/' } }))} /></div>
                <div className="sync-field"><label>用户名</label><input type="text" className="sync-input" placeholder="your@email.com" value={syncConfig.webdav?.username || ''} onChange={e => setSyncConfig(p => ({ ...p, webdav: { ...p.webdav!, username: e.target.value, url: p.webdav?.url || '', password: p.webdav?.password || '', remotePath: p.webdav?.remotePath || '/NoteMark/' } }))} /></div>
                <div className="sync-field"><label>密码</label><input type="password" className="sync-input" placeholder="应用专用密码" value={syncConfig.webdav?.password || ''} onChange={e => setSyncConfig(p => ({ ...p, webdav: { ...p.webdav!, password: e.target.value, url: p.webdav?.url || '', username: p.webdav?.username || '', remotePath: p.webdav?.remotePath || '/NoteMark/' } }))} /></div>
                <div className="sync-field"><label>远程路径</label><input type="text" className="sync-input" placeholder="/NoteMark/" value={syncConfig.webdav?.remotePath || '/NoteMark/'} onChange={e => setSyncConfig(p => ({ ...p, webdav: { ...p.webdav!, remotePath: e.target.value, url: p.webdav?.url || '', username: p.webdav?.username || '', password: p.webdav?.password || '' } }))} /></div>
                <div className="sync-field-row">
                  <label className="sync-checkbox-label"><input type="checkbox" checked={syncConfig.autoSync || false} onChange={e => setSyncConfig(p => ({ ...p, autoSync: e.target.checked }))} />自动同步</label>
                  {syncConfig.autoSync && (
                    <div className="sync-field-inline"><span>间隔</span>
                      <select value={syncConfig.syncInterval || 300} onChange={e => setSyncConfig(p => ({ ...p, syncInterval: parseInt(e.target.value) }))}>
                        <option value={60}>1 分钟</option><option value={300}>5 分钟</option><option value={600}>10 分钟</option><option value={1800}>30 分钟</option>
                      </select>
                    </div>
                  )}
                </div>
                <div className="sync-actions">
                  <button className="sync-test-btn" onClick={handleTestWebDAV} disabled={webdavTesting}>{webdavTesting ? '测试中...' : '测试连接'}</button>
                  <button className="sync-now-btn" onClick={handleSyncNow} disabled={syncing || !syncConfig.webdav?.url}>{syncing ? '同步中...' : '立即同步'}</button>
                </div>
                <div className="sync-hint"><p>常见 WebDAV 服务：</p><ul><li>坚果云: https://dav.jianguoyun.com/dav/</li><li>NextCloud: https://your-server/remote.php/dav/files/username/</li></ul></div>
              </div>
            )}
            {syncMessage && <div className={`sync-message ${syncMessage.includes('失败') || syncMessage.includes('错误') ? 'error' : 'success'}`}>{syncMessage}</div>}
            <div className="dialog-buttons">
              <button className="dialog-btn cancel" onClick={() => setShowSyncSettings(false)}>关闭</button>
              <button className="dialog-btn confirm save-btn" onClick={handleSaveSyncConfig}>保存设置</button>
            </div>
          </div>
        </div>
      )}

      {/* Agent Settings Dialog */}
      {showAgentSettings && (
        <div className="dialog-overlay" onClick={() => setShowAgentSettings(false)}>
          <div className="sync-dialog" onClick={e => e.stopPropagation()}>
            <div className="dialog-title">模型配置</div>
            <div className="sync-section">
              <div className="sync-field">
                <label>接口地址</label>
                <input className="sync-input" value={agentConfig.baseUrl} onChange={e => setAgentConfig(p => ({ ...p, baseUrl: e.target.value }))} placeholder="https://api.openai.com/v1" />
              </div>
              <div className="sync-field">
                <label>API Key</label>
                <input className="sync-input" type="password" value={agentConfig.apiKey} onChange={e => setAgentConfig(p => ({ ...p, apiKey: e.target.value }))} placeholder="sk-..." />
              </div>
              <div className="sync-field">
                <label>模型名称</label>
                <input className="sync-input" value={agentConfig.model} onChange={e => setAgentConfig(p => ({ ...p, model: e.target.value }))} placeholder="gpt-4o-mini" />
              </div>
              <div className="sync-field">
                <label>温度 {agentConfig.temperature.toFixed(1)}</label>
                <input className="agent-range" type="range" min="0" max="1" step="0.1" value={agentConfig.temperature} onChange={e => setAgentConfig(p => ({ ...p, temperature: Number(e.target.value) }))} />
              </div>
              <p className="sync-description">支持 OpenAI 兼容的 Chat Completions 接口。配置只保存在当前电脑，换电脑后需要重新填写；接口地址可填 https://api.openai.com/v1 或完整的 /v1/chat/completions。</p>
              {agentTestMessage && <p className="sync-description">{agentTestMessage}</p>}
            </div>
            <div className="dialog-buttons">
              <button className="dialog-btn cancel" onClick={() => setAgentConfig(DEFAULT_AGENT_CONFIG)}>重置</button>
              <button className="dialog-btn cancel" disabled={agentTesting} onClick={handleTestAgentConfig}>{agentTesting ? '测试中...' : '测试连接'}</button>
              <button className="dialog-btn confirm save-btn" onClick={() => setShowAgentSettings(false)}>完成</button>
            </div>
          </div>
        </div>
      )}

      {/* Category Manager Dialog */}
      {showCategoryManager && (
        <div className="dialog-overlay" onClick={() => { setShowCategoryManager(false); resetCategoryForm(); }}>
          <div className="sync-dialog" onClick={e => e.stopPropagation()}>
            <div className="dialog-title">管理分类</div>

            <div className="cat-form">
              <div className="cat-form-row">
                <input type="text" className="sync-input cat-name-input" placeholder="分类名称" value={newCatName} onChange={e => setNewCatName(e.target.value)} />
                <select className="sync-input cat-parent-select" value={newCatParentId} onChange={e => setNewCatParentId(e.target.value)}>
                  <option value="">顶级项目 / 分类</option>
                  {availableParentCategories.map(cat => (
                    <option key={cat.id} value={cat.id}>{'　'.repeat(cat.depth - 1)}{cat.icon} {cat.name}</option>
                  ))}
                </select>
                <div className="cat-icon-picker">
                  {CATEGORY_ICONS.map(icon => (
                    <button key={icon} className={`cat-icon-btn ${newCatIcon === icon ? 'active' : ''}`} onClick={() => setNewCatIcon(icon)}>{icon}</button>
                  ))}
                </div>
                <div className="cat-color-picker">
                  {CATEGORY_COLORS.map(color => (
                    <button key={color} className={`cat-color-btn ${newCatColor === color ? 'active' : ''}`} style={{ background: color }} onClick={() => setNewCatColor(color)} />
                  ))}
                </div>
              </div>
              <button className="dialog-btn confirm save-btn cat-save-btn" onClick={handleSaveCategory} disabled={!newCatName.trim()}>
                {editingCategory ? '更新分类' : '添加分类'}
              </button>
              {editingCategory && <button className="dialog-btn cancel cat-cancel-btn" onClick={resetCategoryForm}>取消编辑</button>}
            </div>

            <div className="cat-list">
              {flatCategories.map(cat => (
                <div key={cat.id} className={`cat-list-item depth-${cat.depth}`}>
                  <span className="cat-list-icon">{cat.icon}</span>
                  <span className="cat-list-dot" style={{ background: cat.color }} />
                  <span className="cat-list-name">{cat.name}</span>
                  <span className="cat-list-count">{getCategoryNoteCount(cat.id)} 条笔记</span>
                  <button className="cat-list-edit" onClick={() => startEditCategory(cat)}>编辑</button>
                  <button className="cat-list-delete" onClick={() => handleDeleteCategory(cat.id)}>删除</button>
                </div>
              ))}
            </div>

            <div className="dialog-buttons">
              <button className="dialog-btn cancel" onClick={() => { setShowCategoryManager(false); resetCategoryForm(); }}>关闭</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
