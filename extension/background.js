// タブスナップ / OneShot Capture
// - 表示範囲 / ページ全体を撮影
// - クリップボード(PNG)とファイル(PNG)へ同時保存
// - ファイル名：サイト名_日時(_全体).png
// - 処理はすべてブラウザ内で完結。外部への通信は一切ありません。

importScripts("folder.js");

const DEFAULTS = { buttonMode: "menu", saveMode: "downloads", clipboard: true, file: true };
const DOWNLOADS_SUBFOLDER = "TabSnap"; // 初期の保存場所：ダウンロード › TabSnap
const CAPTURE_INTERVAL_MS = 600; // captureVisibleTab は毎秒2回までの制限がある
const MAX_CANVAS_SIDE = 32000;
const MAX_CANVAS_AREA = 250_000_000;
const INNER_OVERLAP = 12; // 枠をスクロールして撮るとき、1枚ずつ重ねる幅（px）
const t = (key) => chrome.i18n.getMessage(key);

let busy = false;

// ---------- 初期化 ----------
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    const contexts = ["page", "selection", "link", "image", "video", "audio", "frame", "editable"];
    chrome.contextMenus.create({ id: "visible", title: t("menuVisible"), contexts });
    chrome.contextMenus.create({ id: "full", title: t("menuFull"), contexts });
  });
  applyButtonMode();
});
chrome.runtime.onStartup.addListener(applyButtonMode);
chrome.storage.onChanged.addListener((changes) => { if (changes.buttonMode) applyButtonMode(); });

// ワーカー再起動時にも設定を反映し、ダウンロード表示が非表示のまま残らないようにする
applyButtonMode();
chrome.downloads.setUiOptions?.({ enabled: true }).catch(() => {});

async function settings() {
  return { ...DEFAULTS, ...(await chrome.storage.sync.get(DEFAULTS)) };
}

// ボタン：menu ならポップアップで選択、visible / full なら押した瞬間に撮影
async function applyButtonMode() {
  const s = await settings();
  await chrome.action.setPopup({ popup: s.buttonMode === "menu" ? "popup.html" : "" });
}

// ---------- 撮影のきっかけ ----------
chrome.action.onClicked.addListener(async (tab) => {
  const s = await settings();
  run(tab, s.buttonMode === "full" ? "full" : "visible");
});

chrome.contextMenus.onClicked.addListener((info, tab) => run(tab, info.menuItemId));

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (!tab) [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  run(tab, command === "capture-full" ? "full" : "visible");
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  // ポップアップ（拡張機能自身のページ）からの依頼だけを受け付ける
  if (sender.id !== chrome.runtime.id || msg?.type !== "tabsnap-capture") return;
  if (msg.mode !== "visible" && msg.mode !== "full") return;
  chrome.tabs.get(msg.tabId).then((tab) => run(tab, msg.mode, 250, { waitPermission: !!msg.waitPermission })).catch(() => {});
});

// ---------- メイン ----------
async function run(tab, mode, delayMs = 0, opts = {}) {
  if (!tab || busy) return;
  busy = true;
  badge(tab.id, "…", "#555", 0);
  try {
    if (delayMs) await sleep(delayMs); // ポップアップが閉じるのを待つ
    const s = await settings();
    // 固まったページなどで永久に待ち続けないよう、全体に制限時間を設ける
    const { png, partial } = await withTimeout(
      mode === "full" ? captureFull(tab) : captureVisible(tab).then((png) => ({ png, partial: false })),
      120000
    );
    const siteName = await withTimeout(getSiteName(tab), 5000).catch(() => "page");

    const jobs = [];
    let fellBack = false;
    if (s.file) {
      jobs.push(withTimeout((async () => {
        if (s.saveMode === "folder") {
          // 選んだフォルダに直接保存。許可が切れていたらダウンロードフォルダに保存して△で知らせる
          const dir = await folderGet();
          let perm = await folderPermission(dir);
          // ポップアップから撮影した場合は、ポップアップ側で許可を取り直している最中なので少し待つ
          for (let i = 0; dir && perm === "prompt" && opts.waitPermission && i < 27; i++) {
            await sleep(300);
            perm = await folderPermission(dir);
          }
          if (dir && perm === "granted") {
            await folderWrite(dir, buildFilename("", siteName, mode), dataUrlToBlob(png));
            return;
          }
          fellBack = true;
        }
        await saveFile(png, buildFilename(DOWNLOADS_SUBFOLDER, siteName, mode));
      })(), 60000));
    }
    if (s.clipboard) jobs.push(withTimeout(copyToClipboard(tab.id, png), 20000));
    const results = await Promise.allSettled(jobs);
    const failed = results.filter((r) => r.status === "rejected");
    failed.forEach((r) => console.warn("TabSnap:", r.reason));

    if (failed.length === 0 && !partial && !fellBack) badge(tab.id, "✓", "#2e7d32");
    else if (failed.length < results.length) badge(tab.id, "△", "#e69500"); // 片方だけ成功
    else badge(tab.id, "×", "#c62828");
  } catch (e) {
    console.warn("TabSnap failed:", e);
    badge(tab.id, "×", "#c62828");
  } finally {
    busy = false;
  }
}

