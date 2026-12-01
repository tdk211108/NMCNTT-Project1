import 'server-only';

import { ORDER_STAGE_VALUES } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type {
  AdminDailyRevenuePoint,
  AdminDashboardStatsResponse,
  AdminOrderStatusRow,
  AdminTopProductRow,
  Category,
  OrderStage,
} from '@/shared/types';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const TOP_PRODUCTS_LIMIT = 5;

export interface VietnamMonthWindow {
  year: number;
  month: number;
  daysInMonth: number;
  monthLabel: string;
  startUtc: Date;
  endUtc: Date;
}

export interface AdminDashboardOrderRow {
  id: string;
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
export function getVietnamMonthWindow(now: Date): VietnamMonthWindow {
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS);
  const year = vnNow.getUTCFullYear();
  const month = vnNow.getUTCMonth() + 1;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startUtc = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - VN_OFFSET_MS);
  const endUtc = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0) - VN_OFFSET_MS);
  const monthLabel = `${String(month).padStart(2, '0')}/${year}`;

  return {
    year,
    month,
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
): AdminDashboardStatsResponse {
  const window = getVietnamMonthWindow(now);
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

  return {
    month: window.month,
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
  };
}
