// タブスナップ / OneShot Capture
// - 表示範囲 / ページ全体を撮影
// - クリップボード(PNG)とファイル(PNG／文字を選べるPDF)へ同時保存
// - ファイル名：サイト名_日時(_全体).png
// - 処理はすべてブラウザ内で完結。外部への通信は一切ありません。

importScripts("folder.js", "pagetext.js", "pdf.js", "png.js");

const DEFAULTS = { buttonMode: "menu", saveMode: "downloads", format: "png", subfolder: true, clipboard: true, file: true };
const DOWNLOADS_SUBFOLDER = "TabSnap"; // 初期の保存場所：ダウンロード › TabSnap
const CAPTURE_INTERVAL_MS = 520; // captureVisibleTab は毎秒2回までの制限がある
const MAX_CANVAS_SIDE = 32000; // 1枚の画像の高さの上限。超えたら次の画像に分ける
const MAX_CANVAS_AREA = 250_000_000;
const MAX_SAVE_BYTES = 200_000_000;   // ダウンロードに渡せる1ファイルの大きさ。大きすぎると Chrome ごと落ちる（210MB は動き、340MB で落ちた）
const MAX_CLIP_HEIGHT = 65_000;       // コピーできる画像の高さ。65,535px を超えると、ページのタブが落ちる
const MAX_CLIP_AREA = 130_000_000;    // コピーできる画像の広さ（画素数）
const FULL_TIME_LIMIT_MS = 240_000; // ページ全体の撮影にかける時間の上限（一時停止は数えない）。超えたら、そこまでを保存して △ で知らせる
const PAUSE_LIMIT_MS = 1_800_000;  // タブを離れて一時停止したまま待つ時間の上限。超えたら、そこまでを保存して △ で知らせる
const INNER_OVERLAP = 12; // 枠をスクロールして撮るとき、1枚ずつ重ねる幅（px）
const t = (key) => chrome.i18n.getMessage(key);

