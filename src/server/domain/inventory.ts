import 'server-only';

import {
  DEFAULT_PRODUCT_STOCK,
  LIMITED_EDITION_GPU_STOCK,
  MAX_PRODUCT_STOCK,
} from '@/shared/constants';
import type { Category } from '@/shared/types';

/**
 * Resolves storefront stock status from an integer stock quantity.
 */
export function resolveStockStatus(stockQuantity: number): 'in_stock' | 'out_of_stock' {
  return stockQuantity > 0 ? 'in_stock' : 'out_of_stock';
}

/**
 * Returns the initial stock quantity assigned to newly created or seeded products.
 */
export function getDefaultStockQuantity(
  category: Category,
  isLimitedEdition = false,
): number {
  if (category === 'gpu' && isLimitedEdition) {
    return LIMITED_EDITION_GPU_STOCK;
  }
  return DEFAULT_PRODUCT_STOCK;
}

/**
 * Applies a stock delta and clamps the truncated integer result between 0 and maxStock.
 */
export function applyStockDelta(
  currentStock: number,
  delta: number,
  maxStock = MAX_PRODUCT_STOCK,
): number {
  const next = Math.trunc(currentStock + delta);
  return Math.min(maxStock, Math.max(0, next));
}
