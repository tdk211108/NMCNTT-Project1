import 'server-only';

import { createHash } from 'node:crypto';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { MY_ORDERS_MAX_ROWS, ORDER_STAGE_VALUES } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { orderLookupSchema } from '@/shared/schemas';
import type {
  AppliedVoucherSummary,
  CheckoutRequest,
  CustomerOrderSummary,
  OrderBoard,
  OrderStage,
  OrderWithToken,
  PaymentMethod,
} from '@/shared/types';
import { signOrderAccessToken } from '../auth/order-token';
import { getDb, type DbClient, type DbExecutor } from '../db/client';
import { orderItems, orders, orderStatusEvents, products, userVouchers } from '../db/schema';
import { formatAddressLine } from '../domain/name';
import { maskPhone } from '../domain/masking';
import { generateOrderId } from '../domain/order-id';
import { AppError, extractPgError } from '../http/errors';
import { derivePaymentReference } from '../payments/demo-bank';
import { checkRateLimit, recordAuthFailure } from '../security/rate-limit';
import { quoteAvailableCart } from './cart.service';
import { validateCheckoutCustomer, type ValidatedCheckoutCustomer } from './checkout.service';
import { grantDeliverySpinsForOrderInTx } from './voucher.service';

const MAX_ORDER_ID_RETRIES = 5;

