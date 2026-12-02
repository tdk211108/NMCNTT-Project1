import { describe, expect, it } from 'vitest';
import {
  buildDefaultVoucherTitle,
  calculateVoucherDiscount,
  generateVoucherCode,
  resolveLuckyWheelRoll,
} from '@/server/domain/vouchers';
import { HATSUNE_MIKU_GPU_PRODUCT_ID, VOUCHER_CODE_PREFIX } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';

describe('domain/vouchers', () => {
  it('resolves all lucky wheel roll ranges deterministically', () => {
    expect(resolveLuckyWheelRoll(0)).toEqual({
      outcome: 'hatsune_miku_5080',
      kind: 'free_product',
      discountPercent: 100,
      targetProductId: HATSUNE_MIKU_GPU_PRODUCT_ID,
    });

    for (const roll of [1, 50]) {
      expect(resolveLuckyWheelRoll(roll)).toEqual({
        outcome: 'discount_15',
        kind: 'order_percent',
        discountPercent: 15,
        targetProductId: null,
      });
    }

    for (const roll of [51, 250]) {
      expect(resolveLuckyWheelRoll(roll)).toEqual({
        outcome: 'discount_10',
        kind: 'order_percent',
        discountPercent: 10,
        targetProductId: null,
      });
    }

    for (const roll of [251, 400]) {
      expect(resolveLuckyWheelRoll(roll)).toEqual({
        outcome: 'discount_5',
        kind: 'order_percent',
        discountPercent: 5,
        targetProductId: null,
      });
    }

    for (const roll of [-1, 401, 999]) {
      expect(resolveLuckyWheelRoll(roll)).toEqual({
        outcome: 'none',
        kind: null,
        discountPercent: 0,
        targetProductId: null,
      });
    }
  });

  it('calculates order_percent and free_product voucher discounts', () => {
    expect(
      calculateVoucherDiscount(
        { kind: 'order_percent', discountPercent: 10, targetProductId: null },
        [{ productId: 'cpu-1', unitPriceVnd: 10_000_000, quantity: 1 }],
        10_000_000,
        50_000,
      ),
    ).toEqual({ applicable: true, discountVnd: 1_005_000 });

    expect(
      calculateVoucherDiscount(
        { kind: 'order_percent', discountPercent: 100, targetProductId: null },
        [{ productId: 'cpu-1', unitPriceVnd: 10_000_000, quantity: 1 }],
        -500,
        0,
      ),
    ).toEqual({ applicable: true, discountVnd: 0 });

    expect(
      calculateVoucherDiscount(
        {
          kind: 'free_product',
          discountPercent: 100,
          targetProductId: HATSUNE_MIKU_GPU_PRODUCT_ID,
        },
        [{ productId: 'cpu-1', unitPriceVnd: 10_000_000, quantity: 1 }],
        10_000_000,
        50_000,
      ),
    ).toEqual({ applicable: false, discountVnd: 0 });

    expect(
      calculateVoucherDiscount(
        {
          kind: 'free_product',
          discountPercent: 100,
          targetProductId: HATSUNE_MIKU_GPU_PRODUCT_ID,
        },
        [
          { productId: 'cpu-1', unitPriceVnd: 10_000_000, quantity: 1 },
          { productId: HATSUNE_MIKU_GPU_PRODUCT_ID, unitPriceVnd: 55_000_000, quantity: 2 },
        ],
        120_000_000,
        0,
      ),
    ).toEqual({ applicable: true, discountVnd: 55_000_000 });
  });

  it('builds default voucher titles and deterministic voucher codes', () => {
    expect(buildDefaultVoucherTitle('free_product', 100)).toBe(
      VI_MESSAGES.voucher.prizes.hatsune_miku_5080,
    );
    expect(buildDefaultVoucherTitle('order_percent', 15)).toBe(
      'Voucher giảm 15% tổng đơn hàng',
    );

    const code = generateVoucherCode(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
    expect(code).toBe(`${VOUCHER_CODE_PREFIX}01234567`);
  });
});
