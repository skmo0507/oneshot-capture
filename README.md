<p align="center"><img src="icon.png" width="96" alt=""></p>

<h1 align="center">タブスナップ / OneShot Capture</h1>

<p align="center">
Chromeの今のタブを、1アクションでスクリーンショット。<br>
表示範囲もページ全体も、クリップボードとPNGファイルに同時保存。<br>
<b>完全ローカル処理・外部送信なし・広告なし・無料</b>
</p>

<p align="center">
<a href="https://chromewebstore.google.com/detail/lejgoijdapembnghlphpmifelcldfala"><b>Chromeに追加</b></a> ・ <a href="#インストール">インストール</a> ・ <a href="#english">English</a> ・ <a href="PRIVACY.md">プライバシーポリシー</a>
</p>

---

## できること

| 操作 | 表示範囲 | ページ全体 |
|---|---|---|
| ツールバーのボタン | メニューで選択（キー `1`） | メニューで選択（キー `2`） |
| 右クリック | スクショ：表示範囲 | スクショ：ページ全体 |
| ショートカット | `Alt` + `Shift` + `S` | `Alt` + `Shift` + `F` |

**範囲を選んで撮る**：ボタンのメニューで「範囲を選ぶ」（キー `3`）、右クリック「スクショ：範囲を選ぶ」、または `Alt` + `Shift` + `A`。ドラッグで範囲を選びます（Escでやめる）。

（Macは `Option` + `Shift` + `S` / `F`。他の拡張機能とキーが重なると自動では割り当てられないので、その場合は `chrome://extensions/shortcuts` で設定してください）

- **クリップボードとPNGに同時保存**：撮ったらすぐLINE・Slack・資料に貼り付けられて、ファイルも残る
- **文字を選べるPDFでも保存**：設定で PNG／PDF／両方 を選べます。PDFは見た目そのままで、中の文字を選ぶ・検索する・コピーする・AIに読ませることができます（クリップボードはいつもPNG。とても長いページはPDFの中で何ページかに分かれます）
- **自動ファイル名**：`サイト名_2026-12-04_134700.png`（ページ全体は `_全体` 付き）
- **保存先は自由**：デスクトップなど、PCの好きなフォルダを選んで直接保存（初期設定は `ダウンロード/TabSnap/`）
- **確認画面なし**：編集画面もダイアログも出ません。結果はアイコンの小さなマーク（✓ / △ / ×）でわかります
- **完全ローカル**：画像はあなたのパソコンから出ません。通信・解析・広告は一切なし
- **ボタンの動作は設定で変更可**：メニューで選ぶ／押したら即・表示範囲／押したら即・ページ全体

## インストール

