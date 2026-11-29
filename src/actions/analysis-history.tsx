"use server";

// 分析の本文とプロンプトを，表示が要求されたときに取得する．
import { AnalysisMarkdown } from "@/components/analysis/analysis-markdown";
import { prisma } from "@/lib/prisma";

/** 指定した分析の本文をサーバーで描画する． */
export async function getAnalysisBody(id: string): Promise<React.ReactNode> {
  const result = await prisma.assetAnalysis.findFirst({
    where: { id, status: { not: "PENDING" } },
    select: { status: true, content: true, error: true },
  });
  if (!result) return null;
  if (result.status === "COMPLETED")
    return <AnalysisMarkdown content={result.content} />;
  return (
    <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
      {result.error}
    </div>
  );
}

/** 開いた分析のプロンプトだけを返す． */
export async function getAnalysisPrompt(id: string): Promise<string | null> {
  const result = await prisma.assetAnalysis.findFirst({
    where: { id, status: { not: "PENDING" } },
    select: { prompt: true },
  });
  return result?.prompt ?? null;
}
