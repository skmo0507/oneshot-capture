// タブスナップ / OneShot Capture
// - 表示範囲 / ページ全体を撮影
// - クリップボード(PNG)とファイル(PNG)へ同時保存
// - ファイル名：サイト名_日時(_全体).png
// - 処理はすべてブラウザ内で完結。外部への通信は一切ありません。

importScripts("folder.js");

const DEFAULTS = { buttonMode: "menu", saveMode: "downloads", format: "png", subfolder: true, clipboard: true, file: true };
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
    chrome.contextMenus.create({ id: "area", title: t("menuArea"), contexts });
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
  run(tab, command === "capture-full" ? "full" : command === "capture-area" ? "area" : "visible");
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // ポップアップ（拡張機能自身のページ）からの依頼だけを受け付ける
  if (sender.id !== chrome.runtime.id || msg?.type !== "tabsnap-capture") return;
  if (!["visible", "full", "area"].includes(msg.mode)) return;
  // 受け取ったことをすぐ返す。ポップアップはこの返事を待ってから閉じる
  // （返事を待たずに閉じると、依頼が届く前に消えてしまうことがあるため）
  sendResponse({ ok: true });
  chrome.tabs.get(msg.tabId).then((tab) => run(tab, msg.mode, 350, { waitPermission: !!msg.waitPermission })).catch(() => {});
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
    const job = mode === "full" ? captureFull(tab)
      : mode === "area" ? captureArea(tab)
      : captureVisible(tab).then((png) => ({ png, partial: false }));
    const { png, partial, cancelled, dpr } = await withTimeout(job, mode === "area" ? 180000 : 120000);
    if (cancelled) { badge(tab.id, "", "#555"); return; } // 範囲選択をやめた
    const siteName = await withTimeout(getSiteName(tab), 5000).catch(() => "page");

    const jobs = [];
    let fellBack = false;
    if (s.file) {
      // 保存する形式：PNG／PDF／両方（設定で選ぶ）
      const formats = s.format === "pdf" ? ["pdf"] : s.format === "both" ? ["png", "pdf"] : ["png"];
      for (const fmt of formats) {
        jobs.push(withTimeout((async () => {
          const dataUrl = fmt === "pdf" ? await pngToPdfDataUrl(png, dpr || null, tab.width) : png;
          const filename = (dir) => buildFilename(dir, siteName, mode, fmt);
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
              await folderWrite(dir, filename(""), dataUrlToBlob(dataUrl));
              return;
            }
            fellBack = true;
          }
          if (s.saveMode === "ask") {
            // 保存のたびに Chrome の保存画面で場所を選ぶ（デスクトップそのものも選べる）
            await saveFile(dataUrl, filename(""), { saveAs: true });
            return;
          }
          // subfolder がオフなら、Chrome のダウンロード先の直下に保存（ダウンロード先をデスクトップにしていればデスクトップに直接置かれる）
          await saveFile(dataUrl, filename(s.subfolder === false && s.saveMode === "downloads" ? "" : DOWNLOADS_SUBFOLDER));
        })(), s.saveMode === "ask" ? 620000 : 60000));
      }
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
  return { png: await blobToDataUrl(await canvas.convertToBlob({ type: "image/png" })), partial: false, dpr: scale };
}

