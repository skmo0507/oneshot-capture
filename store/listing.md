# ストア掲載情報（Chromeウェブストア / Edgeアドオン）

> ⚠ 画像・説明文・概要に「無料／free」「おすすめ」「最高」「最新」「プレミアム」などの表現は使えません（2026-12-14 に「無料」で一度却下。ポリシー：ステータスやプロモーション情報の虚偽表示）。

申請フォームにそのまま貼り付けられる文面です。

---

## 基本情報

| 項目 | 内容 |
|---|---|
| 名前（自動） | ja：タブスナップ – ワンアクションでスクショ ／ en：OneShot Capture – Screenshot to Clipboard & PNG |
| 概要（自動） | manifest の description が使われます（ja / en とも132文字以内） |
| カテゴリ | 仕事効率化 › ツール（Productivity › Tools） |
| 言語 | 日本語、英語 |
| 公式URL / ホームページ | https://skmo0507.github.io/oneshot-capture/ |
| サポートURL | https://github.com/skmo0507/oneshot-capture/issues |
| プライバシーポリシーURL | https://skmo0507.github.io/oneshot-capture/privacy.html |
| 公開範囲 | 限定公開（Unlisted）。運営者の決定（2026-12-13）。広く公開するときに「公開」へ変える |
| 料金 | 無料 |
| 成人向けコンテンツ | なし |

## 画像

| 種類 | サイズ | ファイル |
|---|---|---|
| ストアアイコン | 128×128 | `extension/icon128.png` |
| スクリーンショット（最大5枚） | 1280×800 | `store/screenshots/ja-1〜5.png`（英語は `en-1〜5.png`） |
| プロモーション用タイル（小） | 440×280 | `store/promo-small-440x280-ja.png` / `-en.png` |
| マーキー（任意） | 1400×560 | `store/promo-marquee-1400x560-ja.png` / `-en.png` |
| Edge用ロゴ | 300×300 | `store/edge-logo-300.png` |

---

## 詳しい説明（日本語）

```
Chromeの今のタブを、1アクションでスクリーンショット。
撮った瞬間、クリップボードとPNGファイルに同時保存します。

■ 撮り方は3通り、どれも1アクション
・ツールバーのボタン → メニューで「表示範囲」「ページ全体」を「範囲を選ぶ」を選択（キー 1 / 2 / 3 でもOK）
・右クリック → 「スクショ：表示範囲」「スクショ：ページ全体」「スクショ：範囲を選ぶ」
・ショートカット → Alt+Shift+S（表示範囲）／ Alt+Shift+F（ページ全体）／ Alt+Shift+A（範囲を選ぶ）
・範囲を選んで撮る：ドラッグで選んだ部分だけを保存

■ 特長
・クリップボードとPNGに同時保存：すぐ貼り付けられて、ファイルも残る（設定でPDF、PNGとPDFの両方も選べる）
・文字を選べるPDF：見た目はそのまま、中の文字を検索・コピーしたり、AIに読ませたりできる
・自動ファイル名：「サイト名_日時.png」で保存。「ダウンロード (12).png」問題とお別れ
・確認画面なし：編集画面もダイアログも出ません。結果はアイコンの小さなマークでわかります
・ページ全体もOK：自動でスクロールして1枚に。固定ヘッダーの重複も防ぎ、チャット画面や管理画面のような中の枠・埋め込みページのスクロールにも対応
・保存先は自由：Finder／エクスプローラーで好きなフォルダを選ぶだけ。保存のたびに場所を選ぶ（デスクトップにも保存できる）設定も
・カスタマイズ：ボタンの動作（メニュー／即撮影）、保存先のオン・オフ、ショートカットを変更可能

■ 完全ローカル・広告なし
撮影した画像は、あなたのパソコンから外に出ません。
外部との通信、アクセス解析、広告は一切ありません。
ソースコードはGitHubで公開しています。
https://github.com/skmo0507/oneshot-capture

■ ご注意
・chrome:// のページとChromeウェブストアはChromeの仕様で撮影できません
・PDFビューアなどでは、ページ全体を選んでも表示範囲のみの保存になります
・クリップボードへのコピーは https のページのみです（http のページではPNG保存のみ）
・ページ全体の撮影は縦方向のみです。チャットや管理画面のように中の枠だけがスクロールする画面では、いちばん大きな枠の中身をつなぎ合わせます。とても長いページも、PNG・PDFそれぞれ1つのファイルで最後まで保存します（高さ約65,000pxを超えると、クリップボードには上の部分だけが入ります）
・Macのショートカットは Option+Shift+S / F です

不具合・ご要望はGitHubのIssuesへお寄せください。
```

## 詳しい説明（English）