// ---------- 撮影 ----------
// captureVisibleTab は毎秒2回までなので、前回から間隔を空けてから撮る
let lastCaptureAt = 0;
async function rateLimitedCapture(windowId) {
  const wait = CAPTURE_INTERVAL_MS - (Date.now() - lastCaptureAt);
  if (wait > 0) await sleep(wait);
  lastCaptureAt = Date.now();
  return chrome.tabs.captureVisibleTab(windowId, { format: "png" });
}

function captureVisible(tab) {
  return rateLimitedCapture(tab.windowId);
}

async function captureFull(tab) {
  const target = { tabId: tab.id };
  let m;
  try {
    [{ result: m }] = await chrome.scripting.executeScript({ target, func: pagePrepare });
  } catch (_) {
    // スクリプトを入れられないページ（PDFビューアなど）では、表示範囲だけ撮る
    return { png: await captureVisible(tab), partial: true };
  }

  // ページ全体ではなく「ページの中の枠」だけがスクロールする画面（チャット・管理画面など）では、
  // その枠をスクロールしながら、枠の部分だけを縦につなぎ合わせる。
  // 出力の座標：画面の y 行は、枠のスクロール量 s のとき y + s の位置に置く。
  const inner = m.mode === "inner";
  const maxScroll = inner ? m.maxScroll : null;

  let canvas, ctx, height, scale;
  try {
    let y = 0;
    let lastY = -1;
    while (true) {
      const [{ result: actualY }] = await chrome.scripting.executeScript({ target, func: pageScrollTo, args: [y] });
      if (actualY === lastY) break;
      await sleep(150); // スクロール後の描画を待つ
      // 2枚目以降：スクロールが落ち着いた後、撮る直前に固定要素を隠す
      if (lastY >= 0) await chrome.scripting.executeScript({ target, func: pageHideFixed });
      // 撮影中に別のタブへ切り替えられたら、別のタブが混ざらないよう中止
      const current = await chrome.tabs.get(tab.id);
      if (!current.active) throw new Error("tab switched during capture");
      const url = await rateLimitedCapture(tab.windowId);
      const bmp = await createImageBitmap(dataUrlToBlob(url));
      if (!canvas) {
        scale = bmp.width / m.viewW;
        const fullH = inner ? m.viewH + maxScroll : m.totalH;
        height = Math.min(Math.ceil(fullH * scale), MAX_CANVAS_SIDE, Math.floor(MAX_CANVAS_AREA / bmp.width));
        canvas = new OffscreenCanvas(bmp.width, height);
        ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, bmp.width, height);
      }
      let bottom;
      if (!inner) {
        const dy = Math.floor(actualY * scale);
        ctx.drawImage(bmp, 0, dy); // 1枚ずつすぐ描いて解放し、メモリを抑える
        bottom = dy + bmp.height;
      } else {
        const r = m.rect; // 枠の見えている範囲（画面座標）
        const sx = Math.floor(r.left * scale), sw = Math.ceil((r.right - r.left) * scale);
        const sy = Math.floor(r.top * scale), sh = Math.ceil((r.bottom - r.top) * scale);
        const off = Math.floor(actualY * scale);
        if (lastY < 0) ctx.drawImage(bmp, 0, 0);                         // 1枚目は画面全体
        else {
          // 2枚目以降は枠の部分だけ。上端の数pxは枠の角の丸みや影が写るので使わず、前の1枚と重ねる
          const cut = Math.ceil(INNER_OVERLAP * scale);
          ctx.drawImage(bmp, sx, sy + cut, sw, sh - cut, sx, sy + cut + off, sw, sh - cut);
        }
        bottom = sy + off + sh;
        if (actualY >= maxScroll) {
          // 最後：枠より下（入力欄など）を、つなぎ合わせた枠の下に置く
          const by = Math.floor(r.bottom * scale);
          if (bmp.height > by) ctx.drawImage(bmp, 0, by, bmp.width, bmp.height - by, 0, by + off, bmp.width, bmp.height - by);
        }
      }
      bmp.close();
      lastY = actualY;
      if (bottom >= height) break;                                      // 上限の高さに達した
      if (inner ? actualY >= maxScroll : actualY + m.viewH >= m.totalH) break; // 最後まで撮った
      y = actualY + (inner ? Math.max(1, m.rect.bottom - m.rect.top - 2 * INNER_OVERLAP) : m.viewH);
    }
  } finally {
    await chrome.scripting.executeScript({ target, func: pageRestore }).catch(() => {});
  }
  return { png: await blobToDataUrl(await canvas.convertToBlob({ type: "image/png" })), partial: false };
}

