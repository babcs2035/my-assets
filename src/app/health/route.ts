// Compose がアプリの HTTP 応答を確認するためのエンドポイントである．

/** ページ描画や DB 接続を待たずに稼働状態を返す． */
export function GET(): Response {
  return new Response(null, { status: 204 });
}
