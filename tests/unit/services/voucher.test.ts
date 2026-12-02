import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { hashPassword } from '@/server/auth/password';
import type { DbClient } from '@/server/db/client';
import {
  authFailures,
  emailOtps,
  orders,
  products,
  users,
  userVouchers,
  wheelSpins,
} from '@/server/db/schema';
import type { EmailSender } from '@/server/email/resend';
import { hashClientIp } from '@/server/security/client-ip';
import {
  loginWithCredentials,
  requestRegistrationOtp,
  verifyRegistrationOtp,
} from '@/server/services/auth.service';
import { quoteCart } from '@/server/services/cart.service';
import { prepareCheckout } from '@/server/services/checkout.service';
import { advanceOrderStage, cancelOrder, createOrder } from '@/server/services/order.service';
import {
  acknowledgeGiftVouchers,
  createAdminGiftVoucher,
  getCustomerVoucherHub,
  grantDeliverySpinsForOrderInTx,
  grantFirstLoginSpinsIfNeeded,
  listAdminVouchersAndUsers,
  listUnnotifiedGiftVouchers,
  spinLuckyWheel,
} from '@/server/services/voucher.service';
import {
  DEFAULT_PRODUCT_STOCK,
  DELIVERED_ORDER_BONUS_SPINS,
  FIRST_LOGIN_BONUS_SPINS,
  HATSUNE_MIKU_GPU_PRODUCT_ID,
  LIMITED_EDITION_GPU_STOCK,
  STANDARD_SHIPPING_FEE_VND,
} from '@/shared/constants';
import { setupTestDbLifecycle } from '../../helpers/test-db';

let db: DbClient;

setupTestDbLifecycle({
  onBeforeAll: (client) => {
    db = client;
  },
  onBeforeEach: async (client) => {
    await client.delete(emailOtps);
    await client.delete(authFailures);
    await client.delete(users);
  },
});

const VALID_CUSTOMER = {
  fullName: 'Nguyễn Văn B',
  phone: '0912345678',
  provinceCode: '01',
  wardCode: '00004',
  streetAddress: '12 Nguyễn Huệ, Hoàn Kiếm',
};

function createCapturingSender() {
  const codes: string[] = [];
  const sender: EmailSender = async (payload) => {
    const match = payload.text.match(/Ma OTP cua ban:\s*(\d{6})/);
    codes.push(match?.[1] ?? '');
    return { id: `mock-${codes.length}` };
  };
  return { codes, sender };
}

