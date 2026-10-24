# AI 分析が失敗する問題の調査と対応（2026-10-24）

ローカルでもデプロイ先でも，分析ページの「分析を実行」がエラーになる．その原因の調査結果と対応を記録する．

## 仕組み

`src/actions/analysis.ts` の `runAssetAnalysis()` が，`LLAMA_SERVER_URL` で指定した llama-server（OpenAI 互換 API，router モード）に chat completions を POST する．外部の SaaS は使っていない．

## 確認した事実

- Node.js は 24.21.0（`Dockerfile` も同じ）で，組み込みの undici は 7.29.1 である（`node -p process.versions.undici`）．undici の `headersTimeout` と `bodyTimeout` の既定値はどちらも 300 秒である．
- ローカルの llama-server は `localhost:8080`（ssh のトンネル）で応答し，`/health` は `ok` を返す．`/v1/models` は 2 件のモデルを返し，どちらも `status` は `unloaded` だった．`--sleep-idle-seconds 900` で起動しているため，15 分使わないとモデルが外れ，次の要求で読み込み直す．
- `.env` の `LLAMA_MODEL_NAME` は `/v1/models` に含まれる．
- 推論の要求を送る確認と，DB の `AssetAnalysis` の失敗記録を読む確認は，権限の判定で拒否されたため実施していない．このため，下の ANA-10 は実測ではなく，設定と既定値からの推定である．
- ANA-10 と ANA-12 の対応後に，利用者がローカル（ホストの `next dev`）で実行したログは `TypeError: fetch failed` で，原因は `getaddrinfo ENOTFOUND host.docker.internal` だった．ローカルの失敗は ANA-8 によるもので，llama-server には要求が届いていない．
- `6f27b49` のデプロイ後に，デプロイ先で実行したログは `TypeError: fetch failed` で，原因は `connect ECONNREFUSED 127.0.0.1:18080` だった．デプロイ先の `.env` は `LLAMA_SERVER_URL="http://localhost:18080/v1/chat/completions"` で，コンテナの中の `localhost` はコンテナ自身を指す．ホストで `curl localhost:18080/models` を実行すると応答があり，`LLAMA_MODEL_NAME` のモデルも一覧に含まれていた（ANA-13）．
- デプロイ先（`ssh oci`，`~/apps/my-assets`）で読み取りだけの確認をした．18080 番は ssh のトンネルが `0.0.0.0:18080` で待ち受けている．`app` コンテナの中で `host.docker.internal` は `172.17.0.1`（`docker0` のアドレス）に解決される．このため，`.env` の `LLAMA_SERVER_URL` のホストを `host.docker.internal` に変えれば届く見込みである．ホストの iptables の INPUT チェーンがコンテナからの通信を拒否していれば，それでも届かない．
- `app` コンテナの中から `fetch("http://host.docker.internal:18080/v1/models")` を実行すると，`UND_ERR_CONNECT_TIMEOUT` になった．名前解決は成功し，TCP の SYN に応答が返っていない．その後，利用者が `.env` の `LLAMA_SERVER_URL` を `http://host.docker.internal:18080/v1/chat/completions` に変え，`docker compose up -d --force-recreate app` で作り直した．
- デプロイ先の iptables の INPUT チェーンは，ポリシーが `DROP` で，許可しているのは `lo`，`tailscale0`，確立済みの通信（`RELATED,ESTABLISHED`），`ts-input` だけである．ufw は入っていない．`app` は compose が作るブリッジ `my-assets_default`（`172.24.0.3`，ゲートウェイ `172.24.0.1`）に繋がっている．コンテナから `172.17.0.1:18080` への SYN は `br-` で始まるブリッジのインターフェースからホストの INPUT に入り，どのルールにも当たらずポリシーで捨てられる（ANA-14）．
- ANA-14 の一時的なルールを足したあと，デプロイ先で分析を実行すると成功した（2026-10-24）．デプロイ先の失敗は，ANA-13 と ANA-14 の 2 つが重なったものだった．
- デプロイ先の `/etc/iptables/rules.v4` は `*raw`，`*nat`，`*filter` の節を持ち，`*filter` の INPUT のルール（`ts-input` への分岐，`lo`，`tailscale0`，確立済みの通信）が 2 組ずつ書かれている．`netfilter-persistent save` で Docker や Tailscale のチェーンごと保存したものとみられる．

## 問題

