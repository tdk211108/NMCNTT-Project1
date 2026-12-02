import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '@/server/auth/password';
import { createAdminSessionUser } from '@/server/auth/session';
import type { DbClient } from '@/server/db/client';
import {
  orders,
  productComments,
  products,
  users,
  userVouchers,
  wheelSpins,
} from '@/server/db/schema';
import { getAdminMonthlyDashboardStats } from '@/server/services/admin-order.service';
import { getProductDetail, listProducts } from '@/server/services/catalog.service';
import {
  createProductComment,
  deleteProductComment,
  listProductComments,
} from '@/server/services/comment.service';
import { advanceOrderStage, cancelOrder, createOrder } from '@/server/services/order.service';
import { resetSampleData } from '@/server/services/reset.service';
import {
  DEFAULT_PRODUCT_STOCK,
  LIMITED_EDITION_GPU_STOCK,
  PRODUCT_COMMENTS_MAX_ROWS,
} from '@/shared/constants';
import type { SessionUser } from '@/shared/types';
import { setupTestDbLifecycle, TEST_STORAGE_CONFIG } from '../../helpers/test-db';

let db: DbClient;

setupTestDbLifecycle({
  onBeforeAll: (client) => {
    db = client;
  },
  onBeforeEach: async (client) => {
    await client.delete(users);
  },
});

const SAMPLE_CUSTOMER = {
  fullName: 'Trần Minh Khôi',
  phone: '0912345678',
  provinceCode: '01',
  wardCode: '00004',
  streetAddress: '12 Nguyễn Huệ, Hoàn Kiếm',
};

const NORMAL_SEED_CPU_ID = 'cpu-amd-ryzen-7-9800x3d';
const OTHER_SEED_CPU_ID = 'cpu-intel-core-i5-14600k';
const LIMITED_EDITION_GPU_ID = 'gpu-asus-rog-astral-rtx-5090-edition-20';

async function createCustomerSession(
  username: string,
  displayName: string,
  email: string,
  avatarUrl: string | null = null,
): Promise<SessionUser> {
  const passwordHash = await hashPassword('Password!123');
  const [row] = await db
    .insert(users)
    .values({
      username,
      passwordHash,
      email,
      emailVerifiedAt: new Date(),
      displayName,
      avatarUrl,
    })
    .returning();
  return {
    id: row.id,
    role: 'customer',
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    provider: 'password',
  };
}

async function createDeliveredOrderForUser(
  userId: string,
  productId: string,
  quantity = 1,
  phone = SAMPLE_CUSTOMER.phone,
) {
  const key = randomUUID();
  const created = await createOrder(
    {
      idempotencyKey: key,
      items: [{ productId, quantity }],
      customer: { ...SAMPLE_CUSTOMER, phone },
      paymentMethod: 'cod',
    },
    key,
    db,
    undefined,
    userId,
  );
  for (let s = 0; s < 4; s += 1) {
    await advanceOrderStage(created.order.orderId, s as 0 | 1 | 2 | 3, db);
  }
  return created.order;
}

async function countRows(table: typeof orders | typeof productComments | typeof userVouchers | typeof wheelSpins) {
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(table);
  return count;
}

