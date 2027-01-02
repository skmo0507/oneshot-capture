// PDF に「選べる文字」を入れるために、画面に写っている文字とその位置を読み取る。
// pageCollectText はページ内（拡張機能専用の隔離環境）で実行される。読み取った文字は PDF に書くだけで、ほかには使わない。
//
// regions：文字を拾う範囲 [{ l, t, r, b, dx, dy }]（画面座標。dx, dy を足すと出力画像での位置）。null なら画面全体。
// finish：true なら、これまでに拾った文字をページの中の順番に並べて返す。false ならページ側にためておく（全体撮影で何回かに分けて拾う）。
// 返す値：{ viewW, lines: [{ x, top, base, h, text: [文字…], w: [幅…] }] }（CSS の px）
function pageCollectText(regions, finish) {
  const store = (window.__tabsnapText = window.__tabsnapText || { lines: [] });
  const deadline = performance.now() + 4000; // とても重いページで止まらないように
  if (!regions) regions = [{ l: 0, t: 0, r: innerWidth, b: innerHeight, dx: 0, dy: 0 }];
  const TEXT_INPUTS = ["text", "search", "email", "url", "tel", "number", "submit", "button", "reset"]; // パスワードは入れない

  // 見た目どおりの親（shadow DOM をまたぐ）
  const up = (n) => n.assignedSlot || n.parentElement || (n.parentNode && n.parentNode.host) || null;
  const shadowOf = (el) => {
    try { return chrome.dom.openOrClosedShadowRoot(el); } catch (_) { return el.shadowRoot || null; }
  };
  const childrenOf = (el) => {
    const root = shadowOf(el);
    if (root) return root.childNodes;
    if (el.localName === "slot") {
      const assigned = el.assignedNodes();
      if (assigned.length) return assigned;
    }
    return el.childNodes;
  };

  // ---- 1つの文書（ページ本体・同じサイトの iframe）を読む。ox, oy：その文書の左上の画面上の位置 ----
  const readDoc = (doc, ox, oy, frameClip, depth) => {
    const view = doc.defaultView;
    const range = doc.createRange();
    const styles = new Map(), clips = new Map(), shown = new Map(), ascents = new Map();
    const styleOf = (el) => { let c = styles.get(el); if (!c) styles.set(el, (c = view.getComputedStyle(el))); return c; };
    const isShown = (el) => {
      let v = shown.get(el);
      if (v === undefined) shown.set(el, (v = el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })));
      return v;
    };
    // 親の枠（overflow）で切り取られて見えない文字を除くための、見える範囲
    const clipOf = (el) => {
      if (!el || el === doc.body || el === doc.documentElement) return frameClip;
      const hit = clips.get(el);
      if (hit) return hit;
      const cs = styleOf(el);
      let parent = up(el);
      if (cs.position === "fixed") parent = null;
      else if (cs.position === "absolute") {
        while (parent && styleOf(parent).position === "static" && styleOf(parent).transform === "none") parent = up(parent);
      }
      let c = clipOf(parent);
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
        if (cs.display !== "inline" && cs.display !== "contents") {
          const r = el.getBoundingClientRect();
          c = { l: Math.max(c.l, r.left), t: Math.max(c.t, r.top), r: Math.min(c.r, r.right), b: Math.min(c.b, r.bottom) };
        }
      }
      clips.set(el, c);
      return c;
    };
    // 文字の上端から下端のうち、ベースラインがどこにあるか（0〜1）
    const ascentOf = (el) => {
      const font = styleOf(el).font;
      let a = ascents.get(font);
      if (a === undefined) {
        a = 0.8;
        try {
          const ctx = (readDoc.ctx = readDoc.ctx || document.createElement("canvas").getContext("2d"));
          ctx.font = font;
          const m = ctx.measureText("あg");
          a = m.fontBoundingBoxAscent / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) || 0.8;
        } catch (_) {}
        ascents.set(font, a);
      }
      return a;
    };
    // ほかの物（固定のヘッダーやポップアップ）の下に隠れているか
    const isCovered = (el, x, y) => {
      if (styleOf(el).pointerEvents === "none") return false; // 調べられない
      const root = el.getRootNode();
      let top = (root.elementFromPoint ? root : doc).elementFromPoint(x, y);
      if (!top) return false;
      const ancestors = new Set();
      for (let a = el; a; a = up(a)) ancestors.add(a);
      for (; top && !ancestors.has(top); top = up(top)) {
        if (/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(top.tagName)) return true;
        const cs = styleOf(top);
        const m = /^rgba?\(([^)]+)\)$/.exec(cs.backgroundColor);
        const alpha = m ? (m[1].split(/[,/]/).length > 3 ? parseFloat(m[1].split(/[,/]/)[3]) : 1) : 0;
        if (alpha > 0.9 && parseFloat(cs.opacity) > 0.9) return true;
      }
      return false;
    };
    const regionAt = (x, y) => regions.find((g) => x >= g.l && x < g.r && y >= g.t && y < g.b);

    let line = null;
    const flush = () => {
      const c = line;
      line = null;
      if (!c) return;
      while (c.text.length && c.text[c.text.length - 1] === " ") { c.text.pop(); c.w.pop(); }
      if (!c.text.length) return;
      const width = c.w.reduce((a, b) => a + b, 0);
      if (isCovered(c.el, c.x + width / 2, c.top + c.h / 2)) return;
      store.lines.push({
        node: c.node, off: c.off, text: c.text, w: c.w, h: c.h,
        x: c.x + ox + c.g.dx, top: c.top + oy + c.g.dy, base: c.top + oy + c.g.dy + c.h * ascentOf(c.el)
      });
    };
    // 1文字を、いまの行につなぐ（離れていたり行が変わったりしたら新しい行にする）
    const put = (node, off, el, ch, r, clip) => {
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      const g = cx >= clip.l && cx <= clip.r && cy >= clip.t && cy <= clip.b ? regionAt(cx + ox, cy + oy) : null;
      if (!g) { flush(); return; }
      if (line && (line.g !== g || Math.abs(r.top - line.top) > line.h / 2 || Math.abs(r.left - line.end) > line.h / 2)) flush();
      if (!line) {
        if (ch === " ") return;
        line = { node, off, el, g, x: r.left, top: r.top, h: r.bottom - r.top, end: r.left, text: [], w: [] };
      }
      line.text.push(ch);
      line.w.push(r.right - line.end);
      line.end = r.right;
    };

    const readText = (node, el) => {
      if (!/\S/.test(node.data) || !isShown(el)) return;
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (!box.width || !box.height) return;
      if (!regions.some((g) => box.right + ox > g.l && box.left + ox < g.r && box.bottom + oy > g.t && box.top + oy < g.b)) return;
      const clip = clipOf(el);
      let i = 0;
      for (const ch of node.data) {
        range.setStart(node, i);
        range.setEnd(node, i + ch.length);
        const space = /\s/.test(ch);
        let r = null;
        for (const q of range.getClientRects()) if (q.width > 0 && q.height > 0) r = q;
        if (r) put(node, i, el, space ? " " : ch, r, clip);
        else if (!space && line && line.node === node) line.text[line.text.length - 1] += ch; // 濁点や絵文字の続きなど、幅のない文字
        i += ch.length;
      }
      flush();
    };

    // 入力欄・選択欄に見えている文字
    const readField = (el) => {
      const text = el.tagName === "SELECT" ? (el.selectedOptions[0] ? el.selectedOptions[0].text : "")
        : TEXT_INPUTS.includes(el.type) ? el.value : "";
      if (!text.trim() || !isShown(el)) return;
      const r = el.getBoundingClientRect(), cs = styleOf(el), px = (v) => parseFloat(v) || 0;
      if (!r.width || !r.height) return;
      ascentOf(el); // 文字の幅を測る道具を用意する
      if (!readDoc.ctx) return;
      readDoc.ctx.font = cs.font;
      const chars = Array.from(text), h = px(cs.fontSize) * 1.3;
      const left = r.left + px(cs.borderLeftWidth) + px(cs.paddingLeft), right = r.right - px(cs.borderRightWidth) - px(cs.paddingRight);
      const total = readDoc.ctx.measureText(text).width;
      let x = cs.textAlign === "center" ? Math.max(left, (left + right - total) / 2) : left;
      const top = (r.top + r.bottom - h) / 2, clip = clipOf(el);
      for (const ch of chars) {
        const w = readDoc.ctx.measureText(ch).width;
        if (x + w > right + 1) break;
        put(el, 0, el, /\s/.test(ch) ? " " : ch, { left: x, right: x + w, top, bottom: top + h }, clip);
        x += w;
      }
      flush();
    };

    const walk = (el) => {
      if (performance.now() > deadline) return;
      if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA|OPTION)$/.test(el.tagName)) return;
      if (el.tagName === "INPUT" || el.tagName === "SELECT") { readField(el); return; }
      if (el.tagName === "IFRAME" || el.tagName === "FRAME") {
        let inner = null;
        try { inner = el.contentDocument; } catch (_) {}
        if (!inner || !inner.documentElement || depth >= 2 || !isShown(el)) return;
        const r = el.getBoundingClientRect(), c = clipOf(el);
        const x = r.left + el.clientLeft, y = r.top + el.clientTop;
        readDoc(inner, ox + x, oy + y, {
          l: Math.max(0, c.l - x), t: Math.max(0, c.t - y),
          r: Math.min(el.clientWidth, c.r - x), b: Math.min(el.clientHeight, c.b - y)
        }, depth + 1);
        return;
      }
      for (const n of childrenOf(el)) {
        if (n.nodeType === 3) readText(n, el.localName === "slot" && n.parentElement ? n.parentElement : el);
        else if (n.nodeType === 1) walk(n);
      }
    };
    if (doc.body) walk(doc.body);
  };

  if (regions.length) readDoc(document, 0, 0, { l: 0, t: 0, r: innerWidth, b: innerHeight }, 0);
  if (!finish) return null;

  // ページの中の順番（読む順番）に並べる。何回かに分けて拾っても、段組みやサイドバーの文章が途中で混ざらない
  const order = new Map();
  const number = (el) => {
    order.set(el, order.size);
    let inner = null;
    if (el.tagName === "IFRAME" || el.tagName === "FRAME") { try { inner = el.contentDocument && el.contentDocument.body; } catch (_) {} }
    if (inner) number(inner);
    else for (const n of childrenOf(el)) { if (n.nodeType === 1) number(n); else if (n.nodeType === 3) order.set(n, order.size); }
  };
  if (document.body) number(document.body);
  let last = 0;
  const lines = store.lines;
  lines.forEach((c, i) => {
    const o = order.get(c.node);
    c.order = o === undefined ? last : (last = o); // スクロールで消えた要素は、直前に拾った文字の続きとみなす
    c.seq = i;
  });
  lines.sort((a, b) => a.order - b.order || (a.node === b.node ? a.off - b.off : 0) || a.seq - b.seq);
  delete window.__tabsnapText;
  return { viewW: innerWidth, lines: lines.map(({ x, top, base, h, text, w }) => ({ x, top, base, h, text, w })) };
}
