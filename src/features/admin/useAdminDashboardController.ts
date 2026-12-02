'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { apiFetch } from '@/lib/api-client';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type { AdminDashboardStatsResponse, AdminResetResponse } from '@/shared/types';
import { adminApiFetch, handleAdminApiError } from './admin-error';

function getCurrentVietnamMonth(): number {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).getUTCMonth() + 1;
}

export function useAdminDashboardController() {
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<number>(getCurrentVietnamMonth);

  const statsQuery = useQuery({
    queryKey: ['admin', 'dashboard', selectedMonth],
    queryFn: () =>
      adminApiFetch<AdminDashboardStatsResponse>(
        queryClient,
        `/api/admin/dashboard?month=${selectedMonth}`,
      ),
  });

  const resetMutation = useMutation({
    mutationFn: () =>
      apiFetch<AdminResetResponse>('/api/admin/reset', {
        method: 'POST',
      }),
    onSuccess: async (res) => {
      setConfirmOpen(false);
      await queryClient.invalidateQueries();
      showToast(
        `${VI_MESSAGES.admin.resetSuccessToast} (${res.productsRestored} SP, ${res.ordersDeleted} đơn đã xóa, ${res.imagesPurged} ảnh đã dọn)`,
        'success',
      );
      for (const warning of res.warnings) {
        showToast(warning, 'warning');
      }
    },
    onError: (err) => handleAdminApiError(err, queryClient),
  });

  return {
    state: {
      confirmOpen,
      selectedMonth,
      isResetting: resetMutation.isPending,
      lastResetResult: resetMutation.data ?? null,
      stats: statsQuery.data ?? null,
      isLoadingStats: statsQuery.isLoading,
      statsError: statsQuery.error?.message ?? null,
    },
    actions: {
      onChangeMonth: (month: number) => setSelectedMonth(month),
      onOpenConfirm: () => setConfirmOpen(true),
      onCloseConfirm: () => setConfirmOpen(false),
      onConfirmReset: () => resetMutation.mutate(),
    },
  };
}