describe('services/admin-dashboard & half-star product reviews (PostgreSQL)', () => {
  it('enforces half-star reviews, admin-only replies, and propagates rounded ratings to catalog', async () => {
    const buyer1 = await createCustomerSession(
      'review_buyer_1',
      'Nguyễn Minh An',
      'buyer1.review@example.com',
      'https://example.com/avatar-an.png',
    );
    const buyer2 = await createCustomerSession(
      'review_buyer_2',
      'Phạm Gia Bảo',
      'buyer2.review@example.com',
    );
    const buyer3 = await createCustomerSession(
      'review_buyer_3',
      'Võ Thanh Hà',
      'buyer3.review@example.com',
    );
    const nonBuyer = await createCustomerSession(
      'review_non_buyer',
      'Lê Thị Bình',
      'nonbuyer.review@example.com',
    );
    const adminSession = createAdminSessionUser();

    // 1) In-progress (stage 0) and cancelled orders do not unlock review eligibility
    const kPending = randomUUID();
    const pendingOrder = await createOrder(
      {
        idempotencyKey: kPending,
        items: [{ productId: NORMAL_SEED_CPU_ID, quantity: 1 }],
        customer: SAMPLE_CUSTOMER,
        paymentMethod: 'cod',
      },
      kPending,
      db,
      undefined,
      buyer1.id,
    );

    const kCancelled = randomUUID();
    const cancelledOrder = await createOrder(
      {
        idempotencyKey: kCancelled,
        items: [{ productId: NORMAL_SEED_CPU_ID, quantity: 2 }],
        customer: SAMPLE_CUSTOMER,
        paymentMethod: 'cod',
      },
      kCancelled,
      db,
      undefined,
      buyer1.id,
    );
    await cancelOrder(cancelledOrder.order.orderId, db);

    const guestView = await listProductComments(NORMAL_SEED_CPU_ID, null, db);
    expect(guestView).toMatchObject({
      eligibility: 'login_required',
      canReply: false,
      averageRating: null,
      ratingCount: 0,
      items: [],
    });

    const buyerBeforeDelivery = await listProductComments(NORMAL_SEED_CPU_ID, buyer1, db);
    expect(buyerBeforeDelivery).toMatchObject({
      eligibility: 'not_purchased',
      canReply: false,
    });

    const adminBeforeReviews = await listProductComments(NORMAL_SEED_CPU_ID, adminSession, db);
    expect(adminBeforeReviews).toMatchObject({
      eligibility: 'admin_reply_only',
      canReply: true,
    });

    // Customer cannot review before delivery
    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'Chưa giao hàng', rating: 5 },
        buyer1,
        db,
      ),
    ).rejects.toMatchObject({ code: 'COMMENT_NOT_ELIGIBLE', status: 403 });

    // Admin cannot post root comment without parentId
    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'Bình luận gốc của admin' },
        adminSession,
        db,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    // 2) Deliver buyer1's order -> buyer1 becomes eligible
    for (let s = 0; s < 4; s += 1) {
      await advanceOrderStage(pendingOrder.order.orderId, s as 0 | 1 | 2 | 3, db);
    }

    const buyerAfterDelivery = await listProductComments(NORMAL_SEED_CPU_ID, buyer1, db);
    expect(buyerAfterDelivery).toMatchObject({
      eligibility: 'eligible',
      canReply: false,
    });

    // Reject missing or non-half-star / out-of-range ratings
    for (const invalidRating of [undefined, null, 0.5, 5.5, 3.3]) {
      await expect(
        createProductComment(
          NORMAL_SEED_CPU_ID,
          { content: 'Đánh giá không hợp lệ', rating: invalidRating },
          buyer1,
          db,
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', status: 400 });
    }

    // Valid half-star root review succeeds
    const buyer1Root = await createProductComment(
      NORMAL_SEED_CPU_ID,
      { content: 'Hiệu năng chơi game rất tốt, mát mẻ.', rating: 4.5 },
      buyer1,
      db,
    );
    expect(buyer1Root).toMatchObject({
      authorName: 'Nguyễn Minh An',
      authorAvatarUrl: 'https://example.com/avatar-an.png',
      isAdmin: false,
      parentId: null,
      rating: 4.5,
      canDelete: true,
    });

    // Eligibility switches to already_reviewed and duplicate root review is blocked
    const buyerAfterReview = await listProductComments(NORMAL_SEED_CPU_ID, buyer1, db);
    expect(buyerAfterReview).toMatchObject({
      eligibility: 'already_reviewed',
      canReply: false,
      averageRating: 4.5,
      ratingCount: 1,
    });

    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'Đánh giá lần hai', rating: 5 },
        buyer1,
        db,
      ),
    ).rejects.toMatchObject({ code: 'COMMENT_ALREADY_EXISTS', status: 409 });

    // 3) Customer replies are blocked (even for delivered buyers)
    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'Khách tự trả lời', parentId: buyer1Root.id },
        buyer1,
        db,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'Khách khác trả lời', parentId: buyer1Root.id },
        nonBuyer,
        db,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    // 4) Admin replies to customer root review and flattens replies-to-reply to 1 level
    const adminReply = await createProductComment(
      NORMAL_SEED_CPU_ID,
      { content: 'Cảm ơn bạn đã tin tưởng CoreRaster.', parentId: buyer1Root.id },
      adminSession,
      db,
    );
    expect(adminReply).toMatchObject({
      parentId: buyer1Root.id,
      isAdmin: true,
      authorName: 'Quản trị viên',
      authorAvatarUrl: null,
      rating: null,
      canDelete: true,
    });

    const adminFollowup = await createProductComment(
      NORMAL_SEED_CPU_ID,
      { content: 'Bảo hành chính hãng 36 tháng nhé.', parentId: adminReply.id },
      adminSession,
      db,
    );
    expect(adminFollowup.parentId).toBe(buyer1Root.id);
    expect(adminFollowup.isAdmin).toBe(true);

    // Missing parentId target returns 404 for admin, 403 FORBIDDEN for customer
    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'Missing parent', parentId: randomUUID() },
        adminSession,
        db,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'Customer missing parent', parentId: randomUUID() },
        nonBuyer,
        db,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    // 5) Additional customer reviews -> verify 1-decimal rounding & catalog propagation
    await createDeliveredOrderForUser(buyer2.id, NORMAL_SEED_CPU_ID, 1, '0912345679');
    await createDeliveredOrderForUser(buyer3.id, NORMAL_SEED_CPU_ID, 1, '0912345680');

    await createProductComment(
      NORMAL_SEED_CPU_ID,
      { content: 'Đóng gói chắc chắn, chạy ổn định.', rating: 4 },
      buyer2,
      db,
    );
    await createProductComment(
      NORMAL_SEED_CPU_ID,
      { content: 'Tạm ổn trong tầm giá.', rating: 3 },
      buyer3,
      db,
    );
    // (4.5 + 4.0 + 3.0) / 3 = 3.8333... -> rounded 1-decimal = 3.8
    const listedAsBuyer1 = await listProductComments(NORMAL_SEED_CPU_ID, buyer1, db);
    expect(listedAsBuyer1).toMatchObject({
      total: 5,
      averageRating: 3.8,
      ratingCount: 3,
      eligibility: 'already_reviewed',
      canReply: false,
    });

    const buyer1Thread = listedAsBuyer1.items.find((t) => t.id === buyer1Root.id)!;
    expect(buyer1Thread.replies.map((r) => r.id)).toEqual([adminReply.id, adminFollowup.id]);
    expect(buyer1Thread.canDelete).toBe(true);
    expect(buyer1Thread.replies[0].canDelete).toBe(false);
    expect(buyer1Thread.replies[1].canDelete).toBe(false);

    const catalogList = await listProducts({ category: 'cpu' }, db);
    const catalogCard = catalogList.items.find((item) => item.id === NORMAL_SEED_CPU_ID);
    expect(catalogCard).toMatchObject({
      ratingAvg: 3.8,
      ratingCount: 3,
    });

    const detail = await getProductDetail(NORMAL_SEED_CPU_ID, db);
    expect(detail).toMatchObject({
      ratingAvg: 3.8,
      ratingCount: 3,
    });

    // 6) Delete permissions & cascade delete
    await expect(
      deleteProductComment(NORMAL_SEED_CPU_ID, adminReply.id, buyer1, db),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    await expect(
      deleteProductComment(NORMAL_SEED_CPU_ID, buyer1Root.id, nonBuyer, db),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    await expect(
      deleteProductComment(NORMAL_SEED_CPU_ID, buyer1Root.id, buyer1, db),
    ).resolves.toEqual({ deleted: true, id: buyer1Root.id });

    await expect(
      deleteProductComment(NORMAL_SEED_CPU_ID, buyer1Root.id, adminSession, db),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });

    // Remaining ratings: (4.0 + 3.0) / 2 = 3.5; buyer1 becomes eligible again
    const afterCascade = await listProductComments(NORMAL_SEED_CPU_ID, buyer1, db);
    expect(afterCascade).toMatchObject({
      total: 2,
      averageRating: 3.5,
      ratingCount: 2,
      eligibility: 'eligible',
    });

    const detailAfterCascade = await getProductDetail(NORMAL_SEED_CPU_ID, db);
    expect(detailAfterCascade).toMatchObject({
      ratingAvg: 3.5,
      ratingCount: 2,
    });

    // Nonexistent user session throws UNAUTHORIZED cleanly
    await db.delete(users).where(eq(users.id, buyer1.id));
    await expect(
      createProductComment(
        NORMAL_SEED_CPU_ID,
        { content: 'User deleted', rating: 5 },
        buyer1,
        db,
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
  });

  it('supports admin dashboard monthly selector, empty months, and topBuyers ranked by delivered spend', async () => {
    const highSpender = await createCustomerSession(
      'top_buyer_high',
      'Trần Hoàng Nam',
      'high.buyer@example.com',
      'https://example.com/avatar-nam.png',
    );
    const lowSpender = await createCustomerSession(
      'top_buyer_low',
      'Lê Ngọc Mai',
      'low.buyer@example.com',
    );
    const pendingUser = await createCustomerSession(
      'pending_buyer',
      'Đặng Quốc Huy',
      'pending.buyer@example.com',
    );

    const now = new Date('2026-12-15T05:00:00Z'); // 2026-12-15 12:00 UTC+7 (month 12)
    const decDate = new Date('2026-12-10T05:00:00Z');
    const octDate = new Date('2026-10-15T05:00:00Z');

    // Month 12 delivered orders: highSpender buys 2 flagship CPUs, lowSpender buys 1 mid-range CPU
    const decHighOrder = await createDeliveredOrderForUser(
      highSpender.id,
      NORMAL_SEED_CPU_ID,
      2,
      '0912345601',
    );
    const decLowOrder = await createDeliveredOrderForUser(
      lowSpender.id,
      OTHER_SEED_CPU_ID,
      1,
      '0912345602',
    );

    // Month 12 stage-1 pending order (counted in total/pending, excluded from revenue/topBuyers/topProducts)
    const kPending = randomUUID();
    const decPendingOrder = await createOrder(
      {
        idempotencyKey: kPending,
        items: [{ productId: OTHER_SEED_CPU_ID, quantity: 3 }],
        customer: { ...SAMPLE_CUSTOMER, phone: '0912345603' },
        paymentMethod: 'bank_transfer',
      },
      kPending,
      db,
      undefined,
      pendingUser.id,
    );
    await advanceOrderStage(decPendingOrder.order.orderId, 0, db);

    // Month 12 cancelled order (excluded from everything)
    const kCancelled = randomUUID();
    const decCancelledOrder = await createOrder(
      {
        idempotencyKey: kCancelled,
        items: [{ productId: NORMAL_SEED_CPU_ID, quantity: 4 }],
        customer: { ...SAMPLE_CUSTOMER, phone: '0912345604' },
        paymentMethod: 'cod',
      },
      kCancelled,
      db,
      undefined,
      pendingUser.id,
    );
    await cancelOrder(decCancelledOrder.order.orderId, db);

    // Month 10 delivered order: lowSpender buys 4 mid-range CPUs
    const octOrder = await createDeliveredOrderForUser(
      lowSpender.id,
      OTHER_SEED_CPU_ID,
      4,
      '0912345602',
    );

    await db
      .update(orders)
      .set({ createdAt: decDate })
      .where(
        sql`${orders.id} IN (${decHighOrder.orderId}, ${decLowOrder.orderId}, ${decPendingOrder.order.orderId}, ${decCancelledOrder.order.orderId})`,
      );
    await db.update(orders).set({ createdAt: octDate }).where(eq(orders.id, octOrder.orderId));

    // Default (current month = 12)
    const decStats = await getAdminMonthlyDashboardStats(db, now);
    expect(decStats).toMatchObject({
      month: 12,
      currentMonth: 12,
      year: 2026,
      monthLabel: '12/2026',
      daysInMonth: 31,
      summary: {
        totalOrders: 3,
        revenueVnd: decHighOrder.totalVnd + decLowOrder.totalVnd,
        pendingOrders: 1,
        pendingAmountVnd: decPendingOrder.order.totalVnd,
        totalProductsSold: 3,
      },
    });
    expect(decStats.topBuyers).toEqual([
      {
        buyerKey: `user:${highSpender.id}`,
        userId: highSpender.id,
        displayName: 'Trần Hoàng Nam',
        username: 'top_buyer_high',
        avatarUrl: 'https://example.com/avatar-nam.png',
        orderCount: 1,
        totalItems: 2,
        totalSpentVnd: decHighOrder.totalVnd,
      },
      {
        buyerKey: `user:${lowSpender.id}`,
        userId: lowSpender.id,
        displayName: 'Lê Ngọc Mai',
        username: 'top_buyer_low',
        avatarUrl: null,
        orderCount: 1,
        totalItems: 1,
        totalSpentVnd: decLowOrder.totalVnd,
      },
    ]);
    expect(decStats.topProducts[0]).toMatchObject({
      productId: NORMAL_SEED_CPU_ID,
      soldQuantity: 2,
    });

    // Historical month selector (month = 10)
    const octStats = await getAdminMonthlyDashboardStats(db, now, 10);
    expect(octStats).toMatchObject({
      month: 10,
      currentMonth: 12,
      year: 2026,
      monthLabel: '10/2026',
      daysInMonth: 31,
      summary: {
        totalOrders: 1,
        revenueVnd: octOrder.totalVnd,
        pendingOrders: 0,
        pendingAmountVnd: 0,
        totalProductsSold: 4,
      },
    });
    expect(octStats.topProducts).toHaveLength(1);
    expect(octStats.topProducts[0]).toMatchObject({
      productId: OTHER_SEED_CPU_ID,
      soldQuantity: 4,
    });
    expect(octStats.topBuyers).toEqual([
      {
        buyerKey: `user:${lowSpender.id}`,
        userId: lowSpender.id,
        displayName: 'Lê Ngọc Mai',
        username: 'top_buyer_low',
        avatarUrl: null,
        orderCount: 1,
        totalItems: 4,
        totalSpentVnd: octOrder.totalVnd,
      },
    ]);

    // Empty month selector (month = 5)
    const emptyStats = await getAdminMonthlyDashboardStats(db, now, 5);
    expect(emptyStats).toMatchObject({
      month: 5,
      currentMonth: 12,
      year: 2026,
      monthLabel: '05/2026',
      daysInMonth: 31,
      summary: {
        totalOrders: 0,
        revenueVnd: 0,
        pendingAmountVnd: 0,
        pendingOrders: 0,
        totalProductsSold: 0,
      },
      topProducts: [],
      topBuyers: [],
    });
    expect(emptyStats.dailyRevenue).toHaveLength(31);
    expect(emptyStats.dailyRevenue.every((d) => d.revenueVnd === 0 && d.orderCount === 0)).toBe(true);
  });

  it('resetSampleData clears comments, vouchers, wheel spins, orders and restores 100/10 seed stock', async () => {
    const buyer = await createCustomerSession(
      'reset_buyer',
      'Hoàng Minh Tú',
      'reset.buyer@example.com',
    );

    // Create delivered order (decrements normal CPU stock) + order on limited edition GPU (decrements limited stock)
    await createDeliveredOrderForUser(buyer.id, NORMAL_SEED_CPU_ID, 3, '0912345611');
    await createDeliveredOrderForUser(buyer.id, LIMITED_EDITION_GPU_ID, 2, '0912345611');

    // Create a product comment
    await createProductComment(
      NORMAL_SEED_CPU_ID,
      { content: 'Bình luận trước khi reset', rating: 5 },
      buyer,
      db,
    );

    // Create a user voucher and wheel spin
    const [voucher] = await db
      .insert(userVouchers)
      .values({
        code: 'CR-VCH-RESET01',
        userId: buyer.id,
        kind: 'order_percent',
        discountPercent: 10,
        source: 'wheel',
        title: 'Giảm 10% toàn đơn',
      })
      .returning();

    await db.insert(wheelSpins).values({
      userId: buyer.id,
      outcome: 'discount_10',
      voucherId: voucher.id,
    });

    expect(await countRows(orders)).toBe(2);
    expect(await countRows(productComments)).toBe(1);
    expect(await countRows(userVouchers)).toBe(1);
    expect(await countRows(wheelSpins)).toBe(1);

    const [normalBefore] = await db
      .select({ stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, NORMAL_SEED_CPU_ID));
    const [limitedBefore] = await db
      .select({ stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, LIMITED_EDITION_GPU_ID));
    expect(normalBefore.stockQuantity).toBe(DEFAULT_PRODUCT_STOCK - 3);
    expect(limitedBefore.stockQuantity).toBe(LIMITED_EDITION_GPU_STOCK - 2);

    await resetSampleData(
      db,
      async () => ({ imagesPurged: 0, warnings: [] }),
      TEST_STORAGE_CONFIG,
    );

    expect(await countRows(orders)).toBe(0);
    expect(await countRows(productComments)).toBe(0);
    expect(await countRows(userVouchers)).toBe(0);
    expect(await countRows(wheelSpins)).toBe(0);

    const [normalAfter] = await db
      .select({ stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, NORMAL_SEED_CPU_ID));
    const [limitedAfter] = await db
      .select({ stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, LIMITED_EDITION_GPU_ID));

    expect(normalAfter.stockQuantity).toBe(DEFAULT_PRODUCT_STOCK);
    expect(DEFAULT_PRODUCT_STOCK).toBe(100);
    expect(limitedAfter.stockQuantity).toBe(LIMITED_EDITION_GPU_STOCK);
    expect(LIMITED_EDITION_GPU_STOCK).toBe(10);
  });

  it('counts only retained comments and replies when the latest rows exclude a root', async () => {
    const olderDate = new Date('2026-11-26T12:00:00Z');
    const rootDate = new Date('2026-11-26T12:01:00Z');
    const replyDate = new Date('2026-11-26T12:02:00Z');

    const totalRootUsers = PRODUCT_COMMENTS_MAX_ROWS - 1;
    const passwordHash = await hashPassword('Password!123');
    const insertedUsers = await db
      .insert(users)
      .values(
        Array.from({ length: totalRootUsers }, (_, index) => ({
          username: `retention_user_${index + 1}`,
          passwordHash,
          email: `retention.${index + 1}@example.com`,
          emailVerifiedAt: olderDate,
          displayName: `Người dùng ${index + 1}`,
        })),
      )
      .returning({ id: users.id });

    const [olderRoot, retainedRoot] = await db
      .insert(productComments)
      .values([
        {
          productId: NORMAL_SEED_CPU_ID,
          userId: insertedUsers[0].id,
          isAdmin: false,
          rating: 4.5,
          content: 'Older root',
          createdAt: olderDate,
        },
        {
          productId: NORMAL_SEED_CPU_ID,
          userId: insertedUsers[1].id,
          isAdmin: false,
          rating: 5,
          content: 'Retained root',
          createdAt: rootDate,
        },
      ])
      .returning();

    const [orphanReply, retainedReply] = await db
      .insert(productComments)
      .values([
        {
          productId: NORMAL_SEED_CPU_ID,
          userId: null,
          isAdmin: true,
          parentId: olderRoot.id,
          rating: null,
          content: 'Orphan reply',
          createdAt: replyDate,
        },
        {
          productId: NORMAL_SEED_CPU_ID,
          userId: null,
          isAdmin: true,
          parentId: retainedRoot.id,
          rating: null,
          content: 'Retained reply',
          createdAt: replyDate,
        },
      ])
      .returning();

    await db.insert(productComments).values(
      insertedUsers.slice(2).map((user, index) => ({
        productId: NORMAL_SEED_CPU_ID,
        userId: user.id,
        isAdmin: false,
        rating: 4,
        content: `Root ${index + 1}`,
        createdAt: rootDate,
      })),
    );

    const { items, total } = await listProductComments(NORMAL_SEED_CPU_ID, null, db);
    const commentIds = items.flatMap((thread) => [
      thread.id,
      ...thread.replies.map((reply) => reply.id),
    ]);
    expect(commentIds).toContain(retainedReply.id);
    expect(commentIds).not.toContain(orphanReply.id);
    expect(total).toBe(PRODUCT_COMMENTS_MAX_ROWS - 1);
    expect(total).toBe(commentIds.length);
  });
});
