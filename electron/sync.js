const fs = require('fs');
const path = require('path');

let _createClient = null;

async function getCreateClient() {
  if (!_createClient) {
    const webdav = await import('webdav');
    _createClient = webdav.createClient;
  }
  return _createClient;
}

async function testConnection(config) {
  try {
    const createClient = await getCreateClient();
    const c = createClient(config.url, {
      username: config.username,
      password: config.password
    });
    await c.getDirectoryContents('/');
    return { success: true, message: '连接成功' };
  } catch (e) {
    return { success: false, message: e.message || '连接失败' };
  }
}

async function ensureRemoteDir(client, remotePath) {
  try {
    await client.createDirectory(remotePath, { recursive: true });
  } catch (e) {
    if (!e.message?.includes('405') && !e.message?.includes('exists')) {
      throw e;
    }
  }
}

async function getRemoteFiles(client, remotePath) {
  try {
    const files = await client.getDirectoryContents(remotePath);
    const jsonFiles = files.filter(f => f.type === 'file' && f.basename.endsWith('.json'));
    const result = {};
    for (const f of jsonFiles) {
      try {
        const content = await client.getFileContents(path.posix.join(remotePath, f.basename), { format: 'text' });
        const note = JSON.parse(content);
        result[f.basename] = note;
      } catch (e) {
        console.error(`Failed to read remote file ${f.basename}:`, e);
      }
    }
    return result;
  } catch (e) {
    if (e.message?.includes('404')) {
      return {};
    }
    throw e;
  }
}

function isExternalTextFile(filePath) {
  return /\.(md|markdown|mdown|mkd|txt|html|htm|json)$/i.test(filePath || '');
}

function isInternalDataFile(filePath) {
  return ['sync-config.json', 'categories.json'].includes(path.posix.basename(filePath || '').toLowerCase());
}

async function getRemoteExternalFiles(config) {
  const createClient = await getCreateClient();
  const client = createClient(config.url, {
    username: config.username,
    password: config.password
  });
  const remotePath = config.remotePath || '/NoteMark/';
  const result = [];

  const walk = async (dir) => {
    let entries = [];
    try {
      entries = await client.getDirectoryContents(dir);
    } catch (e) {
      if (e.message?.includes('404')) return;
      throw e;
    }

    for (const entry of entries) {
      const entryPath = entry.filename || path.posix.join(dir, entry.basename);
      if (entry.type === 'directory') {
        await walk(entryPath);
        continue;
      }
      if (entry.type !== 'file' || !isExternalTextFile(entry.basename) || isInternalDataFile(entry.basename)) continue;
      if (/\.json$/i.test(entry.basename)) {
        try {
          const jsonText = await client.getFileContents(entryPath, { format: 'text' });
          const parsed = JSON.parse(jsonText);
          if (parsed.id && parsed.content !== undefined) continue;
          result.push({
            path: entryPath,
            sourcePath: path.posix.relative(remotePath, entryPath),
            sourceType: 'webdav',
            mtime: entry.lastmod ? new Date(entry.lastmod).toISOString() : new Date().toISOString(),
            content: jsonText
          });
        } catch (e) {
          const content = await client.getFileContents(entryPath, { format: 'text' });
          result.push({
            path: entryPath,
            sourcePath: path.posix.relative(remotePath, entryPath),
            sourceType: 'webdav',
            mtime: entry.lastmod ? new Date(entry.lastmod).toISOString() : new Date().toISOString(),
            content
          });
        }
        continue;
      }
      const content = await client.getFileContents(entryPath, { format: 'text' });
      result.push({
        path: entryPath,
        sourcePath: path.posix.relative(remotePath, entryPath),
        sourceType: 'webdav',
        mtime: entry.lastmod ? new Date(entry.lastmod).toISOString() : new Date().toISOString(),
        content
      });
    }
  };

  await walk(remotePath);
  return result;
}

function getLocalFiles(notesDir) {
  const result = {};
  if (!fs.existsSync(notesDir)) {
    return result;
  }
  const files = fs.readdirSync(notesDir).filter(f => f.endsWith('.json'));
  for (const f of files) {
    try {
      const content = fs.readFileSync(path.join(notesDir, f), 'utf-8');
      const note = JSON.parse(content);
      result[f] = note;
    } catch (e) {
      console.error(`Failed to read local file ${f}:`, e);
    }
  }
  return result;
}

async function fullSync(config, notesDir) {
  const createClient = await getCreateClient();
  const client = createClient(config.url, {
    username: config.username,
    password: config.password
  });

  const remotePath = config.remotePath || '/NoteMark/';

  await ensureRemoteDir(client, remotePath);

  const localFiles = getLocalFiles(notesDir);
  const remoteFiles = await getRemoteFiles(client, remotePath);

  const stats = {
    uploaded: 0,
    downloaded: 0,
    conflicts: 0
  };

  const allFileNames = new Set([...Object.keys(localFiles), ...Object.keys(remoteFiles)]);

  for (const fileName of allFileNames) {
    const localNote = localFiles[fileName];
    const remoteNote = remoteFiles[fileName];

    if (localNote && !remoteNote) {
      const filePath = path.posix.join(remotePath, fileName);
      await client.putFileContents(filePath, JSON.stringify(localNote, null, 2));
      stats.uploaded++;
    } else if (!localNote && remoteNote) {
      fs.writeFileSync(path.join(notesDir, fileName), JSON.stringify(remoteNote, null, 2), 'utf8');
      stats.downloaded++;
    } else if (localNote && remoteNote) {
      const localTime = new Date(localNote.updatedAt).getTime();
      const remoteTime = new Date(remoteNote.updatedAt).getTime();

      if (localTime > remoteTime) {
        const filePath = path.posix.join(remotePath, fileName);
        await client.putFileContents(filePath, JSON.stringify(localNote, null, 2));
        stats.uploaded++;
      } else if (remoteTime > localTime) {
        fs.writeFileSync(path.join(notesDir, fileName), JSON.stringify(remoteNote, null, 2), 'utf8');
        stats.downloaded++;
      }
    }
  }

  return { success: true, stats, message: `同步完成：上传 ${stats.uploaded}，下载 ${stats.downloaded}` };
}

module.exports = {
  testConnection,
  fullSync,
  getRemoteExternalFiles
};
