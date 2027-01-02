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
7. **配布** タブ：一般公開、すべての地域、無料
8. **審査のため送信**
   - 「審査後に自動で公開」にチェックしておくと、通った瞬間に公開されます
   - 審査は数時間〜数日。新しい開発者・新しい拡張機能は長めになることがあります

2027-01-02 に公開済み：https://chromewebstore.google.com/detail/lejgoijdapembnghlphpmifelcldfala

---

## 3. Edgeアドオン（任意・無料）

1. https://partner.microsoft.com/dashboard/microsoftedge/ にMicrosoftアカウントでログイン → 開発者登録（無料）
2. **Create new extension** → 同じzipをアップロード
3. 掲載情報は `store/listing.md` と同じ。ロゴは `store/edge-logo-300.png`
4. 提出

---

## 4. 告知
`store/announcements.md` の文を、オプチャ → 公式LINE → Instagram の順に。

---

## アップデートの出し方
更新のたびに審査がある（省く方法はない）。審査中も、公開中の版はそのまま使える。直すたびに出さず、変更がまとまったら出す。

1. Claude に修正を依頼 → `extension/manifest.json` の `version` が上がり、`./scripts/build.sh` で zip ができる
2. https://chrome.google.com/webstore/devconsole →「タブスナップ」→「パッケージ」→ 新しい zip をアップロード
3. 機能の説明や権限が変わったときだけ：「ストアの掲載情報」（日本語・英語の両方）の詳しい説明と、「プライバシーへの取り組み」の権限の理由を `store/listing.md` のものに貼り替え
   - **v1.3.3 では必要**：詳しい説明（日英）と `scripting` の理由が変わっている
4. 「審査のため送信」→ 一覧でステータスが「**審査待ち**」になったことを確かめる（前に、送信できていなかったことがある）

却下されたときは、「再審査請求」（却下への異議）ではなく、中身を直してもう一度「審査のため送信」する。
