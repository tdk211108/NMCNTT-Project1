import 'server-only';

import { HATSUNE_MIKU_GPU_PRODUCT_ID, VOUCHER_CODE_PREFIX } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type { AppliedVoucherSummary, VoucherKind, WheelOutcome } from '@/shared/types';
import { mapBytesToOrderAlphabet } from './order-id';

export interface LuckyWheelResolution {
  outcome: WheelOutcome;
  kind: VoucherKind | null;
  discountPercent: number;
  targetProductId: string | null;
}

/**
 * Resolves a discrete integer roll in `0..999` into a Lucky Wheel prize tier:
 * - `0`: 0.1% — Free RTX 5080 Hatsune Miku Edition (`100%` off that SKU)
 * - `1..50`: 5.0% — `15%` order discount
 * - `51..250`: 20.0% — `10%` order discount
 * - `251..400`: 15.0% — `5%` order discount
 * - `401..999`: 59.9% — No prize
 */
export function resolveLuckyWheelRoll(roll: number): LuckyWheelResolution {
  if (roll === 0) {
    return {
      outcome: 'hatsune_miku_5080',
      kind: 'free_product',
      discountPercent: 100,
      targetProductId: HATSUNE_MIKU_GPU_PRODUCT_ID,
    };
  }
  if (roll >= 1 && roll <= 50) {
    return {
      outcome: 'discount_15',
      kind: 'order_percent',
      discountPercent: 15,
      targetProductId: null,
    };
  }
  if (roll >= 51 && roll <= 250) {
    return {
      outcome: 'discount_10',
      kind: 'order_percent',
      discountPercent: 10,
      targetProductId: null,
    };
  }
  if (roll >= 251 && roll <= 400) {
    return {
      outcome: 'discount_5',
      kind: 'order_percent',
      discountPercent: 5,
      targetProductId: null,
    };
  }
  return {
    outcome: 'none',
    kind: null,
    discountPercent: 0,
    targetProductId: null,
  };
}

export function calculateVoucherDiscount(
  voucher: Pick<AppliedVoucherSummary, 'kind' | 'discountPercent' | 'targetProductId'>,
  lines: readonly { productId: string; unitPriceVnd: number; quantity: number }[],
  subtotalVnd: number,
  shippingFeeVnd: number,
): { applicable: boolean; discountVnd: number } {
  const gross = Math.max(0, subtotalVnd + shippingFeeVnd);

  if (voucher.kind === 'order_percent') {
    const discountVnd = Math.min(gross, Math.round((gross * voucher.discountPercent) / 100));
    return { applicable: true, discountVnd };
  }

  const line = lines.find((item) => item.productId === voucher.targetProductId);
  if (!line) {
    return { applicable: false, discountVnd: 0 };
  }

  return {
    applicable: true,
    discountVnd: Math.min(gross, line.unitPriceVnd),
  };
}

export function buildDefaultVoucherTitle(kind: VoucherKind, discountPercent: number): string {
  if (kind === 'free_product') {
    return VI_MESSAGES.voucher.prizes.hatsune_miku_5080;
  }
  return `Voucher giảm ${discountPercent}% tổng đơn hàng`;
}

export function generateVoucherCode(bytes: Uint8Array): string {
  return `${VOUCHER_CODE_PREFIX}${mapBytesToOrderAlphabet(bytes.subarray(0, 8))}`;
}
