import { describe, expect, it } from 'vitest';
import {
  applyStockDelta,
  getDefaultStockQuantity,
  resolveStockStatus,
} from '@/server/domain/inventory';
import {
  DEFAULT_PRODUCT_STOCK,
  LIMITED_EDITION_GPU_STOCK,
  MAX_PRODUCT_STOCK,
} from '@/shared/constants';

describe('domain/inventory', () => {
  it('resolves stock status for positive, zero, and negative quantities', () => {
    expect(resolveStockStatus(1)).toBe('in_stock');
    expect(resolveStockStatus(100)).toBe('in_stock');
    expect(resolveStockStatus(0)).toBe('out_of_stock');
    expect(resolveStockStatus(-3)).toBe('out_of_stock');
  });

  it('returns default stock quantities for CPUs, standard GPUs, and limited edition GPUs', () => {
    expect(getDefaultStockQuantity('cpu')).toBe(DEFAULT_PRODUCT_STOCK);
    expect(getDefaultStockQuantity('cpu', true)).toBe(DEFAULT_PRODUCT_STOCK);
    expect(getDefaultStockQuantity('gpu')).toBe(DEFAULT_PRODUCT_STOCK);
    expect(getDefaultStockQuantity('gpu', false)).toBe(DEFAULT_PRODUCT_STOCK);
    expect(getDefaultStockQuantity('gpu', true)).toBe(LIMITED_EDITION_GPU_STOCK);
  });

  it('applies stock deltas with truncation and clamping between 0 and maxStock', () => {
    expect(applyStockDelta(20, 5)).toBe(25);
    expect(applyStockDelta(20, -5)).toBe(15);
    expect(applyStockDelta(10, -25)).toBe(0);
    expect(applyStockDelta(MAX_PRODUCT_STOCK - 5, 20)).toBe(MAX_PRODUCT_STOCK);
    expect(applyStockDelta(10, 5, 12)).toBe(12);
    expect(applyStockDelta(10, 2.9)).toBe(12);
  });
});
