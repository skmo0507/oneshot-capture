// 縦に分けて撮った PNG を、1枚の縦長の PNG につなげる（background.js から importScripts で使う）。
// Canvas には高さの上限があるが、PNG の形式にはほぼ無い。そこで画像として描き直さず、
// 中のデータ（圧縮をほどいた「行」の並び）を上から順につないで、圧縮し直す。

// parts：上から順の画像 [{ blob }]。幅と色の形式は同じであること
async function joinPngs(parts) {
  const images = [];
  for (const p of parts) images.push(await pngRead(p.blob));
  const { width, head } = images[0];
  if (images.some((m) => m.width !== width || m.head.some((v, i) => v !== head[i]))) throw new Error("png: parts differ");
  const [depth, colorType, , , interlace] = head;
  const bpp = { 2: 3, 6: 4 }[colorType]; // 1画素のバイト数（RGB / RGBA）
  if (depth !== 8 || !bpp || interlace) throw new Error("png: unsupported format");
  const rowLen = width * bpp + 1;        // 行の先頭の1バイトは「フィルター」の種類

  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, images.reduce((a, m) => a + m.height, 0));
  ihdr.set(head, 8);
  const out = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...pngChunk("IHDR", ihdr)];

  const packer = new CompressionStream("deflate");
  const feed = (async () => {
    const writer = packer.writable.getWriter();
    try {
      for (const m of images) {
        let first = new Uint8Array(rowLen), got = 0, total = 0;
        const reader = new Blob(m.idat).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
        for (let r; !(r = await reader.read()).done;) {
          let data = r.value;
          total += data.length;
          if (got < rowLen) { // 各画像の1行目だけ、上の行に頼らない形に直す（つなぐと「上の行」が前の画像の最後の行に変わるため）
            const n = Math.min(rowLen - got, data.length);
            first.set(data.subarray(0, n), got);
            got += n;
            data = data.subarray(n);
            if (got === rowLen) { pngPlainFirstRow(first, bpp); await writer.write(first); }
          }
          if (data.length) await writer.write(data);
        }
        if (total !== rowLen * m.height) throw new Error("png: broken data");
      }
      await writer.close();
    } catch (e) {
      await writer.abort(e).catch(() => {});
      throw e;
    }
  })();
  const drain = (async () => {
    const reader = packer.readable.getReader();
    let held = [], size = 0;
    const flush = () => { if (size) out.push(...pngChunk("IDAT", ...held)); held = []; size = 0; };
    for (let r; !(r = await reader.read()).done;) {
      held.push(r.value);
      size += r.value.length;
      if (size > 1 << 20) flush();
    }
    flush();
  })();
  await Promise.all([feed, drain]);
  out.push(...pngChunk("IEND"));
  return new Blob(out, { type: "image/png" });
}

// PNG から、大きさ・形式・画像のデータ（IDAT）の場所を読み取る
async function pngRead(blob) {
  const idat = [];
  let width, height, head;
  for (let pos = 8; pos < blob.size;) {
    const v = new DataView(await blob.slice(pos, pos + 8).arrayBuffer());
    const len = v.getUint32(0), type = v.getUint32(4);
    const body = blob.slice(pos + 8, pos + 8 + len);
    if (type === 0x49484452) { // IHDR
      const b = new Uint8Array(await body.arrayBuffer());
      const d = new DataView(b.buffer);
      width = d.getUint32(0); height = d.getUint32(4); head = b.slice(8);
    } else if (type === 0x49444154) idat.push(body); // IDAT
    pos += len + 12;
  }
  if (!head || !idat.length) throw new Error("png: not a png");
  return { width, height, head, idat };
}

// 1行目のフィルターを外して、そのままの値にする（上の行はすべて 0 とみなす決まり）
function pngPlainFirstRow(row, bpp) {
  const filter = row[0];
  for (let i = 1 + bpp; i < row.length; i++) {
    if (filter === 1 || filter === 4) row[i] += row[i - bpp];  // 左の値との差（4 も、上が 0 なら左と同じ）
    else if (filter === 3) row[i] += row[i - bpp] >> 1;        // 左と上の平均との差
  }
  row[0] = 0;
}

function pngChunk(type, ...data) {
  const head = new Uint8Array(8);
  const view = new DataView(head.buffer);
  view.setUint32(0, data.reduce((a, d) => a + d.length, 0));
  for (let i = 0; i < 4; i++) head[4 + i] = type.charCodeAt(i);
  let crc = pngCrc(0xffffffff, head.subarray(4));
  for (const d of data) crc = pngCrc(crc, d);
  const tail = new Uint8Array(4);
  new DataView(tail.buffer).setUint32(0, ~crc >>> 0);
  return [head, ...data, tail];
}

const PNG_CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function pngCrc(crc, bytes) {
  for (let i = 0; i < bytes.length; i++) crc = PNG_CRC[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return crc;
}
