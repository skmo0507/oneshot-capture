#!/usr/bin/env python3
"""extension/pdf.js の BLANK_FONT を作る（pip install fonttools が必要）。

PDF の文字は透明で、見えるのは画像のほう。文字の形は要らないので、形が空の字だけを持つ小さなフォントを使う。
"""
import base64, io
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib.tables._g_l_y_f import Glyph

fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder([".notdef", "blank"])
fb.setupCharacterMap({0x20: "blank"})
fb.setupGlyf({".notdef": Glyph(), "blank": Glyph()})
fb.setupHorizontalMetrics({".notdef": (1000, 0), "blank": (1000, 0)})
fb.setupHorizontalHeader(ascent=800, descent=-200)
fb.setupNameTable({"familyName": "TabSnapBlank", "styleName": "Regular", "psName": "TabSnapBlank"}, mac=False)
fb.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200)
fb.setupPost(keepGlyphNames=False)
fb.font["head"].created = fb.font["head"].modified = 3881433600  # いつ作っても同じ中身になるように
fb.font.recalcTimestamp = False
out = io.BytesIO()
fb.save(out)
print(base64.b64encode(out.getvalue()).decode())
