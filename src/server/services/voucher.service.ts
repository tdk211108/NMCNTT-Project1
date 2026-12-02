import 'server-only';

import { randomBytes, randomInt } from 'node:crypto';
import { and, asc, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import {
  ADMIN_VOUCHERS_MAX_ROWS,
  DELIVERED_ORDER_BONUS_SPINS,
  FIRST_LOGIN_BONUS_SPINS,
  WHEEL_RECENT_SPINS_LIMIT,
  WHEEL_TOTAL_WEIGHT,
} from '@/shared/constants';
import { adminCreateVoucherSchema, type AdminCreateVoucherInput } from '@/shared/schemas';
import type {
  AdminUserOption,
  AdminVoucherListResponse,
  AdminVoucherRow,
  AppliedVoucherSummary,
  UserVoucherItem,
  VoucherHubResponse,
  VoucherNotificationItem,
  WheelSpinRecord,
  WheelSpinResponse,
} from '@/shared/types';
import { getDb, type DbClient, type DbExecutor } from '../db/client';
import { orders, users, userVouchers, wheelSpins } from '../db/schema';
import {
  buildDefaultVoucherTitle,
  calculateVoucherDiscount,
  generateVoucherCode,
  resolveLuckyWheelRoll,
} from '../domain/vouchers';
import { AppError } from '../http/errors';

const MAX_VOUCHER_CODE_RETRIES = 5;

function mapUserVoucherItem(row: typeof userVouchers.$inferSelect): UserVoucherItem {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    kind: row.kind,
    discountPercent: row.discountPercent,
    targetProductId: row.targetProductId,
    source: row.source,
    note: row.note,
    usedAt: row.usedAt ? row.usedAt.toISOString() : null,
    usedOrderId: row.usedOrderId,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function grantFirstLoginSpinsIfNeeded(
  userId: string,
  db: DbExecutor = getDb(),
): Promise<boolean> {
  const updated = await db
    .update(users)
    .set({
      spinCredits: sql`${users.spinCredits} + ${FIRST_LOGIN_BONUS_SPINS}`,
      firstLoginSpinsGrantedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(users.id, userId), isNull(users.firstLoginSpinsGrantedAt)))
    .returning({ id: users.id });

  return updated.length > 0;
}

export async function grantDeliverySpinsForOrderInTx(
  orderId: string,
  userId: string,
  tx: DbExecutor,
): Promise<boolean> {
  const updatedOrder = await tx
    .update(orders)
    .set({
      deliverySpinsGrantedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(orders.id, orderId),
        eq(orders.userId, userId),
        eq(orders.statusStage, 4),
        isNull(orders.cancelledAt),
        isNull(orders.deliverySpinsGrantedAt),
      ),
    )
    .returning({ id: orders.id });

  if (updatedOrder.length === 0) {
    return false;
  }

  await tx
    .update(users)
    .set({
      spinCredits: sql`${users.spinCredits} + ${DELIVERED_ORDER_BONUS_SPINS}`,
      updatedAt: sql`now()`,
    })
    .where(eq(users.id, userId));

  return true;
}

export async function resolveApplicableVoucherForUser(
  voucherId: string,
  userId: string,
  lines: readonly { productId: string; unitPriceVnd: number; quantity: number }[],
  subtotalVnd: number,
  shippingFeeVnd: number,
  db: DbExecutor = getDb(),
): Promise<{ appliedVoucher: AppliedVoucherSummary; discountVnd: number }> {
  const [row] = await db
    .select()
    .from(userVouchers)
    .where(
      and(
        eq(userVouchers.id, voucherId),
        eq(userVouchers.userId, userId),
        isNull(userVouchers.usedAt),
      ),
    )
    .limit(1);

  if (!row) {
    throw new AppError('VOUCHER_UNAVAILABLE');
  }

  const appliedVoucher: AppliedVoucherSummary = {
    id: row.id,
    code: row.code,
    title: row.title,
    kind: row.kind,
    discountPercent: row.discountPercent,
    targetProductId: row.targetProductId,
  };

  const result = calculateVoucherDiscount(appliedVoucher, lines, subtotalVnd, shippingFeeVnd);
  if (!result.applicable) {
    throw new AppError('VOUCHER_NOT_APPLICABLE');
  }

  return {
    appliedVoucher,
    discountVnd: result.discountVnd,
  };
}

export async function getCustomerVoucherHub(
  userId: string,
  db: DbClient = getDb(),
): Promise<VoucherHubResponse> {
  const [userRow] = await db
    .select({ spinCredits: users.spinCredits })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) {
    throw new AppError('UNAUTHORIZED');
  }

  const [voucherRows, spinRows] = await Promise.all([
    db
      .select()
      .from(userVouchers)
      .where(eq(userVouchers.userId, userId))
      .orderBy(desc(userVouchers.createdAt)),
    db
      .select({
        id: wheelSpins.id,
        outcome: wheelSpins.outcome,
        voucherCode: userVouchers.code,
        voucherTitle: userVouchers.title,
        createdAt: wheelSpins.createdAt,
      })
      .from(wheelSpins)
      .leftJoin(userVouchers, eq(wheelSpins.voucherId, userVouchers.id))
      .where(eq(wheelSpins.userId, userId))
      .orderBy(desc(wheelSpins.createdAt))
      .limit(WHEEL_RECENT_SPINS_LIMIT),
  ]);

  const recentSpins: WheelSpinRecord[] = spinRows.map((row) => ({
    id: row.id,
    outcome: row.outcome,
    voucherCode: row.voucherCode ?? null,
    voucherTitle: row.voucherTitle ?? null,
    createdAt: row.createdAt.toISOString(),
  }));

  return {
    spinCredits: userRow.spinCredits,
    vouchers: voucherRows.map(mapUserVoucherItem),
    recentSpins,
  };
}

export async function spinLuckyWheel(
  userId: string,
  db: DbClient = getDb(),
  rollGenerator: () => number = () => randomInt(0, WHEEL_TOTAL_WEIGHT),
): Promise<WheelSpinResponse> {
  return db.transaction(async (tx) => {
    const [updatedUser] = await tx
      .update(users)
      .set({
        spinCredits: sql`${users.spinCredits} - 1`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(users.id, userId), gte(users.spinCredits, 1)))
      .returning({ spinCredits: users.spinCredits });

    if (!updatedUser) {
      throw new AppError('NO_SPINS_LEFT');
    }

    const resolution = resolveLuckyWheelRoll(rollGenerator());
    let createdVoucher: typeof userVouchers.$inferSelect | null = null;

    if (resolution.kind !== null) {
      const defaultTitle = buildDefaultVoucherTitle(resolution.kind, resolution.discountPercent);
      for (let attempt = 0; attempt < MAX_VOUCHER_CODE_RETRIES; attempt += 1) {
        const code = generateVoucherCode(randomBytes(8));
        const [inserted] = await tx
          .insert(userVouchers)
          .values({
            code,
            userId,
            kind: resolution.kind,
            discountPercent: resolution.discountPercent,
            targetProductId: resolution.targetProductId,
            source: 'wheel',
            title: defaultTitle,
            note: null,
            notifiedAt: sql`now()`,
          })
          .onConflictDoNothing({ target: userVouchers.code })
          .returning();

        if (inserted) {
          createdVoucher = inserted;
          break;
        }
      }

      if (!createdVoucher) {
        throw new AppError('INTERNAL', { status: 500 });
      }
    }

    const [spinRow] = await tx
      .insert(wheelSpins)
      .values({
        userId,
        outcome: resolution.outcome,
        voucherId: createdVoucher?.id ?? null,
      })
      .returning();

    return {
      outcome: resolution.outcome,
      spinCredits: updatedUser.spinCredits,
      voucher: createdVoucher ? mapUserVoucherItem(createdVoucher) : null,
      spin: {
        id: spinRow.id,
        outcome: spinRow.outcome,
        voucherCode: createdVoucher?.code ?? null,
        voucherTitle: createdVoucher?.title ?? null,
        createdAt: spinRow.createdAt.toISOString(),
      },
    };
  });
}

export async function listUnnotifiedGiftVouchers(
  userId: string,
  db: DbClient = getDb(),
): Promise<VoucherNotificationItem[]> {
  const rows = await db
    .select({
      id: userVouchers.id,
      code: userVouchers.code,
      title: userVouchers.title,
      discountPercent: userVouchers.discountPercent,
      note: userVouchers.note,
      createdAt: userVouchers.createdAt,
    })
    .from(userVouchers)
    .where(
      and(
        eq(userVouchers.userId, userId),
        eq(userVouchers.source, 'admin_gift'),
        isNull(userVouchers.notifiedAt),
        isNull(userVouchers.usedAt),
      ),
    )
    .orderBy(asc(userVouchers.createdAt));

  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    title: row.title,
    discountPercent: row.discountPercent,
    note: row.note,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function acknowledgeGiftVouchers(
  userId: string,
  voucherIds: readonly string[],
  db: DbClient = getDb(),
): Promise<void> {
  if (voucherIds.length === 0) {
    return;
  }

  await db
    .update(userVouchers)
    .set({ notifiedAt: sql`now()` })
    .where(
      and(
        eq(userVouchers.userId, userId),
        inArray(userVouchers.id, [...voucherIds]),
        isNull(userVouchers.notifiedAt),
      ),
    );
}

export async function listAdminVouchersAndUsers(
  db: DbClient = getDb(),
): Promise<AdminVoucherListResponse> {
  const [userRows, voucherRows] = await Promise.all([
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        username: users.username,
        email: users.email,
      })
      .from(users)
      .orderBy(asc(users.displayName)),
    db
      .select({
        voucher: userVouchers,
        userDisplayName: users.displayName,
        userUsername: users.username,
        userEmail: users.email,
      })
      .from(userVouchers)
      .innerJoin(users, eq(userVouchers.userId, users.id))
      .orderBy(desc(userVouchers.createdAt))
      .limit(ADMIN_VOUCHERS_MAX_ROWS),
  ]);

  const mappedUsers: AdminUserOption[] = userRows.map((u) => ({
    id: u.id,
    displayName: u.displayName,
    username: u.username,
    email: u.email,
  }));

  const mappedVouchers: AdminVoucherRow[] = voucherRows.map((row) => ({
    ...mapUserVoucherItem(row.voucher),
    userId: row.voucher.userId,
    userDisplayName: row.userDisplayName,
    userUsername: row.userUsername,
    userEmail: row.userEmail,
    notifiedAt: row.voucher.notifiedAt ? row.voucher.notifiedAt.toISOString() : null,
  }));

  return {
    users: mappedUsers,
    vouchers: mappedVouchers,
  };
}

