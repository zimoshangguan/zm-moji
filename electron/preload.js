const { contextBridge, ipcRenderer } = require('electron');

console.log('Preload script loaded, exposing electronAPI...');

const pendingOpenFiles = [];
const openFileListeners = [];

ipcRenderer.on('open_local_markdown_file', (event, filePath) => {
  if (openFileListeners.length === 0) {
    pendingOpenFiles.push(filePath);
    return;
  }
  openFileListeners.forEach(callback => callback(filePath));
});

contextBridge.exposeInMainWorld('electronAPI', {
  // Note operations
  getNotes: () => ipcRenderer.invoke('get_notes'),
  saveNote: (note) => ipcRenderer.invoke('save_note', note),
  deleteNote: (id) => ipcRenderer.invoke('delete_note', id),
  createNote: (type) => ipcRenderer.invoke('create_note', type),
  getDataDir: () => ipcRenderer.invoke('get_data_dir'),

  // Sync operations
  getSyncConfig: () => ipcRenderer.invoke('get_sync_config'),
  setSyncConfig: (config) => ipcRenderer.invoke('set_sync_config', config),
  selectDirectory: () => ipcRenderer.invoke('select_directory'),
  checkWebDAVConnection: (config) => ipcRenderer.invoke('check_webdav_connection', config),
  syncToWebDAV: (config) => ipcRenderer.invoke('sync_to_webdav', config),

  // Category operations
  getCategories: () => ipcRenderer.invoke('get_categories'),
  saveCategory: (category) => ipcRenderer.invoke('save_category', category),
  deleteCategory: (categoryId) => ipcRenderer.invoke('delete_category', categoryId),
  reorderCategories: (categoryIds) => ipcRenderer.invoke('reorder_categories', categoryIds),

  // Listen for sync events
  onSyncResult: (callback) => ipcRenderer.on('sync_result', (event, result) => callback(result)),

  // Export operations
  exportNote: (note, format) => ipcRenderer.invoke('export_note', note, format),
  exportNotes: (notes, format) => ipcRenderer.invoke('export_notes', notes, format),

  // Import operations
  importFiles: () => ipcRenderer.invoke('import_files'),

  // Local Markdown files
  openLocalMarkdown: () => ipcRenderer.invoke('open_local_markdown'),
  openLocalMarkdownPath: (filePath) => ipcRenderer.invoke('open_local_markdown_path', filePath),
  saveLocalMarkdown: (filePath, content) => ipcRenderer.invoke('save_local_markdown', filePath, content),
  deleteLocalMarkdown: (filePath) => ipcRenderer.invoke('delete_local_markdown', filePath),
  onOpenLocalMarkdownFile: (callback) => {
    openFileListeners.push(callback);
    while (pendingOpenFiles.length > 0) callback(pendingOpenFiles.shift());
    return () => {
      const index = openFileListeners.indexOf(callback);
      if (index >= 0) openFileListeners.splice(index, 1);
    };
  },

  // Agent operations
  testAgentConfig: (config) => ipcRenderer.invoke('test_agent_config', config),
  runAgentAction: (payload) => ipcRenderer.invoke('run_agent_action', payload)
});

console.log('electronAPI exposed to window');
