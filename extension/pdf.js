// PNG を PDF にする（外部の部品を使わず、ブラウザの中だけで作る）。
// 見えるのは画像で、その上に透明な文字を同じ位置に重ねる。文字を選ぶ・検索する・コピーする・AI に読ませることができる。

// 透明な文字に使う、形が空の小さなフォント（scripts/make-blank-font.py で作ったもの）
const BLANK_FONT = "AAEAAAAKAIAAAwAgT1MvMkUARaQAAAEoAAAAYGNtYXAADABzAAABkAAAADRnbHlmAAAAAAAAAcwAAAABaGVhZC3KNOAAAACsAAAANmhoZWEDIgMiAAAA5AAAACRobXR4A+gAAAAAAYgAAAAGbG9jYQAAAAAAAAHEAAAABm1heHAAAwACAAABCAAAACBuYW1lA6wQagAAAdAAAABQcG9zdAADAAAAAAIgAAAAIAABAAAAAQAAqnOAPl8PPPUAAwPoAAAAAOdZ+gAAAAAA51n6AAAAAAAAAAAAAAAAAwACAAAAAAAAAAEAAAMg/zgAAAPoAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAEAAAACAAAAAAAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwPoAZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAPz8/PwAAACAAIAMg/zgAAAMgAMgAAAAAAAAAAAAAAAAAAAAgAAAD6AAAAAAAAAAAAAIAAAADAAAAFAADAAEAAAAUAAQAIAAAAAQABAABAAAAIP//AAAAIP///+EAAQAAAAAAAAAAAAAAAAAAAAAAAAADACoAAwABBAkAAQAYAAAAAwABBAkAAgAOABgAAwABBAkABgAYAAAAVABhAGIAUwBuAGEAcABCAGwAYQBuAGsAUgBlAGcAdQBsAGEAcgADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

