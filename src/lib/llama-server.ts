// llama-server（OpenAI 互換 API）のストリーミング応答を読み取り，失敗の理由を画面向けの文言に変換する．

const SSE_DATA_PREFIX = "data:";
const SSE_DONE_MARKER = "[DONE]";
// ログに残す不正な行の最大長（本文が長くてもログを膨らませない）
const INVALID_LINE_LOG_LENGTH = 200;

type ChatCompletionChunk = {
  choices?: Array<{
    delta?: { content?: string | null; reasoning_content?: string | null };
  }>;
  error?: unknown;
};

/**
 * ストリームから組み立てた生成結果である．
 * reasoning_content は思考過程を出すモデルだけが返す．
 */
export type StreamedChatCompletion = {
  content: string;
  reasoningContent: string;
};

/**
 * llama-server の応答が想定した形式でないことを表す例外である．
 * message には応答の一部が入るため，ログにだけ出して画面には出さない．
 */
export class LlamaResponseFormatError extends Error {
  override name = "LlamaResponseFormatError";
}

/**
 * SSE の 1 行を解釈し，生成された断片を累積する関数である．
 * data 行以外（空行，": " で始まるコメント）と終端の [DONE] は無視する．
 */
function appendSseLine(acc: StreamedChatCompletion, line: string): void {
  if (!line.startsWith(SSE_DATA_PREFIX)) return;
  const data = line.slice(SSE_DATA_PREFIX.length).trim();
  if (data === SSE_DONE_MARKER) return;

  let chunk: ChatCompletionChunk;
  try {
    chunk = JSON.parse(data) as ChatCompletionChunk;
  } catch {
    throw new LlamaResponseFormatError(
      `Invalid JSON in SSE line: ${data.slice(0, INVALID_LINE_LOG_LENGTH)}`,
    );
  }
  // llama-server は生成の途中で失敗すると，HTTP 200 のまま error を data 行で送る
  if (chunk.error !== undefined) {
    throw new LlamaResponseFormatError(
      `Error in SSE stream: ${JSON.stringify(chunk.error).slice(0, INVALID_LINE_LOG_LENGTH)}`,
    );
  }

  const delta = chunk.choices?.[0]?.delta;
  acc.content += delta?.content ?? "";
  acc.reasoningContent += delta?.reasoning_content ?? "";
}

/**
 * chat completions のストリーミング応答（SSE）を最後まで読み，本文を組み立てる関数である．
 * 非ストリーミングでは生成が終わるまで応答ヘッダーが返らず，undici の headersTimeout（300 秒）で
 * fetch が失敗するため，分析ではストリーミングで受け取る．
 */
export async function readChatCompletionStream(
  body: ReadableStream<Uint8Array>,
): Promise<StreamedChatCompletion> {
  const acc: StreamedChatCompletion = { content: "", reasoningContent: "" };
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  // チャンクの境界は行の途中にも来るため，改行までをバッファに溜めてから解釈する
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIndex = buffer.indexOf("\n");
    while (newlineIndex !== -1) {
      appendSseLine(acc, buffer.slice(0, newlineIndex).trim());
      buffer = buffer.slice(newlineIndex + 1);
      newlineIndex = buffer.indexOf("\n");
    }
  }
  buffer += decoder.decode();
  appendSseLine(acc, buffer.trim());

  return acc;
}

/**
 * llama-server への問い合わせで起きた例外を，画面に出す文言に変換する関数である．
 * 例外の message には接続先や応答の一部が含まれうるため，文言は種類ごとに固定する (ANA-4)．
 */
export function describeLlamaRequestError(
  error: unknown,
  timeoutMinutes: number,
): string {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return `分析サーバーの応答が ${timeoutMinutes} 分以内に終わりませんでした．しばらくしてから再実行してください．`;
  }
  if (error instanceof LlamaResponseFormatError) {
    return "分析サーバーの応答を読み取れませんでした．詳細はサーバーログを確認してください．";
  }
  // Node.js の fetch は，名前解決の失敗，接続の拒否，通信の切断を TypeError で投げる
  if (error instanceof TypeError) {
    return "分析サーバーと通信できませんでした．LLAMA_SERVER_URL と分析サーバーの状態を確認してください．";
  }
  return "分析中に予期しないエラーが発生しました．詳細はサーバーログを確認してください．";
}
