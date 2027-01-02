# my-assets

個人資産を統合的に管理・可視化するための Web アプリケーションである．
銀行口座，証券口座，暗号資産，ポイントなどの情報を集約し，資産の推移やポートフォリオの構成を詳細に把握することを目的とする．

## 主な機能

- **ダッシュボード**: 純資産，総資産，総負債の KPI と前日比を表示し，積み上げ面グラフによる資産推移，ドーナツチャートによる資産構成比を可視化する．
- **残高一覧**: 金融機関・口座別の一覧表示とグラフによる残高の推移把握．
- **入出金明細**: カレンダーベースの取引一覧とページネーション．
- **資金振替の自動認識**: 他口座間の振替を自動検出し，ペアとして処理する．
- **自動カテゴリ分類**: ルールベースのキーワードマッチングによる取引明細のカテゴリ付け．
- **ポイント期限通知**: 有効期限が近いポイントを警告表示する．
- **外部サービス連携 (スクレイピング)**: MoneyForward をはじめとする外部サービスから Playwright によるブラウザ自動化で資産データを取得する．
- **1Password 連携**: 1Password CLI (`op`) を介して認証情報を取得し，安全にログインを自動化する．
- **PWA**: ホーム画面に追加して単独のウィンドウで開ける（[docs/d0005_2027-01-02_pwa.md](docs/d0005_2027-01-02_pwa.md)）．
- **毎日自動同期**: 08:00 JST に MoneyForward プロバイダーのデータを自動取得するスケジューラを内蔵する（`custom` 型は `mise sync` での手動実行）．本番では，08:00 を過ぎてから起動した場合，その日にまだ同期を始めていないプロバイダーを起動時に同期する（失敗した同期も「始めた」に含め，再起動のたびに MF へログインし直さない）．

## 技術スタック

| カテゴリー | 技術 |
| :--- | :--- |
| フレームワーク | Next.js 16 (App Router), React 19 |
| 言語 | TypeScript |
| UI | Tailwind CSS 4, Radix UI, shadcn/ui, Recharts, Lucide React |
| データベース | PostgreSQL 18, Prisma 7 |
| スクレイピング | Playwright |
| CI/CD | GitHub Actions |
| コンテナ | Docker / Docker Compose |
| 型チェッカー | tsc |
| Linter / Formatter | Biome 2.6 |
| テスト | Vitest 5 |
| タスクランナー | mise |

UI の配色，文字サイズ，共通コンポーネントの変更箇所は [UI の実装ガイド](docs/d0004_2026-11-28_ui_design.md) を参照する．

## プロジェクト構造

```
my-assets/
├── prisma/
│   ├── schema.prisma        # データベーススキーマ
│   ├── seed.ts              # シードデータ（デフォルトカテゴリ等）
│   └── migrations/
├── src/
│   ├── app/                 # Next.js App Router のページ・レイアウト
│   │   ├── page.tsx         # ダッシュボード
│   │   ├── accounts/        # 残高一覧ページ
│   │   ├── assets/          # 資産内訳ページ
│   │   ├── income-expense/  # 入出金集計ページ
│   │   ├── transactions/    # 入出金明細ページ
│   │   ├── analysis/        # LLM 資産分析ページ
│   │   └── settings/        # 設定ページ
│   ├── actions/             # Server Actions (dashboard, accounts, categories 等)
│   ├── components/          # React コンポーネント
│   ├── lib/                 # 共有ライブラリ
│   │   ├── onepassword.ts   # 1Password CLI 連携
│   │   ├── scheduler.ts     # 08:00 JST 自動同期スケジューラ
│   │   └── ...
│   ├── scraper/             # スクレイピングロジック
│   │   ├── mf-scraper.ts    # MoneyForward スクレイパー
│   │   └── custom-scraper.ts# カスタムスクレイパーテンプレート
│   └── scripts/
│       └── sync.ts          # 全プロバイダー同期管理スクリプト
├── docker-compose.yml         # 開発用 Docker Compose
├── docker-compose.production.yml  # 本番用 Docker Compose
├── Dockerfile
├── mise.toml                  # mise タスク定義
└── package.json
```

## セットアップ

### 前提条件

