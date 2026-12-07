/**
 * Helper to register Service Worker and retrieve shared files
 * staged by the Web Share Target service worker in IndexedDB.
 */

const DB_NAME = 'takeo_shared_target_db';
const DB_STORE = 'shared_items';

export interface StagedShareData {
  title: string;
  text: string;
  url: string;
  files: File[];
  timestamp: number;
}

export function registerServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        // SW registered
        if (reg.installing) {
          // installing
        }
      })
      .catch((err) => {
        // Safe warning, non-critical in preview environments
        console.debug('[PWA] Service Worker registration note:', err?.message || err);
      });
  });
}

export function getAndClearStagedSharedFiles(): Promise<StagedShareData | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);

      request.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: 'id', autoIncrement: true });
        }
      };

      request.onsuccess = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.close();
          resolve(null);
          return;
        }

        const tx = db.transaction(DB_STORE, 'readwrite');
        const store = tx.objectStore(DB_STORE);
        const getAllRequest = store.getAll();

        getAllRequest.onsuccess = () => {
          const records = getAllRequest.result as Array<{
            id: number;
            timestamp: number;
            title: string;
            text: string;
            url: string;
            files: File[];
          }>;

          if (!records || records.length === 0) {
            db.close();
            resolve(null);
            return;
          }

          // Clear records after reading
          store.clear();

          // Aggregate all files and latest text/title
          const allFiles: File[] = [];
          let latestTitle = '';
          let latestText = '';
          let latestUrl = '';

          for (const rec of records) {
            if (rec.files && Array.isArray(rec.files)) {
              allFiles.push(...rec.files);
            }
            if (rec.title) latestTitle = rec.title;
            if (rec.text) latestText = rec.text;
            if (rec.url) latestUrl = rec.url;
          }

          tx.oncomplete = () => {
            db.close();
            resolve({
              title: latestTitle,
              text: latestText,
              url: latestUrl,
              files: allFiles,
              timestamp: Date.now(),
            });
          };
        };

        getAllRequest.onerror = () => {
          db.close();
          resolve(null);
        };
      };

      request.onerror = () => {
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}