// ---- 以下4つはページ内（拡張機能専用の隔離環境）で実行される ----
function pagePrepare() {
  const st = document.createElement("style");
  st.id = "__tabsnap_style";
  st.textContent =
    "html,body{scroll-behavior:auto!important;scrollbar-width:none!important}" +
    "::-webkit-scrollbar{display:none!important}";
  document.documentElement.appendChild(st);
  window.__tabsnap = { x: scrollX, y: scrollY, hidden: [], el: null };
  const root = document.scrollingElement || document.documentElement;
  const viewW = document.documentElement.clientWidth || innerWidth;
  const viewH = innerHeight;
  const totalH = Math.max(root.scrollHeight, document.body ? document.body.scrollHeight : 0);
  const docExtra = totalH - viewH;

  // ページの中でいちばん大きくスクロールする枠を探す（チャット欄など）
  let best = null, bestExtra = 0;
  for (const el of document.querySelectorAll("body *")) {
    if (el.scrollHeight - el.clientHeight < 50) continue;
    const oy = getComputedStyle(el).overflowY;
    if (oy !== "auto" && oy !== "scroll" && oy !== "overlay") continue;
    const r = el.getBoundingClientRect();
    const visH = Math.min(r.bottom, viewH) - Math.max(r.top, 0);
    if (r.width < viewW * 0.3 || visH < viewH * 0.3) continue;
    const extra = el.scrollHeight - el.clientHeight;
    if (extra > bestExtra) { best = el; bestExtra = extra; }
  }
  // ページ自体のスクロールより、枠のスクロールのほうが長いときだけ枠を撮る
  if (best && bestExtra > Math.max(docExtra, 0)) {
    const s = window.__tabsnap;
    s.el = best;
    s.elTop = best.scrollTop;
    s.elBehavior = [best.style.getPropertyValue("scroll-behavior"), best.style.getPropertyPriority("scroll-behavior")];
    best.style.setProperty("scroll-behavior", "auto", "important");
    const r = best.getBoundingClientRect();
    // 枠の中身が見える範囲（枠線を除く・画面からはみ出た分を除く）
    const top = Math.max(r.top + best.clientTop, 0);
    const bottom = Math.min(r.top + best.clientTop + best.clientHeight, viewH);
    const left = Math.max(r.left + best.clientLeft, 0);
    const right = Math.min(r.left + best.clientLeft + best.clientWidth, viewW);
    return { mode: "inner", viewW, viewH, totalH, rect: { top, bottom, left, right }, maxScroll: bestExtra };
  }
  return { mode: "page", viewW, viewH, totalH };
}

function pageScrollTo(y) {
  const s = window.__tabsnap;
  if (s && s.el) {
    s.el.scrollTop = y;
    return Math.floor(s.el.scrollTop);
  }
  window.scrollTo(0, y);
  return Math.floor(window.scrollY);
}

// 固定ヘッダーなどが何度も写らないようにする。fixed は非表示に、sticky は通常の配置（static）に戻す。
// スクロールに応じて後から固定される要素もあるので、撮影のたびに確認する。
// 枠をスクロールして撮るときは、枠の中の要素だけを対象にする（枠の外は1枚目と最後の1枚しか使わないため）。
function pageHideFixed() {
  const s = window.__tabsnap;
  if (!s) return;
  s.done = s.done || new WeakSet();
  const scope = s.el || document.body;
  for (const el of scope.querySelectorAll("*")) {
    if (s.done.has(el)) continue;
    const p = getComputedStyle(el).position;
    if (p === "fixed") {
      s.hidden.push([el, "visibility", el.style.getPropertyValue("visibility"), el.style.getPropertyPriority("visibility")]);
      el.style.setProperty("visibility", "hidden", "important");
      s.done.add(el);
    } else if (p === "sticky") {
      s.hidden.push([el, "position", el.style.getPropertyValue("position"), el.style.getPropertyPriority("position")]);
      el.style.setProperty("position", "static", "important");
      s.done.add(el);
    }
  }
}

function pageRestore() {
  const s = window.__tabsnap;
  document.getElementById("__tabsnap_style")?.remove();
  if (!s) return;
  for (const [el, prop, v, pr] of s.hidden.reverse()) {
    if (v) el.style.setProperty(prop, v, pr); else el.style.removeProperty(prop);
  }
  if (s.el) {
    const [v, pr] = s.elBehavior;
    if (v) s.el.style.setProperty("scroll-behavior", v, pr); else s.el.style.removeProperty("scroll-behavior");
    s.el.scrollTop = s.elTop;
  }
  window.scrollTo(s.x, s.y);
  delete window.__tabsnap;
}

