import { getBaseUrl, getToken } from './api';
import { getDeviceSessionHeaders } from './deviceInfo';
import { getData, saveData, getAllData, deleteData, clearStore, STORES } from './db';

export enum FilePriority {
  LOW = 10,
  NORMAL = 30,
  CHAT_FILE = 50,
  CHAT_IMAGE = 80,
  CHAT_AUDIO_VIDEO = 85,
  CRITICAL = 100,
}

export interface LoadedFileResult {
  url: string;
  contentType: string;
  size: number;
  isDirect?: boolean;
}

export interface FetchFileOptions {
  priority?: number;
  scope?: string;
  fileName?: string;
  contentType?: string;
  signal?: AbortSignal;
  onProgress?: (percent: number, loaded: number, total?: number) => void;
}

interface CachedBlobEntry {
  blobUrl: string;
  contentType: string;
  size: number;
  lastAccessed: number;
  scope?: string;
}

interface QueueTask {
  key: string;
  endpointUrl: string;
  priority: number;
  scope?: string;
  fileName?: string;
  contentType?: string;
  seq: number;
  started: boolean;
  abortController: AbortController;
  subscribers: Set<{
    resolve: (res: LoadedFileResult) => void;
    reject: (err: any) => void;
    onProgress?: (percent: number, loaded: number, total?: number) => void;
    signal?: AbortSignal;
  }>;
  promise: Promise<LoadedFileResult>;
}

const MAX_CONCURRENT_NORMAL = 4;
const MAX_CONCURRENT_TOTAL = 6;
const MAX_CACHE_ITEMS = 160;
const MAX_PERSISTED_ITEMS = 220;
const MAX_PERSISTED_BYTES = 180 * 1024 * 1024; // 180 MB soft cap in IndexedDB
const MAX_SINGLE_PERSIST_BYTES = 45 * 1024 * 1024; // Skip caching huge >45MB blobs

interface PersistedMediaRecord {
  key: string;
  blob: Blob;
  contentType: string;
  size: number;
  lastAccessed: number;
  savedAt: number;
}

const blobCache = new Map<string, CachedBlobEntry>();
const pendingTasks = new Map<string, QueueTask>();
const fileLoadedListeners = new Set<(key: string, result: LoadedFileResult) => void>();

// Use a stable cache key independent of dev tunnel hostname changes
const getPersistentMediaKey = (endpointUrl: string): string => {
  try {
    const parsed = new URL(endpointUrl);
    const fileId = parsed.searchParams.get('fileId');
    if (fileId) return `fileId:${fileId}`;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return endpointUrl;
  }
};

const persistMediaBlob = async (endpointUrl: string, blob: Blob, contentType: string) => {
  if (!blob || blob.size === 0 || blob.size > MAX_SINGLE_PERSIST_BYTES) return;
  try {
    const pKey = getPersistentMediaKey(endpointUrl);
    const now = Date.now();
    const record: PersistedMediaRecord = {
      key: pKey,
      blob,
      contentType,
      size: blob.size,
      lastAccessed: now,
      savedAt: now,
    };
    await saveData(STORES.MEDIA_CACHE, record);
    // Prune older entries opportunistically in the background
    prunePersistedMediaIfNeeded().catch(() => {});
  } catch {
    // Quota exceeded or IndexedDB unavailable — keep in-memory cache working
  }
};

const readPersistedMediaBlob = async (endpointUrl: string): Promise<PersistedMediaRecord | null> => {
  try {
    const pKey = getPersistentMediaKey(endpointUrl);
    const record = (await getData(STORES.MEDIA_CACHE, pKey)) as PersistedMediaRecord | undefined;
    if (!record || !(record.blob instanceof Blob) || record.blob.size === 0) {
      return null;
    }
    // Touch lastAccessed asynchronously
    saveData(STORES.MEDIA_CACHE, { ...record, lastAccessed: Date.now() }).catch(() => {});
    return record;
  } catch {
    return null;
  }
};

