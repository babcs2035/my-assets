# CI/CD の構成の見直し（2026-12-30）

`.github/workflows/ci-cd.yml` を self-hosted runner で動かし，build のキャッシュが効くようにし，デプロイの処理を `scripts/` に切り出す計画．

## 目的

- `main` への push から本番への反映までの時間を短くする．`facbdc8` の実行は 13.8 分で，内訳は次の表の通り．
- ジョブとステップを統合し，名前を役割がわかるものにそろえる．
- workflow に埋め込まれた約 200 行の bash と Python を，読み直しと構文の検査ができるファイルに移す．

| ジョブ | 時間 | 主な内訳 |
| :--- | ---: | :--- |
| Code Quality Checks | 38 秒 | install 7 秒，`pnpm build` 13 秒 |
| Build & Push Docker Image | 649 秒 | GHA キャッシュへの書き出し 249 秒，QEMU での arm64 の Playwright 114 秒と `install-deps` 73 秒，buildx の後片付け 36 秒 |
| Deploy to Server | 132 秒 | イメージ（2.36 GB）の pull 56 秒，migrate 15 秒，db の再作成 11 秒，app の起動待ち 20 秒 |

GHA キャッシュには buildkit の項目が残っておらず，依存の層も毎回作り直していた．

## 決めたこと

| 項目 | 内容 |
| :--- | :--- |
| runner | 全ジョブを `[self-hosted, Linux, X64]` で動かす |
| ジョブの順序 | `check` → `image` → `deploy` の直列 |
| `workflow_dispatch` | `main` への push と同じ（push とデプロイを行う）．`main` 以外から起動したときは push もデプロイもしない |
| PR | 同じリポジトリのブランチからの PR だけ，`check` と amd64 の `image`（push しない）を走らせる．fork からの PR は走らせない |
| イメージ | amd64 と arm64 の両方を作る．arm64 は QEMU で build する |
| build のキャッシュ | runner に常駐させる専用の builder `my-assets`（docker-container ドライバ）が持つ．外へは書き出さない |
| キャッシュの上限 | build の後に `docker buildx prune --builder my-assets --max-used-space 128GB` |
| デプロイの処理 | `scripts/deploy.sh` と `scripts/extract-op-secrets.py` に移し，compose ファイルと一緒に scp で送る |
| 対象外 | ドキュメントだけの変更で起動しないようにすること．イメージを小さくすること（`node_modules` の本番用の依存への絞り込み） |

## runner のマシン（back-ktak-dev）について確かめたこと

- Ubuntu 26.04，x86_64，14 コア，メモリ 30 GB，ディスクの空き 387 GB．
- Docker 29.9.2（containerd のイメージストア），buildx v0.38.1．`qemu-aarch64` の binfmt は登録済みだが，`/etc/binfmt.d` にはないので再起動で消える．このため，`docker/setup-qemu-action` のステップは残す．
- runner はユーザー `babcs2035`（docker グループ）で動く．同じ Docker デーモンを `gelande-lab` の runner 2 台と共有している．専用の builder を使うのは，そのキャッシュを他のリポジトリと分け，prune の対象をこのリポジトリの分だけにするためである．
- **tailnet に参加済みで，`ktak-dev:22` に届く**．`tailscale/github-action` はジョブの最後に `tailscale logout` を実行するので，このマシンで使うとマシンごと tailnet から外れる．Tailscale のステップは削除し，`TS_OAUTH_CLIENT_ID` と `TS_OAUTH_SECRET` は使わなくなる．

## 構成

```
push to main / workflow_dispatch (main):  check → image (amd64 + arm64, push) → deploy
pull_request（同じリポジトリから）:        check → image (amd64, push しない)
```

```yaml
env:
  IMAGE: ghcr.io/babcs2035/my-assets
  BUILDER: my-assets
  PUBLISH: ${{ github.event_name != 'pull_request' && github.ref == 'refs/heads/main' }}

jobs:
  check:   # Check out → Set up mise → Install dependencies → Run checks (mise run check)
  image:   # Check out → Set up QEMU → Set up builder → Log in to GHCR → Build and push image → Prune build cache
  deploy:  # Check out → Upload deploy files → Run deploy script
```

- `check` は pre-commit hook と同じ `mise run check` を実行する．`pnpm build` は `image` の中の build と重なるので外す．
- `Dockerfile` の runner ステージでは，lockfile が変わったときだけ変わる層（`node_modules`，Playwright のブラウザ，`apt-get` と `playwright install-deps`）を先に置き，毎回変わるアプリの成果物を後に置く．ソースだけの変更では，arm64 の重い層をキャッシュから読める．
- `scripts/deploy.sh` は，今の埋め込みの処理と同じ順に進む．変えるのは次の 2 点である．
  - app だけを `docker compose up -d --wait --no-deps --force-recreate app` で作り直す（db は設定が変わったときだけ作り直す）．
  - healthcheck に `start_interval: 2s` を加え，起動直後は短い間隔で healthy を判定する．