describe('services/voucher & lucky wheel credits (Postgres 16)', () => {
  it('grants +3 first-login spins once across verifyRegistrationOtp, loginWithCredentials, and grantFirstLoginSpinsIfNeeded', async () => {
    const t0 = new Date('2026-12-01T10:00:00Z');
    const ipHash = hashClientIp('198.51.100.20');
    const { codes, sender } = createCapturingSender();

    await requestRegistrationOtp(
      {
        username: 'spin.register',
        displayName: 'Spin Register',
        email: 'spin.register@example.com',
        password: 'password123',
      },
      ipHash,
      db,
      sender,
      t0,
    );
    expect(codes).toHaveLength(1);

    const registered = await verifyRegistrationOtp(
      { email: 'spin.register@example.com', code: codes[0] },
      ipHash,
      db,
      new Date(t0.getTime() + 1000),
    );

    const [afterRegister] = await db
      .select({
        spinCredits: users.spinCredits,
        firstLoginSpinsGrantedAt: users.firstLoginSpinsGrantedAt,
      })
      .from(users)
      .where(eq(users.id, registered.id));
    expect(afterRegister.spinCredits).toBe(FIRST_LOGIN_BONUS_SPINS);
    expect(afterRegister.firstLoginSpinsGrantedAt).not.toBeNull();

    // Subsequent credential login does NOT re-grant first-login spins
    await loginWithCredentials(
      { username: 'spin.register', password: 'password123' },
      ipHash,
      db,
      new Date(t0.getTime() + 2000),
    );
    const [afterRepeatLogin] = await db
      .select({ spinCredits: users.spinCredits })
      .from(users)
      .where(eq(users.id, registered.id));
    expect(afterRepeatLogin.spinCredits).toBe(FIRST_LOGIN_BONUS_SPINS);
    expect(await grantFirstLoginSpinsIfNeeded(registered.id, db)).toBe(false);

    // Pre-existing user with null firstLoginSpinsGrantedAt gets +3 once via loginWithCredentials
    const passwordHash = await hashPassword('password123');
    const [existingUser] = await db
      .insert(users)
      .values({
        username: 'spin.legacy',
        passwordHash,
        displayName: 'Spin Legacy',
        spinCredits: 0,
        firstLoginSpinsGrantedAt: null,
      })
      .returning();

    await loginWithCredentials(
      { username: 'spin.legacy', password: 'password123' },
      hashClientIp('198.51.100.21'),
      db,
    );
    const [afterFirstCredLogin] = await db
      .select({
        spinCredits: users.spinCredits,
        firstLoginSpinsGrantedAt: users.firstLoginSpinsGrantedAt,
      })
      .from(users)
      .where(eq(users.id, existingUser.id));
    expect(afterFirstCredLogin.spinCredits).toBe(FIRST_LOGIN_BONUS_SPINS);
    expect(afterFirstCredLogin.firstLoginSpinsGrantedAt).not.toBeNull();

    await loginWithCredentials(
      { username: 'spin.legacy', password: 'password123' },
      hashClientIp('198.51.100.21'),
      db,
    );
    const [afterSecondCredLogin] = await db
      .select({ spinCredits: users.spinCredits })
      .from(users)
      .where(eq(users.id, existingUser.id));
    expect(afterSecondCredLogin.spinCredits).toBe(FIRST_LOGIN_BONUS_SPINS);

    // Direct helper idempotency check
    const [directUser] = await db
      .insert(users)
      .values({
        username: 'spin.direct',
        passwordHash,
        displayName: 'Spin Direct',
        spinCredits: 0,
        firstLoginSpinsGrantedAt: null,
      })
      .returning();
    expect(await grantFirstLoginSpinsIfNeeded(directUser.id, db)).toBe(true);
    expect(await grantFirstLoginSpinsIfNeeded(directUser.id, db)).toBe(false);
    const [afterDirect] = await db
      .select({ spinCredits: users.spinCredits })
      .from(users)
      .where(eq(users.id, directUser.id));
    expect(afterDirect.spinCredits).toBe(FIRST_LOGIN_BONUS_SPINS);
  });

  it('spins lucky wheel deterministically across all outcomes, rejects NO_SPINS_LEFT at 0, and returns voucher hub', async () => {
    const [user] = await db
      .insert(users)
      .values({
        username: 'wheel.spinner',
        passwordHash: 'scrypt:16384:8:1:c2FsdA:aGFzaA',
        displayName: 'Wheel Spinner',
        spinCredits: 5,
      })
      .returning();

    const roll0 = await spinLuckyWheel(user.id, db, () => 0);
    expect(roll0.outcome).toBe('hatsune_miku_5080');
    expect(roll0.spinCredits).toBe(4);
    expect(roll0.voucher).toMatchObject({
      kind: 'free_product',
      discountPercent: 100,
      targetProductId: HATSUNE_MIKU_GPU_PRODUCT_ID,
      source: 'wheel',
      usedAt: null,
    });

    const roll1 = await spinLuckyWheel(user.id, db, () => 1);
    expect(roll1.outcome).toBe('discount_15');
    expect(roll1.spinCredits).toBe(3);
    expect(roll1.voucher).toMatchObject({
      kind: 'order_percent',
      discountPercent: 15,
      targetProductId: null,
      source: 'wheel',
    });

    const roll51 = await spinLuckyWheel(user.id, db, () => 51);
    expect(roll51.outcome).toBe('discount_10');
    expect(roll51.spinCredits).toBe(2);
    expect(roll51.voucher).toMatchObject({
      kind: 'order_percent',
      discountPercent: 10,
      targetProductId: null,
      source: 'wheel',
    });

    const roll251 = await spinLuckyWheel(user.id, db, () => 251);
    expect(roll251.outcome).toBe('discount_5');
    expect(roll251.spinCredits).toBe(1);
    expect(roll251.voucher).toMatchObject({
      kind: 'order_percent',
      discountPercent: 5,
      targetProductId: null,
      source: 'wheel',
    });

    const roll500 = await spinLuckyWheel(user.id, db, () => 500);
    expect(roll500.outcome).toBe('none');
    expect(roll500.spinCredits).toBe(0);
    expect(roll500.voucher).toBeNull();
    expect(roll500.spin.voucherCode).toBeNull();
    expect(roll500.spin.voucherTitle).toBeNull();

    // 0 spin credits rejects with NO_SPINS_LEFT
    await expect(spinLuckyWheel(user.id, db, () => 1)).rejects.toMatchObject({
      code: 'NO_SPINS_LEFT',
      status: 409,
    });

    const voucherRows = await db
      .select()
      .from(userVouchers)
      .where(eq(userVouchers.userId, user.id));
    expect(voucherRows).toHaveLength(4);

    const spinRows = await db
      .select()
      .from(wheelSpins)
      .where(eq(wheelSpins.userId, user.id));
    expect(spinRows).toHaveLength(5);

    const hub = await getCustomerVoucherHub(user.id, db);
    expect(hub.spinCredits).toBe(0);
    expect(hub.vouchers).toHaveLength(4);
    expect(hub.recentSpins).toHaveLength(5);
    expect(hub.recentSpins.map((s) => s.outcome).sort()).toEqual([
      'discount_10',
      'discount_15',
      'discount_5',
      'hatsune_miku_5080',
      'none',
    ]);
  });

  it('applies order_percent voucher in quoteCart, prepareCheckout, and createOrder, blocks reuse, and keeps voucher used on cancelOrder', async () => {
    const [user] = await db
      .insert(users)
      .values({
        username: 'percent.voucher.user',
        passwordHash: 'scrypt:16384:8:1:c2FsdA:aGFzaA',
        displayName: 'Percent Voucher User',
        spinCredits: 1,
      })
      .returning();

    const spun = await spinLuckyWheel(user.id, db, () => 51);
    const voucher = spun.voucher!;
    expect(voucher.discountPercent).toBe(10);

    const cpuId = 'cpu-amd-ryzen-7-9800x3d';
    const [cpuRow] = await db
      .select({ priceVnd: products.priceVnd, stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, cpuId));
    expect(cpuRow.stockQuantity).toBe(DEFAULT_PRODUCT_STOCK);

    const gross = cpuRow.priceVnd + STANDARD_SHIPPING_FEE_VND;
    const expectedDiscount = Math.round((gross * 10) / 100);
    const expectedTotal = gross - expectedDiscount;

    const quoted = await quoteCart(
      [{ productId: cpuId, quantity: 1 }],
      db,
      { voucherId: voucher.id, userId: user.id },
    );
    expect(quoted.discountVnd).toBe(expectedDiscount);
    expect(quoted.totalVnd).toBe(expectedTotal);
    expect(quoted.appliedVoucher).toMatchObject({
      id: voucher.id,
      code: voucher.code,
      kind: 'order_percent',
      discountPercent: 10,
    });

    const idempotencyKey = randomUUID();
    const checkoutRequest = {
      idempotencyKey,
      items: [{ productId: cpuId, quantity: 1 }],
      customer: VALID_CUSTOMER,
      paymentMethod: 'cod' as const,
      voucherId: voucher.id,
    };

    const prepared = await prepareCheckout(checkoutRequest, db, user.id);
    expect(prepared.quote.discountVnd).toBe(expectedDiscount);
    expect(prepared.quote.totalVnd).toBe(expectedTotal);
    expect(prepared.quote.appliedVoucher?.id).toBe(voucher.id);

    const created = await createOrder(checkoutRequest, idempotencyKey, db, undefined, user.id);
    expect(created.order.discountVnd).toBe(expectedDiscount);
    expect(created.order.totalVnd).toBe(expectedTotal);
    expect(created.order.appliedVoucher).toMatchObject({
      id: voucher.id,
      code: voucher.code,
      discountPercent: 10,
    });

    const [persistedOrder] = await db
      .select({
        discountVnd: orders.discountVnd,
        totalVnd: orders.totalVnd,
        voucherId: orders.voucherId,
        voucherCode: orders.voucherCode,
      })
      .from(orders)
      .where(eq(orders.id, created.order.orderId));
    expect(persistedOrder).toEqual({
      discountVnd: expectedDiscount,
      totalVnd: expectedTotal,
      voucherId: voucher.id,
      voucherCode: voucher.code,
    });

    const [usedVoucher] = await db
      .select({ usedAt: userVouchers.usedAt, usedOrderId: userVouchers.usedOrderId })
      .from(userVouchers)
      .where(eq(userVouchers.id, voucher.id));
    expect(usedVoucher.usedAt).not.toBeNull();
    expect(usedVoucher.usedOrderId).toBe(created.order.orderId);

    // Reusing the same voucher is rejected across quoteCart, prepareCheckout, and createOrder
    await expect(
      quoteCart([{ productId: cpuId, quantity: 1 }], db, { voucherId: voucher.id, userId: user.id }),
    ).rejects.toMatchObject({ code: 'VOUCHER_UNAVAILABLE', status: 409 });

    const reuseKey = randomUUID();
    await expect(
      prepareCheckout({ ...checkoutRequest, idempotencyKey: reuseKey }, db, user.id),
    ).rejects.toMatchObject({ code: 'VOUCHER_UNAVAILABLE', status: 409 });

    await expect(
      createOrder({ ...checkoutRequest, idempotencyKey: reuseKey }, reuseKey, db, undefined, user.id),
    ).rejects.toMatchObject({ code: 'VOUCHER_UNAVAILABLE', status: 409 });

    // Cancelling at stage 0 restores product stock, but voucher remains used
    await cancelOrder(created.order.orderId, db);

    const [restoredProduct] = await db
      .select({ stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, cpuId));
    expect(restoredProduct.stockQuantity).toBe(DEFAULT_PRODUCT_STOCK);

    const [voucherAfterCancel] = await db
      .select({ usedAt: userVouchers.usedAt, usedOrderId: userVouchers.usedOrderId })
      .from(userVouchers)
      .where(eq(userVouchers.id, voucher.id));
    expect(voucherAfterCancel.usedAt).not.toBeNull();
    expect(voucherAfterCancel.usedOrderId).toBe(created.order.orderId);

    await expect(
      quoteCart([{ productId: cpuId, quantity: 1 }], db, { voucherId: voucher.id, userId: user.id }),
    ).rejects.toMatchObject({ code: 'VOUCHER_UNAVAILABLE', status: 409 });
  });

  it('rejects hatsune_miku_5080 free_product voucher when target GPU is absent and discounts 100% of 1 unit when present', async () => {
    const [user] = await db
      .insert(users)
      .values({
        username: 'miku.voucher.user',
        passwordHash: 'scrypt:16384:8:1:c2FsdA:aGFzaA',
        displayName: 'Miku Voucher User',
        spinCredits: 1,
      })
      .returning();

    const spun = await spinLuckyWheel(user.id, db, () => 0);
    const mikuVoucher = spun.voucher!;
    expect(mikuVoucher.kind).toBe('free_product');
    expect(mikuVoucher.targetProductId).toBe(HATSUNE_MIKU_GPU_PRODUCT_ID);

    // Rejected with VOUCHER_NOT_APPLICABLE when HATSUNE_MIKU_GPU_PRODUCT_ID is not in cart
    await expect(
      quoteCart(
        [{ productId: 'cpu-amd-ryzen-7-9800x3d', quantity: 1 }],
        db,
        { voucherId: mikuVoucher.id, userId: user.id },
      ),
    ).rejects.toMatchObject({ code: 'VOUCHER_NOT_APPLICABLE', status: 400 });

    const missingKey = randomUUID();
    const missingRequest = {
      idempotencyKey: missingKey,
      items: [{ productId: 'cpu-amd-ryzen-7-9800x3d', quantity: 1 }],
      customer: VALID_CUSTOMER,
      paymentMethod: 'cod' as const,
      voucherId: mikuVoucher.id,
    };

    await expect(prepareCheckout(missingRequest, db, user.id)).rejects.toMatchObject({
      code: 'VOUCHER_NOT_APPLICABLE',
      status: 400,
    });
    await expect(
      createOrder(missingRequest, missingKey, db, undefined, user.id),
    ).rejects.toMatchObject({ code: 'VOUCHER_NOT_APPLICABLE', status: 400 });

    const [mikuProduct] = await db
      .select({ priceVnd: products.priceVnd, stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, HATSUNE_MIKU_GPU_PRODUCT_ID));
    expect(mikuProduct.stockQuantity).toBe(LIMITED_EDITION_GPU_STOCK);

    // Single unit in cart: 100% of 1 unit price discounted (shipping fee remains)
    const singleQuote = await quoteCart(
      [{ productId: HATSUNE_MIKU_GPU_PRODUCT_ID, quantity: 1 }],
      db,
      { voucherId: mikuVoucher.id, userId: user.id },
    );
    expect(singleQuote.discountVnd).toBe(mikuProduct.priceVnd);
    expect(singleQuote.totalVnd).toBe(STANDARD_SHIPPING_FEE_VND);

    // Quantity 2 in cart: discounts 100% of exactly 1 unit price
    const orderKey = randomUUID();
    const orderResult = await createOrder(
      {
        idempotencyKey: orderKey,
        items: [{ productId: HATSUNE_MIKU_GPU_PRODUCT_ID, quantity: 2 }],
        customer: VALID_CUSTOMER,
        paymentMethod: 'bank_transfer',
        voucherId: mikuVoucher.id,
      },
      orderKey,
      db,
      undefined,
      user.id,
    );
    expect(orderResult.order.discountVnd).toBe(mikuProduct.priceVnd);
    expect(orderResult.order.totalVnd).toBe(mikuProduct.priceVnd);
    expect(orderResult.order.appliedVoucher).toMatchObject({
      id: mikuVoucher.id,
      kind: 'free_product',
      discountPercent: 100,
      targetProductId: HATSUNE_MIKU_GPU_PRODUCT_ID,
    });

    const [afterOrderStock] = await db
      .select({ stockQuantity: products.stockQuantity })
      .from(products)
      .where(eq(products.id, HATSUNE_MIKU_GPU_PRODUCT_ID));
    expect(afterOrderStock.stockQuantity).toBe(LIMITED_EDITION_GPU_STOCK - 2);

    const [usedMikuVoucher] = await db
      .select({ usedAt: userVouchers.usedAt, usedOrderId: userVouchers.usedOrderId })
      .from(userVouchers)
      .where(eq(userVouchers.id, mikuVoucher.id));
    expect(usedMikuVoucher.usedAt).not.toBeNull();
    expect(usedMikuVoucher.usedOrderId).toBe(orderResult.order.orderId);
  });

  it('grants +3 spins once when an order advances to stage 4 (deliverySpinsGrantedAt idempotency)', async () => {
    const [user] = await db
      .insert(users)
      .values({
        username: 'delivery.spin.user',
        passwordHash: 'scrypt:16384:8:1:c2FsdA:aGFzaA',
        displayName: 'Delivery Spin User',
        spinCredits: 0,
      })
      .returning();

    const key = randomUUID();
    const placed = await createOrder(
      {
        idempotencyKey: key,
        items: [{ productId: 'cpu-amd-ryzen-7-9800x3d', quantity: 1 }],
        customer: VALID_CUSTOMER,
        paymentMethod: 'cod',
      },
      key,
      db,
      undefined,
      user.id,
    );

    // Advancing stages 0 -> 1 -> 2 -> 3 does not grant delivery spins
    await advanceOrderStage(placed.order.orderId, 0, db);
    await advanceOrderStage(placed.order.orderId, 1, db);
    await advanceOrderStage(placed.order.orderId, 2, db);

    const [beforeStage4User] = await db
      .select({ spinCredits: users.spinCredits })
      .from(users)
      .where(eq(users.id, user.id));
    expect(beforeStage4User.spinCredits).toBe(0);

    const [beforeStage4Order] = await db
      .select({ deliverySpinsGrantedAt: orders.deliverySpinsGrantedAt })
      .from(orders)
      .where(eq(orders.id, placed.order.orderId));
    expect(beforeStage4Order.deliverySpinsGrantedAt).toBeNull();

    // Advancing 3 -> 4 grants +3 spins and sets deliverySpinsGrantedAt
    const stage4 = await advanceOrderStage(placed.order.orderId, 3, db);
    expect(stage4.isCompleted).toBe(true);

    const [afterStage4User] = await db
      .select({ spinCredits: users.spinCredits })
      .from(users)
      .where(eq(users.id, user.id));
    expect(afterStage4User.spinCredits).toBe(DELIVERED_ORDER_BONUS_SPINS);

    const [afterStage4Order] = await db
      .select({ deliverySpinsGrantedAt: orders.deliverySpinsGrantedAt })
      .from(orders)
      .where(eq(orders.id, placed.order.orderId));
    expect(afterStage4Order.deliverySpinsGrantedAt).not.toBeNull();

    // Idempotency: re-advancing or re-invoking grantDeliverySpinsForOrderInTx does not grant again
    await expect(advanceOrderStage(placed.order.orderId, 4, db)).rejects.toMatchObject({
      code: 'ORDER_COMPLETED',
      status: 409,
    });

    const grantedAgain = await db.transaction((tx) =>
      grantDeliverySpinsForOrderInTx(placed.order.orderId, user.id, tx),
    );
    expect(grantedAgain).toBe(false);

    const [finalUser] = await db
      .select({ spinCredits: users.spinCredits })
      .from(users)
      .where(eq(users.id, user.id));
    expect(finalUser.spinCredits).toBe(DELIVERED_ORDER_BONUS_SPINS);
  });

  it('creates admin gift voucher, lists unnotified gift vouchers once, and clears after acknowledgeGiftVouchers', async () => {
    const [recipient] = await db
      .insert(users)
      .values({
        username: 'gift.recipient',
        passwordHash: 'scrypt:16384:8:1:c2FsdA:aGFzaA',
        displayName: 'Gift Recipient',
        email: 'gift.recipient@example.com',
        spinCredits: 1,
      })
      .returning();

    const [otherUser] = await db
      .insert(users)
      .values({
        username: 'gift.other',
        passwordHash: 'scrypt:16384:8:1:c2FsdA:aGFzaA',
        displayName: 'Gift Other',
        email: 'gift.other@example.com',
      })
      .returning();

    // Wheel vouchers are pre-notified and should not appear in unnotified gift notifications
    await spinLuckyWheel(recipient.id, db, () => 251);

    const createdGift = await createAdminGiftVoucher(
      {
        userId: recipient.id,
        discountPercent: 25,
        title: 'Quà tặng khách hàng thân thiết',
        note: 'Tri ân đơn hàng đầu tiên',
      },
      db,
    );
    expect(createdGift).toMatchObject({
      userId: recipient.id,
      kind: 'order_percent',
      discountPercent: 25,
      source: 'admin_gift',
      title: 'Quà tặng khách hàng thân thiết',
      note: 'Tri ân đơn hàng đầu tiên',
      notifiedAt: null,
      usedAt: null,
    });

    const unnotifiedForOther = await listUnnotifiedGiftVouchers(otherUser.id, db);
    expect(unnotifiedForOther).toEqual([]);

    const unnotifiedFirst = await listUnnotifiedGiftVouchers(recipient.id, db);
    expect(unnotifiedFirst).toHaveLength(1);
    expect(unnotifiedFirst[0]).toMatchObject({
      id: createdGift.id,
      code: createdGift.code,
      title: 'Quà tặng khách hàng thân thiết',
      discountPercent: 25,
      note: 'Tri ân đơn hàng đầu tiên',
    });

    // Wrong user acknowledging does not clear recipient's notification
    await acknowledgeGiftVouchers(otherUser.id, [createdGift.id], db);
    expect(await listUnnotifiedGiftVouchers(recipient.id, db)).toHaveLength(1);

    // Recipient acknowledges -> notification cleared on subsequent reads
    await acknowledgeGiftVouchers(recipient.id, [createdGift.id], db);
    expect(await listUnnotifiedGiftVouchers(recipient.id, db)).toEqual([]);

    const adminOverview = await listAdminVouchersAndUsers(db);
    expect(adminOverview.users.map((u) => u.id)).toContain(recipient.id);
    const adminGiftRow = adminOverview.vouchers.find((v) => v.id === createdGift.id);
    expect(adminGiftRow?.notifiedAt).not.toBeNull();
  });
});
