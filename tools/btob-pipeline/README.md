# btob-pipeline（試作）

BtoBメディアの記事下書きを作る手動実行のCLI。設計は [article-pipeline.md](../../docs/btob-media/article-pipeline.md)、本文の基準は [editorial-guideline.md](../../docs/btob-media/editorial-guideline.md)。サイトのビルドとは独立していて、公開処理はつないでいない。

**このリポジトリは公開されている。** 生成物は `out/` に出力され、`.gitignore` でコミット対象から外している。下書きや出典メモをコミットしないこと。

## 流れ

| 工程 | モデル | 出力 |
|---|---|---|
| 構成承認の確認 | なし | `status: approved_outline` 以外は API を呼ぶ前に止める |
| ナレッジの照合 | なし | `docs/btob-media/knowledge/approved/` の承認済み最新版だけを使う。必要なのに無ければ止める |
| 調査 | Claude Sonnet 5 ＋ Web検索（`web_search_20250305`） | `research.md`、生の応答 `raw-research.json` |
| 出典の整理 | なし（`src/grounding.ts`） | `sources.json`。API の引用（`cited_text`）から機械的に作る。検索で返っていない URL は除外。検索が空なら止める |
| 執筆 | Claude Sonnet 5 | `draft.md` |
| 禁止表現・出典の機械チェック | なし（`src/lint-ja.ts`、`src/grounding.ts`） | 結果をレビューに渡す。出典一覧にない `[S#]` はエラー、出典のない数値は警告。ただし、出典つき・仮定・計算（÷×＝）の文で前に出た値の言い直しと、「1件あたり」のような単位の言い方は除く |
| レビュー・自動修正（最大2回） | Claude Opus 5.5（effort medium、拒否時はサーバー側フォールバック） | `article.md` |
| 朝の確認メモ | なし | `review.md`、実行記録 `run.json` |

## 準備

```
cd tools/btob-pipeline
npm install
```

API の認証は、Claude Console にブラウザでサインインする `ant auth login` か、環境変数 `ANTHROPIC_API_KEY`。

## 使い方

```
npm run dry-run -- MFG-001          # API を呼ばず、企画と入力を確認
npm run generate -- MFG-001         # 生成（企画の status を approved_outline にしてから）
npm run lint:ja -- out/.../article.md
npm test                            # API を呼ばないテスト
npm run typecheck
```

主なオプション：`--hard-cap <USD>`（既定 1.5）、`--target <USD>`（既定 0.60）、`--review-rounds <n>`（既定 2）、`--force`（生成済みでも作り直す）。

## バッチ実行時の判定

- 生成時の終了コードは 0 確認待ち、1 失敗、2 使い方、3 要注意、4 保留。確認待ちでも本人の公開承認は別途必要。
- 検索ありで検索結果と一致する原文引用がない場合、本文が空または見出しだけの場合は保留。review.md と run.json を参照する。保留の再生成には --force が必要。
- 出典警告や数値・数値の前後の文言に変化があれば要注意。数値の文脈比較は簡易検査のため、同じ値でも周辺の文章の変更で指摘が出る。
- ナレッジのID・タグを両方省略すると0件。必須の企画で該当がなければ事前停止する。実行フォルダ作成前の失敗は標準エラーと設定済みWebhookに通知する。ドライランは通知しない。

## 費用の扱い

- レビューの代替モデルを claude-opus-5 に限定し、高い方の見積額を使用する。中断再開時も残りの検索枠を見込む。入力や実料金には不確実性があるため請求額の保証ではない。

- 呼び出しの前に「使用済み＋入力の見積もり（無料の token counting）＋出力が max_tokens いっぱいの場合＋検索上限」を計算し、`--hard-cap` を超えるなら呼ばない。最悪値で判定するため、上限は目標より高く置いている。
- 調査の入力は検索結果で増えるため、検索1回あたり1万トークンを上乗せして見積もる。
- 実際の費用は応答の usage から計算し、`run.json` と `review.md` に工程別に残す。目標（既定 $0.60）を超えたらメモに書く。
- レビュー2回目が上限で呼べない場合は、全体を失敗にせず、1回目の修正版を「要注意（未再検証）」として残す。
- レビューは記事全文ではなく「置き換え前後の文」（edits）を返し、コードが本文に当てる。置き換え前の文が本文に1か所だけ見つからない修正は当てずに、確認メモの「本文に当てられなかった修正」に出す。1件も当てられなければ保留にする。

## 失敗時の扱い

- 一時的なエラー（接続失敗、408/409/429/5xx、検索の `unavailable`/`too_many_requests`）は、ジッター付きの指数バックオフ（基準2秒・上限60秒。`retry-after` があればそれより短く待たないが、60秒を超える指定は60秒で打ち切る）で2回まで再試行する。SDK 側の自動再試行は切っている。
- 400/401/403/404 などは再試行しない。
- 再試行しても駄目なら、実行フォルダに `NOTICE.md` を書いて処理を止める。環境変数 `BTOB_NOTIFY_WEBHOOK` に URL があれば同じ内容を POST する（Slack・Discord の形式どちらにも対応）。
- 強制終了や停電で後始末が走らなかった場合に備え、`run.json` は API を呼ぶ前後に毎回書く（中断しても、止まった工程とそれまでの費用が残る）。実行中の `status` は `running`。
- 次の実行は、`.lock` の持ち主（PID）が生きていなければロックを引き継ぎ、`running` のまま残った実行を `failed` に直して通知する。手でロックを消す必要はない。持ち主が生きている（PID が別のプロセスに再利用された場合も含む）ときは止まる。

## 企画ファイル

`plans/<ID>.yaml`。形式は `src/plan.ts` の `PlanSchema`。使うナレッジは `knowledge_ids` で id を指定する（指定すると `knowledge_tags` は見ない）。`knowledge_required: true` で指定した id が承認済みにないときは、API を呼ぶ前に止まる。構成を承認したら `status` を `approved_outline` に変え、構成を変えたら `version` を上げる。

## 本文中の出典表記

下書きでは出典で裏づけた文の末尾に `[S1]` のような出典IDを付ける（`sources.json` の id）。公開時の表記への変換は、公開処理を作るときに決める。