- 1Password のフィールド名をログに出す処理は削除する．

## 影響範囲

- `.github/workflows/ci-cd.yml`，`Dockerfile`，`docker-compose.yml`，`docker-compose.production.yml`，`scripts/deploy.sh`（新規），`scripts/extract-op-secrets.py`（新規），README のデプロイの節．
- GitHub の設定（ユーザーがウェブ画面で行う）: fork の PR の実行承認を「外部の貢献者すべて」にする．`TS_OAUTH_*` の secrets は不要になる．

## 確認の方法

- `actionlint` で workflow を，`bash -n` で `scripts/deploy.sh` を，`python3 -m py_compile` で Python を検査する．
- runner ステージを並べ替えた `Dockerfile` をローカルで build し，使い捨ての DB に対して既定の `CMD`（migrate，seed，起動）と healthcheck が通ることを確かめる．
- workflow 全体の動作は，push の後の実行でしか確かめられない．実行後にジョブとステップの時間を測り，上の表と比べる．

## 結果

| commit | 内容 |
| :--- | :--- |
| `6a6d4ee` | `Dockerfile` の runner ステージの層の順序を変えた |
| `45bd819` | `upgrade-postgres-major.sh` の準備完了の確認で，`pipefail` のもとの競合を直した（ShellCheck SC2337） |
| `ecb2a6d` | `scripts/deploy.sh` と `scripts/extract-op-secrets.py` を作り，app の healthcheck に `start_interval` を加えた |
| `dfbbf5a` | workflow を self-hosted runner と専用の builder で動く形に書き直し，README を更新した |

確認したこと:

- 並べ替えた `Dockerfile` のイメージは，`/app` と Playwright のブラウザの 48,252 ファイルの中身が並べ替え前と同じ（pnpm 自身の状態ファイルを除く．`node_modules/.prisma` の権限は 1777 から 755）．ソースだけを変えた build では，`apt-get` と `install-deps` の層をキャッシュから読む．使い捨ての PostgreSQL 18 に対して，既定の `CMD`（マイグレーション 20 件，seed，起動），healthcheck，ページの表示が通る．
- `extract-op-secrets.py` は，偽の `op` で，PASSWORD 型と OTP 型の項目，ラベルによる代替の項目，取得できない項目（終了 1 で既存のファイルを残す），ファイルの権限（0700 と 0644）を確かめた．
- `docker compose up -d --no-deps --force-recreate --remove-orphans --wait app` は，`interval: 30s` でも `start_interval: 2s` により 3 秒で healthy を返し，db のコンテナを作り直さない．
- `actionlint` 1.7.12（ShellCheck との連携を含む）と ShellCheck 0.12.0 が警告なしで通る．builder の作成のコマンドは，2 回目には何もしない．

まだ確かめていないこと（push の後の実行でしか確かめられない）:

- self-hosted runner での各ジョブの動作と時間．`mise-action` での mise のインストール，builder `my-assets` の初回作成，QEMU での arm64 の build，GHCR への push を含む．
- runner のホストから `DEPLOY_HOST` への scp と ssh．DEPLOY_HOST の値は secrets にあるので見ていない．runner のホストから `ktak-dev:22` に届くことは確かめた．
- `scripts/deploy.sh` の本番での通しの実行．

### push の後の実行

- 1 回目（`710ca43`，run 52755334470）: `check` は 24 秒で通った．`image` は arm64 の `prisma generate` で失敗した（d0006 の UPG-9）．`deploy` は skip され，本番は変わっていない．
- 2 回目（`294d63c`，run 52759706551）: すべて成功し，合計 5.8 分（改修前は 13.8 分）．
  - `check` 22 秒．
  - `image` 187 秒．このうち build と push が 128 秒，QEMU のセットアップが 34 秒．Node 24 への変更で arm64 の依存の層を作り直した．
  - `deploy` 132 秒．このうち pull が 75 秒（base イメージが変わり，全層を取り直した），バックアップが 1 秒，migrate が 3 秒（改修前は 15 秒），app の healthy までが 14 秒（改修前は 20 秒）．db は作り直されなかった．
  - ktak-dev では，`294d63c` の app（Node v24.24.0，Debian 12）が healthy で，DB を読む 6 つのページが 200 を返す．deploy の後の app と db のログに ERROR はない．op-secrets.json は更新後の 2 項目で作り直され，app から読める．
- 3 回目（`a8ed722`，run 52761336782．ドキュメントだけの変更で，依存の層はキャッシュから読む）: すべて成功し，合計 3.2 分．
  - `check` 16 秒．
  - `image` 124 秒．このうち build と push が 60 秒，QEMU のセットアップが 35 秒．
  - `deploy` 45 秒．このうちデプロイのスクリプトが 28 秒．
