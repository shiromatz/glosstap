# GlossTap 0.1.0 公開前の確認

## 自分の PC で API を確認する

Node.js 24 の環境でリポジトリのルートから実行します。ここまでは API キー不要です。

```sh
npm ci
npm test
npm run test:api -- all
```

最後のコマンドは送信計画を表示します。実際に送る場合は、利用上限と料金を確認し、権限を絞ったテスト専用キーを使ってください。該当する環境変数だけをローカルのシェルに設定します。キーをチャット、コマンド引数、ソース、PR に書き込まないでください。

| 検証対象 | 環境変数 | 有料リクエストを送るコマンド | 最大件数 |
| --- | --- | --- | --- |
| OpenAI 標準 | `OPENAI_API_KEY` | `npm run test:api -- openai --live` | 3 |
| Anthropic | `ANTHROPIC_API_KEY` | `npm run test:api -- anthropic --live` | 3 |
| 両社を順番に | 上記の両方 | `npm run test:api -- all --live` | 6 |
| OpenAI Fast | `OPENAI_API_KEY` | `npm run test:api -- openai --fast --live` | 3 |

いずれかを選びます。両社を実行済みなら標準の個別実行は重複します。Fast は OpenAI の3件を Fast に切り替えます。各回の出力上限は単語512、一文訳と文法解説が各2,048トークンです。件数制限は実行ごとにリセットされ、金額の上限は保証しません。自動再試行はありません。30秒で打ち切った場合も課金される可能性があります。

- 同じ英文にある2つ目の bank を調べます。語義が「川岸」、一文訳が「銀行に寄ってから川岸に座った」という流れになっているか、文法解説で Maya と took / sat の関係が分かるかを確認します。回答の妥当性は人が判断します。
- 拡張機能と同じ送信・解析処理を使います。JSON の `tokens` は提供元の input_tokens と output_tokens、`estimatedUsd` はその回の概算、`knownUsd` は算出できた分の累計です。キャッシュ分の扱いは提供元によって異なります。エラーや料金・トークン数の欠落で終了コード1、引数やキーの不備で2になります。未算出分は無料とは限りません。[OpenAI](https://platform.openai.com/usage) または [Anthropic](https://platform.claude.com/settings/usage) でモデル、実際の処理区分、請求額を照合します。
- Node.js では Chrome の権限や CORS は検証できません。[審査手順](store.ja.md#審査担当者向け手順)も新規プロファイルで両社分試します。終了後は環境変数と拡張機能のキーを削除し、提供元でも失効させます。

## 公開前レビュー

### API と料金

| 項目 | 公式資料と照合した内容 |
| --- | --- |
| [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | Responses API、構造化出力、標準の入力・出力は100万トークンあたり $0.10 / $0.50。[Fast](https://developers.openai.com/api/docs/guides/fast-mode) は2倍。[明示的キャッシュ](https://developers.openai.com/api/docs/guides/prompt-caching) を指定。 |
| [Claude Haiku 5.5](https://platform.claude.com/docs/en/models/overview) | [バージョン](https://platform.claude.com/docs/en/api/versioning) 2026-10-21、[構造化出力](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) は output_config.format。[標準料金](https://platform.claude.com/docs/en/about-claude/pricing) は入力10万トークン以下で同じく $0.10 / $0.50。 |

モデルの利用可否、オプションの組み合わせ、地域加算や個別契約は実アカウントで確認します。

### キーの扱いと公開判断

- [OpenAI の安全指針](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety) はブラウザでのキー使用を避けるよう求めています。[利用契約](https://openai.com/policies/services-agreement/) は第三者とのキーの売買・移転を禁じています。[Anthropic の公式 SDK](https://github.com/anthropics/anthropic-sdk-typescript#requirements) もブラウザ利用を既定で無効にしています。[商用規約](https://www.anthropic.com/legal/commercial-terms) にはアカウントの管理責任や再販売の制限があります。
- 本実装ではユーザー自身のキーを選択した提供元に直接送ります。開発者サーバーは経由しません。IndexedDB に暗号文と書き出し不可の鍵を一緒に保存するため、侵害された端末や不正な更新からの利用は防げません。ブラウザから送信できることだけで配布の承認を判断できません。公開前に、自分のキーを第三者製拡張機能に保存して使う方式の可否を両社に確認し、回答を記録してください。

### 提出チェックリスト

- [ ] 両社のキー利用条件、実機での許可拒否・取り消し・削除、料金とキャンセル時の挙動を確認する。
- [ ] Windows と macOS の Chrome 128 および現行版で、更新、再起動、スリープ復帰、ズーム、キーボード、右から左に書く言語を確認する。
- [ ] [ストアのデータ申告指針](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) に沿って端末内の処理も開示する。[申告案](store.ja.md#目的と申告) と公開ポリシーを比較し、認証情報、ウェブサイトのコンテンツ、操作・閲覧履歴・私信の該当性を管理画面で確かめる。
- [ ] 掲載する言語ごとに訳を確認する。日英の画像は各5枚、販促画像は1枚。模擬回答の内容と画面表示を確認し、秘密情報が写っていないことを確かめる。
- [ ] 公開 URL をログアウト状態で開く。連絡先、2段階認証、事業者申告、配信地域、年齢区分、提出する ZIP のバージョンを確認する。
