import { describe, expect, it } from 'vitest';
import {
  computeAdminMonthlyStats,
  getVietnamDayOfMonth,
  getVietnamMonthWindow,
  type AdminDashboardOrderItemRow,
  type AdminDashboardOrderRow,
} from '@/server/domain/admin-dashboard';

describe('domain/admin-dashboard', () => {
  it('computes Vietnam UTC+7 month windows across standard, leap-year, and UTC month-rollover instants', () => {
    // 2026-11-30T17:30:00Z == 2026-12-01T00:30:00+07:00
    const rolloverDec = getVietnamMonthWindow(new Date('2026-11-30T17:30:00Z'));
    expect(rolloverDec.year).toBe(2026);
    expect(rolloverDec.month).toBe(12);
    expect(rolloverDec.daysInMonth).toBe(31);
    expect(rolloverDec.monthLabel).toBe('12/2026');
    expect(rolloverDec.startUtc.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(rolloverDec.endUtc.toISOString()).toBe('2026-12-31T17:00:00.000Z');

    // Leap year February (2024)
    const leapFeb = getVietnamMonthWindow(new Date('2024-02-15T10:00:00Z'));
    expect(leapFeb.daysInMonth).toBe(29);
    expect(leapFeb.monthLabel).toBe('02/2024');

    // 2026-11-15T18:00:00Z == 2026-11-16T01:00:00+07:00
    expect(getVietnamDayOfMonth(new Date('2026-11-15T18:00:00Z'))).toBe(16);
  });

  it('aggregates monthly KPIs, daily revenue, status breakdown, and Top 5 products while excluding cancelled and 0-sold items', () => {
    const now = new Date('2026-11-20T05:00:00Z'); // 2026-11-20 12:00+07:00

    const orders: AdminDashboardOrderRow[] = [
      // Previous month -> excluded
      {
        id: 'PC-PREV000001',
        totalVnd: 99_000_000,
        totalQuantity: 5,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-31T16:59:59Z'),
      },
      // Next month -> excluded
      {
        id: 'PC-NEXT000001',
        totalVnd: 88_000_000,
        totalQuantity: 4,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-11-30T17:00:00Z'),
      },
      // Cancelled -> excluded
      {
        id: 'PC-CANC000001',
        totalVnd: 15_000_000,
        totalQuantity: 2,
        statusStage: 0,
        cancelledAt: new Date('2026-11-05T03:00:00Z'),
        createdAt: new Date('2026-11-05T02:00:00Z'),
      },
      // Stage 0 pending (VN day 1)
      {
        id: 'PC-PEND000001',
        totalVnd: 5_000_000,
        totalQuantity: 1,
        statusStage: 0,
        cancelledAt: null,
        createdAt: new Date('2026-10-31T17:00:00Z'),
      },
      // Stage 2 pending (VN day 10)
      {
        id: 'PC-PEND000002',
        totalVnd: 7_500_000,
        totalQuantity: 2,
        statusStage: 2,
        cancelledAt: null,
        createdAt: new Date('2026-11-10T04:00:00Z'),
      },
      // Delivered #1 (VN day 15)
      {
        id: 'PC-DELIV00001',
        totalVnd: 20_000_000,
        totalQuantity: 4,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-11-15T06:00:00Z'),
      },
      // Delivered #2 (VN day 15)
      {
        id: 'PC-DELIV00002',
        totalVnd: 18_000_000,
        totalQuantity: 4,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-11-15T10:00:00Z'),
      },
      // Defensive guard: unexpected out-of-range stage
      {
        id: 'PC-WEIRD00001',
        totalVnd: 1_000_000,
        totalQuantity: 1,
        statusStage: 9,
        cancelledAt: null,
        createdAt: new Date('2026-11-16T06:00:00Z'),
      },
    ];

    const items: AdminDashboardOrderItemRow[] = [
      // From previous month order -> excluded
      {
        orderId: 'PC-PREV000001',
        productId: 'cpu-prev',
        productName: 'CPU Prev',
        category: 'cpu',
        imageUrl: null,
        quantity: 50,
        lineTotalVnd: 99_000_000,
      },
      // From pending order -> excluded
      {
        orderId: 'PC-PEND000001',
        productId: 'cpu-pend-only',
        productName: 'CPU Pending Only',
        category: 'cpu',
        imageUrl: null,
        quantity: 1,
        lineTotalVnd: 5_000_000,
      },
      // Zero quantity defensive guard -> excluded
      {
        orderId: 'PC-DELIV00001',
        productId: 'cpu-zero',
        productName: 'CPU Zero Qty',
        category: 'cpu',
        imageUrl: null,
        quantity: 0,
        lineTotalVnd: 0,
      },
      // Product A: qty 3, rev 9M
      {
        orderId: 'PC-DELIV00001',
        productId: 'p-a',
        productName: 'Alpha CPU',
        category: 'cpu',
        imageUrl: null,
        quantity: 1,
        lineTotalVnd: 3_000_000,
      },
      {
        orderId: 'PC-DELIV00002',
        productId: 'p-a',
        productName: 'Alpha CPU',
        category: 'cpu',
        imageUrl: '/alpha.webp',
        quantity: 2,
        lineTotalVnd: 6_000_000,
      },
      // Product B: qty 3 across 2 items (first item already has imageUrl -> covers existing.imageUrl truthy branch)
      {
        orderId: 'PC-DELIV00001',
        productId: 'p-b',
        productName: 'Beta GPU',
        category: 'gpu',
        imageUrl: '/beta.webp',
        quantity: 2,
        lineTotalVnd: 8_000_000,
      },
      {
        orderId: 'PC-DELIV00002',
        productId: 'p-b',
        productName: 'Beta GPU',
        category: 'gpu',
        imageUrl: '/beta-2.webp',
        quantity: 1,
        lineTotalVnd: 4_000_000,
      },
      // Products C, D, E, F: qty 1 each; test alphabetical tie-breaker + top 5 truncation
      {
        orderId: 'PC-DELIV00002',
        productId: 'p-z',
        productName: 'Zeta GPU',
        category: 'gpu',
        imageUrl: '/z.webp',
        quantity: 1,
        lineTotalVnd: 4_000_000,
      },
      {
        orderId: 'PC-DELIV00002',
        productId: 'p-c',
        productName: 'Charlie CPU',
        category: 'cpu',
        imageUrl: '/c.webp',
        quantity: 1,
        lineTotalVnd: 4_000_000,
      },
      {
        orderId: 'PC-DELIV00002',
        productId: 'p-d',
        productName: 'Delta CPU',
        category: 'cpu',
        imageUrl: '/d.webp',
        quantity: 1,
        lineTotalVnd: 4_000_000,
      },
      {
        orderId: 'PC-DELIV00002',
        productId: 'p-e',
        productName: 'Echo GPU',
        category: 'gpu',
        imageUrl: '/e.webp',
        quantity: 1,
        lineTotalVnd: 2_000_000,
      },
    ];

    const stats = computeAdminMonthlyStats(orders, items, now);

    expect(stats.monthLabel).toBe('11/2026');
    expect(stats.daysInMonth).toBe(30);
    expect(stats.summary).toEqual({
      totalOrders: 5,
      revenueVnd: 38_000_000,
      pendingAmountVnd: 13_500_000,
      pendingOrders: 3,
      totalProductsSold: 8,
    });

    expect(stats.dailyRevenue).toHaveLength(30);
    expect(stats.dailyRevenue[0]).toEqual({
      day: 1,
      dateLabel: '01/11',
      revenueVnd: 0,
      orderCount: 0,
    });
    expect(stats.dailyRevenue[14]).toEqual({
      day: 15,
      dateLabel: '15/11',
      revenueVnd: 38_000_000,
      orderCount: 2,
    });

    expect(stats.statusBreakdown[0]).toMatchObject({
      stage: 0,
      orderCount: 1,
      totalVnd: 5_000_000,
    });
    expect(stats.statusBreakdown[2]).toMatchObject({
      stage: 2,
      orderCount: 1,
      totalVnd: 7_500_000,
    });
    expect(stats.statusBreakdown[4]).toMatchObject({
      stage: 4,
      orderCount: 2,
      totalVnd: 38_000_000,
    });

    expect(stats.topProducts).toHaveLength(5);
    expect(stats.topProducts.map((p) => p.productId)).toEqual(['p-b', 'p-a', 'p-c', 'p-d', 'p-z']);
    expect(stats.topProducts[1]).toMatchObject({
      productId: 'p-a',
      soldQuantity: 3,
      revenueVnd: 9_000_000,
      imageUrl: '/alpha.webp',
    });
  });
});
