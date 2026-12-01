import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createAdminSessionUser } from '@/server/auth/session';
import { hashPassword } from '@/server/auth/password';
import type { DbClient } from '@/server/db/client';
import { orders, productComments, users } from '@/server/db/schema';
import { getAdminMonthlyDashboardStats } from '@/server/services/admin-order.service';
import {
  createProductComment,
  deleteProductComment,
  listProductComments,
} from '@/server/services/comment.service';
import { advanceOrderStage, cancelOrder, createOrder } from '@/server/services/order.service';
import { resetSampleData } from '@/server/services/reset.service';
import { PRODUCT_COMMENTS_MAX_ROWS } from '@/shared/constants';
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

describe('services/admin-dashboard & threaded product comments (PostgreSQL)', () => {
  it('computes monthly dashboard stats and supports threaded comments with avatars, buyer replies, and full admin rights', async () => {
    const buyerSession = await createCustomerSession(
      'comment_buyer',
      'Nguyễn Minh An',
      'buyer.comment@example.com',
      'https://example.com/avatar-an.png',
    );
    const otherSession = await createCustomerSession(
      'other_user',
      'Lê Thị Bình',
      'other.comment@example.com',
    );
    const adminSession = createAdminSessionUser();

    const productId = 'cpu-amd-ryzen-7-9800x3d';
    const otherProductId = 'cpu-intel-core-i5-14600k';

    // 1) Order still at stage 0 (in progress) -> buyer cannot comment yet
    const kPending = randomUUID();
    const pendingOrder = await createOrder(
      {
        idempotencyKey: kPending,
        items: [{ productId, quantity: 1 }],
        customer: SAMPLE_CUSTOMER,
        paymentMethod: 'cod',
      },
      kPending,
      db,
      undefined,
      buyerSession.id,
    );

    // 2) Cancelled order -> excluded from stats & cannot comment
    const kCancelled = randomUUID();
    const cancelledOrder = await createOrder(
      {
        idempotencyKey: kCancelled,
        items: [{ productId, quantity: 3 }],
        customer: SAMPLE_CUSTOMER,
        paymentMethod: 'cod',
      },
      kCancelled,
      db,
      undefined,
      buyerSession.id,
    );
    await cancelOrder(cancelledOrder.order.orderId, db);

    const beforeDeliveryGuest = await listProductComments(productId, null, db);
    expect(beforeDeliveryGuest.eligibility).toBe('login_required');
    expect(beforeDeliveryGuest.items).toEqual([]);

    const beforeDeliveryBuyer = await listProductComments(productId, buyerSession, db);
    expect(beforeDeliveryBuyer.eligibility).toBe('not_purchased');

    const beforeDeliveryAdmin = await listProductComments(productId, adminSession, db);
    expect(beforeDeliveryAdmin.eligibility).toBe('eligible');

    await expect(
      createProductComment(productId, { content: 'Chưa giao hàng' }, buyerSession, db),
    ).rejects.toMatchObject({ code: 'COMMENT_NOT_ELIGIBLE', status: 403 });

    // Admin can post root comment anytime
    const adminRoot = await createProductComment(
      productId,
      { content: 'Hàng chính hãng Full Box bảo hành 36 tháng.' },
      adminSession,
      db,
    );
    expect(adminRoot).toMatchObject({
      isAdmin: true,
      authorName: 'Quản trị viên',
      authorAvatarUrl: null,
      parentId: null,
      canDelete: true,
    });

    // 3) Advance pendingOrder to delivered (stage 4)
    for (let s = 0; s < 4; s += 1) {
      await advanceOrderStage(pendingOrder.order.orderId, s as 0 | 1 | 2 | 3, db);
    }

    // 4) Create another order staying at stage 1 for otherProductId
    const kStage1 = randomUUID();
    const stage1Order = await createOrder(
      {
        idempotencyKey: kStage1,
        items: [{ productId: otherProductId, quantity: 2 }],
        customer: SAMPLE_CUSTOMER,
        paymentMethod: 'bank_transfer',
      },
      kStage1,
      db,
      undefined,
      otherSession.id,
    );
    await advanceOrderStage(stage1Order.order.orderId, 0, db);

    // 5) Old-month delivered order -> excluded from current-month dashboard
    const kOldMonth = randomUUID();
    const oldOrder = await createOrder(
      {
        idempotencyKey: kOldMonth,
        items: [{ productId: otherProductId, quantity: 5 }],
        customer: SAMPLE_CUSTOMER,
        paymentMethod: 'cod',
      },
      kOldMonth,
      db,
      undefined,
      otherSession.id,
    );
    for (let s = 0; s < 4; s += 1) {
      await advanceOrderStage(oldOrder.order.orderId, s as 0 | 1 | 2 | 3, db);
    }
    const now = new Date();
    const twoMonthsAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
    await db
      .update(orders)
      .set({ createdAt: twoMonthsAgo })
      .where(eq(orders.id, oldOrder.order.orderId));

    const stats = await getAdminMonthlyDashboardStats(db, now);
    expect(stats.summary.totalOrders).toBe(2);
    expect(stats.summary.revenueVnd).toBe(pendingOrder.order.totalVnd);
    expect(stats.summary.pendingOrders).toBe(1);
    expect(stats.summary.pendingAmountVnd).toBe(stage1Order.order.totalVnd);
    expect(stats.summary.totalProductsSold).toBe(1);
    expect(stats.topProducts).toHaveLength(1);
    expect(stats.topProducts[0]).toMatchObject({
      productId,
      soldQuantity: 1,
    });

    // Delivered buyer can post root comments and replies (including replying to Admin)
    const afterDelivery = await listProductComments(productId, buyerSession, db);
    expect(afterDelivery.eligibility).toBe('eligible');

    const buyerRoot = await createProductComment(
      productId,
      { content: 'Hiệu năng chơi game rất tốt, mát mẻ.' },
      buyerSession,
      db,
    );
    expect(buyerRoot).toMatchObject({
      authorName: 'Nguyễn Minh An',
      authorAvatarUrl: 'https://example.com/avatar-an.png',
      isAdmin: false,
      parentId: null,
    });

    // Admin replies to buyer's comment
    const adminReply = await createProductComment(
      productId,
      { content: 'Cảm ơn bạn đã tin tưởng CoreRaster.', parentId: buyerRoot.id },
      adminSession,
      db,
    );
    expect(adminReply.parentId).toBe(buyerRoot.id);
    expect(adminReply.isAdmin).toBe(true);

    // Replying to a child reply flattens to root parentId (1-level threading)
    const buyerFollowup = await createProductComment(
      productId,
      { content: 'Shop tư vấn nhiệt tình ạ.', parentId: adminReply.id },
      buyerSession,
      db,
    );
    expect(buyerFollowup.parentId).toBe(buyerRoot.id);

    // Non-buyer cannot reply
    await expect(
      createProductComment(
        productId,
        { content: 'Mình chưa mua hàng', parentId: buyerRoot.id },
        otherSession,
        db,
      ),
    ).rejects.toMatchObject({ code: 'COMMENT_NOT_ELIGIBLE', status: 403 });

    const listedAsBuyer = await listProductComments(productId, buyerSession, db);
    expect(listedAsBuyer.total).toBe(4);
    expect(listedAsBuyer.items).toHaveLength(2);
    const buyerThread = listedAsBuyer.items.find((t) => t.id === buyerRoot.id)!;
    expect(buyerThread.replies.map((r) => r.id)).toEqual([adminReply.id, buyerFollowup.id]);
    expect(buyerThread.canDelete).toBe(true);
    expect(buyerThread.replies[0].canDelete).toBe(false); // customer cannot delete admin reply
    expect(buyerThread.replies[1].canDelete).toBe(true);

    // Buyer cannot delete admin comment
    await expect(
      deleteProductComment(productId, adminReply.id, buyerSession, db),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    // Other customer cannot delete buyer comment
    await expect(
      deleteProductComment(productId, buyerRoot.id, otherSession, db),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    // Buyer deletes root comment -> cascades child replies cleanly
    await expect(
      deleteProductComment(productId, buyerRoot.id, buyerSession, db),
    ).resolves.toEqual({ deleted: true, id: buyerRoot.id });

    const afterCascade = await listProductComments(productId, adminSession, db);
    expect(afterCascade.total).toBe(1);
    expect(afterCascade.items.map((t) => t.id)).toEqual([adminRoot.id]);

    // Admin deletes own admin root comment
    await expect(
      deleteProductComment(productId, adminRoot.id, adminSession, db),
    ).resolves.toEqual({ deleted: true, id: adminRoot.id });

    // Missing parent or missing comment returns 404
    await expect(
      createProductComment(productId, { content: 'Missing parent', parentId: randomUUID() }, adminSession, db),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(
      createProductComment(productId, { content: 'Missing parent', parentId: randomUUID() }, otherSession, db),
    ).rejects.toMatchObject({ code: 'COMMENT_NOT_ELIGIBLE', status: 403 });
    await expect(
      deleteProductComment(productId, adminRoot.id, adminSession, db),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });

    // Reset Sample Data clears product_comments cleanly
    await createProductComment(
      productId,
      { content: 'Bình luận trước khi reset' },
      buyerSession,
      db,
    );
    await resetSampleData(
      db,
      async () => ({ imagesPurged: 0, warnings: [] }),
      TEST_STORAGE_CONFIG,
    );
    const postReset = await listProductComments(productId, null, db);
    expect(postReset.items).toEqual([]);

    // Nonexistent user session throws UNAUTHORIZED cleanly
    await db.delete(users).where(eq(users.id, buyerSession.id));
    await expect(
      createProductComment(productId, { content: 'User deleted' }, buyerSession, db),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
  });

  it('counts only retained comments and replies when the latest rows exclude a root', async () => {
    const productId = 'cpu-amd-ryzen-7-9800x3d';
    const olderDate = new Date('2026-11-26T12:00:00Z');
    const rootDate = new Date('2026-11-26T12:01:00Z');
    const replyDate = new Date('2026-11-26T12:02:00Z');
    const adminComment = { productId, isAdmin: true };
    const [olderRoot, retainedRoot] = await db
      .insert(productComments)
      .values([
        { ...adminComment, content: 'Older root', createdAt: olderDate },
        { ...adminComment, content: 'Retained root', createdAt: rootDate },
      ])
      .returning();
    const [orphanReply, retainedReply] = await db
      .insert(productComments)
      .values([
        { ...adminComment, content: 'Orphan reply', parentId: olderRoot.id, createdAt: replyDate },
        { ...adminComment, content: 'Retained reply', parentId: retainedRoot.id, createdAt: replyDate },
      ])
      .returning();
    await db.insert(productComments).values(
      Array.from({ length: PRODUCT_COMMENTS_MAX_ROWS - 3 }, (_, index) => ({
        ...adminComment,
        content: `Root ${index + 1}`,
        createdAt: rootDate,
      })),
    );

    const { items, total } = await listProductComments(productId, null, db);
    const commentIds = items.flatMap((thread) => [thread.id, ...thread.replies.map((reply) => reply.id)]);
    expect(commentIds).toContain(retainedReply.id);
    expect(commentIds).not.toContain(orphanReply.id);
    expect(total).toBe(PRODUCT_COMMENTS_MAX_ROWS - 1);
    expect(total).toBe(commentIds.length);
  });
});