let isPruningPersisted = false;
const prunePersistedMediaIfNeeded = async () => {
  if (isPruningPersisted) return;
  isPruningPersisted = true;
  try {
    const all = (await getAllData(STORES.MEDIA_CACHE)) as PersistedMediaRecord[];
    if (!Array.isArray(all) || all.length === 0) return;
    let totalBytes = all.reduce((sum, rec) => sum + (rec.size || 0), 0);
    if (all.length <= MAX_PERSISTED_ITEMS && totalBytes <= MAX_PERSISTED_BYTES) return;
    all.sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
    let count = all.length;
    for (const rec of all) {
      if (count <= MAX_PERSISTED_ITEMS && totalBytes <= MAX_PERSISTED_BYTES) break;
      await deleteData(STORES.MEDIA_CACHE, rec.key);
      totalBytes -= rec.size || 0;
      count -= 1;
    }
  } catch {
    // ignore cleanup errors
  } finally {
    isPruningPersisted = false;
  }
};

export const subscribeFileLoaded = (
  listener: (key: string, result: LoadedFileResult) => void
): (() => void) => {
  fileLoadedListeners.add(listener);
  return () => {
    fileLoadedListeners.delete(listener);
  };
};
let activeNormalCount = 0;
let activeTotalCount = 0;
let seqCounter = 0;
let activeMediaScope: string | null = null;

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  pdf: 'application/pdf',
  txt: 'text/plain',
};

const inferContentType = (serverType: string | null, hintType?: string, fileName?: string): string => {
  const cleanServer = (serverType || '').split(';')[0].trim().toLowerCase();
  if (cleanServer && cleanServer !== 'application/octet-stream') {
    return cleanServer;
  }
  if (hintType && hintType !== 'application/octet-stream') {
    return hintType;
  }
  if (fileName) {
    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    if (MIME_BY_EXT[ext]) {
      return MIME_BY_EXT[ext];
    }
  }
  return cleanServer || 'application/octet-stream';
};

export const isDirectClientUrl = (pointer?: string | null): boolean => {
  if (!pointer) return false;
  const trimmed = pointer.trim();
  return (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.includes('images.unsplash.com') ||
    trimmed.includes('.m3u8')
  );
};

export const isRawBase64Image = (pointer?: string | null): boolean => {
  if (!pointer) return false;
  const trimmed = pointer.trim();
  return (
    trimmed.length > 150 &&
    !trimmed.startsWith('FILE') &&
    !trimmed.includes('/') &&
    !trimmed.includes('?') &&
    /^[a-zA-Z0-9+/=]+$/.test(trimmed)
  );
};

export const extractFileId = (pointer?: string | null): string | null => {
  if (!pointer) return null;
  const trimmed = pointer.trim();
  if (!trimmed || isDirectClientUrl(trimmed) || isRawBase64Image(trimmed)) return null;

  // Check if pointer contains ?fileId= or &fileId=
  const match = trimmed.match(/[?&]fileId=([^&#]+)/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  // If it's an http(s) URL to our backend storage or path
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const qFileId = parsed.searchParams.get('fileId') || parsed.searchParams.get('FileId');
      if (qFileId) return qFileId;

      const pathname = parsed.pathname.replace(/^\/+/, '');
      if (pathname.toLowerCase().startsWith('storage/')) {
        return pathname.slice('storage/'.length);
      }
      // Fallback: pass path/last segment
      return pathname || trimmed;
    } catch {
      return trimmed;
    }
  }

  // Relative path or raw fileId
  const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized.toLowerCase().startsWith('storage/')) {
    return normalized.slice('storage/'.length);
  }
  if (normalized.toLowerCase().startsWith('home_security/storage/')) {
    return normalized.slice('home_security/storage/'.length);
  }
  return normalized;
};

export const getFileDataEndpointUrl = (pointer?: string | null): string | undefined => {
  if (!pointer) return undefined;
  const trimmed = pointer.trim();
  if (!trimmed) return undefined;

  if (isDirectClientUrl(trimmed)) return trimmed;
  if (isRawBase64Image(trimmed)) return `data:image/jpeg;base64,${trimmed}`;

  const fileId = extractFileId(trimmed);
  if (!fileId) return undefined;

  return `${getBaseUrl()}/Home_Security/Files/GetFileData?fileId=${encodeURIComponent(fileId)}`;
};

