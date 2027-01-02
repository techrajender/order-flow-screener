const DB_NAME = "rapox-auth";
const STORE = "keys";
const KEY_ID = "remember-login";
const STORAGE_KEY = "rapox-remembered-login";

export interface RememberedLogin {
  username: string;
  password: string;
}

interface StoredPayload {
  iv: string;
  data: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open auth storage"));
  });
}

function idbGet<T>(db: IDBDatabase, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error ?? new Error("Could not read auth key"));
  });
}

function idbSet(db: IDBDatabase, key: string, value: CryptoKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readwrite").objectStore(STORE).put(value, key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("Could not save auth key"));
  });
}

async function rememberKey(): Promise<CryptoKey> {
  const db = await openDb();
  try {
    const existing = await idbGet<CryptoKey>(db, KEY_ID);
    if (existing) return existing;
    const created = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    await idbSet(db, KEY_ID, created);
    return created;
  } finally {
    db.close();
  }
}

export async function encryptRememberedLogin(key: CryptoKey, value: RememberedLogin): Promise<StoredPayload> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoded);
  return { iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(cipher)) };
}

export async function decryptRememberedLogin(key: CryptoKey, stored: StoredPayload): Promise<RememberedLogin | null> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(stored.iv) },
      key,
      base64ToBytes(stored.data)
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as Partial<RememberedLogin>;
    if (typeof parsed.username !== "string" || typeof parsed.password !== "string") return null;
    return { username: parsed.username, password: parsed.password };
  } catch {
    return null;
  }
}

export async function saveRememberedLogin(username: string, password: string): Promise<void> {
  const key = await rememberKey();
  const stored = await encryptRememberedLogin(key, { username, password });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
}

export async function loadRememberedLogin(): Promise<RememberedLogin | null> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<StoredPayload>;
    if (typeof stored.iv !== "string" || typeof stored.data !== "string") return null;
    return decryptRememberedLogin(await rememberKey(), { iv: stored.iv, data: stored.data });
  } catch {
    return null;
  }
}

export async function clearRememberedLogin(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be blocked; login still works without remember-me.
  }
}

export async function updateRememberedPassword(password: string): Promise<void> {
  const current = await loadRememberedLogin();
  if (!current) return;
  await saveRememberedLogin(current.username, password);
}
