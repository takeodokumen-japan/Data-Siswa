/**
 * Service Worker for Data Siswa Takeo PWA & Web Share Target.
 * Intercepts incoming files shared from mobile apps (WhatsApp, LINE, Files, Gallery)
 * via POST /share-target, stages them in IndexedDB, and redirects to the app.
 */

const CACHE_NAME = 'takeo-siswa-cache-v2';
const DB_NAME = 'takeo_shared_target_db';
const DB_STORE = 'shared_items';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function saveSharedFilesToIndexedDB(data) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(DB_STORE)) {
        db.createObjectStore(DB_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };

    request.onsuccess = (e) => {
      const db = e.target.result;
      const tx = db.transaction(DB_STORE, 'readwrite');
      const store = tx.objectStore(DB_STORE);
      store.add({
        timestamp: Date.now(),
        title: data.title || '',
        text: data.text || '',
        url: data.url || '',
        files: data.files || [],
      });

      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    };

    request.onerror = () => reject(request.error);
  });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Intercept Web Share Target POST request from Android/Desktop Share Sheet
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const title = formData.get('title') || '';
          const text = formData.get('text') || '';
          const shareUrl = formData.get('url') || '';

          const files = [];
          for (const entry of formData.values()) {
            if (entry instanceof File && entry.size >= 0) {
              files.push(entry);
            }
          }

          if (files.length > 0 || title || text || shareUrl) {
            await saveSharedFilesToIndexedDB({
              title: typeof title === 'string' ? title : '',
              text: typeof text === 'string' ? text : '',
              url: typeof shareUrl === 'string' ? shareUrl : '',
              files,
            });
          }

          return Response.redirect('/?shared_target=1', 303);
        } catch (err) {
          console.error('[SW] Share target processing failed:', err);
          return Response.redirect('/?shared_target_error=1', 303);
        }
      })()
    );
    return;
  }
});