export const setActiveMediaScope = (scope: string | null) => {
  const prevScope = activeMediaScope;
  activeMediaScope = scope;

  if (prevScope !== scope) {
    for (const [key, task] of pendingTasks.entries()) {
      if (scope && task.scope !== scope && task.priority < FilePriority.CRITICAL) {
        if (!task.started) {
          task.priority = Math.min(task.priority, FilePriority.LOW);
        }
      }
      if (scope && task.scope === scope && task.priority < FilePriority.CHAT_IMAGE) {
        task.priority = FilePriority.CHAT_IMAGE;
      }
      if (task.subscribers.size === 0 && !task.started) {
        pendingTasks.delete(key);
      }
    }
  }

  pumpQueue();
};

export const prioritizeAuthenticatedFile = (
  pointer?: string | null,
  priority: number = FilePriority.CRITICAL,
  scope?: string
) => {
  if (!pointer) return;
  const endpointUrl = getFileDataEndpointUrl(pointer);
  if (!endpointUrl) return;

  const task = pendingTasks.get(endpointUrl);
  if (!task) return;

  let changed = false;
  if (priority > task.priority) {
    task.priority = priority;
    changed = true;
  }
  if (scope && (!task.scope || scope === activeMediaScope)) {
    if (task.scope !== scope) {
      task.scope = scope;
      changed = true;
    }
  }
  if (changed) {
    pumpQueue();
  }
};

const evictCacheIfNeeded = () => {
  if (blobCache.size <= MAX_CACHE_ITEMS) return;
  const entries = Array.from(blobCache.entries())
    .filter(([, entry]) => !activeMediaScope || entry.scope !== activeMediaScope)
    .sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);

  while (blobCache.size > MAX_CACHE_ITEMS && entries.length > 0) {
    const [key, entry] = entries.shift()!;
    try {
      URL.revokeObjectURL(entry.blobUrl);
    } catch {
      // ignore
    }
    blobCache.delete(key);
  }
};

const notifyProgress = (task: QueueTask, percent: number, loaded: number, total?: number) => {
  for (const sub of task.subscribers) {
    if (sub.onProgress) {
      try {
        sub.onProgress(percent, loaded, total);
      } catch {
        // ignore
      }
    }
  }
};

const runTask = async (task: QueueTask) => {
  const isCritical = task.priority >= FilePriority.CRITICAL;
  task.started = true;
  activeTotalCount++;
  if (!isCritical) activeNormalCount++;

  try {
    // Check persistent IndexedDB cache before hitting the network (prevents re-fetching across sessions)
    const persisted = await readPersistedMediaBlob(task.endpointUrl);
    if (persisted) {
      const resolvedType = inferContentType(persisted.contentType, task.contentType, task.fileName);
      const typedBlob = persisted.blob.type === resolvedType
        ? persisted.blob
        : new Blob([persisted.blob], { type: resolvedType });
      const blobUrl = URL.createObjectURL(typedBlob);
      blobCache.set(task.key, {
        blobUrl,
        contentType: resolvedType,
        size: typedBlob.size,
        lastAccessed: Date.now(),
        scope: task.scope,
      });
      evictCacheIfNeeded();
      notifyProgress(task, 100, typedBlob.size, typedBlob.size);

      const cachedResult: LoadedFileResult = {
        url: blobUrl,
        contentType: resolvedType,
        size: typedBlob.size,
      };
      for (const sub of task.subscribers) {
        sub.resolve(cachedResult);
      }
      for (const listener of fileLoadedListeners) {
        try {
          listener(task.key, cachedResult);
        } catch {
          // ignore listener errors
        }
      }
      return;
    }

    const headers: Record<string, string> = {
      accept: '*/*',
      ...getDeviceSessionHeaders(),
    };
    const token = getToken() || localStorage.getItem('biometric_stored_token');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(task.endpointUrl, {
      method: 'GET',
      headers,
      signal: task.abortController.signal,
    });

    if (!response.ok) {
      throw new Error(`File request failed with status ${response.status}`);
    }

    const headerType = response.headers.get('content-type');
    const contentLengthHeader = response.headers.get('content-length');
    const totalBytes = contentLengthHeader ? parseInt(contentLengthHeader, 10) : undefined;
    const resolvedContentType = inferContentType(headerType, task.contentType, task.fileName);

    let blob: Blob;
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let receivedBytes = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.byteLength;
          if (totalBytes && totalBytes > 0) {
            const pct = Math.min(99, Math.round((receivedBytes / totalBytes) * 100));
            notifyProgress(task, pct, receivedBytes, totalBytes);
          } else {
            notifyProgress(task, 50, receivedBytes, undefined);
          }
        }
      }
      blob = new Blob(chunks, { type: resolvedContentType });
      notifyProgress(task, 100, blob.size, blob.size);
    } else {
      const rawBlob = await response.blob();
      blob = rawBlob.type === resolvedContentType
        ? rawBlob
        : new Blob([rawBlob], { type: resolvedContentType });
      notifyProgress(task, 100, blob.size, blob.size);
    }

    const blobUrl = URL.createObjectURL(blob);
    blobCache.set(task.key, {
      blobUrl,
      contentType: resolvedContentType,
      size: blob.size,
      lastAccessed: Date.now(),
      scope: task.scope,
    });
    evictCacheIfNeeded();
    // Save blob persistently in IndexedDB so future sessions reuse it without re-fetching
    persistMediaBlob(task.endpointUrl, blob, resolvedContentType).catch(() => {});

    const result: LoadedFileResult = {
      url: blobUrl,
      contentType: resolvedContentType,
      size: blob.size,
    };

    for (const sub of task.subscribers) {
      sub.resolve(result);
    }
    for (const listener of fileLoadedListeners) {
      try {
        listener(task.key, result);
      } catch {
        // ignore listener errors
      }
    }
  } catch (err) {
    for (const sub of task.subscribers) {
      sub.reject(err);
    }
  } finally {
    pendingTasks.delete(task.key);
    activeTotalCount = Math.max(0, activeTotalCount - 1);
    if (!isCritical) activeNormalCount = Math.max(0, activeNormalCount - 1);
    pumpQueue();
  }
};

