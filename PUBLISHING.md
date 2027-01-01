# 公開手順書（Kei用）

所要時間の目安：GitHub 5分 ／ Chromeウェブストア 20〜30分 ＋ 審査待ち ／ Edge 15分 ＋ 審査待ち

---

## 0. 事前準備（済）
- [x] 拡張機能本体（日本語・英語対応）と動作テスト
- [x] README・LICENSE（MIT / KT）・プライバシーポリシー
- [x] 紹介ページ（`index.html` / `privacy.html`、GitHub Pages用・ルートから公開）
- [x] ストア用画像・説明文・権限の説明（`store/`）
- [x] 告知文（`store/announcements.md`）

---

## 1. GitHub（スマホでもOK）

1. GitHubアプリかブラウザで **New repository**
   - Repository name：`oneshot-capture`
   - **Private** を選択（中身を入れて確認してから Public に切り替えます）
   - README・.gitignore・License は **追加しない**（空のまま作成）
2. 作成したらClaudeに「作った」と伝える → Claudeが中身をアップロード（済）
   - リリース（Releases）はこの環境から作れないため、手動インストールは「Code → Download ZIP」で案内しています。リリースを作りたい場合は GitHub の Releases → Draft a new release → タグ `v1.0.0` で `oneshot-capture-1.0.0.zip` を添付
3. GitHub上で中身を確認できたら、Claudeに「公開して」と伝える
   - Settings › General › Danger Zone › **Change visibility → Public**
   - Settings › Pages › Source を **Deploy from a branch**、Branch を **main / (root)** にして Save
   - 数分後 https://skmo0507.github.io/oneshot-capture/ が表示されればOK

> プライバシーポリシーのURL（GitHub Pages）は、ストア申請の前に表示できる状態にしておく必要があります。

---

## 2. Chromeウェブストア

1. https://chrome.google.com/webstore/devconsole を開き、Googleアカウントでログイン
2. 開発者登録：規約に同意 → **登録料 5ドル（1回だけ）** を支払う
3. アカウント設定
   - 公開者名：**KT**
   - メールアドレス：確認メールが届くので認証
   - 「取引業者（トレーダー）」の申告：無料・個人の趣味公開なら **非取引業者** でOK（会社の事業として出す場合は取引業者）
4. **新しいアイテム** → `oneshot-capture-1.0.0.zip` をアップロード
   - アップロード時に自動のインストールテストが走ります。エラーが出たらClaudeに画面を見せてください
5. **ストアの掲載情報** タブ
   - 説明文・カテゴリ・画像：`store/listing.md` の通りにコピペ
   - **「無料／free」「おすすめ」「最高」「最新」などの言葉は画像・説明文・概要に入れない**（一度これで却下された）
   - **英語の「詳しい説明」も必須**（manifest の default_locale が en のため、英語が既定の言語になる）。`store/listing.md` の English をコピペ
   - ショップアイコンは `extension/icon128.png`、スクリーンショットは「全言語向け」に1枚以上必須
   - 公開前に「設定」でパブリッシャーの連絡先メールアドレスを入力し、確認メールのリンクで認証しておく
6. **プライバシーへの取り組み** タブ
   - 単一用途・各権限の理由・データ使用：`store/listing.md` の「プライバシー」をそのままコピペ
7. **配布** タブ：限定公開、すべての地域、無料
8. **審査のため送信**
   - 「審査後に自動で公開」にチェックしておくと、通った瞬間に公開されます
   - 審査は数時間〜数日。新しい開発者・新しい拡張機能は長めになることがあります

公開されたら、ストアのURLをClaudeに伝えてください → README・紹介ページの「Chromeに追加」ボタンをストアのリンクに差し替えます。

---

## 3. Edgeアドオン（任意・無料）

1. https://partner.microsoft.com/dashboard/microsoftedge/ にMicrosoftアカウントでログイン → 開発者登録（無料）
2. **Create new extension** → 同じzipをアップロード
3. 掲載情報は `store/listing.md` と同じ。ロゴは `store/edge-logo-300.png`
4. 提出

---

## 4. 告知
`store/announcements.md` の `{STORE_URL}` をストアのURLに置き換えて、オプチャ → 公式LINE → Instagram の順に。

---

## 却下された v1.0.0 を v1.2.3 に差し替えて出し直す
「再審査請求」は却下そのものに異議を言うボタンなので**使わない**。中身を直して、もう一度「審査のため送信」する。

1. https://chrome.google.com/webstore/devconsole →「タブスナップ」を開く
2. 「パッケージ」→ 新しいパッケージをアップロード → `oneshot-capture-1.2.3.zip`
3. 「ストアの掲載情報」（日本語・英語の両方）
   - 「詳しい説明」を `store/listing.md` のものに貼り替え
   - 画像は**古いものを全部消してから**、`store/` の画像を入れ直す（古い1枚目とプロモーション画像に「無料／Free」のバッジがあり、これが却下の理由）
4. 「プライバシーへの取り組み」：単一用途と権限の理由を `store/listing.md` のものに貼り替え（`clipboardWrite` が新しく増えている）
5. 「配布」：限定公開 → 下書きを保存 →「審査のため送信」
6. 一覧に戻り、ステータスが「**審査待ち**」、バージョンが 1.2.3 になったことを確かめる（前回はここで送信されていなかった）

---

## アップデートの出し方（今後）
1. Claudeに修正を依頼 → `extension/manifest.json` の `version` を上げる（例：1.0.1）
2. `./scripts/build.sh` で zip を作成
3. GitHubにリリースを作成、Chromeウェブストアの「パッケージ」から新しいzipをアップロードして審査に送信
