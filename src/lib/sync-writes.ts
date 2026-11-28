// 同期で取得した残高履歴を，既存行の ID を保持してまとめて更新する．
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type BalanceSnapshot = Pick<
  Prisma.BalanceHistoryCreateManyInput,
  "subAccountId" | "date" | "balance"
> & { date: Date };

/** 履歴の追加と金額の更新を同じトランザクションで行う． */
export async function saveBalanceSnapshots(
  subAccountId: string,
  batch: BalanceSnapshot[],
): Promise<void> {
  if (!batch.length) return;
  await prisma.$transaction(async tx => {
    await tx.balanceHistory.createMany({ data: batch, skipDuplicates: true });
    const updates = Prisma.join(
      batch.map(
        row =>
          Prisma.sql`(${row.date.toISOString()}::timestamp, ${row.balance}::int)`,
      ),
    );
    await tx.$executeRaw(Prisma.sql`
      UPDATE "BalanceHistory" history SET balance = changes.balance
      FROM (VALUES ${updates}) changes(date,balance)
      WHERE history."subAccountId" = ${subAccountId} AND history.date = changes.date
        AND history.balance IS DISTINCT FROM changes.balance
    `);
  });
}