function pumpQueue() {
  if (pendingTasks.size === 0) return;

  const waitingTasks = Array.from(pendingTasks.values())
    .filter((t) => !t.started && t.subscribers.size > 0)
    .sort((a, b) => {
      const aCritical = a.priority >= FilePriority.CRITICAL ? 1 : 0;
      const bCritical = b.priority >= FilePriority.CRITICAL ? 1 : 0;
      if (aCritical !== bCritical) return bCritical - aCritical;

      // Boost items in the currently opened chat scope above all background tasks
      const aActive = activeMediaScope && a.scope === activeMediaScope ? 1 : 0;
      const bActive = activeMediaScope && b.scope === activeMediaScope ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      if (a.priority !== b.priority) return b.priority - a.priority;
      return a.seq - b.seq;
    });

  for (const task of waitingTasks) {
    const isCritical = task.priority >= FilePriority.CRITICAL;
    const isActiveChatMedia =
      Boolean(activeMediaScope && task.scope === activeMediaScope) &&
      task.priority >= FilePriority.CHAT_IMAGE;

    if (isCritical) {
      if (activeTotalCount < MAX_CONCURRENT_TOTAL + 3) {
        runTask(task);
      }
    } else if (isActiveChatMedia) {
      if (activeTotalCount < MAX_CONCURRENT_TOTAL) {
        runTask(task);
      }
    } else {
      if (activeNormalCount < MAX_CONCURRENT_NORMAL && activeTotalCount < MAX_CONCURRENT_TOTAL) {
        runTask(task);
      }
    }
  }
}

export const getCachedFileResult = (pointer?: string | null): LoadedFileResult | null => {
  if (!pointer) return null;
  const trimmed = pointer.trim();
  if (!trimmed) return null;

  if (isDirectClientUrl(trimmed)) {
    return { url: trimmed, contentType: '', size: 0, isDirect: true };
  }
  if (isRawBase64Image(trimmed)) {
    return { url: `data:image/jpeg;base64,${trimmed}`, contentType: 'image/jpeg', size: 0, isDirect: true };
  }

  const endpointUrl = getFileDataEndpointUrl(trimmed);
  if (!endpointUrl) return null;

  const cached = blobCache.get(endpointUrl);
  if (cached) {
    cached.lastAccessed = Date.now();
    return {
      url: cached.blobUrl,
      contentType: cached.contentType,
      size: cached.size,
    };
  }
  return null;
};

