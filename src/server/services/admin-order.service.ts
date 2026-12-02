import 'server-only';

import { and, desc, eq, gte, isNull, lt } from 'drizzle-orm';
import { ADMIN_ORDERS_MAX_ROWS } from '@/shared/constants';
import type {
  AdminDashboardStatsResponse,
  AdminOrderListItem,
  OrderBoard,
} from '@/shared/types';
import { getDb, type DbClient } from '../db/client';
import { orderItems, orders, products, users } from '../db/schema';
import { computeAdminMonthlyStats, getVietnamMonthWindow } from '../domain/admin-dashboard';
import { AppError } from '../http/errors';
import { loadOrderBoard, resolveOrderStatusMeta } from './order.service';

export async function listAdminOrders(db: DbClient = getDb()): Promise<AdminOrderListItem[]> {
  const rows = await db
    .select({
      id: orders.id,
      customerName: orders.customerName,
      phone: orders.phone,
      totalVnd: orders.totalVnd,
      statusStage: orders.statusStage,
      cancelledAt: orders.cancelledAt,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .orderBy(desc(orders.createdAt))
    .limit(ADMIN_ORDERS_MAX_ROWS);

  return rows.map((row) => ({
    orderId: row.id,
    customerName: row.customerName,
    phone: row.phone,
    totalVnd: row.totalVnd,
    ...resolveOrderStatusMeta(row),
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function getAdminOrderDetail(
  orderId: string,
  db: DbClient = getDb(),
): Promise<OrderBoard> {
  const board = await loadOrderBoard(orderId, db, { maskCustomerPhone: false });
  if (!board) {
    throw new AppError('ORDER_NOT_FOUND');
  }
  return board;
}

/**
 * Fetches current-month order and delivered-item rows (UTC+7 window, excluding cancelled orders)
 * and delegates aggregation to the pure `computeAdminMonthlyStats` domain function.
 */
export async function getAdminMonthlyDashboardStats(
  db: DbClient = getDb(),
  now: Date = new Date(),
  month?: number,
): Promise<AdminDashboardStatsResponse> {
  const window = getVietnamMonthWindow(now, month);
  const activeMonthCondition = and(
    gte(orders.createdAt, window.startUtc),
    lt(orders.createdAt, window.endUtc),
    isNull(orders.cancelledAt),
  );

  const [orderRows, itemRows] = await Promise.all([
    db
      .select({
        id: orders.id,
        userId: orders.userId,
        customerName: orders.customerName,
        phone: orders.phone,
        userDisplayName: users.displayName,
        userUsername: users.username,
        userAvatarUrl: users.avatarUrl,
        totalVnd: orders.totalVnd,
        totalQuantity: orders.totalQuantity,
        statusStage: orders.statusStage,
        cancelledAt: orders.cancelledAt,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .leftJoin(users, eq(orders.userId, users.id))
      .where(activeMonthCondition),
    db
      .select({
        orderId: orderItems.orderId,
        productId: orderItems.productId,
        productName: orderItems.productName,
        category: orderItems.category,
        imageUrl: products.imageUrl,
        quantity: orderItems.quantity,
        lineTotalVnd: orderItems.lineTotalVnd,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .leftJoin(products, eq(orderItems.productId, products.id))
      .where(and(activeMonthCondition, eq(orders.statusStage, 4))),
  ]);

  return computeAdminMonthlyStats(orderRows, itemRows, now, month);
}