const busyTabs = new Set(); // 撮影中のタブ。一時停止している間も、ほかのタブは撮れる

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
  if (!tab || busyTabs.has(tab.id)) return;
  busyTabs.add(tab.id);
  badge(tab.id, "…", "#555", 0);
  // 30秒 Chrome の機能を呼ばないと拡張機能が眠らされるので、大きな画像を作っている間も起こしておく
  const awake = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);
  try {
    if (delayMs) await sleep(delayMs); // ポップアップが閉じるのを待つ
    const s = await settings();
    // 固まったページなどで永久に待ち続けないよう、しばらく進まなければやめる（タブを離れている間の一時停止は、止まったとみなさない）
    const alive = { at: Date.now() };
    const wantText = s.file && (s.format === "pdf" || s.format === "both"); // 文字は PDF に入れるときだけ読む
    const job = mode === "full" ? captureFull(tab, wantText, alive)
      : mode === "area" ? captureArea(tab, wantText, alive)
      : captureVisibleWithText(tab, wantText, alive);
    const { parts, partial, cancelled, dpr, lines } = await withStallLimit(job, alive, mode === "area" ? 180000 : 60000);
    if (cancelled) { badge(tab.id, "", "#555"); return; } // 範囲選択をやめた
    const siteName = await withTimeout(getSiteName(tab), 5000).catch(() => "page");

    // とても長いページは何枚かに分けて撮ってあるので、1枚の PNG につなげる。
    // つなげられない・大きすぎるときだけ、分かれたまま保存して △ で知らせる
    let pngs = parts.map((p) => p.blob), split = false;
    if (pngs.length > 1 && (s.clipboard || (s.file && s.format !== "pdf"))) {
      const whole = await withTimeout(joinPngs(parts), 180000).catch((e) => { console.warn("TabSnap: join", e); return null; });
      if (whole && whole.size <= MAX_SAVE_BYTES) pngs = [whole];
      else split = true;
    }

    const jobs = [];
    let fellBack = false;
    if (s.file) {
      // 保存する形式：PNG／PDF／両方（設定で選ぶ）
      const formats = s.format === "pdf" ? ["pdf"] : s.format === "both" ? ["png", "pdf"] : ["png"];
      const now = new Date();
      const files = formats.flatMap((fmt) => fmt === "pdf"
        ? [{ fmt, number: 0, data: () => partsToPdfDataUrl(parts, dpr || null, tab.width, lines) }]
        : pngs.map((blob, i) => ({ fmt, number: pngs.length > 1 ? i + 1 : 0, data: () => blobToDataUrl(blob) })));
      for (const file of files) {
        jobs.push(withTimeout((async () => {
          const dataUrl = await file.data();
          const filename = (dir) => buildFilename(dir, siteName, mode, file.fmt, now, file.number);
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
        })(), s.saveMode === "ask" ? 620000 : 120000));
      }
    }
    // コピーできる大きさを超えるときは、上の部分（1枚目）だけをコピーして △ で知らせる
    const last = parts[parts.length - 1], tallH = parts.length > 1 ? last.y + last.h : 0;
    const clipCut = s.clipboard && parts.length > 1 && (split || tallH > MAX_CLIP_HEIGHT || tallH * last.w > MAX_CLIP_AREA);
    const clip = clipCut ? parts[0].blob : pngs[0];
    // 画面に出ていないページからはコピーできないので、撮り終えたあとに離れていたら、戻るのを1分だけ待つ
    if (s.clipboard) jobs.push(waitOnScreen(tab.id, alive, 60000)
      .then(() => withTimeout(blobToDataUrl(clip).then((png) => copyToClipboard(tab.id, png)), 30000)));
    const results = await Promise.allSettled(jobs);
    const failed = results.filter((r) => r.status === "rejected");
    failed.forEach((r) => console.warn("TabSnap:", r.reason));

    if (failed.length === 0 && !partial && !fellBack && !split && !clipCut) badge(tab.id, "✓", "#2e7d32");
    else if (failed.length < results.length) badge(tab.id, "△", "#e69500"); // 片方だけ成功
    else badge(tab.id, "×", "#c62828");
  } catch (e) {
    console.warn("TabSnap failed:", e);
    badge(tab.id, "×", "#c62828");
  } finally {
    clearInterval(awake);
    busyTabs.delete(tab.id);
  }
}

// ---------- 撮影 ----------
// captureVisibleTab は毎秒2回までなので、前回から間隔を空けてから、順番に1枚ずつ撮る
let lastCaptureAt = 0;
let captureQueue = Promise.resolve();
function rateLimitedCapture(windowId) {
  const shot = captureQueue.then(async () => {
    for (let retry = true; ; retry = false) {
      const wait = CAPTURE_INTERVAL_MS - (Date.now() - lastCaptureAt);
      if (wait > 0) await sleep(wait);
      lastCaptureAt = Date.now();
      try {
        return await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
      } catch (e) {
        if (!retry || !/MAX_CAPTURE/.test(String(e))) throw e; // 回数の制限に触れたときだけ、少し待って撮り直す
        await sleep(1100);
      }
    }
  });
  captureQueue = shot.catch(() => {});
  return shot;
}

// タブの切り替えの回数。撮っている最中に切り替わったかを知るために数える
let tabSwitches = 0;
chrome.tabs.onActivated.addListener(() => { tabSwitches++; });

// 撮るタブが画面に出ているか。ほかのタブ・最小化・ほかのウインドウで完全に隠れているときは false。タブが閉じられていたら例外
async function isOnScreen(tabId) {
  if (!(await chrome.tabs.get(tabId)).active) return false;
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => document.visibilityState });
    return result !== "hidden";
  } catch (_) {
    return true; // スクリプトを入れられないページ（PDFビューアなど）では、選ばれているタブなら出ているとみなす
  }
}