- [mise](https://mise.jdx.dev/) がインストールされていること
- Docker & Docker Compose
- 1Password CLI（認証情報を自動取得する場合）

### 初期セットアップ

```bash
cd my-assets
mise run setup
```

`mise run setup` は以下の処理を自動実行する．

1. `.env.example` から `.env` を生成（既存の `.env` は上書きされない）
2. ホストの開発ツール用の依存関係をインストール（`pnpm install`）
3. PostgreSQL を起動し，開発コンテナで既存のマイグレーションを適用（`prisma migrate deploy`）
4. Prisma クライアントを生成し，シードデータを投入
5. 1Password から `data/runtime/op-secrets.json` を生成（`bash scripts/generate-op-secrets.sh`．`OP_VAULT` が未設定の場合は警告を出して終了する）

### 開発サーバーの起動

```bash
mise dev
```

basePath が `/my-assets` のため，ブラウザで `http://localhost:3000/my-assets` にアクセスする．

開発サーバーは Compose 内で起動し，ホストでのソース編集を反映する．PostgreSQL への接続には Compose 内の `db` を使い，ホストに DB ポートを公開しない．既存の `.env` から `DB_PORT` とホスト向けの `DATABASE_URL` は削除できる．

ホストで動く llama-server を使う場合は，`LLAMA_SERVER_URL` に `http://host.docker.internal:8080/v1/chat/completions` など，コンテナから到達できる URL を指定する．Linux では llama-server が Docker のホストゲートウェイからも接続を受け付けるように設定する．

### 開発用 DB の操作

| 操作 | コマンド |
| :--- | :--- |
| マイグレーションを作成・適用する | `mise run db:cli -- pnpm exec prisma migrate dev --name <名前>` |
| Prisma Studio を開く | `mise run db:studio` を実行し，`http://localhost:5555` にアクセスする |
| テーブルの件数とサンプルを確認する | `mise run db:check` |
| DB を初期化してシードデータを入れ直す | `mise run db:reset` |
| プロバイダーを手動で同期する | `mise run sync` |

### 検証とコンテナ管理

- `mise run check` でフォーマット，lint，型，テストを確認する．
- `pnpm install` で依存関係をインストールし，`pnpm build` でアプリをビルドする．
- `docker compose up --build app` で本番用イメージをローカルで起動する．ログは `docker compose logs -f app` で確認し，`docker compose down` で停止する．

## アーキテクチャ

### 1. プロバイダー管理 (`Provider` モデル)

外部サービスからのデータ取得は「プロバイダー」という単位で管理される．

| カラム名 | 型 | 説明 |
| :--- | :--- | :--- |
| `name` | String | プロバイダー名（一意）．MF の場合は 1Password のアイテム名． |
| `type` | String | `"mf"` (MoneyForward) または `"custom"`． |
| `scraperScript` | String? | **(Customのみ)** 実行するスクリプト名（既定: `custom-scraper.ts`）． |
| `isActive` | Boolean | 有効/無効フラグ． |
| `lastSyncAt` | DateTime? | 最終同期の実行時刻． |
| `lastSyncSuccess` | Boolean? | 最終同期の成功/失敗（同期実行中は null）． |

### 2. 同期システム (`src/scripts/sync.ts`)

`mise sync` コマンドで実行され，全アクティブなプロバイダーを順に同期する．

- **MoneyForward (`mf`)**: `src/scraper/mf-scraper.ts` を実行する．認証情報は `https://id.moneyforward.com` でのみ入力し，ログイン完了は `https://moneyforward.com` で確認する．
- **Custom (`custom`)**: `src/scraper/` 内の指定されたスクリプトを実行．`PROVIDER_ID` 環境変数が渡される．

### 3. 1Password 連携 (`src/lib/onepassword.ts`)

認証情報を安全に管理するため，1Password と連携する．

- **開発環境**: 1Password CLI (`op`) を直接呼び出してアイテムを取得する．
- **本番環境**: デプロイ時にホスト側で `op` CLI を用いて認証情報を抽出し，`/app/op-secrets.json` としてコンテナにマウントして使用する．
- **サービスアカウント**: `OP_SERVICE_ACCOUNT_TOKEN` を設定することで，ヘッドレス環境での動作に対応する．

### 4. データベースモデル

| モデル | 説明 |
| :--- | :--- |
| `Provider` | 外部サービス連携の単位（mf / custom） |
| `MainAccount` | 金融機関ごとの親口座 |
| `SubAccount` | 普通預金，証券，ポイント等，金額を持つ最小単位 |
| `Transaction` | 入出金明細．振替ペア管理に対応 |
| `BalanceHistory` | 日ごとの残高履歴スナップショット（グラフ用） |
| `Holding` | 投資信託などの保有銘柄（現在値） |
| `HoldingHistory` | 保有銘柄の日次スナップショット |
| `CryptoAsset` | 暗号資産の保有情報 |
| `PointDetail` | ポイントの有効期限別内訳 |
| `MainCategory` | 収支カテゴリ（収入/支出） |
| `SubCategoryItem` | サブカテゴリ |
| `CategoryRule` | カテゴリ自動分類のためのキーワードルール |
| `TransferRule` | 振替自動認識のキーワードルール |
| `CreditCardBilling` | クレジットカードの請求データ |
| `AssetAnalysis` | LLM 資産分析の結果 |

## デプロイ (GitHub Actions)

`.github/workflows/ci-cd.yml` は，すべてのジョブを self-hosted runner（`back-ktak-dev`，amd64）で実行する．

| 起動のきっかけ | ジョブ |
| :--- | :--- |
| `main` への push，`main` での手動実行（`workflow_dispatch`） | `check` → `image`（amd64 と arm64 を build して GHCR へ push）→ `deploy` |
| このリポジトリのブランチからの PR | `check` → `image`（amd64 だけを build し，push しない） |
| fork からの PR | 実行しない（公開リポジトリの self-hosted runner で外部のコードを動かさないため） |

- `check`: pre-commit hook と同じ `mise run check`（prisma generate，biome ci，tsc，vitest）を実行する．`next build` は `image` の中で走る．
- `image`: runner に常駐する専用の builder `my-assets`（docker-container ドライバ）で build する．層のキャッシュは builder が持つので，外へは書き出さない．build の後に `docker buildx prune --max-used-space 128GB` で上限を超えた分を消す．arm64 は QEMU で build する．
- runner のホストは tailnet に参加済みなので，`deploy` は Tailscale のステップなしで `DEPLOY_HOST` へ接続する．

### デプロイフロー

`deploy` は，compose ファイルと `scripts/deploy.sh`，`scripts/extract-op-secrets.py`，`scripts/upgrade-postgres-major.sh` をデプロイ先へ送り，`scripts/deploy.sh` を実行する．`deploy.sh` は次の順に進む．

1. **Secrets Extraction**: `scripts/extract-op-secrets.py` がホストの `op` CLI と `OP_SERVICE_ACCOUNT_TOKEN` で認証情報を取り出し，`data/runtime/op-secrets.json` を生成する．
2. **Pull**: push した commit のイメージ（`IMAGE_TAG` = commit SHA）を取得する．
3. **Backup**: マイグレーションの前に `pg_dump` で DB をダンプし，デプロイ先の `data/backups/` に保存する（デプロイで取ったものは新しい 10 件を残す）．`postgres_data` に PostgreSQL 16 の形式のデータが残っている場合は，db を作り直す前にデプロイを止める（[PostgreSQL のメジャー版の更新](#postgresql-のメジャー版の更新)）．
4. **Migrate**: `docker compose run --rm app prisma migrate deploy` でマイグレーションを適用する．
5. **Update**: `docker compose up -d --no-deps --force-recreate --wait app` で app だけを作り直し，healthy になるまで待つ．db は，compose の定義が変わったときだけ Backup の段階で作り直される．

### 必要な環境変数・Secrets

#### GitHub Secrets
- `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KEY`, `DEPLOY_PORT`, `DEPLOY_TARGET`

#### GitHub の設定
- Settings → Actions → General で，fork の PR の workflow の実行承認を「Require approval for all external contributors」にする（API での値は `all_external_contributors`）．workflow の条件に加えて，fork の PR を二重に止める．

#### デプロイ先 `.env`
- `POSTGRES_PASSWORD`: DB パスワード（必須）．app の `DATABASE_URL` は compose が `POSTGRES_*` から組み立てるので，`.env` に `DATABASE_URL` は要らない
- `OP_SERVICE_ACCOUNT_TOKEN`: 1Password サービスアカウントトークン
- `OP_VAULT`: 1Password のボルト名
- `OP_MF_ITEM_ID`: MF 用の 1Password アイテム名（既定: `MF_Main`）

### DB のバックアップと復元

データはデプロイ先の named volume `postgres_data` にしかない．デプロイのたびに，マイグレーションの前のダンプを `data/backups/my-assets-deploy-<日時>-<commit>.dump`（`pg_dump -Fc` の形式）に保存する．ダンプには取引の摘要と金額が入るので，ディレクトリは 0700，ファイルは 0600 にしている．

デプロイの間が空くとダンプも古くなるので，デプロイ先の crontab に次の行を足して毎日も取る．曜日ごとのファイルを上書きするので，7 件まで残る．`<DEPLOY_TARGET>` はデプロイ先のディレクトリに置き換える．

```sh
15 4 * * * cd <DEPLOY_TARGET> && umask 077 && docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > data/backups/my-assets-daily.dump.tmp && mv data/backups/my-assets-daily.dump.tmp "data/backups/my-assets-daily-$(date +\%a).dump"
```

復元するときは，app を止めてから `pg_restore --clean --if-exists --create` でダンプを戻す．`--clean` だけではダンプにあるオブジェクトしか消さないので，ダンプの後のマイグレーションが足したテーブルが残る．`--create` を付けて DB ごと作り直す．作り直す DB には接続できないので，`-d` には `postgres` を指定する．

```sh
docker compose stop app
docker compose exec -T db sh -c 'pg_restore --clean --if-exists --create -U "$POSTGRES_USER" -d postgres' < data/backups/<ファイル名>.dump
docker compose start app
```

app の起動時には，`Dockerfile` の `CMD` が `prisma migrate deploy` を実行する．失敗したマイグレーションを戻すために復元したときは，同じイメージで起動すると同じマイグレーションがもう一度適用される．`docker compose start app` の代わりに，前の commit のイメージ（`IMAGE_TAG=<前の commit SHA> docker compose up -d app`）で起動する．

### PostgreSQL のメジャー版の更新

PostgreSQL はメジャー版が変わるとデータディレクトリを読めないので，image のタグを変えるだけでは起動しない．また，18 以降のイメージは `PGDATA` を `/var/lib/postgresql/18/docker` に置くので，compose は volume を `/var/lib/postgresql` に mount する．16 の volume をそのまま渡すと，18 のイメージは空の DB を作らずにエラーで止まる．

16 から 18 へは，`scripts/upgrade-postgres-major.sh` でダンプとリストアによって移す．volume の名前は変えない．スクリプトは次の順に進め，どこかで失敗すると止まる．

1. app を止め，各テーブルの行数を数えてから `data/backups/my-assets-pg16-upgrade-<日時>.dump` にダンプする．
2. db を止め，volume を丸ごと `<volume>_pg16_backup` へ複製し，全ファイルのチェックサムを照合する．
3. volume を空にして 18 で初期化し，ダンプをリストアして，行数が一致することを確かめる．

デプロイ先では，16 の db が動いている状態で次を実行する．デプロイは，移行が済むまで Backup の手前で止まる．

```sh
cd <DEPLOY_TARGET>
bash scripts/upgrade-postgres-major.sh
IMAGE_TAG=<動いている app の commit SHA> docker compose up -d   # 18 の compose ファイルで起動する
```

開発環境でも，18 の compose ファイルで `mise run dev` を実行する前に，16 の `my-assets-db` を起動した状態で同じスクリプトを実行する（`my-assets-app` がなければ app の停止は飛ばす）．

18 で問題が出たときは，app と db を止め，退避した volume から戻して 16 の compose ファイルで起動する．退避した volume とダンプは自動では消さないので，18 での運用が落ち着いてから `docker volume rm <volume>_pg16_backup` で消す．

```sh
docker run --rm -v <volume>:/to -v <volume>_pg16_backup:/from:ro postgres:16.16-alpine sh -c 'find /to -mindepth 1 -delete && cp -a /from/. /to/'
```

### 本番の前段（Cloudflare と Basic 認証）

本番は Cloudflare を経由して公開し，アプリより手前で Basic 認証をかけている．

- **認証**: アプリ自体には認証がない．前段の Basic 認証を外すと，誰でもページを見られ，Server Actions から同期の実行や設定の変更ができる．
- **PWA の経路**: PWA のマニフェストとアイコン（`/my-assets/manifest.webmanifest`，`/my-assets/icon/`，`/my-assets/apple-icon/`）だけは Basic 認証から外す．設定は [docs/d0005_2027-01-02_pwa.md](docs/d0005_2027-01-02_pwa.md) を参照する．
- **CSP**: Cloudflare の Rocket Loader は，nonce の付かない自身のスクリプトを HTML に差し込む．そのため `src/proxy.ts` の `script-src` は nonce を使わず，`'self' 'unsafe-inline' ajax.cloudflare.com` にしている．Cloudflare で Rocket Loader を止めた場合は，nonce 方式（`4f8f4c8`）に戻せる．

## ライセンス

MIT License
