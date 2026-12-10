"use client";

// 選択した分析の結果を表示し，分析の実行・削除を扱う．
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Trash2,
  XCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type JSX,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
  useTransition,
} from "react";
import { toast } from "sonner";
import { type AnalysisSummary, runAssetAnalysis } from "@/actions/analysis";
import { getAnalysisBody, getAnalysisPrompt } from "@/actions/analysis-history";
import { PageHeader } from "@/components/page-header";
import { DeleteConfirmDialog } from "@/components/settings/delete-confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatJSTDateTime } from "@/lib/utils";

const analysisStatuses = {
  COMPLETED: { label: "完了", Icon: CheckCircle2, className: "text-success" },
  FAILED: { label: "失敗", Icon: XCircle, className: "text-danger" },
  PENDING: { label: "実行中", Icon: Loader2, className: "text-primary" },
};

/** 色とテキストで分析の状態を示す． */
function AnalysisStatus({
  status,
}: {
  status: AnalysisSummary["status"];
}): JSX.Element {
  const { label, Icon, className } = analysisStatuses[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs ${className}`}>
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
    </span>
  );
}

/** 分析の日時を示し，確認を経て削除する． */
function AnalysisDeleteButton({
  analysisDate,
  disabled,
  loading,
  onDelete,
}: {
  analysisDate: Date;
  disabled: boolean;
  loading: boolean;
  onDelete: () => void;
}): JSX.Element {
  const date = formatJSTDateTime(analysisDate);
  return (
    <DeleteConfirmDialog
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          loading={loading}
          className="text-muted-foreground hover:text-danger"
          aria-label={`分析結果を削除（${date}）`}
        >
          {!loading && <Trash2 aria-hidden="true" />}
        </Button>
      }
      onConfirm={onDelete}
    >
      {date} の分析結果を削除しますか？この操作は取り消せません．
    </DeleteConfirmDialog>
  );
}

/** 分析に使用したプロンプトを開閉する． */
function AnalysisPrompt({
  expanded,
  failed,
  prompt,
  onToggle,
}: {
  expanded: boolean;
  failed: boolean;
  prompt: string | null | undefined;
  onToggle: () => void;
}): JSX.Element {
  return (
    <div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <ChevronDown
          aria-hidden="true"
          className={expanded ? "rotate-180" : ""}
        />
        プロンプトを表示
      </Button>
      {expanded && (
        <pre className="mt-2 max-h-96 overflow-auto rounded-lg border bg-background p-3 text-xs whitespace-pre-wrap wrap-anywhere text-muted-foreground">
          {failed
            ? "プロンプトの読み込みに失敗しました．"
            : prompt === undefined
              ? "読み込み中..."
              : (prompt ?? "プロンプトはありません．")}
        </pre>
      )}
    </div>
  );
}

/** サーバーが用意した最新の結果を表示し，過去の本文とプロンプトを必要に応じて取得する． */
export function AnalysisContent({
  history,
  latestBody,
  loadFailed = false,
}: {
  history: AnalysisSummary[] | null;
  latestBody: ReactNode;
  loadFailed?: boolean;
}): JSX.Element {
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const results = history ?? [];
  const [loading, setLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showPromptId, setShowPromptId] = useState<string | null>(null);
  const [bodies, setBodies] = useState<Record<string, ReactNode>>({});
  const [prompts, setPrompts] = useState<Record<string, string | null>>({});
  const [failedBodyId, setFailedBodyId] = useState<string | null>(null);
  const [failedPromptId, setFailedPromptId] = useState<string | null>(null);
  const selectedIndex = Math.max(
    results.findIndex(result => result.id === selectedId),
    0,
  );
  const selectedResult = results[selectedIndex];
  const hasResultBody = selectedResult?.hasContent || selectedResult?.hasError;
  const bodyId =
    selectedIndex > 0 && hasResultBody ? selectedResult.id : undefined;
  const hasBody = bodyId !== undefined && bodyId in bodies;
  const selectedBody = hasResultBody
    ? bodyId
      ? bodies[bodyId]
      : latestBody
    : null;

  useEffect(() => {
    if (!bodyId || hasBody || bodyId === failedBodyId) return;
    let active = true;
    void getAnalysisBody(bodyId)
      .then(body => {
        if (active) setBodies(current => ({ ...current, [bodyId]: body }));
      })
      .catch((error: unknown) => {
        console.error("Failed to read the analysis body.", error);
        if (active) setFailedBodyId(bodyId);
      });
    return () => {
      active = false;
    };
  }, [bodyId, hasBody, failedBodyId]);

  const promptId = showPromptId === selectedResult?.id ? showPromptId : null;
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

  /** 手動で分析を実行し，結果を再取得する． */
  const handleRunAnalysis = useCallback(async () => {
    setLoading(true);
    try {
      const result = await runAssetAnalysis();

      if (result.success) {
        setSelectedId(null);
        setShowPromptId(null);
        toast.success("分析が完了しました．");
      } else {
        toast.error(`分析に失敗しました: ${result.error}`);
      }
      refresh(() => router.refresh());
    } catch (error) {
      console.error("Failed to run asset analysis.", error);
      toast.error("分析の実行中にエラーが発生しました．");
    } finally {
      setLoading(false);
    }
  }, [router]);

  /** 分析結果を削除し，表示対象を再取得する． */
  const handleDeleteAnalysis = useCallback(
    async (id: string): Promise<void> => {
      setDeletingId(id);
      try {
        const { deleteAnalysisResult } = await import("@/actions/analysis");
        const result = await deleteAnalysisResult(id);

        if (result.success) {
          setSelectedId(current => (current === id ? null : current));
          setShowPromptId(current => (current === id ? null : current));
          toast.success("分析結果を削除しました．");
          refresh(() => router.refresh());
        } else {
          toast.error(`削除に失敗しました: ${result.error}`);
        }
      } catch (error) {
        console.error("Failed to delete the analysis result.", error);
        toast.error("削除中にエラーが発生しました．");
      } finally {
        setDeletingId(null);
      }
    },
    [router],
  );

  /** 結果を切り替え，開いていたプロンプトを閉じる． */
  function selectResult(id: string): void {
    setShowPromptId(null);
    setFailedBodyId(null);
    setSelectedId(id === results[0]?.id ? null : id);
  }

  /** 指定した結果のプロンプトを開閉する． */
  function togglePrompt(id: string): void {
    setFailedPromptId(null);
    setShowPromptId(current => (current === id ? null : id));
  }

  return (
    <div className="@container space-y-6">
      <PageHeader
        title="分析"
        actions={
          <Button onClick={handleRunAnalysis} loading={loading || refreshing}>
            分析を実行
          </Button>
        }
      />

      {selectedResult ? (
        <section
          aria-labelledby="analysis-result-heading"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="analysis-result-heading" className="type-section">
              分析結果
            </h2>
            <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto">
              <Select value={selectedResult.id} onValueChange={selectResult}>
                <SelectTrigger
                  aria-label="分析日時"
                  className="w-full sm:w-auto"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {results.map((result, index) => (
                    <SelectItem key={result.id} value={result.id}>
                      <span className="inline-flex items-center gap-2">
                        <span className="tabular-nums">
                          {formatJSTDateTime(result.analysisDate)}
                        </span>
                        {index === 0 && (
                          <span className="text-xs text-muted-foreground">
                            最新
                          </span>
                        )}
                        <AnalysisStatus status={result.status} />
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-2">
                {results.length > 1 && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="新しい分析へ"
                      disabled={selectedIndex === 0}
                      onClick={() =>
                        selectResult(results[selectedIndex - 1].id)
                      }
                    >
                      <ChevronLeft aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label="古い分析へ"
                      disabled={selectedIndex === results.length - 1}
                      onClick={() =>
                        selectResult(results[selectedIndex + 1].id)
                      }
                    >
                      <ChevronRight aria-hidden="true" />
                    </Button>
                  </>
                )}
                <AnalysisDeleteButton
                  analysisDate={selectedResult.analysisDate}
                  disabled={deletingId !== null || refreshing}
                  loading={deletingId === selectedResult.id}
                  onDelete={() => void handleDeleteAnalysis(selectedResult.id)}
                />
              </div>
            </div>
          </div>

          {bodyId && !hasBody ? (
            <Card>
              <CardContent className="flex flex-wrap items-center gap-2 text-sm">
                {failedBodyId === bodyId ? (
                  <>
                    <p role="alert" className="text-danger">
                      分析結果の読み込みに失敗しました．
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setFailedBodyId(null)}
                    >
                      再試行
                    </Button>
                  </>
                ) : (
                  <p role="status" className="text-muted-foreground">
                    読み込み中...
                  </p>
                )}
              </CardContent>
            </Card>
          ) : (
            (selectedBody ?? (
              <Card>
                <CardContent className="text-sm text-muted-foreground">
                  この分析には本文がありません．
                </CardContent>
              </Card>
            ))
          )}

          {selectedResult.hasPrompt && (
            <AnalysisPrompt
              expanded={promptId === selectedResult.id}
              failed={failedPromptId === selectedResult.id}
              prompt={prompts[selectedResult.id]}
              onToggle={() => togglePrompt(selectedResult.id)}
            />
          )}
        </section>
      ) : (
        <Card>
          <CardContent>
            {history === null ? (
              <div
                role="status"
                className="flex items-center gap-2 text-sm text-muted-foreground"
              >
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                読み込み中...
              </div>
            ) : loadFailed ? (
              <p role="alert" className="text-sm text-danger">
                分析結果の読み込みに失敗しました．
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                分析結果はありません．「分析を実行」から始めてください．
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
