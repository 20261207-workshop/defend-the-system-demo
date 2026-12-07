# Defend the System

GitHub の安全な開発・リリースを体験で学ぶ、ブラウザー向けのタワーディフェンス型ゲームです。危険な変更を止めて修正しながら、安全な変更を本番へ届けます。1 ミッションは通常速度で約 1〜2 分です。

![プレイ画面](docs/screenshot.png)

## 遊び方

1. ミッションを選んでスタートします。対策を選び、有効な工程に配置してください。
2. 保留理由を確認し、修正・再検証、承認、差し戻しを選びます。流出したキーは失効し、出荷後に判明した依存負債は更新します。
3. 3 ウェーブを終え、安全な変更を 7 件以上出荷し、健全性を残してください。未失効キーや未解決の依存負債があると勝てません。すべての脅威を差し戻すだけでは出荷目標に届きません。
4. 結果画面でスコア、出荷数、阻止した脅威、問題、時系列を確認し、同じミッションに再挑戦できます。

対策の配置・強化・売却には予算を使います。学習カードはプレイを止めずに解放され、メニューの図鑑で復習できます。

| 操作 | キーボード | 画面 |
|---|---|---|
| 対策の選択・配置、保留への対応 | Tab、Enter、Space | 選択欄とボタン。図の工程も選択可能 |
| 一時停止・再開 | P、Esc | 一時停止 |
| 速度切り替え | S | 速度 1× / 2× |
| サウンド・言語 | M、L | サウンド、EN / 日本語 |

マウス、タッチ、キーボードで操作できます。サウンドは初期ミュートです。設定、ベストスコア、学習カードだけを `localStorage` に保存し、個人情報は保存しません。

## ミッション

| ミッション | 学ぶこと |
|---|---|
| M1 認証情報 | Push Protection、Secret Scanning、流出キーの失効 |
| M2 コードとマージ | CodeQL、Copilot Autofix、Rulesets、直接プッシュの制限 |
| M3 依存関係 | Dependency Review、Dependabot、出荷後の依存負債 |
| M4 ビルド環境 | 最小権限、アクションのフル SHA 固定 |
| M5 リリース制御 | Artifact Attestations、来歴の検証、OIDC、Environments |
| M6 総合演習 | 限られた予算で複数の脅威に対応 |

ゲーム内の検出・修正・承認は学習用の簡略化されたシミュレーションです。実際の GitHub やクラウドへの接続、コードスキャン、アカウント、ランキング、利用状況の収集は行いません。

## ローカルで遊ぶ

開発・検証ツールの Node.js は `mise.toml` と `mise.lock` で固定しています。公開サイトはビルド不要の静的ファイルです。

```sh
mise install
mise exec -- npm ci
mise exec -- npm run serve
```

`http://127.0.0.1:8000/` を開きます。`?seed=123` を付けると同じミッションの脅威の順序を再現できます。別のポートを使う場合は `mise exec -- npm run serve -- 8001` とします。

## 検証

```sh
mise exec -- npm test
mise exec -- npm run simulate
mise exec -- npm run smoke -- docs/screenshot.png
```

ブラウザーテストに必要な Chromium がない場合は `mise exec -- npm exec --no -- playwright install chromium` を実行します。`smoke` は URL を省略するとローカルサーバーを自動で開始・終了します。

## 設計とライセンス

- [`docs/DESIGN.md`](docs/DESIGN.md)：要件対応、ルール、ビューポート設計
- [`AGENTS.md`](AGENTS.md)：静的サイトと学習ゲームの技術標準
- 企画資料：「20261207 defend the system 企画書」

同梱フォント（Chakra Petch、JetBrains Mono）は SIL Open Font License です（`assets/fonts/OFL-*.txt`）。
