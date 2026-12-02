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
    expect(rolloverDec.currentMonth).toBe(12);
    expect(rolloverDec.daysInMonth).toBe(31);
    expect(rolloverDec.monthLabel).toBe('12/2026');
    expect(rolloverDec.startUtc.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(rolloverDec.endUtc.toISOString()).toBe('2026-12-31T17:00:00.000Z');

    // Leap year February (2024)
    const leapFeb = getVietnamMonthWindow(new Date('2024-02-15T10:00:00Z'));
    expect(leapFeb.daysInMonth).toBe(29);
    expect(leapFeb.monthLabel).toBe('02/2024');

    // Month override keeps the current Vietnam calendar year and returns currentMonth
    const overrideJan = getVietnamMonthWindow(new Date('2026-11-30T17:30:00Z'), 1);
    expect(overrideJan.year).toBe(2026);
    expect(overrideJan.month).toBe(1);
    expect(overrideJan.currentMonth).toBe(12);
    expect(overrideJan.daysInMonth).toBe(31);
    expect(overrideJan.monthLabel).toBe('01/2026');

    // 2026-11-15T18:00:00Z == 2026-11-16T01:00:00+07:00
    expect(getVietnamDayOfMonth(new Date('2026-11-15T18:00:00Z'))).toBe(16);
  });

  it('aggregates monthly KPIs, daily revenue, status breakdown, Top 5 products, and Top 5 buyers while excluding cancelled and 0-sold items', () => {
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
        userId: 'u-cancelled',
        userDisplayName: 'Cancelled User',
        totalVnd: 15_000_000,
        totalQuantity: 2,
        statusStage: 0,
        cancelledAt: new Date('2026-11-05T03:00:00Z'),
        createdAt: new Date('2026-11-05T02:00:00Z'),
      },
      // Stage 0 pending (VN day 1)
      {
        id: 'PC-PEND000001',
        userId: 'u-pending',
        userDisplayName: 'Pending Only',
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
      // Delivered #1 (VN day 15) - Registered buyer Alice (2 orders total)
      {
        id: 'PC-DELIV00001',
        userId: 'u-alice',
        customerName: 'Alice Guest',
        phone: '0901111111',
        userDisplayName: 'Alice Nguyễn',
        userUsername: 'alice',
        userAvatarUrl: 'https://example.com/alice.png',
        totalVnd: 20_000_000,
        totalQuantity: 4,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-11-15T06:00:00Z'),
      },
      // Delivered #2 (VN day 15) - Second order for Alice
      {
        id: 'PC-DELIV00002',
        userId: 'u-alice',
        customerName: 'Alice Guest',
        phone: '0901111111',
        userDisplayName: 'Alice Nguyễn',
        userUsername: 'alice',
        userAvatarUrl: 'https://example.com/alice.png',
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

    expect(stats.month).toBe(11);
    expect(stats.currentMonth).toBe(11);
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

    expect(stats.topBuyers).toEqual([
      {
        buyerKey: 'user:u-alice',
        userId: 'u-alice',
        displayName: 'Alice Nguyễn',
        username: 'alice',
        avatarUrl: 'https://example.com/alice.png',
        orderCount: 2,
        totalItems: 8,
        totalSpentVnd: 38_000_000,
      },
    ]);
  });

  it('ranks Top 5 buyers with tie-breakers, guest/fallback identities, truncation, and monthOverride', () => {
    const now = new Date('2026-11-20T05:00:00Z'); // currentMonth = 11

    // 7 distinct buyers in October (monthOverride = 10) + 1 in November (excluded for monthOverride=10)
    const octOrders: AdminDashboardOrderRow[] = [
      // Nov order -> excluded when monthOverride = 10
      {
        id: 'PC-NOV0000001',
        userId: 'u-nov',
        userDisplayName: 'Nov Big Spender',
        totalVnd: 500_000_000,
        totalQuantity: 10,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-11-10T05:00:00Z'),
      },
      // #1: Registered user without userDisplayName -> falls back to customerName, null username/avatar
      {
        id: 'PC-OCT0000001',
        userId: 'u-1',
        customerName: 'Top Spender',
        userDisplayName: null,
        userUsername: null,
        userAvatarUrl: null,
        totalVnd: 30_000_000,
        totalQuantity: 2,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-05T05:00:00Z'),
      },
      // #2: 10M across 2 orders (ties with #3/#4/#5/#6 on 10M, wins on orderCount=2)
      {
        id: 'PC-OCT0000002',
        userId: 'u-2',
        userDisplayName: 'Repeat Buyer',
        totalVnd: 4_000_000,
        totalQuantity: 1,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-06T05:00:00Z'),
      },
      {
        id: 'PC-OCT0000003',
        userId: 'u-2',
        userDisplayName: 'Repeat Buyer',
        totalVnd: 6_000_000,
        totalQuantity: 1,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-07T05:00:00Z'),
      },
      // #3: Guest by phone, 10M, 1 order, 3 items (wins over 1-item buyers on totalItems)
      {
        id: 'PC-OCT0000004',
        phone: '0909888777',
        customerName: 'Bulk Guest',
        totalVnd: 10_000_000,
        totalQuantity: 3,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-08T05:00:00Z'),
      },
      // #4: Alphabetical tie-breaker ('An Guest' before 'Bình Guest' on 10M, 1 order, 1 item)
      {
        id: 'PC-OCT0000005',
        phone: '0901112223',
        customerName: 'Bình Guest',
        totalVnd: 10_000_000,
        totalQuantity: 1,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-09T05:00:00Z'),
      },
      {
        id: 'PC-OCT0000006',
        phone: '0901112224',
        customerName: 'An Guest',
        totalVnd: 10_000_000,
        totalQuantity: 1,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-10T05:00:00Z'),
      },
      // #6 (truncated out): no userId, no phone, no customerName -> falls back to phone:id & 'Khách hàng'
      {
        id: 'PC-OCT0000007',
        totalVnd: 2_000_000,
        totalQuantity: 1,
        statusStage: 4,
        cancelledAt: null,
        createdAt: new Date('2026-10-11T05:00:00Z'),
      },
    ];

    const octStats = computeAdminMonthlyStats(octOrders, [], now, 10);
    expect(octStats.month).toBe(10);
    expect(octStats.currentMonth).toBe(11);
    expect(octStats.monthLabel).toBe('10/2026');
    expect(octStats.topBuyers).toHaveLength(5);
    expect(octStats.topBuyers.map((b) => b.buyerKey)).toEqual([
      'user:u-1',
      'user:u-2',
      'phone:0909888777',
      'phone:0901112224',
      'phone:0901112223',
    ]);
    expect(octStats.topBuyers[0]).toMatchObject({
      displayName: 'Top Spender',
      username: null,
      avatarUrl: null,
      totalSpentVnd: 30_000_000,
    });
    expect(octStats.topBuyers[1]).toMatchObject({
      orderCount: 2,
      totalItems: 2,
      totalSpentVnd: 10_000_000,
    });

    // Verify fallback identity ('Khách hàng' + phone:orderId) when that buyer makes Top 5
    const fallbackStats = computeAdminMonthlyStats([octOrders[7]!], [], now, 10);
    expect(fallbackStats.topBuyers).toEqual([
      {
        buyerKey: 'phone:PC-OCT0000007',
        userId: null,
        displayName: 'Khách hàng',
        username: null,
        avatarUrl: null,
        orderCount: 1,
        totalItems: 1,
        totalSpentVnd: 2_000_000,
      },
    ]);
  });
});
