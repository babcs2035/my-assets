import type { Metadata } from "next";
import { Suspense } from "react";
import { getAnalysisSummaries } from "@/actions/analysis";
import { getAnalysisBody } from "@/actions/analysis-history";
import { AnalysisContent } from "@/components/analysis/analysis-content";
import logger from "@/lib/logger";

/**
 * 分析ページメタデータである．
 * クライアントページのままでは metadata をエクスポートできないため，
 * サーバーコンポーネントとクライアントコンポーネントを分離している．
 */
export const metadata: Metadata = {
  title: "分析 | My Assets",
  description: "AI による資産分析結果の表示と履歴管理",
};

/**
 * 分析ページコンポーネントである．
 * メタデータを提供するサーバーコンポーネントで，実体は AnalysisContent が担う．
 */
export default function AnalysisPage() {
  return (
    <Suspense fallback={<AnalysisContent history={null} latestBody={null} />}>
      <AnalysisData />
    </Suspense>
  );
}

/** 最新の本文と履歴の見出しをサーバーで用意する． */
async function AnalysisData(): Promise<React.JSX.Element> {
  try {
    const history = await getAnalysisSummaries();
    const latest = history[0];
    const latestBody = latest ? await getAnalysisBody(latest.id) : null;
    return <AnalysisContent history={history} latestBody={latestBody} />;
  } catch (error) {
    logger.error({ err: error }, "Failed to load analysis history.");
    return <AnalysisContent history={[]} latestBody={null} loadFailed />;
  }
}