// ---------- ファイル保存 ----------
let uiHolds = 0; // 保存中の件数。0 になったらダウンロード表示を元に戻す

async function saveFile(dataUrl, filename) {
  const ui = chrome.downloads.setUiOptions;
  if (ui && ++uiHolds === 1) await ui({ enabled: false }).catch(() => {});

  // 他の拡張機能などにファイル名を「download」等へ変えられないよう、保存している間だけ
  // この拡張機能のダウンロードにこちらの名前を指定し直す。他のダウンロードには何もしない。
  const nameKeeper = (item, suggest) => {
    if (item.byExtensionId === chrome.runtime.id && (item.url === dataUrl || item.finalUrl === dataUrl)) {
      suggest({ filename, conflictAction: "uniquify" });
    } else {
      suggest();
    }
  };
  chrome.downloads.onDeterminingFilename.addListener(nameKeeper);
  try {
    const id = await chrome.downloads.download({ url: dataUrl, filename, saveAs: false, conflictAction: "uniquify" });
    await waitDownload(id);
  } finally {
    chrome.downloads.onDeterminingFilename.removeListener(nameKeeper);
    if (ui) setTimeout(() => { if (--uiHolds === 0) ui({ enabled: true }).catch(() => {}); }, 800);
  }
}

function waitDownload(id) {
  return new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(timer); chrome.downloads.onChanged.removeListener(listener); fn(v); };
    const timer = setTimeout(() => done(resolve), 15000);
    function listener(d) {
      if (d.id !== id || !d.state) return;
      if (d.state.current === "complete") done(resolve);
      if (d.state.current === "interrupted") done(reject, new Error("download interrupted"));
    }
    chrome.downloads.onChanged.addListener(listener);
  });
}

// ---------- クリップボード ----------
async function copyToClipboard(tabId, dataUrl) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (dataUrl) => {
      try {
        if (!navigator.clipboard || !window.ClipboardItem) return "unsupported (non-https page)";
        if (!document.hasFocus()) {
          await new Promise((r) => { addEventListener("focus", r, { once: true }); setTimeout(r, 1500); });
        }
        const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([bytes], { type: "image/png" }) })]);
        return "ok";
      } catch (e) {
        return String(e);
      }
    },
    args: [dataUrl]
  });
  if (result !== "ok") throw new Error("clipboard: " + result);
}

// ---------- ファイル名 ----------
async function getSiteName(tab) {
  let host = "";
  try {
    const u = new URL(tab.url);
    host = /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, "") : (tab.title || "");
  } catch (_) {}
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => document.querySelector('meta[property="og:site_name"]')?.content?.trim() || ""
    });
    if (result) return result;
  } catch (_) {}
  return host || "page";
}

function cleanName(s) {
  let x = String(s)
    .replace(/[\p{Cc}\p{Cf}]/gu, "")          // 制御文字・見えない書式文字（ゼロ幅文字、文字の向き変更など）
    .replace(/[\\/:*?"<>|~]/g, "_")           // ファイル名に使えない文字
    .replace(/\s+/g, " ");
  x = Array.from(x).slice(0, 50).join("")       // 絵文字を途中で切らない
    .replace(/^[.\s]+|[.\s]+$/g, "");          // 先頭・末尾のドットや空白は不可
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(x)) x += "_"; // Windowsの予約名
  return x;
}

function buildFilename(folder, siteName, mode) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const dir = folder ? folder.split(/[\\/]+/).map(cleanName).filter((x) => x && x !== "..").join("/") : "";
  const name = `${cleanName(siteName) || "page"}_${stamp}${mode === "full" ? "_" + t("fullSuffix") : ""}.png`;
  return dir ? `${dir}/${name}` : name;
}

// ---------- 小物 ----------
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), ms); })
  ]);
}

function dataUrlToBlob(dataUrl) {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/png" });
}

async function blobToDataUrl(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return "data:image/png;base64," + btoa(bin);
}

const badgeTimers = new Map(); // 前回の表示を消すタイマーが、新しい表示まで消さないようにする
async function badge(tabId, text, color, clearAfter = 1500) {
  clearTimeout(badgeTimers.get(tabId));
  badgeTimers.delete(tabId);
  try {
    await chrome.action.setBadgeBackgroundColor({ color, tabId });
    await chrome.action.setBadgeText({ text, tabId });
    if (clearAfter) {
      badgeTimers.set(tabId, setTimeout(() => {
        badgeTimers.delete(tabId);
        chrome.action.setBadgeText({ text: "", tabId }).catch(() => {});
      }, clearAfter));
    }
  } catch (_) {}
}
