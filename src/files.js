const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('anchortab', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('files');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const run = async (mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const req = fn(tx.objectStore('files'));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
};

export const putFile = (key, blob) => run('readwrite', (s) => s.put(blob, key));
export const getFile = (key) => run('readonly', (s) => s.get(key));