export const fetchAuthenticatedFile = (
  pointer?: string | null,
  options: FetchFileOptions = {}
): Promise<LoadedFileResult> => {
  if (!pointer || !pointer.trim()) {
    return Promise.reject(new Error('Empty file pointer'));
  }

  const trimmed = pointer.trim();
  if (isDirectClientUrl(trimmed)) {
    return Promise.resolve({ url: trimmed, contentType: options.contentType || '', size: 0, isDirect: true });
  }
  if (isRawBase64Image(trimmed)) {
    return Promise.resolve({
      url: `data:image/jpeg;base64,${trimmed}`,
      contentType: 'image/jpeg',
      size: 0,
      isDirect: true,
    });
  }

  const endpointUrl = getFileDataEndpointUrl(trimmed);
  if (!endpointUrl) {
    return Promise.reject(new Error('Invalid file pointer'));
  }

  // Check cache first
  const cached = blobCache.get(endpointUrl);
  if (cached) {
    cached.lastAccessed = Date.now();
    if (options.onProgress) {
      options.onProgress(100, cached.size, cached.size);
    }
    return Promise.resolve({
      url: cached.blobUrl,
      contentType: cached.contentType,
      size: cached.size,
    });
  }

  if (options.signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }

  const effectivePriority =
    options.priority ??
    (options.scope && activeMediaScope === options.scope ? FilePriority.CHAT_IMAGE : FilePriority.NORMAL);

  let task = pendingTasks.get(endpointUrl);
  if (task) {
    // Upgrade priority and scope if a higher-priority caller needs it
    if (effectivePriority > task.priority) {
      task.priority = effectivePriority;
    }
    if (options.scope && activeMediaScope === options.scope) {
      task.scope = options.scope;
    }
    if (options.fileName && !task.fileName) {
      task.fileName = options.fileName;
    }
    if (options.contentType && !task.contentType) {
      task.contentType = options.contentType;
    }
  } else {
    const abortController = new AbortController();
    const subscribers = new Set<QueueTask['subscribers'] extends Set<infer T> ? T : never>();
    let outerResolve!: (res: LoadedFileResult) => void;
    let outerReject!: (err: any) => void;
    const promise = new Promise<LoadedFileResult>((res, rej) => {
      outerResolve = res;
      outerReject = rej;
    });

    task = {
      key: endpointUrl,
      endpointUrl,
      priority: effectivePriority,
      scope: options.scope,
      fileName: options.fileName,
      contentType: options.contentType,
      seq: ++seqCounter,
      started: false,
      abortController,
      subscribers,
      promise,
    };
    // Keep dummy outer handlers unused — per-subscriber promises handle individual aborts cleanly
    void outerResolve;
    void outerReject;
    pendingTasks.set(endpointUrl, task);
  }

  return new Promise<LoadedFileResult>((resolve, reject) => {
    const subscriber = {
      resolve,
      reject,
      onProgress: options.onProgress,
      signal: options.signal,
    };
    task!.subscribers.add(subscriber);

    if (options.signal) {
      const onAbort = () => {
        if (!task) return;
        task.subscribers.delete(subscriber);
        reject(new DOMException('Aborted', 'AbortError'));
        // Only abort underlying HTTP request if NO other subscribers remain
        if (task.subscribers.size === 0) {
          task.abortController.abort();
          pendingTasks.delete(endpointUrl);
        }
      };
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    pumpQueue();
  });
};

export const downloadAuthenticatedFile = async (
  pointer?: string | null,
  fileName: string = 'download'
) => {
  const result = await fetchAuthenticatedFile(pointer, {
    priority: FilePriority.CRITICAL,
    fileName,
  });
  const a = document.createElement('a');
  a.href = result.url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
};

export const clearFileCache = (clearPersistent = false) => {
  for (const [, task] of pendingTasks.entries()) {
    task.abortController.abort();
  }
  pendingTasks.clear();

  for (const [, entry] of blobCache.entries()) {
    try {
      URL.revokeObjectURL(entry.blobUrl);
    } catch {
      // ignore
    }
  }
  blobCache.clear();
  activeNormalCount = 0;
  activeTotalCount = 0;
  activeMediaScope = null;
  if (clearPersistent) {
    clearStore(STORES.MEDIA_CACHE).catch(() => {});
  }
};
