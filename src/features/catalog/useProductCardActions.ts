'use client';

import { useRouter } from 'next/navigation';
import { useCartStore } from '@/features/cart/store';
import type { ProductCard } from '@/shared/types';

function isProductOutOfStock(product: ProductCard): boolean {
  return product.stockStatus === 'out_of_stock' || product.stockQuantity <= 0;
}

export function useProductCardActions() {
  const router = useRouter();
  const addToCart = useCartStore((s) => s.addItem);

  return {
    onBuyNow: (product: ProductCard) => {
      if (isProductOutOfStock(product)) return;
      const added = addToCart({
        productId: product.id,
        unitPriceVnd: product.priceVnd,
      });
      if (added) {
        router.push('/cart');
      }
    },
    onAddToCart: (product: ProductCard) => {
      if (isProductOutOfStock(product)) return false;
      return addToCart({
        productId: product.id,
        name: product.name,
        unitPriceVnd: product.priceVnd,
      });
    },
    onCompare: (product: ProductCard) => {
      router.push(`/compare?ids=${encodeURIComponent(product.id)}`);
    },
  };
}
