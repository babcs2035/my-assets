// 資産・負債の表示用集計と静的な表をサーバーで描画する．

import { HoldingTable } from "@/components/accounts/holding-table";
import {
  AssetPieChart,
  BalanceSheetChart,
} from "@/components/assets/asset-charts";
import { ChartBreakdownRow } from "@/components/charts/chart-breakdown-row";
import {
  FinancialMetric,
  FinancialMetricGroup,
} from "@/components/financial-metric";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { assetTypeColor, assetTypeLabel, formatCurrency } from "@/lib/utils";

type Breakdown = Awaited<
  ReturnType<typeof import("@/actions/assets").getAssetBreakdown>
>;

interface AssetsContentProps {
  breakdown: Breakdown;
}

/** 資産・負債の内訳と保有銘柄を表示する． */
export function AssetsContent({
  breakdown,
}: AssetsContentProps): React.JSX.Element {
  const { assets, liabilities, totalAssets, totalLiabilities, netWorth } =
    breakdown;

  const holdings = assets.flatMap(a =>
    (a.holdings ?? []).map(h => ({ ...h, id: h.id, account: a.account })),
  );
  const assetTypeTotals = new Map<(typeof assets)[number]["type"], number>();
  for (const a of assets) {
    assetTypeTotals.set(a.type, (assetTypeTotals.get(a.type) ?? 0) + a.amount);
  }

  // 資産の pie chart データ
  // recharts の Pie は負の値を描画できないため，合計が負のタイプを除外する
  // （マイナス残高自体は資産詳細テーブルに表示され続ける）
  // 金額降順にソートして返す（レンダリング中の in-place sort を避けるため）
  const assetPieData = Array.from(assetTypeTotals.entries())
    .filter(([, value]) => value > 0)
    .map(([type, value]) => ({
      name:
        type === "CASH"
          ? "預金・現金"
          : type === "INVESTMENT"
            ? "投資信託・証券"
            : type === "CRYPTO"
              ? "暗号資産"
              : type === "POINT"
                ? "ポイント"
                : type,
      value,
      fill: assetTypeColor(type),
    }))
    .sort((a, b) => b.value - a.value);

  // 円グラフの割合はプラスの区分だけの合計で割るため，マイナスの区分があると表の割合（総資産で割る）と一致しない．
  // 分母を総資産に揃えると扇の大きさと % がずれるので，除外した区分を注記して食い違いの理由を示す (AST-2)
  const negativeAssetTypeLabels = Array.from(assetTypeTotals.entries())
    .filter(([, value]) => value < 0)
    .map(([type]) => assetTypeLabel(type));

  // 負債の pie chart データ（絶対値で扱う）
  const liabilityPieData = liabilities
    .map(l => ({
      id: l.id,
      name: l.name,
      value: Math.abs(l.amount),
      fill: assetTypeColor("LIABILITY"),
    }))
    .sort((a, b) => b.value - a.value);

  const totalAssetValue = assetPieData.reduce((s, d) => s + d.value, 0);
  const totalLiabilityValue = liabilityPieData.reduce((s, d) => s + d.value, 0);

  return (
    <div className="@container space-y-6">
      <FinancialMetricGroup>
        <FinancialMetric label="総資産" value={formatCurrency(totalAssets)} />
        {/* 負債は負の値で持っているが，グラフや内訳と同じく正の額で見せる． */}
        <FinancialMetric
          label="総負債"
          value={formatCurrency(Math.abs(totalLiabilities))}
          tone="negative"
        />
        <FinancialMetric
          label="純資産"
          value={formatCurrency(netWorth)}
          tone={netWorth >= 0 ? "positive" : "negative"}
        />
      </FinancialMetricGroup>

      <div className="grid gap-4 @min-[46rem]:grid-cols-2">
        {/* 資産内訳 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-primary">資産内訳</CardTitle>
          </CardHeader>
          <CardContent className="@container">
            {assetPieData.length > 0 ? (
              <div className="flex flex-col items-center gap-4 @lg:flex-row @lg:gap-6">
                <div className="w-40 h-40 shrink-0">
                  <AssetPieChart
                    data={assetPieData}
                    label="資産内訳の円グラフ"
                  />
                </div>
                <div className="@container w-full min-w-0 flex-1 divide-y">
                  {negativeAssetTypeLabels.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      マイナス残高の{negativeAssetTypeLabels.join("・")}
                      は円グラフに含めていません．割合は円グラフ内の比率です
                    </p>
                  )}
                  {assetPieData.map(item => {
                    const pct =
                      totalAssetValue > 0
                        ? ((item.value / totalAssetValue) * 100).toFixed(1)
                        : "0";
                    return (
                      <ChartBreakdownRow
                        key={item.name}
                        label={item.name}
                        color={item.fill}
                        amount={item.value}
                        percentage={pct}
                      />
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">
                資産データがありません
              </p>
            )}
          </CardContent>
        </Card>

        {/* 負債内訳 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-danger">負債内訳</CardTitle>
          </CardHeader>
          <CardContent className="@container">
            {liabilityPieData.length > 0 ? (
              <div className="flex flex-col items-center gap-4 @lg:flex-row @lg:gap-6">
                <div className="w-40 h-40 shrink-0">
                  <AssetPieChart
                    data={liabilityPieData}
                    label="負債内訳の円グラフ"
                  />
                </div>
                <div className="@container w-full min-w-0 flex-1 divide-y">
                  {liabilityPieData.map(item => {
                    const pct =
                      totalLiabilityValue > 0
                        ? ((item.value / totalLiabilityValue) * 100).toFixed(1)
                        : "0";
                    return (
                      <ChartBreakdownRow
                        key={item.id}
                        label={item.name}
                        color={item.fill}
                        amount={item.value}
                        percentage={pct}
                      />
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-4">
                負債データがありません
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 資産詳細テーブル（投資信託の評価損益含む） */}
      {assets.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>資産詳細</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">名称</TableHead>
                    <TableHead className="whitespace-nowrap">
                      金融機関
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      カテゴリー
                    </TableHead>
                    <TableHead className="whitespace-nowrap text-right">
                      金額
                    </TableHead>
                    <TableHead className="whitespace-nowrap text-right">
                      割合
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assets.map(a => {
                    const pct =
                      totalAssets > 0
                        ? ((a.amount / totalAssets) * 100).toFixed(1)
                        : "0";
                    return (
                      <TableRow key={a.id}>
                        {/* 自動レイアウトの表では td の max-width が効かず truncate が働かないため，中の要素で幅を絞る (AST-3) */}
                        <TableCell className="font-medium text-foreground">
                          <div className="flex max-w-[200px] items-center gap-1">
                            <span className="truncate" title={a.name}>
                              {a.name}
                            </span>
                            {a.holdings && a.holdings.length > 0 && (
                              <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                                ({a.holdings.length}銘柄)
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          <span
                            className="block max-w-[140px] truncate"
                            title={a.account}
                          >
                            {a.account}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <span
                            className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-xs"
                            style={{
                              borderColor: `${assetTypeColor(a.type)}40`,
                              backgroundColor: `${assetTypeColor(a.type)}15`,
                            }}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: assetTypeColor(a.type),
                              }}
                            />
                            {assetTypeLabel(a.type)}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums font-medium text-foreground">
                          {formatCurrency(a.amount)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums text-secondary-foreground">
                          {pct}%
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 投資信託・証券の詳細（評価損益表示） */}
      {assets.some(a => a.holdings && a.holdings.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>投資信託・証券詳細</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <HoldingTable holdings={holdings} showDetails />
            </div>
          </CardContent>
        </Card>
      )}

      {/* バランスシート（積み上げ棒グラフ） */}
      <Card>
        <CardHeader>
          <CardTitle>バランスシート</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[280px] w-full">
            <BalanceSheetChart
              totalAssets={totalAssets}
              totalLiabilities={totalLiabilities}
              netWorth={netWorth}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