// 画面に出ていないタブは撮れないので、離れている間は一時停止して、戻ってくるのを待つ。
// 返す値は待った時間（ms）。長く戻らなければ例外
async function waitOnScreen(tabId, alive, limit = PAUSE_LIMIT_MS) {
  const start = Date.now();
  while (!(await isOnScreen(tabId))) {
    if (Date.now() - start > limit) throw new Error("left the tab for too long");
    alive.at = Date.now();
    await sleep(700); // この確認を続けている間は、拡張機能も眠らない
  }
  alive.at = Date.now();
  if (alive.at - start < 700) return 0;
  await sleep(300); // 戻った直後の描き直しを待つ
  return Date.now() - start;
}

// 1枚撮る。撮っている間に別のタブへ切り替わったら、別のタブが写ったかもしれないので捨てて null を返す
async function shootTab(tabId) {
  const before = tabSwitches;
  const { windowId, active } = await chrome.tabs.get(tabId);
  if (!active) return null;
  const url = await rateLimitedCapture(windowId).catch((e) => e);
  const after = await chrome.tabs.get(tabId);
  if (!after.active || after.windowId !== windowId || tabSwitches !== before) return null;
  if (typeof url !== "string") throw url;
  return url;
}

// いま画面に出ている範囲を撮る
async function captureVisible(tab, alive) {
  while (true) {
    await waitOnScreen(tab.id, alive);
    const url = await shootTab(tab.id);
    if (url) return url;
  }
}

// 表示範囲。PDF のときは、撮った直後に、見えている文字と位置も読み取る
async function captureVisibleWithText(tab, wantText, alive) {
  const parts = [{ blob: dataUrlToBlob(await captureVisible(tab, alive)) }];
  const view = wantText ? await collectText(tab.id, null, true) : null;
  if (!view) return { parts, partial: false };
  const bmp = await createImageBitmap(parts[0].blob);
  const dpr = bmp.width / view.viewW;
  bmp.close();
  return { parts, partial: false, dpr, lines: view.lines };
}

// ページの文字を読み取る（pagetext.js）。失敗しても撮影は続ける（文字の選べない PDF になるだけ）
async function collectText(tabId, regions, finish) {
  try {
    const job = chrome.scripting.executeScript({ target: { tabId }, func: pageCollectText, args: [regions, finish] });
    return (await withTimeout(job, 10000))[0].result;
  } catch (e) {
    console.warn("TabSnap: text", e);
    return null;
  }
}

