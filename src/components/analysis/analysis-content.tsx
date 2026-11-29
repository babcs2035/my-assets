"use client";

// 分析ページのクライアントコンテンツである．
// 分析結果の表示，履歴一覧，手動分析実行，削除機能を提供する．
import { Calendar, CheckCircle2, Loader2, Trash2, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { type AnalysisSummary, runAssetAnalysis } from "@/actions/analysis";
import { getAnalysisBody, getAnalysisPrompt } from "@/actions/analysis-history";
import { PageHeader } from "@/components/page-header";
import { DeleteConfirmDialog } from "@/components/settings/delete-confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatJSTDateTime } from "@/lib/utils";

/** サーバーから受け取った分析履歴を表示し，開いた本文とプロンプトを読み込む． */
export function AnalysisContent({
  history,
  latestBody,
  loadFailed = false,
}: {
  history: AnalysisSummary[] | null;
  latestBody: React.ReactNode;
  loadFailed?: boolean;
}): React.JSX.Element {
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const latestResult = history?.[0];
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showPromptId, setShowPromptId] = useState<string | null>(null);
  const [bodies, setBodies] = useState<Record<string, React.ReactNode>>({});
  const [prompts, setPrompts] = useState<Record<string, string | null>>({});
  const [failedBodyId, setFailedBodyId] = useState<string | null>(null);
  const [failedPromptId, setFailedPromptId] = useState<string | null>(null);

  useEffect(() => {
    if (loadFailed) toast.error("分析結果の読み込みに失敗しました．");
  }, [loadFailed]);

  const hasBody = expandedId !== null && expandedId in bodies;
  useEffect(() => {
    if (!expandedId || hasBody || expandedId === latestResult?.id) return;
    let active = true;
    void getAnalysisBody(expandedId)
      .then(body => {
        if (active) setBodies(current => ({ ...current, [expandedId]: body }));
      })
      .catch((error: unknown) => {
        console.error("Failed to read the analysis body.", error);
        if (active) setFailedBodyId(expandedId);
      });
    return () => {
      active = false;
    };
  }, [expandedId, hasBody, latestResult?.id]);

  const promptId = showPromptId === "latest" ? latestResult?.id : showPromptId;
  const hasPrompt = Boolean(promptId && promptId in prompts);
  useEffect(() => {
    if (!promptId || hasPrompt) return;
    let active = true;
    void getAnalysisPrompt(promptId)
      .then(prompt => {
        if (active) setPrompts(current => ({ ...current, [promptId]: prompt }));
      })
      .catch((error: unknown) => {
        console.error("Failed to read the analysis prompt.", error);
        if (active) setFailedPromptId(promptId);
      });
    return () => {
      active = false;
    };
  }, [promptId, hasPrompt]);

  /**
   * 手動で分析を実行する関数である．
   */
  const handleRunAnalysis = useCallback(async () => {
    setLoading(true);
    try {
      const result = await runAssetAnalysis();

      if (result.success) {
        toast.success("分析が完了しました．");
        refresh(() => router.refresh());
      } else {
        toast.error(`分析に失敗しました: ${result.error}`);
        refresh(() => router.refresh());
      }
    } catch {
      toast.error("分析の実行中にエラーが発生しました．");
    } finally {
      setLoading(false);
    }
  }, [router]);

  /**
   * 分析結果を削除する関数である．
   */
  const handleDeleteAnalysis = useCallback(
    async (id: string) => {
      setDeletingId(id);
      try {
        const { deleteAnalysisResult } = await import("@/actions/analysis");
        const result = await deleteAnalysisResult(id);

        if (result.success) {
          toast.success("分析結果を削除しました．");
          refresh(() => router.refresh());
        } else {
          toast.error(`削除に失敗しました: ${result.error}`);
        }
      } catch {
        toast.error("削除中にエラーが発生しました．");
      } finally {
        setDeletingId(null);
      }
    },
    [router],
  );

  /**
   * 分析履歴の開閉を切り替える関数である．
   */
  const handleToggleExpand = useCallback((id: string) => {
    setFailedBodyId(null);
    setExpandedId(prev => (prev === id ? null : id));
  }, []);

  /**
   * プロンプト表示の切り替えを行う関数である．
   */
  const handleTogglePrompt = useCallback((id: string) => {
    setFailedPromptId(null);
    setShowPromptId(prev => (prev === id ? null : id));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="分析"
        actions={
          <Button onClick={handleRunAnalysis} loading={loading || refreshing}>
            分析を実行
          </Button>
        }
      />

      {/* ── 最新分析結果 ───────────────────────────── */}
      {latestResult && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>最新の分析結果</CardTitle>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {latestResult.status === "COMPLETED" ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                    <span className="text-success">完了</span>
                  </>
                ) : latestResult.status === "FAILED" ? (
                  <>
                    <XCircle className="h-3.5 w-3.5 text-danger" />
                    <span className="text-danger">失敗</span>
                  </>
                ) : (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    <span className="text-primary">実行中</span>
                  </>
                )}
                <span>{formatJSTDateTime(latestResult.analysisDate)}</span>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {(latestResult.status === "COMPLETED" && latestResult.hasContent) ||
            (latestResult.status === "FAILED" && latestResult.hasError) ? (
              latestBody
            ) : (
              // PENDING は一覧から除外しているので，ここに来るのは本文もエラーもない結果だけである．
              // 以前はスピナーを出していたため，実行中と誤解されて再読み込みまで回り続けて見えた (ANA-3)
              <div className="text-sm text-muted-foreground">
                この分析には本文がありません．「分析を実行」で再実行してください．
              </div>
            )}
            {latestResult.hasPrompt && (
              <div className="mt-3 pt-3 border-t border-border">
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1 pointer-coarse:min-h-11"
                  aria-expanded={showPromptId === "latest"}
                  onClick={() => handleTogglePrompt("latest")}
                >
                  {showPromptId === "latest" ? "▼" : "▶"}
                  プロンプトを表示
                </button>
                {showPromptId === "latest" && (
                  <div className="bg-background border border-border rounded-lg p-3 mt-2 max-h-96 overflow-y-auto">
                    <pre className="text-xs text-muted-foreground whitespace-pre-wrap wrap-anywhere tabular-nums">
                      {failedPromptId === latestResult.id
                        ? "プロンプトの読み込みに失敗しました．"
                        : (prompts[latestResult.id] ?? "読み込み中...")}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── 分析履歴 ───────────────────────────────── */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle>分析履歴</CardTitle>
        </CardHeader>
        <CardContent>
          {history === null ? (
            <div
              role="status"
              className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"
            >
              <Loader2 className="h-4 w-4 animate-spin" />
              読み込み中...
            </div>
          ) : history.length === 0 ? (
            <div className="text-sm text-muted-foreground text-center py-8">
              分析履歴はありません．「分析を実行」から初めてください．
            </div>
          ) : (
            <div className="space-y-2">
              {history.map(result => {
                const isOpen = expandedId === result.id;

                return (
                  <div
                    key={result.id}
                    className={`border rounded-lg overflow-hidden transition-colors ${
                      isOpen
                        ? "border-border bg-muted/50"
                        : "border-border hover:bg-muted"
                    }`}
                  >
                    <div className="w-full flex items-center gap-2 px-4 py-3 text-left">
                      {/* 行全体を <button> にすると削除ボタンのネストが無効な HTML になるため，
                          展開操作と削除操作を兄弟の <button> に分離する */}
                      <button
                        type="button"
                        className="flex flex-1 min-w-0 items-center justify-between gap-3 text-left cursor-pointer pointer-coarse:min-h-11"
                        aria-expanded={isOpen}
                        onClick={() => handleToggleExpand(result.id)}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="block min-w-0">
                            <span className="text-sm font-medium text-foreground">
                              {formatJSTDateTime(result.analysisDate)}
                            </span>
                            {/* 失敗した分析は本文が空なので，文字数ではなく失敗と出す (ANA-5) */}
                            <span className="block text-xs text-muted-foreground truncate">
                              {result.status === "FAILED"
                                ? "失敗（開くと理由を表示）"
                                : `${result.contentLength}文字`}
                            </span>
                          </span>
                        </span>
                        {result.status === "COMPLETED" ? (
                          <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
                        ) : result.status === "FAILED" ? (
                          <XCircle className="h-4 w-4 text-danger shrink-0" />
                        ) : (
                          <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                        )}
                      </button>
                      {/* 削除すると戻せないので，押しただけで消さずに確認を挟む (ANA-2) */}
                      <DeleteConfirmDialog
                        trigger={
                          <button
                            type="button"
                            disabled={deletingId === result.id}
                            className="p-2 text-muted-foreground hover:text-danger transition-colors cursor-pointer shrink-0 pointer-coarse:p-3.5"
                            aria-label={`分析結果を削除（${formatJSTDateTime(
                              result.analysisDate,
                            )}）`}
                          >
                            {deletingId === result.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        }
                        onConfirm={() => void handleDeleteAnalysis(result.id)}
                      >
                        {formatJSTDateTime(result.analysisDate)}{" "}
                        の分析結果を削除しますか？この操作は取り消せません．
                      </DeleteConfirmDialog>
                    </div>

                    {isOpen && (
                      <div className="px-4 pb-4 border-t border-border pt-3">
                        {result.id === latestResult?.id ? (
                          latestBody
                        ) : result.id in bodies ? (
                          bodies[result.id]
                        ) : failedBodyId === result.id ? (
                          "分析結果の読み込みに失敗しました．"
                        ) : (
                          <div role="status">読み込み中...</div>
                        )}
                      </div>
                    )}

                    {isOpen && (
                      <div className="px-4 pb-4 border-t border-border pt-3">
                        <button
                          type="button"
                          className="text-xs text-muted-foreground hover:text-foreground transition-colors mb-2 flex items-center gap-1 pointer-coarse:min-h-11"
                          aria-expanded={showPromptId === result.id}
                          onClick={() => handleTogglePrompt(result.id)}
                        >
                          {showPromptId === result.id ? "▼" : "▶"}
                          プロンプトを表示
                        </button>
                        {showPromptId === result.id && (
                          <div className="bg-background border border-border rounded-lg p-3 max-h-96 overflow-y-auto">
                            <pre className="text-xs text-muted-foreground whitespace-pre-wrap wrap-anywhere tabular-nums">
                              {failedPromptId === result.id
                                ? "プロンプトの読み込みに失敗しました．"
                                : result.id in prompts
                                  ? prompts[result.id] || "(プロンプトなし)"
                                  : "読み込み中..."}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
