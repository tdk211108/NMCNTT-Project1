'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { useIsClient } from '@/lib/client-hooks';
import { AUTH_SESSION_QUERY_KEY, useAuthSession } from '@/features/auth/useAuthSession';
import { maskPhone } from '@/shared/mask-phone';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type { OrderBoard, OrderWithToken } from '@/shared/types';
import { clearOrderToken, loadOrderToken, saveOrderToken } from './order-tokens';
import { useAdvanceOrderStage } from './useAdvanceOrderStage';
import { useCancelOrder } from './useCancelOrder';

export function useOrderBoardController(orderId: string) {
  const queryClient = useQueryClient();
  const { state: authState } = useAuthSession();

  const isClient = useIsClient();
  const [tokenOverride, setTokenOverride] = useState<string | null | undefined>(undefined);
  const [lookupPhone, setLookupPhone] = useState('');

  const token =
    tokenOverride !== undefined ? tokenOverride : isClient ? loadOrderToken(orderId) : null;

  const canAdvance = authState.isAdmin;
  const canFetchBoard = isClient && !authState.isLoading && (Boolean(token) || authState.isAuthenticated);
  const queryKey = canAdvance
    ? (['admin', 'order-board', orderId, authState.user?.id ?? 'admin'] as const)
    : (['orders', 'board', orderId, token ?? authState.user?.id ?? 'anon'] as const);

  const boardQuery = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        const board = await apiFetch<OrderBoard>(`/api/orders/${encodeURIComponent(orderId)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (canAdvance) return board;

        // The session cookie can change while the client is still resolving its role.
        return {
          ...board,
          customer: { ...board.customer, phoneMasked: maskPhone(board.customer.phoneMasked) },
        };
      } catch (err) {
        if (err instanceof ApiClientError && err.code === 'UNAUTHORIZED') {
          clearOrderToken(orderId);
          setTokenOverride(null);
        }
        throw err;
      }
    },
    enabled: canFetchBoard,
    retry: false,
  });

  const reauthLookupMutation = useMutation({
    mutationFn: (phone: string) =>
      apiFetch<OrderWithToken>('/api/orders/lookup', {
        method: 'POST',
        json: { orderId, phone },
      }),
    onSuccess: (res) => {
      saveOrderToken(res.order.orderId, res.accessToken);
      setTokenOverride(res.accessToken);
      queryClient.setQueryData(['orders', 'board', res.order.orderId, res.accessToken], res.order);
    },
  });

  const { isAdvancing, advanceStage } = useAdvanceOrderStage({
    activeBoard: canAdvance ? (boardQuery.data ?? null) : null,
    onUnauthorized: () => {
      void queryClient.invalidateQueries({ queryKey: AUTH_SESSION_QUERY_KEY });
      showToast(VI_MESSAGES.admin.loginRequiredNotice, 'warning');
    },
  });

  const { isCancelling, cancelOrder } = useCancelOrder({
    onUnauthorized: (id) => {
      clearOrderToken(id);
      setTokenOverride(null);
    },
  });

  const unauthorizedOrMissingToken =
    isClient &&
    !authState.isLoading &&
    ((!token && !authState.isAuthenticated) ||
      (boardQuery.error instanceof ApiClientError && boardQuery.error.code === 'UNAUTHORIZED'));

  function copyOrderId() {
    showToast(VI_MESSAGES.orders.copiedOrderId, 'success');
  }

  return {
    state: {
      orderId,
      board: boardQuery.data ?? null,
      isLoading: !isClient || authState.isLoading || (canFetchBoard && boardQuery.isLoading),
      needsLookup: unauthorizedOrMissingToken,
      lookupPhone,
      isLookingUp: reauthLookupMutation.isPending,
      lookupError: reauthLookupMutation.error?.message ?? null,
      fetchError: !unauthorizedOrMissingToken ? (boardQuery.error?.message ?? null) : null,
      canAdvance,
      isAdvancing,
      isCancelling,
    },
    actions: {
      onCopyOrderId: copyOrderId,
      onAdvanceStage: () => {
        if (!canAdvance) return;
        advanceStage(boardQuery.data, queryKey);
      },
      onCancelOrder: () => cancelOrder(boardQuery.data, token, queryKey),
      onChangeLookupPhone: (value: string) => {
        setLookupPhone(value);
        reauthLookupMutation.reset();
      },
      onSubmitLookup: () => reauthLookupMutation.mutateAsync(lookupPhone),
    },
  };
}