### Chrome ウェブストア（おすすめ）
**[タブスナップを Chrome に追加する](https://chromewebstore.google.com/detail/lejgoijdapembnghlphpmifelcldfala)**

更新は自動で届きます。新しい機能は、ストアの審査が終わってから入ります（それまでは下の手動インストールのほうが新しいことがあります）。

### 手動インストール（開発者モード）
1. このページ上部の緑の **Code** ボタン →「Download ZIP」でダウンロードして解凍
2. Chromeで `chrome://extensions` を開き、右上の「デベロッパーモード」をオン
3. 「パッケージ化されていない拡張機能を読み込む」→ 解凍した中の **`extension`** フォルダを選択
4. パズルアイコンからピン留め

**読み込んだフォルダは、移動したり削除したりしないでください。** Chromeは手動で入れた拡張機能を、毎回そのフォルダから読みます。無くなると、アイコンを押したときに「ファイルにアクセスできませんでした（ERR_FILE_NOT_FOUND）」と出ます。

#### うっかり消さない場所に入れる（Mac）
「ターミナル」に次の1行を貼ると、ふだんFinderに出てこない場所に最新版が入ります。

```
D="$HOME/Library/Application Support/OneShotCapture"; mkdir -p "$D" && curl -fsSL https://github.com/skmo0507/oneshot-capture/archive/refs/heads/main.tar.gz | tar -xzf - --strip-components=1 -C "$D" && echo OK
```

`chrome://extensions` の「パッケージ化されていない拡張機能を読み込む」を押し、フォルダを選ぶ画面で `command` + `shift` + `G` を押して、次を貼り付けて開きます。

```
~/Library/Application Support/OneShotCapture/extension
```

新しい版にするときは、同じ1行をもう一度貼り、`chrome://extensions` でタブスナップの更新ボタン（↻）を押します。

## 設定
拡張機能のアイコンを右クリック →「オプション」。

## 複数のパソコンで使うとき
- Chromeウェブストアから入れた場合：Chromeの同期（拡張機能）がオンなら、同じGoogleアカウントの他のパソコンにも自動で入ります。ボタンの動作などの設定も同期されます。
- 保存場所に選んだフォルダは、パソコンごとに選び直してください（フォルダはパソコンごとに違うため同期されません）。
- 手動インストール（デベロッパーモード）の場合は同期されないので、パソコンごとに入れてください。
ショートカットの変更は `chrome://extensions/shortcuts` から。

## 好きなフォルダに保存するとき
**デスクトップに確認なしで直接保存したいとき**は、設定の「ダウンロード先の中に『TabSnap』フォルダを作って保存する」をオフにし、Chromeの設定でダウンロード先をデスクトップにします（設定画面の「Chromeのダウンロード先を変える」から開けます。ほかのダウンロードもデスクトップに保存されるようになります）。

毎回場所を選びたいときは、設定の **「保存のたびに場所を選ぶ」** をオンにすると、撮るたびにChromeの保存画面が出て、デスクトップを選べます。

決まったフォルダに毎回自動で保存したいときは、設定の「保存場所」で **場所を変える…** を押し、Finder（Windowsはエクスプローラー）でフォルダを選ぶだけです。「ダウンロードに戻す」で初期設定（ダウンロード › TabSnap）に戻せます。
なお、Chromeの決まりで **デスクトップ・書類・ダウンロードそのものは選べません**（「システムファイルが含まれている」と表示されます）。選択画面の「新規フォルダ」で中にフォルダ（例：デスクトップ › スクショ）を作って、それを選んでください。Chromeを再起動すると書き込み許可が切れることがあります。その場合、ツールバーのメニューから撮影すると許可を確認し直します。右クリックやショートカットで撮影したときは、ダウンロードフォルダの `TabSnap` に保存してアイコンに△を表示します（設定画面の「許可する」でも許可し直せます）。

## できないこと
- `chrome://` のページとChromeウェブストアは、Chromeの仕様で撮影できません
- PDFビューアなどスクリプトを動かせないページでは、ページ全体を選んでも表示範囲だけを保存します（クリップボードへのコピーもできません）
- クリップボードへのコピーは https のページ（と localhost）のみ。http のページではPNG保存だけになります
- ページ全体の撮影は縦方向のみで、横に長いページは画面の幅で切れます。チャットや管理画面のように「ページの中の枠」だけがスクロールする画面では、いちばん大きな枠を自動で見つけて、その中身をつなぎ合わせます（枠が複数あるときは最大の1つだけ。地図のようにスクロールしない画面は表示範囲になります）
- PDFで選べるのは、ページに文字として書かれている部分だけです。画像の中の文字、別サイトの埋め込みの中、複数行の入力欄、絵として描かれた画面（Googleドキュメントなど）の文字は選べません
- 長いページも最後まで撮り、PNGは縦に長い1枚、PDFは1つのファイル（中でページを分けます）にまとめて保存します。高さが約65,000px（画面倍率込み）を超えると、クリップボードには上の部分だけが入り、アイコンに△を表示します。PNGが200MBを超えるときだけ、何枚かに分けて保存します（`_1`、`_2` …）。長いページの撮影中はアイコンに進み具合（%）が出ます（撮影は約4分まで。超えたらそこまでを保存して△を表示します）
- 「ページ全体」の撮影中に別のタブへ切り替えると一時停止し、元のタブに戻ると続きから自動で再開します（Chromeの仕様で、画面に出ていないタブは撮れないため）。止まっている間も、ほかのタブを撮影できます。30分戻らないとき、タブを閉じたとき、別のページへ移動したときは、そこまでを保存します
- アドレスバーに入力中にショートカットを押すと、クリップボードへのコピーができないことがあります（PNG保存はされます）

## 開発
```
extension/   拡張機能本体（このフォルダをそのまま読み込めます）
index.html / privacy.html   紹介ページ・プライバシーポリシー（GitHub Pages、ルートから公開）
store/       ストア掲載用の説明文・画像
scripts/     配布用zipの作成スクリプト
```
配布用zipの作成：`./scripts/build.sh`

不具合・要望は [Issues](../../issues) へどうぞ。

## ライセンス
[MIT](LICENSE) © 2026 KT

---

## English

**OneShot Capture** takes a screenshot of the current Chrome tab in one action — visible area or full page — and saves it to your **clipboard and a PNG file at the same time**. 100% local, no data sent anywhere, no ads, free.

| Action | Visible area | Full page |
|---|---|---|
| Toolbar button | Pick from menu (key `1`) | Pick from menu (key `2`) |
| Right-click | Screenshot: visible area | Screenshot: full page |
| Shortcut | `Alt` + `Shift` + `S` | `Alt` + `Shift` + `F` |

(On Mac: `Option` + `Shift` + `S` / `F`. If a shortcut clashes with another extension, Chrome leaves it unassigned — set it at `chrome://extensions/shortcuts`.)

- Automatic file names: `SiteName_2026-12-04_134700.png` (`_full` for full-page)
- Save to any folder on your PC (e.g. Desktop) via a folder picker — default is `Downloads/TabSnap/`
- Save as PDF with selectable text (choose PNG / PDF / both in the settings): looks exactly like the page, and the text can be searched, copied, or read by AI tools
- No editor, no confirmation dialogs — a small badge (✓ / △ / ×) shows the result
- The toolbar button can be set to show a menu, or to capture instantly

**Install:** [Add to Chrome from the Chrome Web Store](https://chromewebstore.google.com/detail/lejgoijdapembnghlphpmifelcldfala) (updates arrive automatically, once each version passes the store review). To install the latest version manually, click **Code → Download ZIP**, unzip, and load the **`extension`** folder at `chrome://extensions` with Developer mode on.

**Limitations:** `chrome://` pages and the Chrome Web Store can't be captured. On pages where scripts can't run (e.g. the PDF viewer), "full page" falls back to the visible area and clipboard copy is unavailable. Clipboard copy works on https pages only. In PDFs, text inside images, cross-site embeds, multi-line input boxes and canvas-drawn apps (e.g. Google Docs) is not selectable. Full-page capture is vertical only and wide pages are cut at the window width. On apps that scroll inside an inner panel (chats, dashboards), the largest scrolling panel is detected and its whole content is stitched. Long pages are saved to the end as one tall PNG or one multi-page PDF; above about 65,000 px (including screen scaling) only the top part goes to the clipboard, and PNGs over 200 MB are split. Switching tabs pauses a full-page capture; it resumes where it left off when you come back (within 30 minutes).

[Privacy Policy](PRIVACY.md) · [MIT License](LICENSE) © 2026 KT