// 縦に長い画像は、PDF の1ページの上限（約5m＝14400pt）を超えないよう、何ページかに分ける。
// parts：画像 [{ blob, y, w, h }]。とても長いページは何枚かに分かれていて、y はつなげたときの上端（画像の px）。1枚だけなら blob だけでよい
// dpr：画面の拡大率（Retina なら 2）。分からないときは、画像の幅と画面の幅（cssWidth）から求める
// lines：pageCollectText が返した文字（CSS の px）。無ければ画像だけの PDF になる
async function partsToPdfDataUrl(parts, dpr, cssWidth, lines = []) {
  const images = parts.map((p) => ({ ...p }));
  const open = async (p) => (p.bmp = p.bmp || (await createImageBitmap(p.blob)));
  if (images.length === 1) { const b = await open(images[0]); Object.assign(images[0], { y: 0, w: b.width, h: b.height }); }
  const width = images[0].w, height = images.reduce((a, p) => Math.max(a, p.y + p.h), 0);
  if (!dpr) dpr = cssWidth ? Math.max(1, width / cssWidth) : 1;
  const ptPerPx = 0.75 / dpr;                         // 画面の 1px（CSS）＝ 0.75pt
  const maxSlicePx = Math.floor(14000 / ptPerPx);     // 1ページに入れる高さ（画像の px）
  const font = pdfTextFont();
  const pages = [];
  for (let y = 0; y < height;) {
    const h = y + maxSlicePx >= height ? height - y : pdfPageBreak(lines, dpr, y + maxSlicePx) - y;
    const c = new OffscreenCanvas(width, h);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, h); // JPEG は透明を持てないので白で埋める
    for (const p of images) {
      if (p.y >= y + h || p.y + p.h <= y) continue;
      ctx.drawImage(await open(p), 0, p.y - y);
      if (p.y + p.h <= y + h) { p.bmp.close(); p.bmp = null; } // 使い終わった画像はすぐ片付ける
    }
    const jpg = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.92 })).arrayBuffer());
    const inPage = lines.filter((l) => { const mid = (l.top + l.h / 2) * dpr; return mid >= y && mid < y + h; });
    pages.push({ jpg, w: width, h, text: pdfTextLayer(inPage, font, h * ptPerPx, y / dpr) });
    y += h;
  }

  const enc = new TextEncoder();
  const chunks = [];
  let length = 0;
  const offsets = [];
  const push = (data) => { const b = typeof data === "string" ? enc.encode(data) : data; chunks.push(b); length += b.length; };
  const obj = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); body(); push("\nendobj\n"); };
  const stream = (dict, data) => { push(`<< ${dict} /Length ${data.length} >>\nstream\n`); push(data); push("\nendstream"); };
  const packed = async (data) => // 圧縮した中身
    new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());

  const hasText = font.glyphs.length > 0;
  // 1: カタログ、2: ページの一覧、そのあと 1ページにつき 3つ（ページ・中身・画像）、最後に文字のフォント
  const pageIds = pages.map((_, i) => 3 + i * 3);
  const fontId = 3 + pages.length * 3;
  push("%PDF-1.5\n");
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // 中身がバイナリだと知らせる行
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${pageIds.map((id) => id + " 0 R").join(" ")}] /Count ${pages.length} >>`));
  for (const [i, pg] of pages.entries()) {
    const id = pageIds[i];
    const W = (pg.w * ptPerPx).toFixed(2), H = (pg.h * ptPerPx).toFixed(2);
    const content = await packed(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q\n${pg.text}`);
    const fontRes = hasText ? ` /Font << /F0 ${fontId} 0 R >>` : "";
    obj(id, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${id + 2} 0 R >>${fontRes} >> /Contents ${id + 1} 0 R >>`));
    obj(id + 1, () => stream("/Filter /FlateDecode", content));
    obj(id + 2, () => stream(`/Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, pg.jpg));
  }
  let total = fontId;
  if (hasText) {
    const file = Uint8Array.from(atob(BLANK_FONT), (c) => c.charCodeAt(0));
    const gids = new Uint8Array((font.glyphs.length + 1) * 2).map((_, i) => i % 2); // どの文字も、空の字（1番）で描く
    const [fontFile, gidMap, toUnicode] = [await packed(file), await packed(gids), await packed(pdfToUnicode(font.glyphs))];
    obj(fontId, () => push(`<< /Type /Font /Subtype /Type0 /BaseFont /TabSnapBlank /Encoding /Identity-H /DescendantFonts [${fontId + 1} 0 R] /ToUnicode ${fontId + 5} 0 R >>`));
    obj(fontId + 1, () => push(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /TabSnapBlank /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${fontId + 2} 0 R /DW 1000 /W [1 [${font.glyphs.map((g) => g.w).join(" ")}]] /CIDToGIDMap ${fontId + 4} 0 R >>`));
    obj(fontId + 2, () => push(`<< /Type /FontDescriptor /FontName /TabSnapBlank /Flags 4 /FontBBox [0 -200 1000 800] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 800 /StemV 80 /FontFile2 ${fontId + 3} 0 R >>`));
    obj(fontId + 3, () => stream(`/Filter /FlateDecode /Length1 ${file.length}`, fontFile));
    obj(fontId + 4, () => stream("/Filter /FlateDecode", gidMap));
    obj(fontId + 5, () => stream("/Filter /FlateDecode", toUnicode));
    total = fontId + 6;
  }
  const xref = length;
  let table = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let n = 1; n < total; n++) table += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
  push(table);
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let pos = 0;
  for (const b of chunks) { out.set(b, pos); pos += b.length; }
  let bin = "";
  for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
  return "data:application/pdf;base64," + btoa(bin);
}

// ページの切れ目（画像の px）。文字の行の途中で切れないよう、limit から少し上までの間で、行と行のすき間を探す
function pdfPageBreak(lines, dpr, limit) {
  const near = lines.map((l) => [l.top * dpr, (l.top + l.h) * dpr]).filter(([t, b]) => b > limit - 400 * dpr && t < limit);
  let y = limit;
  for (let hit; (hit = near.find(([t, b]) => t < y && b > y)) && y > limit - 400 * dpr;) y = Math.floor(hit[0]);
  return y > limit - 400 * dpr ? y : limit; // すき間が無ければ、そのまま切る
}

// 使った文字に番号を付ける。同じ文字でも幅が違えば別の番号にして、画像の文字と選ぶ範囲をぴったり合わせる
function pdfTextFont() {
  const ids = new Map(), glyphs = [];
  return {
    glyphs,
    id(text, w) {
      const key = w + "|" + text;
      let id = ids.get(key);
      if (!id && glyphs.length < 65000) { glyphs.push({ text, w }); ids.set(key, (id = glyphs.length)); }
      return id || 0;
    }
  };
}

// 透明な文字（3 Tr）を並べる PDF の命令。pageH：ページの高さ（pt）、offsetY：このページの上端（CSS の px）
function pdfTextLayer(lines, font, pageH, offsetY) {
  if (!lines.length) return "";
  const PT = 0.75, hex = (n) => n.toString(16).padStart(4, "0");
  let s = "BT\n3 Tr\n";
  for (const l of lines) {
    let codes = "", x = 0, drawn = 0;
    l.text.forEach((ch, i) => {
      x += l.w[i];
      const w = Math.max(0, Math.round((x / l.h) * 100) * 10 - drawn); // 1/100 字きざみ。端数は次の文字に回す
      drawn += w;
      codes += hex(font.id(ch, w));
    });
    s += `/F0 ${(l.h * PT).toFixed(2)} Tf 1 0 0 1 ${(l.x * PT).toFixed(2)} ${(pageH - (l.base - offsetY) * PT).toFixed(2)} Tm <${codes}> Tj\n`;
  }
  return s + "ET\n";
}

// 番号 → 文字（Unicode）の対応表。コピーや読み取りのときに使われる
function pdfToUnicode(glyphs) {
  const hex = (n) => n.toString(16).padStart(4, "0");
  const utf16 = (t) => Array.from({ length: t.length }, (_, i) => hex(t.charCodeAt(i))).join("");
  let s = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n" +
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n" +
    "1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n";
  for (let i = 0; i < glyphs.length; i += 100) {
    const part = glyphs.slice(i, i + 100);
    s += `${part.length} beginbfchar\n${part.map((g, j) => `<${hex(i + j + 1)}> <${utf16(g.text)}>`).join("\n")}\nendbfchar\n`;
  }
  return s + "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n";
}