async function captureFull(tab, wantText, alive) {
  const target = { tabId: tab.id };
  let m;
  try {
    [{ result: m }] = await chrome.scripting.executeScript({ target, func: pagePrepare });
  } catch (_) {
    // スクリプトを入れられないページ（PDFビューアなど）では、表示範囲だけ撮る
    return { parts: [{ blob: dataUrlToBlob(await captureVisible(tab, alive)) }], partial: true };
  }

  // ページ全体ではなく「ページの中の枠」だけがスクロールする画面（チャット・管理画面など）では、
  // その枠をスクロールしながら、枠の部分だけを縦につなぎ合わせる。
  // 出力の座標：画面の y 行は、枠のスクロール量 s のとき y + s の位置に置く。
  const inner = m.mode === "inner";
  const maxScroll = inner ? m.maxScroll : null;

  const tall = tallImage();
  let deadline = Date.now() + FULL_TIME_LIMIT_MS;
  // 撮影中に画像が遅れて読み込まれてページが伸びたら、伸びた分も撮る。
  // ただし、スクロールするたびに続きが出るページ（SNS など）で終わらなくならないよう、伸びる量には限りを付ける
  const maxTotalH = Math.max(m.totalH * 2, m.totalH + m.viewH * 10);
  let totalH = m.totalH, shotW = 0, scale, lines, partial = false;
  try {
    let covered = 0; // ここまで撮り終えた（出力画像での y。画面の px）。文字を二重に拾わないために使う
    let y = 0;
    let lastY = -1;
    while (true) {
      // 1枚撮る。別のタブへ切り替えられたら、戻ってくるのを待って、同じ場所から撮り直す
      let pos, url;
      try {
        do {
          deadline += await waitOnScreen(tab.id, alive);
          [{ result: pos }] = await chrome.scripting.executeScript({ target, func: pageScrollTo, args: [y] });
          if (!pos || pos.y === lastY) break;
          await sleep(150); // スクロール後の描画を待つ
          // 2枚目以降：スクロールが落ち着いた後、撮る直前に固定要素を隠す
          if (lastY >= 0) await chrome.scripting.executeScript({ target, func: pageHideFixed });
          url = await shootTab(tab.id);
        } while (!url);
      } catch (e) {
        if (lastY < 0) throw e;
        console.warn("TabSnap: stopped", e); // タブが閉じられた・長く戻らなかったなど。そこまでを保存する
        pos = null;
      }
      if (!pos) { partial = true; break; } // 別のページへ移動した場合もここに来る
      const actualY = pos.y;
      if (actualY === lastY) break;
      if (wantText) {
        await collectText(tab.id, textRegions(m, actualY, covered, lastY < 0), false);
        covered = actualY + (inner ? m.rect.bottom : m.viewH);
      }
      const bmp = await createImageBitmap(dataUrlToBlob(url));
      if (shotW && bmp.width !== shotW) { partial = true; break; } // 途中でウインドウの幅が変わると、つながらない
      shotW = bmp.width;
      scale = scale || bmp.width / m.viewW;
      if (!inner) {
        totalH = Math.min(Math.max(totalH, pos.totalH), maxTotalH);
        await tall.draw(bmp, 0, 0, bmp.width, bmp.height, 0, Math.floor(actualY * scale)); // 1枚ずつすぐ描いて解放し、メモリを抑える
      } else {
        const r = m.rect; // 枠の見えている範囲（画面座標）
        const sx = Math.floor(r.left * scale), sw = Math.ceil((r.right - r.left) * scale);
        const sy = Math.floor(r.top * scale), sh = Math.ceil((r.bottom - r.top) * scale);
        const off = Math.floor(actualY * scale);
        if (lastY < 0) await tall.draw(bmp, 0, 0, bmp.width, bmp.height, 0, 0); // 1枚目は画面全体
        else {
          // 2枚目以降は枠の部分だけ。上端の数pxは枠の角の丸みや影が写るので使わず、前の1枚と重ねる
          const cut = Math.ceil(INNER_OVERLAP * scale);
          await tall.draw(bmp, sx, sy + cut, sw, sh - cut, sx, sy + cut + off);
        }
        if (actualY >= maxScroll) {
          // 最後：枠より下（入力欄など）を、つなぎ合わせた枠の下に置く
          const by = Math.floor(r.bottom * scale);
          if (bmp.height > by) await tall.draw(bmp, 0, by, bmp.width, bmp.height - by, 0, by + off);
        }
      }
      bmp.close();
      lastY = actualY;
      if (!inner && actualY + m.viewH >= totalH && totalH < maxTotalH) {
        // いちばん下に着いてから読み込まれて伸びることがあるので、少し待ってもう一度測る
        await sleep(400);
        const again = await chrome.scripting.executeScript({ target, func: pageScrollTo, args: [actualY] }).catch(() => null);
        totalH = Math.min(Math.max(totalH, again?.[0].result?.totalH || 0), maxTotalH);
      }
      const end = inner ? maxScroll : totalH - m.viewH;
      if (actualY >= end) break; // 最後まで撮った
      if (Date.now() > deadline) { partial = true; break; }
      y = actualY + (inner ? Math.max(1, m.rect.bottom - m.rect.top - 2 * INNER_OVERLAP) : m.viewH);
      if (end > m.viewH * 8) badge(tab.id, Math.min(99, Math.round((y / (end + m.viewH)) * 100)) + "%", "#555", 0); // 長いページは進み具合を出す
    }
    badge(tab.id, "…", "#555", 0);
    if (wantText) lines = (await collectText(tab.id, [], true))?.lines;
  } finally {
    await chrome.scripting.executeScript({ target, func: pageRestore }).catch(() => {});
  }
  return { parts: await tall.finish(), partial, dpr: scale, lines };
}

