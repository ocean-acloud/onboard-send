const DB_NAME = 'onboard_send_fs_v1';
const STORE_NAME = 'handles';
const DESKTOP_KEY = 'desktop_dir_handle';

interface DirectoryHandleWithPermissions extends FileSystemDirectoryHandle {
  queryPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'downloads' | 'documents';
  }) => Promise<DirectoryHandleWithPermissions>;
}

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getStoredDesktopHandle(): Promise<DirectoryHandleWithPermissions | null> {
  try {
    const db = await openHandleDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DESKTOP_KEY);
      req.onsuccess = () => resolve((req.result as DirectoryHandleWithPermissions) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveDesktopHandle(handle: DirectoryHandleWithPermissions): Promise<void> {
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(handle, DESKTOP_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function clearDesktopHandle(): Promise<void> {
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(DESKTOP_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function checkDesktopPermission(
  handle: DirectoryHandleWithPermissions | null
): Promise<'granted' | 'prompt' | 'denied' | 'unset'> {
  if (!handle) return 'unset';
  try {
    return await handle.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

export async function pickDesktopDirectory(): Promise<DirectoryHandleWithPermissions> {
  const win = window as WindowWithDirectoryPicker;
  if (!win.showDirectoryPicker) {
    throw new Error('File System Access API is not supported in this browser view.');
  }
  const handle = await win.showDirectoryPicker({
    id: 'onboard-desktop',
    mode: 'readwrite',
    startIn: 'desktop',
  });
  await saveDesktopHandle(handle);
  return handle;
}

export async function ensureDesktopReadWrite(
  existing?: DirectoryHandleWithPermissions | null
): Promise<DirectoryHandleWithPermissions> {
  let handle = existing ?? (await getStoredDesktopHandle());
  if (!handle) {
    handle = await pickDesktopDirectory();
  }
  const perm = await handle.queryPermission({ mode: 'readwrite' });
  if (perm === 'granted') return handle;

  const requested = await handle.requestPermission({ mode: 'readwrite' });
  if (requested !== 'granted') {
    throw new Error('Write permission to selected ZIP location was not granted.');
  }
  return handle;
}

export async function writeAndReplaceDesktopZip(params: {
  handle: DirectoryHandleWithPermissions;
  fileName: string;
  bytes: Uint8Array;
  previousFileName?: string | null;
}): Promise<{ pathLabel: string; replacedOldFile: boolean }> {
  const { handle, fileName, bytes, previousFileName } = params;

  let replacedOldFile = false;

  // If ticket number changed since previous build, delete the old ZIP so no stale ZIP remains
  if (previousFileName && previousFileName !== fileName) {
    try {
      await handle.removeEntry(previousFileName);
      replacedOldFile = true;
    } catch {
      // Old file did not exist; safe to continue
    }
  } else {
    // Check if same-named ZIP already exists so we can report accurate replacement status
    try {
      await handle.getFileHandle(fileName, { create: false });
      replacedOldFile = true;
    } catch {
      replacedOldFile = false;
    }
  }

  // Overwrite in place
  const fileHandle = await handle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  await writable.write(copy.buffer);
  await writable.close();

  return {
    pathLabel: `${handle.name}\\${fileName}`,
    replacedOldFile,
  };
}

export function triggerBrowserDownloadFallback(fileName: string, bytes: Uint8Array): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
