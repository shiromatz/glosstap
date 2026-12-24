# GlossTap 公開判断と運用手順

## 公開判断

ブラウザに利用者自身のキーを登録する方式（BYOK）について、両社の公開資料から第三者製拡張機能への配布許諾までは確認できません。提供元ごとの確認が済むまで一般公開の判断を保留します。現在の設計では開発者の共通キーを配布せず、利用者ごとに独立したキーで、本人のアカウントに直接課金されます。

| 提供元 | 確認できた内容 | 判断に必要なこと |
| --- | --- | --- |
| OpenAI | [キー管理の指針](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety) はブラウザ内のキー利用を避けるよう案内。[サービス契約](https://openai.com/policies/services-agreement/) は第三者との API キーの売買・移転を禁止。 | 利用者が端末で自分のキーを入力し、開発者に渡さずに使う場合の扱いを確認する。 |
| Anthropic | [認証ガイド](https://platform.claude.com/docs/en/manage-claude/authentication) はバックエンド利用を推奨。ブラウザからは明示的なヘッダーが必要。Legacy ZDR、HIPAA readiness ではヘッダーがあっても 401 になる。[キー管理](https://support.claude.com/en/articles/9767949-api-key-best-practices-keep-your-keys-safe-and-secure) は第三者ツールへの登録に注意を求め、[商用規約](https://www.anthropic.com/legal/commercial-terms) は無承認の再販売を制限。 | 個人の専用キーと直接課金を使う無料拡張の配布条件を確認する。組織の制限は回避しない。 |

問い合わせ文案（各社に個別に送る場合）

> May we distribute a free Chrome extension that lets each user enter their own restricted API key and call your API directly from an extension service worker? The developer never receives the key or article text. The key is encrypted in IndexedDB with a non-exportable key in the same profile. Users pay you directly. Do you permit this distribution model, and what restrictions or disclosures apply?

回答の適用範囲、日付、参照先を記録します。端末や更新の侵害による悪用はローカル暗号化だけでは防げません。認められない場合は該当の提供元を無効化し、任意権限、説明、同意画面も更新します。新しいサーバーへの経由は送信先の変更になるため、別途データ設計を見直します。

## Chrome ウェブストアの申告案

[ポリシー](https://developer.chrome.com/docs/webstore/program-policies/policies)・[ユーザーデータ FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)・[権限](https://developer.chrome.com/docs/webstore/program-policies/permissions)・[掲載素材](https://developer.chrome.com/docs/webstore/cws-dashboard-listing) と [日英の提出用草案](store.ja.md) を照合します。

| 項目 | 管理画面への記入案・確認根拠 |
| --- | --- |
| 単一目的 | 利用者が指定した英文の語義、訳、文法を記事内で説明し、保存した回答の復習を支援します。 |
| 権限 | activeTab は明示的に有効にしたタブ、scripting は最上位文書に同梱スクリプトを実行、storage は回答言語とセッション状態。接続先は選択した API のホストを任意許可。全サイト権限なし。 |
| 認証情報 | 申告対象。キーは Chrome プロファイル内の IndexedDB に暗号化して保存。選択した提供元へ HTTPS で認証のため送信。削除と失効の違いを表示。 |
| ウェブサイトのコンテンツ | 申告対象。調べる語、対象文、直前の最大2文、処理・言語・モデルの設定を直接送信。本文に個人情報が含まれる可能性と提供元の保持条件を明記。 |
| ユーザー操作・閲覧履歴・私信 | URL、見出し、クリック位置、長押し時間と選択範囲は端末内で判定。URL や履歴を付加しない。本文に含まれる情報は送られる。端末内の処理も開示し、現行フォームで該当する分類を確認する。 |
| 第三者提供・用途 | 利用者が選択した提供元に読解処理のため送信。販売、広告、信用判断、開発者による解析なし。提供元の契約で二次利用・保持の範囲を確認してから Limited Use に関する宣誓を行う。 |
| リモートコード | なし。API の JSON を検証してテキスト表示。配布 ZIP に実行コードを同梱。 |
| 保存と削除 | 保存した文と回答は端末内で暗号化し、前文は保存しない。個別・一括削除あり。CSV と Markdown は平文。 |

提出時は、審査担当者用の手順と利用可能なテスト方法を確認する。掲載文や公開 Issue にキーを置かない。アイコンに加え、スクリーンショットは各言語1〜5枚（1280×800 または 640×400）。440×280 の小型販促画像は任意。連絡先、公開 URL、配信地域と事業者情報は管理画面で最終確認する。

## 類似製品から見た導入導線

| 公開資料 | 主な訴求 | GlossTap で先に見せる内容 |
| --- | --- | --- |
| [Readlang](https://readlang.com/) | クリック翻訳とカード練習 | 同じ bank が「銀行」と「川岸」に変わる例、文の構造、保存した回答の復習 |
| [Immersive Translate](https://immersivetranslate.com/en/) | 対訳表示、PDF、動画字幕。[自前の OpenAI キー設定例](https://immersivetranslate.com/en/docs/services/openai/) もある | 記事の一文に絞った送信範囲と、実際に送信が始まる操作。類似の設定例から提供元の承認は推定できない。 |
| [DeepL for Chrome](https://www.deepl.com/en/chrome-extension) | 読み書きとページ翻訳 | 原文を見ながら語義から一文訳、文法へ進む手順。キーが必要な範囲と料金を明示。 |

## 再検証とリリース

1. Node.js 24 で npm ci、npm test、npm run package。GitHub Actions は PR と main 更新時に Chrome for Testing 128 と 159 の Linux 版で検証する。159 は固定版。リリースごとに現行版との対応を見直す。
2. ローカルでは CHROME_PATH に Chrome for Testing の実行ファイル、GLOSSTAP_TEST_PACKAGE に 1 を指定して npm run test:browser を実行。古い Chrome は検証用の一時プロファイルと人工データだけで使う。実キーを CI に登録しない。
3. 各言語でキー登録時の説明、課金、送信範囲、取り消し時の注意を校閲する。自動検査は40言語の表示、文字列と提供元名、37件の追加掲載文の対応を確認する。訳の正確さは掲載対象ごとに話者が確認する。
4. Windows と macOS でも現行版、拡大表示、スリープ・更新と権限取り消しを確認。料金の承認後に実通信を試し、提供元の利用明細と照合する。Node.js だけではブラウザ制限の判定はできない。
5. package.json、ロックファイル、日英の変更履歴を確認。提出対象のコミット、ZIP の SHA-256、検証結果を記録。配布 ZIP には開発用テストやプロフィールを入れない。
6. 公開の承認後、gh-pages に docs の HTML、guide.css、glosstap.png を反映。未ログインで日英のホーム・ヘルプ・ポリシー・練習記事と共有画像を確認。ストア提出は別操作。
7. 公開後は Issues を起動・課金・翻訳に分類。キー露出の疑いは [非公開報告](../SECURITY.ja.md) と即時失効を案内する。誤送信や重複課金を確認したら配信停止を検討し、影響範囲と回避策を周知。直近の正常版への修正を新しいバージョンとして検証し再提出する。保存データの互換性を確認し、安易な再インストールは案内しない。