// ---------- PDF ----------
// PNG を PDF にする（外部の部品を使わず、ブラウザの中だけで作る）。
// 縦に長い画像は、PDF の1ページの上限（約5m＝14400pt）を超えないよう、何ページかに分ける。
// dpr：画面の拡大率（Retina なら 2）。分からないときは、画像の幅と画面の幅（cssWidth）から求める
async function pngToPdfDataUrl(pngDataUrl, dpr, cssWidth) {
  const bmp = await createImageBitmap(dataUrlToBlob(pngDataUrl));
  if (!dpr) dpr = cssWidth ? Math.max(1, bmp.width / cssWidth) : 1;
  const ptPerPx = 0.75 / dpr;                         // 画面の 1px（CSS）＝ 0.75pt
  const maxSlicePx = Math.floor(14000 / ptPerPx);     // 1ページに入れる高さ（画像の px）
  const pages = [];
  for (let y = 0; y < bmp.height; y += maxSlicePx) {
    const h = Math.min(maxSlicePx, bmp.height - y);
    const c = new OffscreenCanvas(bmp.width, h);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, bmp.width, h); // JPEG は透明を持てないので白で埋める
    ctx.drawImage(bmp, 0, y, bmp.width, h, 0, 0, bmp.width, h);
    const jpg = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.92 })).arrayBuffer());
    pages.push({ jpg, w: bmp.width, h });
  }
  bmp.close();

  const enc = new TextEncoder();
  const parts = [];
  let length = 0;
  const offsets = [];
  const push = (data) => { const b = typeof data === "string" ? enc.encode(data) : data; parts.push(b); length += b.length; };
  const obj = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); body(); push("\nendobj\n"); };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  // 1: カタログ、2: ページの一覧、そのあと 1ページにつき 3つ（ページ・中身・画像）
  const pageIds = pages.map((_, i) => 3 + i * 3);
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${pageIds.map((id) => id + " 0 R").join(" ")}] /Count ${pages.length} >>`));
  pages.forEach((pg, i) => {
    const id = pageIds[i];
    const W = (pg.w * ptPerPx).toFixed(2), H = (pg.h * ptPerPx).toFixed(2);
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(id, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`));
    obj(id + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(id + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpg.length} >>\nstream\n`);
      push(pg.jpg);
      push("\nendstream");
    });
  });
  const total = 3 + pages.length * 3;
  const xref = length;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++) table += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
  push(table);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const b of parts) { out.set(b, pos); pos += b.length; }
  let bin = "";
  for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
  return "data:application/pdf;base64," + btoa(bin);
}

// 範囲を選んで撮る：ページの上でドラッグしてもらい、その部分だけを切り出す
async function captureArea(tab) {
  let rect;
  try {
    [{ result: rect }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: pageSelectArea, args: [t("areaHint")]
    });
  } catch (_) {
    // 選ぶ画面を出せないページ（PDFビューアなど）では、表示範囲を撮る
    return { png: await captureVisible(tab), partial: true };
  }
  if (!rect) return { cancelled: true };
  const url = await captureVisible(tab);
  const bmp = await createImageBitmap(dataUrlToBlob(url));
  const scale = bmp.width / rect.viewW;
  const sx = Math.max(0, Math.round(rect.x * scale)), sy = Math.max(0, Math.round(rect.y * scale));
  const sw = Math.min(bmp.width - sx, Math.round(rect.w * scale)), sh = Math.min(bmp.height - sy, Math.round(rect.h * scale));
  const canvas = new OffscreenCanvas(sw, sh);
  canvas.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  bmp.close();
  return { png: await blobToDataUrl(await canvas.convertToBlob({ type: "image/png" })), partial: false, dpr: scale };
}

// ページの上に半透明の膜を出し、ドラッグで範囲を選んでもらう（Esc でやめる）
function pageSelectArea(hint) {
  return new Promise((resolve) => {
    const z = "2147483647";
    const shade = document.createElement("div");
    shade.style.cssText = `position:fixed;inset:0;z-index:${z};cursor:crosshair;background:rgba(0,0,0,.3);`;
    const box = document.createElement("div");
    box.style.cssText = `position:fixed;z-index:${z};border:2px solid #f2662f;box-shadow:0 0 0 99999px rgba(0,0,0,.3);display:none;pointer-events:none;`;
    const tip = document.createElement("div");
    tip.textContent = hint;
    tip.style.cssText = `position:fixed;z-index:${z};top:16px;left:50%;transform:translateX(-50%);background:#1f1f1f;color:#fff;` +
      "font:600 14px/1.4 system-ui,sans-serif;padding:8px 14px;border-radius:999px;pointer-events:none;";
    document.documentElement.append(shade, box, tip);
    let sx = 0, sy = 0, dragging = false;
    const finish = (r) => {
      removeEventListener("keydown", onKey, true);
      shade.remove(); box.remove(); tip.remove();
      // 膜が消えて描き直されてから撮る
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(r)));
    };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); finish(null); } };
    addEventListener("keydown", onKey, true);
    shade.addEventListener("mousedown", (e) => {
      e.preventDefault();
      dragging = true; sx = e.clientX; sy = e.clientY;
      shade.style.background = "transparent";
      Object.assign(box.style, { display: "block", left: sx + "px", top: sy + "px", width: "0px", height: "0px" });
    });
    shade.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
      Object.assign(box.style, { left: x + "px", top: y + "px", width: Math.abs(e.clientX - sx) + "px", height: Math.abs(e.clientY - sy) + "px" });
    });
    shade.addEventListener("mouseup", (e) => {
      if (!dragging) return;
      dragging = false;
      const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
      const w = Math.abs(e.clientX - sx), h = Math.abs(e.clientY - sy);
      if (w < 5 || h < 5) { finish(null); return; }
      finish({ x, y, w, h, viewW: innerWidth }); // 撮った画像はスクロールバーも含む幅なので innerWidth で合わせる
    });
  });
}