// 高さに上限のない縦長の画像。上から順に描いていき、MAX_CANVAS_SIDE を超えた分は次の画像に分ける。
// 描き終わった画像はすぐ PNG にして、メモリを空ける
function tallImage() {
  const parts = [];            // できあがった画像 { blob, y, w, h }
  let open = [];               // 描いている途中の画像 { canvas, ctx, y }
  let partH = 0, width = 0, bottom = 0;
  const close = async (c, h) => {
    let out = c.canvas;
    if (h < partH) { // 最後の1枚は、使った高さに切りそろえる
      out = new OffscreenCanvas(width, h);
      out.getContext("2d").drawImage(c.canvas, 0, 0);
    }
    parts.push({ blob: await out.convertToBlob({ type: "image/png" }), y: c.y, w: width, h });
  };
  return {
    async draw(bmp, sx, sy, sw, sh, dx, dy) {
      if (!partH) { width = bmp.width; partH = Math.min(MAX_CANVAS_SIDE, Math.floor(MAX_CANVAS_AREA / width)); }
      bottom = Math.max(bottom, dy + sh);
      while ((parts.length + open.length) * partH < bottom) {
        const canvas = new OffscreenCanvas(width, partH);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, width, partH);
        open.push({ canvas, ctx, y: (parts.length + open.length) * partH });
      }
      for (const c of open) if (dy < c.y + partH && dy + sh > c.y) c.ctx.drawImage(bmp, sx, sy, sw, sh, dx, dy - c.y, sw, sh);
      // この先の描く場所が次の画像に移ったら、前の画像は完成
      while (open.length > 1 && dy >= open[0].y + partH) await close(open.shift(), partH);
    },
    async finish() {
      for (const c of open) await close(c, Math.min(partH, bottom - c.y));
      open = [];
      return parts;
    }
  };
}

// ページ全体を撮るとき、この1枚から文字を拾う範囲（画面座標）。dy を足すと出力画像での位置になる。
// 画像のつなぎ方（captureFull）と同じ分け方にして、文字と画像がずれないようにする
function textRegions(m, scrollY, covered, first) {
  if (m.mode !== "inner") return [{ l: 0, r: m.viewW, t: Math.max(0, covered - scrollY), b: m.viewH, dx: 0, dy: scrollY }];
  const p = m.rect;
  const regions = [{ l: p.left, r: p.right, t: first ? p.top : Math.max(p.top, covered - scrollY), b: p.bottom, dx: 0, dy: scrollY }];
  if (first) { // 1枚目は枠の上と左右も写る
    regions.push({ l: 0, r: m.viewW, t: 0, b: p.top, dx: 0, dy: 0 },
                 { l: 0, r: p.left, t: p.top, b: m.viewH, dx: 0, dy: 0 },
                 { l: p.right, r: m.viewW, t: p.top, b: m.viewH, dx: 0, dy: 0 });
  }
  if (scrollY >= m.maxScroll) regions.push({ l: p.left, r: p.right, t: p.bottom, b: m.viewH, dx: 0, dy: scrollY }); // 枠より下
  return regions;
}