function computeCanonicalRequestHash(
  items: readonly { productId: string; quantity: number }[],
  customer: ValidatedCheckoutCustomer,
  paymentMethod: PaymentMethod,
  voucherId: string | null = null,
): string {
  const canonical = {
    items: [...items]
      .map((i) => ({ productId: i.productId, quantity: i.quantity }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
    customer: {
      fullName: customer.fullName,
      phone: customer.phone,
      provinceCode: customer.provinceCode,
      wardCode: customer.wardCode,
      streetAddress: customer.streetAddress,
      note: customer.note,
    },
    paymentMethod,
    voucherId,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export interface OrderItemRowWithImage {
  item: typeof orderItems.$inferSelect;
  imageUrl: string | null;
}

export function resolveOrderStatusMeta(row: {
  statusStage: number;
  cancelledAt: Date | null;
}): {
  stage: OrderStage;
  cancelledAt: string | null;
  isCancelled: boolean;
  stageLabel: string;
} {
  const stage = row.statusStage as OrderStage;
  const cancelledAt = row.cancelledAt ? row.cancelledAt.toISOString() : null;
  const isCancelled = cancelledAt !== null;
  return {
    stage,
    cancelledAt,
    isCancelled,
    stageLabel: isCancelled ? VI_MESSAGES.orders.cancelledStatus : VI_MESSAGES.orders.stages[stage],
  };
}

export function mapCustomerOrderSummary(row: {
  id: string;
  customerName: string;
  totalQuantity: number;
  totalVnd: number;
  statusStage: number;
  cancelledAt: Date | null;
  paymentMethod: PaymentMethod;
  createdAt: Date;
}): CustomerOrderSummary {
  return {
    orderId: row.id,
    customerName: row.customerName,
    totalQuantity: row.totalQuantity,
    totalVnd: row.totalVnd,
    ...resolveOrderStatusMeta(row),
    paymentMethod: row.paymentMethod,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildOrderBoardFromRows(
  orderRow: typeof orders.$inferSelect,
  itemRows: OrderItemRowWithImage[],
  eventRows: (typeof orderStatusEvents.$inferSelect)[],
  options: { maskCustomerPhone: boolean },
  voucherMeta?: {
    kind: AppliedVoucherSummary['kind'] | null;
    discountPercent: number | null;
    targetProductId: string | null;
  },
): OrderBoard {
  const reachedByStage = new Map<number, string>(
    eventRows.map((event) => [event.stage, event.occurredAt.toISOString()]),
  );

  const { stage, cancelledAt, isCancelled } = resolveOrderStatusMeta(orderRow);
  const appliedVoucher: AppliedVoucherSummary | null =
    orderRow.voucherId && orderRow.voucherCode && orderRow.voucherTitle
      ? {
          id: orderRow.voucherId,
          code: orderRow.voucherCode,
          title: orderRow.voucherTitle,
          kind: voucherMeta?.kind ?? 'order_percent',
          discountPercent: voucherMeta?.discountPercent ?? 0,
          targetProductId: voucherMeta?.targetProductId ?? null,
        }
      : null;

  return {
    orderId: orderRow.id,
    stage,
    stages: ORDER_STAGE_VALUES.map((stageNum) => ({
      stage: stageNum,
      label: VI_MESSAGES.orders.stages[stageNum],
      reachedAt: reachedByStage.get(stageNum) ?? null,
    })),
    isCompleted: !isCancelled && stage === 4,
    isCancelled,
    cancelledAt,
    canCancel: !isCancelled && stage === 0,
    customer: {
      fullName: orderRow.customerName,
      phoneMasked: options.maskCustomerPhone ? maskPhone(orderRow.phone) : orderRow.phone,
      addressLine: formatAddressLine(
        orderRow.streetAddress,
        orderRow.wardName,
        orderRow.provinceName,
      ),
      note: orderRow.note,
    },
    paymentMethod: orderRow.paymentMethod,
    paymentReference: orderRow.paymentReference,
    items: itemRows
      .slice()
      .sort((a, b) => a.item.lineNo - b.item.lineNo)
      .map(({ item, imageUrl }) => ({
        productId: item.productId,
        productName: item.productName,
        category: item.category,
        imageUrl: imageUrl ?? null,
        unitPriceVnd: item.unitPriceVnd,
        quantity: item.quantity,
        lineTotalVnd: item.lineTotalVnd,
      })),
    totalQuantity: orderRow.totalQuantity,
    subtotalVnd: orderRow.subtotalVnd,
    shippingFeeVnd: orderRow.shippingFeeVnd,
    discountVnd: orderRow.discountVnd,
    appliedVoucher,
    totalVnd: orderRow.totalVnd,
    createdAt: orderRow.createdAt.toISOString(),
  };
}

export async function loadOrderBoard(
  orderId: string,
  db: DbExecutor,
  options: { maskCustomerPhone: boolean },
): Promise<OrderBoard | null> {
  const [row] = await db
    .select({
      order: orders,
      voucherKind: userVouchers.kind,
      voucherDiscountPercent: userVouchers.discountPercent,
      voucherTargetProductId: userVouchers.targetProductId,
    })
    .from(orders)
    .leftJoin(userVouchers, eq(orders.voucherId, userVouchers.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!row) {
    return null;
  }

  const [itemRows, eventRows] = await Promise.all([
    db
      .select({
        item: orderItems,
        imageUrl: products.imageUrl,
      })
      .from(orderItems)
      .leftJoin(products, eq(orderItems.productId, products.id))
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.lineNo)),
    db
      .select()
      .from(orderStatusEvents)
      .where(eq(orderStatusEvents.orderId, orderId))
      .orderBy(asc(orderStatusEvents.stage)),
  ]);

  return buildOrderBoardFromRows(row.order, itemRows, eventRows, options, {
    kind: row.voucherKind,
    discountPercent: row.voucherDiscountPercent,
    targetProductId: row.voucherTargetProductId,
  });
}

async function resolveExistingIdempotentOrder(
  idempotencyKey: string,
  requestHash: string,
  tx: DbExecutor,
): Promise<OrderBoard | null> {
  const [existing] = await tx
    .select()
    .from(orders)
    .where(eq(orders.idempotencyKey, idempotencyKey))
    .limit(1);

  if (!existing) {
    return null;
  }

  if (existing.requestHash !== requestHash) {
    throw new AppError('IDEMPOTENCY_KEY_REUSED');
  }

  const board = await loadOrderBoard(existing.id, tx, { maskCustomerPhone: true });
  if (!board) {
    throw new AppError('INTERNAL');
  }
  return board;
}

export async function createOrder(
  request: CheckoutRequest,
  headerIdempotencyKey: string | null,
  db: DbClient = getDb(),
  generateId: () => string = generateOrderId,
  userId: string | null = null,
): Promise<OrderWithToken> {
  if (!headerIdempotencyKey || headerIdempotencyKey.trim() !== request.idempotencyKey) {
    throw new AppError('VALIDATION_ERROR', {
      message: 'Thiếu hoặc không khớp khóa Idempotency-Key.',
    });
  }

  // Validate static customer & address constraints without touching product availability yet.
  const customer = validateCheckoutCustomer(request);
  const requestHash = computeCanonicalRequestHash(
    request.items,
    customer,
    request.paymentMethod,
    request.voucherId ?? null,
  );

  for (let attempt = 1; attempt <= MAX_ORDER_ID_RETRIES; attempt++) {
    try {
      const outcome = await db.transaction(async (tx) => {
        const replayedExisting = await resolveExistingIdempotentOrder(
          request.idempotencyKey,
          requestHash,
          tx,
        );
        if (replayedExisting) {
          return { board: replayedExisting, replayed: true };
        }

        const quote = await quoteAvailableCart(
          request.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
          tx,
          { voucherId: request.voucherId ?? null, userId },
        );

        const orderId = generateId();
        const paymentReference = derivePaymentReference(request.idempotencyKey);

        const inserted = await tx
          .insert(orders)
          .values({
            id: orderId,
            userId,
            idempotencyKey: request.idempotencyKey,
            requestHash,
            customerName: customer.fullName,
            phone: customer.phone,
            provinceCode: customer.provinceCode,
            provinceName: customer.provinceName,
            wardCode: customer.wardCode,
            wardName: customer.wardName,
            streetAddress: customer.streetAddress,
            note: customer.note,
            paymentMethod: request.paymentMethod,
            paymentReference,
            totalQuantity: quote.totalQuantity,
            subtotalVnd: quote.subtotalVnd,
            shippingFeeVnd: quote.shippingFeeVnd,
            voucherId: quote.appliedVoucher?.id ?? null,
            voucherCode: quote.appliedVoucher?.code ?? null,
            voucherTitle: quote.appliedVoucher?.title ?? null,
            discountVnd: quote.discountVnd,
            totalVnd: quote.totalVnd,
            statusStage: 0,
          })
          .onConflictDoNothing({ target: orders.idempotencyKey })
          .returning({ id: orders.id });

        if (inserted.length === 0) {
          const raceWinner = await resolveExistingIdempotentOrder(
            request.idempotencyKey,
            requestHash,
            tx,
          );
          if (!raceWinner) {
            throw new AppError('INTERNAL');
          }
          return { board: raceWinner, replayed: true };
        }

        // Lock product rows in consistent productId order to prevent concurrent checkout deadlocks.
        const sortedLines = [...quote.lines].sort((a, b) =>
          a.productId.localeCompare(b.productId),
        );
        for (const line of sortedLines) {
          const decremented = await tx
            .update(products)
            .set({
              stockQuantity: sql`${products.stockQuantity} - ${line.quantity}`,
              updatedAt: sql`now()`,
            })
            .where(
              and(
                eq(products.id, line.productId),
                isNull(products.deletedAt),
                sql`${products.stockQuantity} >= ${line.quantity}`,
              ),
            )
            .returning({ id: products.id });

          if (decremented.length === 0) {
            throw new AppError('OUT_OF_STOCK', {
              details: { items: [{ productId: line.productId, name: line.name }] },
            });
          }
        }

        if (quote.appliedVoucher && userId) {
          const markedVoucher = await tx
            .update(userVouchers)
            .set({
              usedAt: sql`now()`,
              usedOrderId: orderId,
            })
            .where(
              and(
                eq(userVouchers.id, quote.appliedVoucher.id),
                eq(userVouchers.userId, userId),
                isNull(userVouchers.usedAt),
              ),
            )
            .returning({ id: userVouchers.id });

          if (markedVoucher.length === 0) {
            throw new AppError('VOUCHER_UNAVAILABLE');
          }
        }

        await tx.insert(orderItems).values(
          quote.lines.map((line, index) => ({
            orderId,
            lineNo: index + 1,
            productId: line.productId,
            productName: line.name,
            category: line.category,
            unitPriceVnd: line.unitPriceVnd,
            quantity: line.quantity,
            lineTotalVnd: line.lineTotalVnd,
          })),
        );

        await tx.insert(orderStatusEvents).values({
          orderId,
          stage: 0,
        });

        const createdBoard = await loadOrderBoard(orderId, tx, { maskCustomerPhone: true });
        if (!createdBoard) {
          throw new AppError('INTERNAL');
        }
        return { board: createdBoard, replayed: false };
      });

      const accessToken = await signOrderAccessToken(outcome.board.orderId);
      return {
        order: outcome.board,
        accessToken,
        ...(outcome.replayed ? { replayed: true } : {}),
      };
    } catch (error) {
      const pg = extractPgError(error);
      if (pg.code === '23505' && pg.constraint === 'orders_pkey' && attempt < MAX_ORDER_ID_RETRIES) {
        continue;
      }
      throw error;
    }
  }

  throw new AppError('INTERNAL');
}

export async function lookupOrder(
  rawInput: unknown,
  ipHash: string,
  db: DbClient = getDb(),
  now?: Date,
): Promise<OrderWithToken> {
  await checkRateLimit(db, 'order_lookup', ipHash, now);

  const parsed = orderLookupSchema.safeParse(rawInput);
  if (!parsed.success) {
    await recordAuthFailure(db, 'order_lookup', ipHash, now);
    throw new AppError('ORDER_NOT_FOUND');
  }

  const [matched] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.id, parsed.data.orderId), eq(orders.phone, parsed.data.phone)))
    .limit(1);

  if (!matched) {
    await recordAuthFailure(db, 'order_lookup', ipHash, now);
    throw new AppError('ORDER_NOT_FOUND');
  }

  const board = await loadOrderBoard(matched.id, db, { maskCustomerPhone: true });
  if (!board) {
    throw new AppError('ORDER_NOT_FOUND');
  }

  const accessToken = await signOrderAccessToken(board.orderId);
  return { order: board, accessToken };
}

export async function listOrdersForUser(
  userId: string,
  db: DbClient = getDb(),
): Promise<CustomerOrderSummary[]> {
  const rows = await db
    .select({
      id: orders.id,
      customerName: orders.customerName,
      totalQuantity: orders.totalQuantity,
      totalVnd: orders.totalVnd,
      statusStage: orders.statusStage,
      cancelledAt: orders.cancelledAt,
      paymentMethod: orders.paymentMethod,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(MY_ORDERS_MAX_ROWS);

  return rows.map(mapCustomerOrderSummary);
}

export async function getOrderBoardForCustomer(
  orderId: string,
  options: { maskCustomerPhone: boolean },
  db: DbClient = getDb(),
): Promise<OrderBoard> {
  const board = await loadOrderBoard(orderId, db, options);
  if (!board) {
    throw new AppError('ORDER_NOT_FOUND');
  }
  return board;
}

async function throwOrderStateConflict(
  code: 'ORDER_CANCELLED' | 'STALE_STAGE' | 'ORDER_CANCEL_NOT_ALLOWED',
  orderId: string,
  tx: DbExecutor,
  options: { maskCustomerPhone: boolean; checkCancelled?: boolean } = { maskCustomerPhone: true },
): Promise<never> {
  const board = await loadOrderBoard(orderId, tx, options);
  const resolvedCode = options.checkCancelled && board?.isCancelled ? 'ORDER_CANCELLED' : code;
  throw new AppError(resolvedCode, {
    details: board ? { order: board } : undefined,
  });
}

async function loadOrderStateOrThrowActive(
  orderId: string,
  tx: DbExecutor,
  options?: { maskCustomerPhone: boolean },
) {
  const [current] = await tx
    .select({
      statusStage: orders.statusStage,
      cancelledAt: orders.cancelledAt,
    })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!current) {
    throw new AppError('ORDER_NOT_FOUND');
  }

  if (current.cancelledAt !== null) {
    await throwOrderStateConflict('ORDER_CANCELLED', orderId, tx, options);
  }
  return current;
}

export async function advanceOrderStage(
  orderId: string,
  expectedStage: OrderStage,
  db: DbClient = getDb(),
): Promise<OrderBoard> {
  const boardOptions = { maskCustomerPhone: false };
  return db.transaction(async (tx) => {
    const current = await loadOrderStateOrThrowActive(orderId, tx, boardOptions);

    if (current.statusStage >= 4 && expectedStage === 4) {
      throw new AppError('ORDER_COMPLETED');
    }

    if (current.statusStage !== expectedStage) {
      await throwOrderStateConflict('STALE_STAGE', orderId, tx, boardOptions);
    }

    const updated = await tx
      .update(orders)
      .set({
        statusStage: expectedStage + 1,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.statusStage, expectedStage),
          isNull(orders.cancelledAt),
          sql`${orders.statusStage} < 4`,
        ),
      )
      .returning({ id: orders.id, userId: orders.userId });

    if (updated.length === 0) {
      await throwOrderStateConflict('STALE_STAGE', orderId, tx, {
        ...boardOptions,
        checkCancelled: true,
      });
    }

    await tx
      .insert(orderStatusEvents)
      .values({
        orderId,
        stage: expectedStage + 1,
      })
      .onConflictDoNothing();

    if (expectedStage + 1 === 4 && updated[0].userId) {
      await grantDeliverySpinsForOrderInTx(orderId, updated[0].userId, tx);
    }

    const updatedBoard = await loadOrderBoard(orderId, tx, boardOptions);
    if (!updatedBoard) {
      throw new AppError('INTERNAL');
    }
    return updatedBoard;
  });
}

export async function cancelOrder(
  orderId: string,
  db: DbClient = getDb(),
): Promise<OrderBoard> {
  return db.transaction(async (tx) => {
    const current = await loadOrderStateOrThrowActive(orderId, tx);

    if (current.statusStage !== 0) {
      await throwOrderStateConflict('ORDER_CANCEL_NOT_ALLOWED', orderId, tx);
    }

    const updated = await tx
      .update(orders)
      .set({
        cancelledAt: sql`now()`,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(orders.id, orderId),
          eq(orders.statusStage, 0),
          isNull(orders.cancelledAt),
        ),
      )
      .returning({ id: orders.id });

    if (updated.length === 0) {
      await throwOrderStateConflict('ORDER_CANCEL_NOT_ALLOWED', orderId, tx, {
        maskCustomerPhone: true,
        checkCancelled: true,
      });
    }

    const itemsToRestore = await tx
      .select({
        productId: orderItems.productId,
        quantity: orderItems.quantity,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.productId));

    for (const item of itemsToRestore) {
      await tx
        .update(products)
        .set({
          stockQuantity: sql`${products.stockQuantity} + ${item.quantity}`,
          updatedAt: sql`now()`,
        })
        .where(eq(products.id, item.productId));
    }

    const updatedBoard = await loadOrderBoard(orderId, tx, { maskCustomerPhone: true });
    if (!updatedBoard) {
      throw new AppError('INTERNAL');
    }
    return updatedBoard;
  });
}