```
Screenshot the current Chrome tab in one action — saved to your clipboard and a PNG file at the same time.

■ Three ways, each takes one action
• Toolbar button → pick "Visible area", "Full page" or "Select area" from the menu (or press 1 / 2 / 3)
• Right-click → "Screenshot: visible area" / "Screenshot: full page" / "Screenshot: select area"
• Shortcuts → Alt+Shift+S (visible area) / Alt+Shift+F (full page) / Alt+Shift+A (select area)
• Select area: drag to capture just the part you need

■ Features
• Clipboard + PNG at once: paste right away and keep the file (PDF, or both PNG and PDF, can be chosen in the settings)
• PDF with selectable text: looks exactly like the page, and the text can be searched, copied, or read by AI tools
• Smart file names: "SiteName_date-time.png" — no more "download (12).png"
• No dialogs: no editor, no confirmation. A small badge shows the result
• Full page: scrolls and stitches long pages into one image without repeating sticky headers
• Save where you like: pick a folder on your PC, or choose the location every time
• Customizable: toolbar button behavior (menu / instant), clipboard/file on/off, shortcuts

■ 100% local, no ads
Your screenshots never leave your computer.
No data is sent anywhere — no analytics, no ads.
Open source on GitHub: https://github.com/skmo0507/oneshot-capture

■ Notes
• chrome:// pages and the Chrome Web Store cannot be captured (Chrome restriction)
• On the PDF viewer and similar pages, "full page" saves the visible area only
• Clipboard copy works on https pages only (http pages: PNG file only)
• Full-page capture is vertical only; on chat apps and dashboards that scroll inside a panel, the largest panel's whole content is stitched. Very long pages are saved to the end as one tall PNG or one multi-page PDF (above about 65,000 px only the top part goes to the clipboard)
• On Mac, the shortcuts are Option+Shift+S / F

Bug reports and requests: GitHub Issues.
```

---

## プライバシー（「プライバシーへの取り組み」タブ）

### 単一用途の説明（Single purpose）
```
ja: 表示中のタブのスクリーンショット（表示範囲、ページ全体、または選んだ範囲）を撮影し、クリップボードとファイル（PNG／PDF）に保存すること。
en: Take a screenshot of the current tab (visible area, full page, or a selected area) and save it to the clipboard and a file (PNG or PDF).
```

### 権限が必要な理由（Permission justification）
| 権限 | 記入例（英語で提出するのがおすすめ） |
|---|---|
| activeTab | Used to capture a screenshot of the tab the user explicitly acted on (toolbar button, context menu item, or keyboard shortcut). No access is requested for any other tab or site. |
| scripting | Injected only into the tab the user acted on, to (1) scroll the page and temporarily hide fixed headers for full-page capture, then restore the page, (2) show the overlay for selecting an area, (3) write the screenshot to the clipboard, (4) read the page's og:site_name to name the file, and (5) only when saving as PDF, read the text visible in the captured area (password fields excluded) and write it into the local PDF file as selectable text. Nothing is sent anywhere. |
| downloads | Saves the screenshot as a PNG or PDF file in the user's Downloads folder with a descriptive file name (site name + date/time). While (and only while) a screenshot is being saved, an onDeterminingFilename listener re-applies that file name to the extension's own download so it is not replaced with a generic name; any other download passes through unchanged and nothing about it is stored or sent. The listener is removed as soon as the save finishes. |
| downloads.ui | Temporarily hides the download bubble while a screenshot is being saved, so capturing does not show a dialog every time. It is re-enabled as soon as the save finishes. |
| contextMenus | Adds "Screenshot: visible area", "Screenshot: full page" and "Screenshot: select area" to the right-click menu. |
| storage | Stores the user's settings (toolbar button behavior, save location, folder name, clipboard/file on/off). |
| clipboardWrite | Copies the screenshot the user just took to the clipboard, which is the core function of the extension. Without it, Chrome shows a clipboard permission prompt on every site when the capture is started from the toolbar menu or a keyboard shortcut. The extension only writes; it never reads the clipboard. |
| （権限不要）File System Access | If the user picks a save folder with the folder picker, its handle is kept locally in IndexedDB and used only to write screenshots there. No manifest permission is required. |
| ホスト権限 | なし（使用していません） |
| リモートコード | No, I am not using remote code.（使用していない） |

### データの使用（Data usage）
- 収集するユーザーデータ：**すべてチェックしない**（個人を特定できる情報、健康情報、金融情報、認証情報、個人的な通信、位置情報、ウェブ履歴、ユーザーのアクティビティ、ウェブサイトのコンテンツ、いずれも収集しない）
- 以下3つの開示事項に**すべてチェック**：
  - 承認されている以外の用途で第三者にユーザーデータを販売、転送しない
  - アイテムの中心機能と関係のない目的でユーザーデータを使用、転送しない
  - 信用力を判断する目的または融資目的でユーザーデータを使用、転送しない

---

## 審査担当者へのメモ（Test instructions・任意）
```
No login or setup is required.
1. Open any https page (e.g. https://example.com).
2. Click the toolbar icon and choose "Visible area", "Full page" or "Select area" (or press Alt+Shift+S / Alt+Shift+F / Alt+Shift+A, or use the right-click menu).
3. A PNG is saved to Downloads/TabSnap/ and the image is copied to the clipboard. A ✓ badge appears on the icon.
The extension makes no network requests.
```