// 範囲を選んで撮る：ページの上でドラッグしてもらい、その部分だけを切り出す
async function captureArea(tab, wantText, alive) {
  let rect;
  try {
    [{ result: rect }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, func: pageSelectArea, args: [t("areaHint")]
    });
  } catch (_) {
    // 選ぶ画面を出せないページ（PDFビューアなど）では、表示範囲を撮る
    return { parts: [{ blob: dataUrlToBlob(await captureVisible(tab, alive)) }], partial: true };
  }
  if (!rect) return { cancelled: true };
  const url = await captureVisible(tab, alive);
  const text = wantText
    ? await collectText(tab.id, [{ l: rect.x, r: rect.x + rect.w, t: rect.y, b: rect.y + rect.h, dx: -rect.x, dy: -rect.y }], true) : null;
  const bmp = await createImageBitmap(dataUrlToBlob(url));
  const scale = bmp.width / rect.viewW;
  const sx = Math.max(0, Math.round(rect.x * scale)), sy = Math.max(0, Math.round(rect.y * scale));
  const sw = Math.min(bmp.width - sx, Math.round(rect.w * scale)), sh = Math.min(bmp.height - sy, Math.round(rect.h * scale));
  const canvas = new OffscreenCanvas(sw, sh);
  canvas.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);
  bmp.close();
  return { parts: [{ blob: await canvas.convertToBlob({ type: "image/png" }) }], partial: false, dpr: scale, lines: text?.lines };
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
  if (!s) return null; // 撮影中に別のページへ移動した
  if (s.el) {
    s.el.scrollTop = y;
    return { y: Math.floor(s.el.scrollTop) };
  }
  window.scrollTo(0, y);
  const root = document.scrollingElement || document.documentElement;
  return { y: Math.floor(window.scrollY), totalH: Math.max(root.scrollHeight, document.body ? document.body.scrollHeight : 0) };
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

// 他の拡張機能などにファイル名を「download」等へ変えられないよう、保存している間だけ
// この拡張機能のダウンロードにこちらの名前を指定し直す。他のダウンロードには何もしない。
// Chrome はこの受け口を1つしか登録させないので、PNG と PDF を同時に保存するときも1つを共有する。
const savingNames = new Map(); // 保存中のファイル：URL → ファイル名
function nameKeeper(item, suggest) {
  const filename = item.byExtensionId === chrome.runtime.id && (savingNames.get(item.url) || savingNames.get(item.finalUrl));
  if (filename) suggest({ filename, conflictAction: "uniquify" });
  else suggest();
}

async function saveFile(dataUrl, filename, opts = {}) {
  if (dataUrl.length * 0.75 > MAX_SAVE_BYTES + 1000) throw new Error("file too large");
  const ui = chrome.downloads.setUiOptions;
  if (ui && ++uiHolds === 1) await ui({ enabled: false }).catch(() => {});

  savingNames.set(dataUrl, filename);
  if (!chrome.downloads.onDeterminingFilename.hasListener(nameKeeper)) chrome.downloads.onDeterminingFilename.addListener(nameKeeper);
  try {
    const id = await chrome.downloads.download({ url: dataUrl, filename, saveAs: !!opts.saveAs, conflictAction: "uniquify" });
    await waitDownload(id, opts.saveAs ? 600000 : Math.max(15000, dataUrl.length / 3000)); // 保存画面で選んでいる間は長めに待つ
  } finally {
    savingNames.delete(dataUrl);
    if (!savingNames.size) chrome.downloads.onDeterminingFilename.removeListener(nameKeeper);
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

// number：何枚かに分かれたときの番号（1枚だけなら 0）
function buildFilename(folder, siteName, mode, ext = "png", d = new Date(), number = 0) {
  const p = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  const dir = folder ? folder.split(/[\\/]+/).map(cleanName).filter((x) => x && x !== "..").join("/") : "";
  const suffix = mode === "full" ? "_" + t("fullSuffix") : mode === "area" ? "_" + t("areaSuffix") : "";
  const name = `${cleanName(siteName) || "page"}_${stamp}${suffix}${number ? "_" + number : ""}.${ext}`;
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

// しばらく進んでいなければ（alive.at が古ければ）やめる
function withStallLimit(promise, alive, ms) {
  let timer;
  return Promise.race([
    promise.finally(() => clearInterval(timer)),
    new Promise((_, reject) => {
      timer = setInterval(() => { if (Date.now() - alive.at > ms) { clearInterval(timer); reject(new Error("timeout")); } }, 2000);
    })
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
