# プライバシーポリシー / Privacy Policy

最終更新日 / Last updated: 2026-12-05

## 日本語

「タブスナップ（OneShot Capture）」（以下「本拡張機能」）は、個人情報やその他のユーザーデータを**一切収集・送信しません**。

- 撮影した画像は、お使いのコンピューター上でのみ処理され、ダウンロードフォルダへの保存とクリップボードへのコピーにだけ使われます。
- 本拡張機能は外部のサーバーと通信しません。アクセス解析、広告、トラッキングは含まれていません。
- 「好きなフォルダ」を保存先に選んだ場合、そのフォルダへの書き込み権限（フォルダの参照情報）はお使いのブラウザ内（IndexedDB）にだけ保存され、外部には送信されません。本拡張機能が読み書きするのは、選ばれたフォルダへの画像の保存と、同じ名前のファイルがあるかの確認だけです。
- 保存される設定（ボタンの動作、保存先、保存フォルダ名、保存先のオン・オフ）は、Chromeの拡張機能用ストレージに保存されます。Chromeの同期を有効にしている場合は、Google アカウントを通じてお使いの他のパソコンと同期されることがあります。開発者がこの設定を見ることはできません。
- ページの名前（`og:site_name`）とアドレスは、ファイル名を付けるためにその場で読み取るだけで、記録・送信はしません。
- PDF で保存するときだけ、撮影した範囲に見えている文字（パスワード欄は除く）を読み取り、選べる文字として PDF ファイルの中に書き込みます。文字が入るのはお使いのパソコンに保存される PDF だけで、ほかには記録・送信しません。

### 権限の使い道
| 権限 | 使い道 |
|---|---|
| activeTab | ボタン・右クリック・ショートカットで操作したタブだけを撮影するため |
| scripting | ページ全体撮影時のスクロール、クリップボードへのコピー、サイト名の取得、PDF に入れる文字の読み取りのため（操作したタブのみ） |
| downloads | 画像をファイル（PNG／PDF）として保存し、ファイル名を指定するため（保存している間だけ、この拡張機能の保存ファイルの名前を指定し直します。ほかのダウンロードは変更せず、記録・送信もしません） |
| downloads.ui | 保存のたびにダウンロード表示が出ないようにするため |
| contextMenus | 右クリックメニューに撮影項目を追加するため |
| storage | 設定を保存するため |
| clipboardWrite | 撮影した画像をクリップボードにコピーするため（書き込みだけ。クリップボードの中身を読み取ることはありません） |

ソースコードはすべて公開しています： https://github.com/skmo0507/oneshot-capture

お問い合わせ：GitHub の Issues からお願いします。 https://github.com/skmo0507/oneshot-capture/issues

## English

OneShot Capture ("the extension") **does not collect or transmit any personal information or user data**.

- Screenshots are processed only on your computer and are used solely to save a file to your Downloads folder and to copy the image to your clipboard.
- The extension never communicates with any external server. It contains no analytics, ads, or tracking.
- If you choose "Any folder" as the save location, the access handle for that folder is kept only in your browser (IndexedDB) and is never sent anywhere. The extension only writes images to that folder and checks whether a file with the same name already exists.
- Your settings (button behavior, save location, folder name, save targets) are stored in Chrome's extension storage. If Chrome Sync is on, they may sync across your own devices through your Google account. The developer cannot see them.
- The page's site name (`og:site_name`) and address are read only at capture time to build the file name, and are never stored or sent anywhere.
- Only when you save as PDF, the extension reads the text visible in the captured area (password fields excluded) and writes it into the PDF file as selectable text. It goes only into the PDF saved on your computer and is never stored elsewhere or sent anywhere.

### How permissions are used
| Permission | Purpose |
|---|---|
| activeTab | Capture only the tab you acted on (button, context menu, or shortcut) |
| scripting | Scroll for full-page capture, copy to clipboard, read the site name, and read the visible text for PDFs — only in the tab you acted on |
| downloads | Save the image as a PNG or PDF file with a meaningful name (only while saving, the extension re-applies the name to its own file; other downloads pass through unchanged and are never stored or sent) |
| downloads.ui | Avoid showing the download bubble on every capture |
| contextMenus | Add capture items to the right-click menu |
| storage | Save your settings |
| clipboardWrite | Copy the screenshot to your clipboard (write only; the extension never reads your clipboard) |

Source code: https://github.com/skmo0507/oneshot-capture

Contact: please open an issue at https://github.com/skmo0507/oneshot-capture/issues
