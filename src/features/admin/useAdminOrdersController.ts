'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminOrderListItem } from '@/shared/types';
import { adminApiFetch } from './admin-error';

export function useAdminOrdersController() {
  const queryClient = useQueryClient();

  const ordersQuery = useQuery({
    queryKey: ['admin', 'orders'],
    queryFn: () => adminApiFetch<AdminOrderListItem[]>(queryClient, '/api/admin/orders'),
  });

  return {
    state: {
      orders: ordersQuery.data ?? [],
      isLoading: ordersQuery.isLoading,
      errorMessage: ordersQuery.error?.message ?? null,
    },
  };
}