export async function createAdminGiftVoucher(
  input: AdminCreateVoucherInput,
  db: DbClient = getDb(),
): Promise<AdminVoucherRow> {
  const parsed = adminCreateVoucherSchema.parse(input);

  const [targetUser] = await db
    .select({
      id: users.id,
      displayName: users.displayName,
      username: users.username,
      email: users.email,
    })
    .from(users)
    .where(eq(users.id, parsed.userId))
    .limit(1);

  if (!targetUser) {
    throw new AppError('NOT_FOUND');
  }

  const trimmedTitle = parsed.title?.trim() ?? '';
  if (trimmedTitle.length === 1) {
    throw new AppError('VALIDATION_ERROR');
  }
  const title =
    trimmedTitle.length >= 2
      ? trimmedTitle
      : buildDefaultVoucherTitle('order_percent', parsed.discountPercent);
  const trimmedNote = parsed.note?.trim() ?? '';
  const note = trimmedNote.length > 0 ? trimmedNote : null;

  let createdVoucher: typeof userVouchers.$inferSelect | null = null;
  for (let attempt = 0; attempt < MAX_VOUCHER_CODE_RETRIES; attempt += 1) {
    const code = generateVoucherCode(randomBytes(8));
    const [inserted] = await db
      .insert(userVouchers)
      .values({
        code,
        userId: targetUser.id,
        kind: 'order_percent',
        discountPercent: parsed.discountPercent,
        targetProductId: null,
        source: 'admin_gift',
        title,
        note,
        notifiedAt: null,
      })
      .onConflictDoNothing({ target: userVouchers.code })
      .returning();

    if (inserted) {
      createdVoucher = inserted;
      break;
    }
  }

  if (!createdVoucher) {
    throw new AppError('INTERNAL', { status: 500 });
  }

  return {
    ...mapUserVoucherItem(createdVoucher),
    userId: targetUser.id,
    userDisplayName: targetUser.displayName,
    userUsername: targetUser.username,
    userEmail: targetUser.email,
    notifiedAt: createdVoucher.notifiedAt ? createdVoucher.notifiedAt.toISOString() : null,
  };
}
