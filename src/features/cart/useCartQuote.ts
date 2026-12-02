'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import type { CartQuote } from '@/shared/types';
import { useCartStore } from './store';

/** Queries `/api/cart/quote` for the current cart and syncs normalized line prices back into the store. */
export function useCartQuote(
  queryScope: 'cart' | 'checkout',
  voucherId?: string | null,
  onVoucherRejected?: (error: ApiClientError) => void,
) {
  const items = useCartStore((s) => s.items);
  const hasHydrated = useCartStore((s) => s.hasHydrated);
  const applyServerQuote = useCartStore((s) => s.applyServerQuote);

  const normalizedVoucherId = voucherId ?? null;
  const quotePayload = items.map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
    knownUnitPriceVnd: item.lastKnownUnitPriceVnd,
  }));

  const quoteQuery = useQuery({
    queryKey: [queryScope, 'quote', quotePayload, normalizedVoucherId],
    queryFn: async () => {
      try {
        return await apiFetch<CartQuote>('/api/cart/quote', {
          method: 'POST',
          json: { items: quotePayload, voucherId: normalizedVoucherId },
        });
      } catch (err) {
        if (
          normalizedVoucherId &&
          err instanceof ApiClientError &&
          (err.code === 'VOUCHER_NOT_APPLICABLE' || err.code === 'VOUCHER_UNAVAILABLE')
        ) {
          onVoucherRejected?.(err);
        }
        throw err;
      }
    },
    enabled: hasHydrated && items.length > 0,
    staleTime: 0,
    retry: (failureCount, error) =>
      error instanceof ApiClientError && error.status < 500 ? false : failureCount < 1,
  });

  useEffect(() => {
    if (quoteQuery.data) {
      applyServerQuote(quoteQuery.data);
    }
  }, [quoteQuery.data, applyServerQuote]);

  return {
    items,
    hasHydrated,
    quoteQuery,
    quote: quoteQuery.data ?? null,
  };
}
