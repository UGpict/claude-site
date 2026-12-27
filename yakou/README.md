# 夜光

ライフゲームで動く夜の海を、触って、眺めて、生き物を見つけるブラウザ作品。仕様は `docs/specs/yakou.md`、改善ループの記録は `docs/plans/yakou.md`。

## 開発

```
cd yakou
npm install
npm run dev          # http://localhost:5173/portfolio/yakou/?seed=1&debug=1
npm test             # 単体テスト（9章）
npm run verify       # 仕様8章・7.3の自動判定（--full で12種採集と30分計測まで）
npm run measure      # 3.4 の計測（40回×30分）
```

開発用の URL 指定は仕様 7.6 のとおり（`?seed=` `?debug=1` `?dex=` `?finale=1` `?capture=1`）。`seed` `dex` `finale` を付けたときは保存しない。

## 公開

`npm run build` は `../public/portfolio/yakou/` に出力する。Cloudflare Pages はリポジトリ直下の Astro ビルドしか走らせないので、**出力はコミットする**。ベースパスは `YAKOU_BASE=/別の場所/ npm run build` で変えられる。

画面の文字を変えたら、フォントを作り直してからビルドする。

```
npm run font         # Zen Kaku Gothic New を使う文字だけに絞る（要: pip install fonttools brotli）
npm run build
```

## 紹介用の素材

- OGP 画像: `npm run og` → `public/og.png`（1200×630、`?seed=1&capture=1` の60秒時点）
- 15秒動画: `npm run video` → `shots/video/*.webm`（1280×720、UI なし、タップ3回とドラッグ1回）。冒頭2秒は読み込みなので切る:

  ```
  ffmpeg -ss 2 -t 15 -i shots/video/<file>.webm -c:v libx264 -pix_fmt yuv420p -crf 18 yakou-15s.mp4
  ```

## フォント

Zen Kaku Gothic New（SIL Open Font License 1.1）。`public/fonts/` の部分集合を同梱している。
