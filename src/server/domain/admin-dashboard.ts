import 'server-only';

import { ORDER_STAGE_VALUES } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type {
  AdminDailyRevenuePoint,
  AdminDashboardStatsResponse,
  AdminOrderStatusRow,
  AdminTopBuyerRow,
  AdminTopProductRow,
  Category,
  OrderStage,
} from '@/shared/types';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const TOP_PRODUCTS_LIMIT = 5;
const TOP_BUYERS_LIMIT = 5;

export interface VietnamMonthWindow {
  year: number;
  month: number;
  currentMonth: number;
  daysInMonth: number;
  monthLabel: string;
  startUtc: Date;
  endUtc: Date;
}

export interface AdminDashboardOrderRow {
  id: string;
  userId?: string | null;
  customerName?: string;
  phone?: string;
  userDisplayName?: string | null;
  userUsername?: string | null;
  userAvatarUrl?: string | null;
  totalVnd: number;
  totalQuantity: number;
  statusStage: number;
  cancelledAt: Date | null;
  createdAt: Date;
}

export interface AdminDashboardOrderItemRow {
  orderId: string;
  productId: string;
  productName: string;
  category: Category;
  imageUrl: string | null;
  quantity: number;
  lineTotalVnd: number;
}

/**
 * Computes the calendar month window in Vietnam time (UTC+7), used to reset
 * monthly admin overview statistics cleanly at 00:00 on the 1st of each month.
 */
export function getVietnamMonthWindow(now: Date, monthOverride?: number): VietnamMonthWindow {
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS);
  const year = vnNow.getUTCFullYear();
  const currentMonth = vnNow.getUTCMonth() + 1;
  const month = monthOverride ?? currentMonth;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startUtc = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - VN_OFFSET_MS);
  const endUtc = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0) - VN_OFFSET_MS);
  const monthLabel = `${String(month).padStart(2, '0')}/${year}`;

  return {
    year,
    month,
    currentMonth,
    daysInMonth,
    monthLabel,
    startUtc,
    endUtc,
  };
}

/** Returns the 1-based calendar day of month in Vietnam time (UTC+7). */
export function getVietnamDayOfMonth(date: Date): number {
  return new Date(date.getTime() + VN_OFFSET_MS).getUTCDate();
}

/**
 * Pure aggregation for the Admin monthly dashboard:
 * - Excludes cancelled orders and orders outside the current Vietnam month.
 * - Revenue, sold products, daily chart, and Top 5 reflect delivered orders (stage 4).
 * - Total orders includes all active stages (0..4); pending metrics include stages 0..3.
 * - Top 5 excludes any product with 0 delivered units sold.
 */
