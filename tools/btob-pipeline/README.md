# btob-pipeline（試作）

BtoBメディアの記事下書きを作る手動実行のCLI。設計は [article-pipeline.md](../../docs/btob-media/article-pipeline.md)、本文の基準は [editorial-guideline.md](../../docs/btob-media/editorial-guideline.md)。サイトのビルドとは独立していて、公開処理はつないでいない。

**このリポジトリは公開されている。** 生成物は `out/` に出力され、`.gitignore` でコミット対象から外している。下書きや出典メモをコミットしないこと。

## 流れ

| 工程 | モデル | 出力 |
|---|---|---|
| 構成承認の確認 | なし | `status: approved_outline` 以外は API を呼ぶ前に止める |
| ナレッジの照合 | なし | `docs/btob-media/knowledge/approved/` の承認済み最新版だけを使う。必要なのに無ければ止める |
| 調査 | Claude Sonnet 5 ＋ Web検索 | `research.md` |
| 出典の整理 | Claude Sonnet 5（構造化出力） | `sources.json`。検索で実際に返っていない URL は除外する |
| 執筆 | Claude Sonnet 5 | `draft.md` |
| 禁止表現の機械チェック | なし（`src/lint-ja.ts`） | 結果をレビューに渡す。日本語Humanizer 導入までのつなぎ |
| レビュー・自動修正（最大2回） | Claude Opus 5.5（effort high、拒否時はサーバー側フォールバック） | `article.md` |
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

主なオプション：`--hard-cap <USD>`（既定 1.5）、`--target <USD>`（既定 0.5）、`--review-rounds <n>`（既定 2）、`--force`（生成済みでも作り直す）。

## 費用の扱い

- 呼び出しの前に「使用済み＋入力の見積もり（無料の token counting）＋出力が max_tokens いっぱいの場合＋検索上限」を計算し、`--hard-cap` を超えるなら呼ばない。最悪値で判定するため、上限は目標より高く置いている。
- 調査の入力は検索結果で増えるため、検索1回あたり1万トークンを上乗せして見積もる。
- 実際の費用は応答の usage から計算し、`run.json` と `review.md` に工程別に残す。目標（既定 $0.50）を超えたらメモに書く。
- レビュー2回目が上限で呼べない場合は、全体を失敗にせず、1回目の修正版を「要注意（未再検証）」として残す。

## 企画ファイル

`plans/<ID>.yaml`。形式は `src/plan.ts` の `PlanSchema`。構成を承認したら `status` を `approved_outline` に変え、構成を変えたら `version` を上げる。

## 本文中の出典表記

下書きでは出典で裏づけた文の末尾に `[S1]` のような出典IDを付ける（`sources.json` の id）。公開時の表記への変換は、公開処理を作るときに決める。