| ID | 重大度 | 内容 | 場所 | 状態 |
| :--- | :--- | :--- | :--- | :--- |
| ANA-10 | High | `stream: false` のため，モデルの読み込みと生成（思考過程を含めて最大 16384 トークン）が終わるまで応答ヘッダーが返らない．300 秒を超えると undici の `headersTimeout` で `fetch` が例外を投げ，環境を問わず「予期しないエラー」になる | `src/actions/analysis.ts` の LLM への問い合わせ | 対応済み（`6f27b49`）．ローカルとデプロイ先のどちらでも，失敗の原因としては確認できていない |
| ANA-12 | Medium | 名前解決の失敗，接続の拒否，タイムアウトが，すべて「予期しないエラー」という同じ文言になり，画面から原因を区別できない | 同上 | 対応済み（`6f27b49`） |
| ANA-7 | High | 開発用の `docker-compose.yml` の `app` に `LLAMA_SERVER_URL` と `LLAMA_MODEL_NAME` が渡されていない．compose で起動すると「URL が設定されていません」になる | `docker-compose.yml:29-35` | 未対応（設定ファイルの変更のため確認待ち） |
| ANA-8 | High | `.env` の URL のホスト名は `host.docker.internal` で，ホストで動かす `next dev` からは解決できない | `.env`（リポジトリの外） | ローカルの原因として確定（2026-10-24 のログ）．利用者が `.env` を直す |
| ANA-9 | Medium | ssh のトンネルは `127.0.0.1` と `::1` でしか待ち受けないため，コンテナから `host-gateway` 経由では届かない | ローカルの ssh 設定 | 未対応 |
| ANA-11 | 不明 | 本番の compose の既定値（ポート `18080`，モデル `unsloth/Qwen3.6-35B-A3B-MTP-GGUF:Q4_K_XL`）を，デプロイ先の `.env` が上書きしているか分からない．上書きしていなければ，モデルが見つからず HTTP エラーになる | `docker-compose.production.yml:35-36` | 確認済み．デプロイ先の `.env` が両方を上書きしており，モデル名は正しい |
| ANA-13 | High | デプロイ先の `.env` の `LLAMA_SERVER_URL` のホストが `localhost` で，コンテナからはホストの llama-server に届かない．compose の既定値の `host.docker.internal` を使えば `extra_hosts: host-gateway` でホストに届く．ただし，ホスト側の 18080 が `127.0.0.1` でしか待ち受けていなければ，ANA-9 と同じ理由で届かない | デプロイ先の `.env`（リポジトリの外） | 対応済み（2026-10-24 に利用者が `.env` を変え，`app` を作り直した） |
| ANA-14 | High | デプロイ先の iptables の INPUT のポリシーが `DROP` で，compose のブリッジ（`br-` で始まるインターフェース）からホストへの通信を許可するルールがない．コンテナから 18080 番への接続は応答なしで捨てられ，`UND_ERR_CONNECT_TIMEOUT` になる | デプロイ先の iptables（リポジトリの外） | 対応済み．2026-10-24 に利用者が `iptables -I INPUT -i br-+ -p tcp --dport 18080 -j ACCEPT` を足し，コンテナから `/v1/models` に届くことと分析が成功することを確かめた．同じルールを `/etc/iptables/rules.v4` の `*filter` の INPUT の先頭に `-A INPUT -i br-+ -p tcp -m tcp --dport 18080 -j ACCEPT` として書き足した（バックアップは `rules.v4.bak-20261024`） |

## 対応（ANA-10，ANA-12）

- `stream: true` で問い合わせ，`src/lib/llama-server.ts` の `readChatCompletionStream()` で SSE を読む．ヘッダーはすぐに返り，`bodyTimeout` はチャンクの間隔に対して働くので，生成が続く限り切れない．
- 全体の上限は `AbortSignal.timeout()` で 20 分（`ANALYSIS_REQUEST_TIMEOUT_MINUTES`）とする．
- `fetch` とストリームの読み取りで起きた例外だけを `describeLlamaRequestError()` で分類し，「時間内に終わらない」「応答を読み取れない」「通信できない」の固定の文言にする．例外の message は画面に出さない（ANA-4 の方針を保つ）．

```ts
response = await fetch(llamaUrl, {
  // ...
  body: JSON.stringify({ /* ... */ stream: true }),
  signal: AbortSignal.timeout(ANALYSIS_REQUEST_TIMEOUT_MINUTES * MS_PER_MINUTE),
});
streamed = await readChatCompletionStream(response.body);
```

## 残るリスク

- ブラウザからサーバーアクションへの要求は，生成が終わるまで開いたままになる．デプロイ先の前段にあるリバースプロキシの読み取りタイムアウトがこれより短いと，画面には「分析の実行中にエラーが発生しました．」と出る．この場合もサーバー側の処理は続き，結果は DB に保存され，再読み込みすると表示される．
- ANA-10 の対応は，長い生成で undici の 300 秒の制限にかからないための予防として残す．デプロイ先ではストリーミングでの分析が成功している．
