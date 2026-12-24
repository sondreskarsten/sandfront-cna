// Keep small saves as plain engine JSON at the original key. The IndexedDB
// slot holds the exact same string, including 64-bit seed and RNG values.
import { AUTOSAVE_KEY } from "./saves";

const DATABASE = "sandfront-autosave";
const STORE = "positions";
let usedDatabase = false;
let tail: Promise<void> = Promise.resolve();

function indexed(op: "read" | "write" | "clear", json?: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    let stopped = false;
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains(STORE)) opening.result.createObjectStore(STORE);
    };
    opening.onerror = () => reject(opening.error);
    opening.onblocked = () => {
      stopped = true;
      reject(new Error("The autosave database is blocked."));
    };
    opening.onsuccess = () => {
      const db = opening.result;
      if (stopped) { db.close(); return; }
      try {
        const tx = db.transaction(STORE, op === "read" ? "readonly" : "readwrite");
        const store = tx.objectStore(STORE);
        let result: string | null = null;
        tx.onabort = () => reject(tx.error ?? new Error("Autosave transaction aborted."));
        // A successful put can still be rolled back at commit, e.g. on quota.
        tx.oncomplete = () => resolve(result);
        if (op === "write") store.put(json, AUTOSAVE_KEY);
        else if (op === "clear") store.delete(AUTOSAVE_KEY);
        else {
          const request = store.get(AUTOSAVE_KEY);
          request.onsuccess = () => {
            if (typeof request.result === "string") result = request.result;
          };
        }
      } catch (error) {
        reject(error);
      } finally {
        // close() waits for pending transactions and releases the connection.
        db.close();
      }
    };
  });
}

export async function readAutosave(): Promise<string | null> {
  await tail;
  let localReadable = true;
  try {
    const local = localStorage.getItem(AUTOSAVE_KEY);
    if (local !== null) return local;
  } catch {
    localReadable = false;
  }
  try {
    const json = await indexed("read");
    usedDatabase = json !== null;
    return json;
  } catch (error) {
    if (!localReadable) throw error;
    return null;
  }
}

async function commit(json: string, pending: () => void): Promise<void> {
  try {
    localStorage.setItem(AUTOSAVE_KEY, json);
  } catch {
    pending();
    let previous: string | null = null;
    try { previous = localStorage.getItem(AUTOSAVE_KEY); } catch { /* access disabled */ }
    await indexed("write", json);
    usedDatabase = true;
    // Leave the previous position intact until the new one has committed.
    // Avoid deleting a different position just written by another tab.
    if (previous !== null && localStorage.getItem(AUTOSAVE_KEY) === previous) {
      localStorage.removeItem(AUTOSAVE_KEY);
    }
    return;
  }
  if (usedDatabase) {
    try {
      await indexed("clear");
      usedDatabase = false;
    } catch {
      // The new raw local save already has priority on reload.
    }
  }
}

// Manual loads and quick successive staff orders can overlap an IDB commit.
// Sequence them while allowing the next order to retry after a failed write.
export function writeAutosave(json: string, pending: () => void): Promise<void> {
  const task = tail.then(() => commit(json, pending));
  tail = task.catch(() => {});
  return task;
}
