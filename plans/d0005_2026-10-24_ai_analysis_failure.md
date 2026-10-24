# AI 分析が失敗する問題の調査と対応（2026-10-24）

ローカルでもデプロイ先でも，分析ページの「分析を実行」がエラーになる．その原因の調査結果と対応を記録する．

## 仕組み

`src/actions/analysis.ts` の `runAssetAnalysis()` が，`LLAMA_SERVER_URL` で指定した llama-server（OpenAI 互換 API，router モード）に chat completions を POST する．外部の SaaS は使っていない．

## 確認した事実

- Node.js は 24.21.0（`Dockerfile` も同じ）で，組み込みの undici は 7.29.1 である（`node -p process.versions.undici`）．undici の `headersTimeout` と `bodyTimeout` の既定値はどちらも 300 秒である．
- ローカルの llama-server は `localhost:8080`（ssh のトンネル）で応答し，`/health` は `ok` を返す．`/v1/models` は 2 件のモデルを返し，どちらも `status` は `unloaded` だった．`--sleep-idle-seconds 900` で起動しているため，15 分使わないとモデルが外れ，次の要求で読み込み直す．
- `.env` の `LLAMA_MODEL_NAME` は `/v1/models` に含まれる．
- 推論の要求を送る確認と，DB の `AssetAnalysis` の失敗記録を読む確認は，権限の判定で拒否されたため実施していない．このため，下の ANA-10 は実測ではなく，設定と既定値からの推定である．
- ANA-10 と ANA-12 の対応後に，利用者がローカル（ホストの `next dev`）で実行したログは `TypeError: fetch failed` で，原因は `getaddrinfo ENOTFOUND host.docker.internal` だった．ローカルの失敗は ANA-8 によるもので，llama-server には要求が届いていない．デプロイ先の原因はまだ分からない．

## 問題

| ID | 重大度 | 内容 | 場所 | 状態 |
| :--- | :--- | :--- | :--- | :--- |
| ANA-10 | High | `stream: false` のため，モデルの読み込みと生成（思考過程を含めて最大 16384 トークン）が終わるまで応答ヘッダーが返らない．300 秒を超えると undici の `headersTimeout` で `fetch` が例外を投げ，環境を問わず「予期しないエラー」になる | `src/actions/analysis.ts` の LLM への問い合わせ | 対応済み（未コミット）．ローカルの失敗の原因ではなかった |
| ANA-12 | Medium | 名前解決の失敗，接続の拒否，タイムアウトが，すべて「予期しないエラー」という同じ文言になり，画面から原因を区別できない | 同上 | 対応済み（未コミット） |
| ANA-7 | High | 開発用の `docker-compose.yml` の `app` に `LLAMA_SERVER_URL` と `LLAMA_MODEL_NAME` が渡されていない．compose で起動すると「URL が設定されていません」になる | `docker-compose.yml:29-35` | 未対応（設定ファイルの変更のため確認待ち） |
| ANA-8 | High | `.env` の URL のホスト名は `host.docker.internal` で，ホストで動かす `next dev` からは解決できない | `.env`（リポジトリの外） | ローカルの原因として確定（2026-10-24 のログ）．利用者が `.env` を直す |
| ANA-9 | Medium | ssh のトンネルは `127.0.0.1` と `::1` でしか待ち受けないため，コンテナから `host-gateway` 経由では届かない | ローカルの ssh 設定 | 未対応 |
| ANA-11 | 不明 | 本番の compose の既定値（ポート `18080`，モデル `unsloth/Qwen3.6-35B-A3B-MTP-GGUF:Q4_K_XL`）を，デプロイ先の `.env` が上書きしているか分からない．上書きしていなければ，モデルが見つからず HTTP エラーになる | `docker-compose.production.yml:35-36` | 未確認 |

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
- ANA-10 が実際の原因かは，デプロイ後のログ（`docker compose logs app | grep '\[Analysis\]'`）で確かめる．
