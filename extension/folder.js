// 保存先フォルダ（ユーザーが選んだPC上のフォルダ）の記憶と書き込み。
// フォルダの「ハンドル」はブラウザ内の IndexedDB にだけ保存され、外部には送られない。
// background.js（importScripts）・options.js・popup.js から共通で使う。

const FOLDER_DB = "tabsnap";
const FOLDER_KEY = "saveDir";

function folderDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(FOLDER_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function folderGet() {
  const db = await folderDb();
  return new Promise((resolve, reject) => {
    const r = db.transaction("kv").objectStore("kv").get(FOLDER_KEY);
    r.onsuccess = () => resolve(r.result || null);
    r.onerror = () => reject(r.error);
  });
}

async function folderSet(handle) {
  const db = await folderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    if (handle) tx.objectStore("kv").put(handle, FOLDER_KEY);
    else tx.objectStore("kv").delete(FOLDER_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// "granted" | "prompt" | "denied" | "none"（未選択）
async function folderPermission(handle) {
  if (!handle) return "none";
  try { return await handle.queryPermission({ mode: "readwrite" }); } catch (_) { return "prompt"; }
}

// ユーザー操作（クリック）の直後にだけ呼べる
async function folderRequestPermission(handle) {
  if (!handle) return "none";
  try { return await handle.requestPermission({ mode: "readwrite" }); } catch (_) { return "prompt"; }
}

// 同名ファイルがあれば「名前 (1).png」のように番号を付ける
async function folderUniqueName(dir, filename) {
  const dot = filename.lastIndexOf(".");
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  const ext = dot > 0 ? filename.slice(dot) : "";
  for (let i = 0; i < 1000; i++) {
    const name = i === 0 ? filename : `${base} (${i})${ext}`;
    try { await dir.getFileHandle(name); } catch (e) { if (e.name === "NotFoundError") return name; throw e; }
  }
  throw new Error("too many files with the same name");
}

async function folderWrite(dir, filename, blob) {
  const name = await folderUniqueName(dir, filename);
  const file = await dir.getFileHandle(name, { create: true });
  const w = await file.createWritable();
  try { await w.write(blob); } finally { await w.close(); }
  return name;
}