export function computeAdminMonthlyStats(
  orderRows: readonly AdminDashboardOrderRow[],
  itemRows: readonly AdminDashboardOrderItemRow[],
  now: Date,
  monthOverride?: number,
): AdminDashboardStatsResponse {
  const window = getVietnamMonthWindow(now, monthOverride);
  const monthStr = String(window.month).padStart(2, '0');

  const dailyRevenue: AdminDailyRevenuePoint[] = Array.from(
    { length: window.daysInMonth },
    (_, index) => {
      const day = index + 1;
      return {
        day,
        dateLabel: `${String(day).padStart(2, '0')}/${monthStr}`,
        revenueVnd: 0,
        orderCount: 0,
      };
    },
  );

  const statusBreakdown: AdminOrderStatusRow[] = ORDER_STAGE_VALUES.map((stage) => ({
    stage,
    label: VI_MESSAGES.orders.stages[stage],
    orderCount: 0,
    totalVnd: 0,
  }));

  let totalOrders = 0;
  let revenueVnd = 0;
  let pendingAmountVnd = 0;
  let pendingOrders = 0;
  let totalProductsSold = 0;
  const deliveredOrderIds = new Set<string>();
  const buyerTotals = new Map<string, AdminTopBuyerRow>();

  for (const row of orderRows) {
    if (
      row.cancelledAt !== null ||
      row.createdAt < window.startUtc ||
      row.createdAt >= window.endUtc
    ) {
      continue;
    }

    totalOrders += 1;
    const statusRow = statusBreakdown[row.statusStage as OrderStage];
    if (statusRow) {
      statusRow.orderCount += 1;
      statusRow.totalVnd += row.totalVnd;
    }

    if (row.statusStage === 4) {
      revenueVnd += row.totalVnd;
      totalProductsSold += row.totalQuantity;
      deliveredOrderIds.add(row.id);

      const dayBucket = dailyRevenue[getVietnamDayOfMonth(row.createdAt) - 1]!;
      dayBucket.revenueVnd += row.totalVnd;
      dayBucket.orderCount += 1;

      const buyerKey = row.userId ? `user:${row.userId}` : `phone:${row.phone || row.id}`;
      const displayName = row.userDisplayName ?? row.customerName ?? 'Khách hàng';
      const existingBuyer = buyerTotals.get(buyerKey);
      if (existingBuyer) {
        existingBuyer.orderCount += 1;
        existingBuyer.totalItems += row.totalQuantity;
        existingBuyer.totalSpentVnd += row.totalVnd;
      } else {
        buyerTotals.set(buyerKey, {
          buyerKey,
          userId: row.userId ?? null,
          displayName,
          username: row.userUsername ?? null,
          avatarUrl: row.userAvatarUrl ?? null,
          orderCount: 1,
          totalItems: row.totalQuantity,
          totalSpentVnd: row.totalVnd,
        });
      }
    } else {
      pendingOrders += 1;
      pendingAmountVnd += row.totalVnd;
    }
  }

  const productTotals = new Map<string, AdminTopProductRow>();
  for (const item of itemRows) {
    if (!deliveredOrderIds.has(item.orderId) || item.quantity < 1) {
      continue;
    }
    const existing = productTotals.get(item.productId);
    if (existing) {
      existing.soldQuantity += item.quantity;
      existing.revenueVnd += item.lineTotalVnd;
      if (!existing.imageUrl && item.imageUrl) {
        existing.imageUrl = item.imageUrl;
      }
    } else {
      productTotals.set(item.productId, {
        productId: item.productId,
        productName: item.productName,
        category: item.category,
        imageUrl: item.imageUrl,
        soldQuantity: item.quantity,
        revenueVnd: item.lineTotalVnd,
      });
    }
  }

  const topProducts = Array.from(productTotals.values())
    .sort((a, b) => {
      if (b.soldQuantity !== a.soldQuantity) {
        return b.soldQuantity - a.soldQuantity;
      }
      if (b.revenueVnd !== a.revenueVnd) {
        return b.revenueVnd - a.revenueVnd;
      }
      return a.productName.localeCompare(b.productName);
    })
    .slice(0, TOP_PRODUCTS_LIMIT);

  const topBuyers = Array.from(buyerTotals.values())
    .sort((a, b) => {
      if (b.totalSpentVnd !== a.totalSpentVnd) {
        return b.totalSpentVnd - a.totalSpentVnd;
      }
      if (b.orderCount !== a.orderCount) {
        return b.orderCount - a.orderCount;
      }
      if (b.totalItems !== a.totalItems) {
        return b.totalItems - a.totalItems;
      }
      return a.displayName.localeCompare(b.displayName);
    })
    .slice(0, TOP_BUYERS_LIMIT);

  return {
    month: window.month,
    currentMonth: window.currentMonth,
    year: window.year,
    monthLabel: window.monthLabel,
    daysInMonth: window.daysInMonth,
    summary: {
      totalOrders,
      revenueVnd,
      pendingAmountVnd,
      pendingOrders,
      totalProductsSold,
    },
    dailyRevenue,
    statusBreakdown,
    topProducts,
    topBuyers,
  };
}
