// llama-server のストリーミング応答の読み取りと，失敗理由の文言への変換を検証する．
import { describe, expect, it } from "vitest";
import {
  describeLlamaRequestError,
  LlamaResponseFormatError,
  readChatCompletionStream,
} from "@/lib/llama-server";

const TIMEOUT_MINUTES = 20;

/**
 * 渡した文字列を 1 つずつチャンクとして流す ReadableStream を作る．
 * チャンクの区切りを行の途中に置けるので，境界の扱いを確かめられる．
 */
function buildStreamFromChunks(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

/**
 * delta を 1 つ持つ SSE の data 行を作る．
 */
function buildDeltaLine(delta: Record<string, string>): string {
  return `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
}

describe("readChatCompletionStream", () => {
  it("複数の data 行の delta.content をつなげて本文にする", async () => {
    const stream = buildStreamFromChunks([
      buildDeltaLine({ content: "資産は" }),
      buildDeltaLine({ content: "増えた．" }),
      "data: [DONE]\n\n",
    ]);

    const result = await readChatCompletionStream(stream);

    expect(result.content).toBe("資産は増えた．");
  });

  it("行の途中や多バイト文字の途中で区切られたチャンクも 1 行として読む", async () => {
    const line = buildDeltaLine({ content: "資産" });
    const bytes = new TextEncoder().encode(line);
    // 「資」の UTF-8 の 3 バイトの途中で区切る
    const splitAt = bytes.indexOf(0xe8) + 1;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, splitAt));
        controller.enqueue(bytes.slice(splitAt));
        controller.close();
      },
    });

    const result = await readChatCompletionStream(stream);

    expect(result.content).toBe("資産");
  });

  it("reasoning_content は本文とは別に累積する", async () => {
    const stream = buildStreamFromChunks([
      buildDeltaLine({ reasoning_content: "考える" }),
      buildDeltaLine({ content: "結論" }),
    ]);

    const result = await readChatCompletionStream(stream);

    expect(result).toEqual({ content: "結論", reasoningContent: "考える" });
  });

  it("コメント行と空行は無視する", async () => {
    const stream = buildStreamFromChunks([
      ": keep-alive\n\n",
      buildDeltaLine({ content: "本文" }),
    ]);

    const result = await readChatCompletionStream(stream);

    expect(result.content).toBe("本文");
  });

  it("最後の行が改行で終わっていなくても読む", async () => {
    const stream = buildStreamFromChunks([
      `data: ${JSON.stringify({ choices: [{ delta: { content: "末尾" } }] })}`,
    ]);

    const result = await readChatCompletionStream(stream);

    expect(result.content).toBe("末尾");
  });

  it("data 行が JSON でなければ LlamaResponseFormatError を投げる", async () => {
    const stream = buildStreamFromChunks(["data: {broken\n\n"]);

    await expect(readChatCompletionStream(stream)).rejects.toBeInstanceOf(
      LlamaResponseFormatError,
    );
  });

  it("ストリームの途中で error が届いたら LlamaResponseFormatError を投げる", async () => {
    const stream = buildStreamFromChunks([
      buildDeltaLine({ content: "途中まで" }),
      `data: ${JSON.stringify({ error: { code: 500, message: "failed" } })}\n\n`,
    ]);

    await expect(readChatCompletionStream(stream)).rejects.toBeInstanceOf(
      LlamaResponseFormatError,
    );
  });
});

describe("describeLlamaRequestError", () => {
  it("AbortSignal.timeout による中断は，待った分数を含む文言にする", () => {
    const error = new DOMException("timed out", "TimeoutError");

    expect(describeLlamaRequestError(error, TIMEOUT_MINUTES)).toContain(
      `${TIMEOUT_MINUTES} 分以内に終わりませんでした`,
    );
  });

  it("応答の形式の誤りは，応答の内容を含めない固定の文言にする", () => {
    const error = new LlamaResponseFormatError(
      "Invalid JSON in SSE line: secret",
    );

    const message = describeLlamaRequestError(error, TIMEOUT_MINUTES);

    expect(message).toContain("読み取れませんでした");
    expect(message).not.toContain("secret");
  });

  it("fetch の TypeError は，接続先を含めずに通信の失敗として伝える", () => {
    const error = new TypeError("fetch failed", {
      cause: new Error("getaddrinfo ENOTFOUND host.docker.internal"),
    });

    const message = describeLlamaRequestError(error, TIMEOUT_MINUTES);

    expect(message).toContain("通信できませんでした");
    expect(message).not.toContain("host.docker.internal");
  });

  it("それ以外の例外は予期しないエラーとして伝える", () => {
    const error = new Error("Prisma query failed");

    expect(describeLlamaRequestError(error, TIMEOUT_MINUTES)).toContain(
      "予期しないエラー",
    );
  });
});
