"use client";

// 選択したチャートの取得状態を管理し，切り替え前の応答を破棄する．
import { useEffect, useState } from "react";

/** 初回データを再利用し，別の系列や期間は選択後に取得する． */
export function useServerChartData<T>(
  key: string,
  initialKey: string,
  initialData: T,
  load: () => Promise<T>,
): { data: T | null; pending: boolean; failed: boolean; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{
    key: string;
    initialData: T;
    attempt: number;
    data: T | null;
  } | null>(null);
  const retry = (): void => setAttempt(previous => previous + 1);
  useEffect(() => {
    if (key === initialKey) return;
    let active = true;
    void load()
      .then(data => {
        if (active) setResponse({ key, initialData, attempt, data });
      })
      .catch((error: unknown) => {
        console.error("Failed to load chart data.", error);
        if (active) setResponse({ key, initialData, attempt, data: null });
      });
    return () => {
      active = false;
    };
  }, [key, initialKey, initialData, attempt, load]);

  if (key === initialKey)
    return { data: initialData, pending: false, failed: false, retry };
  if (
    response?.key === key &&
    response.initialData === initialData &&
    response.attempt === attempt
  ) {
    return {
      data: response.data,
      pending: false,
      failed: response.data === null,
      retry,
    };
  }
  return { data: null, pending: true, failed: false, retry };
}