// ---- 以下4つはページ内（拡張機能専用の隔離環境）で実行される ----
function pagePrepare() {
  const css =
    "html,body{scroll-behavior:auto!important;scrollbar-width:none!important}" +
    "::-webkit-scrollbar{display:none!important}";
  const addStyle = (doc) => {
    try {
      const st = doc.createElement("style");
      st.id = "__tabsnap_style";
      st.textContent = css;
      doc.documentElement.appendChild(st);
    } catch (_) {}
  };
  addStyle(document);
  window.__tabsnap = { x: scrollX, y: scrollY, hidden: [], el: null, docs: [document] };
  const root = document.scrollingElement || document.documentElement;
  const viewW = document.documentElement.clientWidth || innerWidth;
  const viewH = innerHeight;
  const totalH = Math.max(root.scrollHeight, document.body ? document.body.scrollHeight : 0);
  const docExtra = totalH - viewH;

  // いちばん大きくスクロールする場所を探す：ページの中の枠（チャット欄など）と、
  // 同じサイトの埋め込みページ（iframe。LINEX の管理画面など）の中まで見る。
  // ox, oy：その文書の左上が、画面のどこにあるか
  let best = null;
  const consider = (el, rect, extra) => {
    const visH = Math.min(rect.bottom, viewH) - Math.max(rect.top, 0);
    const visW = Math.min(rect.right, viewW) - Math.max(rect.left, 0);
    if (visW < viewW * 0.3 || visH < viewH * 0.3 || extra < 50) return;
    if (!best || extra > best.extra) best = { el, rect, extra };
  };
  const scan = (doc, ox, oy, depth) => {
    const view = doc.defaultView;
    for (const el of doc.querySelectorAll("body *")) {
      if (el.tagName === "IFRAME" || el.tagName === "FRAME") {
        if (depth >= 2) continue;
        let idoc = null;
        try { idoc = el.contentDocument; } catch (_) {}
        if (!idoc || !idoc.documentElement) continue; // 別のサイトの埋め込みは触れない
        const r = el.getBoundingClientRect();
        const cx = ox + r.left + el.clientLeft, cy = oy + r.top + el.clientTop;
        const iroot = idoc.scrollingElement || idoc.documentElement;
        consider(iroot, { left: cx, top: cy, right: cx + el.clientWidth, bottom: cy + el.clientHeight },
                 iroot.scrollHeight - iroot.clientHeight);
        if (!window.__tabsnap.docs.includes(idoc)) { window.__tabsnap.docs.push(idoc); addStyle(idoc); }
        scan(idoc, cx, cy, depth + 1);
        continue;
      }
      if (el.scrollHeight - el.clientHeight < 50) continue;
      const oyv = view.getComputedStyle(el).overflowY;
      if (oyv !== "auto" && oyv !== "scroll" && oyv !== "overlay") continue;
      const r = el.getBoundingClientRect();
      const left = ox + r.left + el.clientLeft, top = oy + r.top + el.clientTop;
      consider(el, { left, top, right: left + el.clientWidth, bottom: top + el.clientHeight },
               el.scrollHeight - el.clientHeight);
    }
  };
  scan(document, 0, 0, 0);

  // ページ自体のスクロールより、中のスクロールのほうが長いときだけ中を撮る
  if (best && best.extra > Math.max(docExtra, 0)) {
    const s = window.__tabsnap;
    const el = best.el;
    s.el = el;
    s.elTop = el.scrollTop;
    s.elBehavior = [el.style.getPropertyValue("scroll-behavior"), el.style.getPropertyPriority("scroll-behavior")];
    el.style.setProperty("scroll-behavior", "auto", "important");
    const r = best.rect;
    return {
      mode: "inner", viewW, viewH, totalH, maxScroll: best.extra,
      rect: { top: Math.max(r.top, 0), bottom: Math.min(r.bottom, viewH), left: Math.max(r.left, 0), right: Math.min(r.right, viewW) }
    };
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
    const p = (el.ownerDocument.defaultView || window).getComputedStyle(el).position;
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
  for (const doc of (s && s.docs) || [document]) {
    try { doc.getElementById("__tabsnap_style")?.remove(); } catch (_) {}
  }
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

async function saveFile(dataUrl, filename, opts = {}) {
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
    const id = await chrome.downloads.download({ url: dataUrl, filename, saveAs: !!opts.saveAs, conflictAction: "uniquify" });
    await waitDownload(id, opts.saveAs ? 600000 : 15000); // 保存画面で選んでいる間は長めに待つ
  } finally {
    chrome.downloads.onDeterminingFilename.removeListener(nameKeeper);
    if (ui) setTimeout(() => { if (--uiHolds === 0) ui({ enabled: true }).catch(() => {}); }, 800);
  }
}

function waitDownload(id, ms = 15000) {
  return new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(timer); chrome.downloads.onChanged.removeListener(listener); fn(v); };
    const timer = setTimeout(() => done(resolve), ms);
    function listener(d) {
      if (d.id !== id || !d.state) return;
      if (d.state.current === "complete") done(resolve);
      if (d.state.current === "interrupted") done(reject, new Error("download interrupted"));
    }
    chrome.downloads.onChanged.addListener(listener);
  });
}

// ---------- クリップボード ----------
// clipboardWrite 権限が必要：無いと、直前にページをクリックしていない限り（メニューやショートカットからの撮影）、
// Chrome がサイトごとに許可の確認を出し、答えるまでコピーされない。
async function copyToClipboard(tabId, dataUrl) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (dataUrl) => {
      try {
        if (!navigator.clipboard || !window.ClipboardItem) return "unsupported (non-https page)";
        if (!document.hasFocus()) {
          await new Promise((r) => { addEventListener("focus", r, { once: true }); setTimeout(r, 3000); });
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

function buildFilename(folder, siteName, mode, ext = "png") {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const dir = folder ? folder.split(/[\\/]+/).map(cleanName).filter((x) => x && x !== "..").join("/") : "";
  const suffix = mode === "full" ? "_" + t("fullSuffix") : mode === "area" ? "_" + t("areaSuffix") : "";
  const name = `${cleanName(siteName) || "page"}_${stamp}${suffix}.${ext}`;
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
  const mime = dataUrl.slice(5, dataUrl.indexOf(";")) || "application/octet-stream";
  return new Blob([bytes], { type: mime });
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
