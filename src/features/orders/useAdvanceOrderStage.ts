'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import {
  playOrderDeliveredSfx,
  preloadOrderDeliveredSfx,
  shouldTriggerOrderDeliveredSfx,
} from '@/lib/ui-sound';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type { OrderBoard } from '@/shared/types';
import { createOptimisticDeliveredBoard, invalidateOrderLists } from './optimistic-board';

interface AdvanceStageVariables {
  orderId: string;
  expectedStage: number;
  previousBoard: OrderBoard;
  optimisticDelivered: boolean;
  targetQueryKey: readonly [string, string, string, string];
}

export interface UseAdvanceOrderStageOptions {
  activeBoard: OrderBoard | null | undefined;
  onUnauthorized?: () => void;
}

/**
 * Advances the order for an admin and plays delivery audio when the order completes.
 */
export function useAdvanceOrderStage({
  activeBoard,
  onUnauthorized,
}: UseAdvanceOrderStageOptions) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (activeBoard && !activeBoard.isCompleted) {
      preloadOrderDeliveredSfx();
    }
  }, [activeBoard]);

  const { isPending, mutate } = useMutation({
    mutationFn: ({ orderId, expectedStage }: AdvanceStageVariables) =>
      apiFetch<OrderBoard>(`/api/orders/${encodeURIComponent(orderId)}/advance`, {
        method: 'POST',
        json: { expectedStage },
      }),
    onSuccess: (updatedBoard, vars) => {
      queryClient.setQueryData(vars.targetQueryKey, updatedBoard);
      invalidateOrderLists(queryClient);
      if (
        !vars.optimisticDelivered &&
        shouldTriggerOrderDeliveredSfx(vars.expectedStage, updatedBoard)
      ) {
        void playOrderDeliveredSfx();
      }
    },
    onError: (err, vars) => {
      if (err instanceof ApiClientError) {
        if (err.code === 'STALE_STAGE' || err.code === 'ORDER_CANCELLED') {
          const freshBoard = err.details?.order as OrderBoard | undefined;
          if (freshBoard) {
            queryClient.setQueryData(vars.targetQueryKey, freshBoard);
            if (
              err.code === 'STALE_STAGE' &&
              !vars.optimisticDelivered &&
              shouldTriggerOrderDeliveredSfx(vars.expectedStage, freshBoard)
            ) {
              void playOrderDeliveredSfx();
            }
          } else {
            void queryClient.invalidateQueries({ queryKey: vars.targetQueryKey });
          }
          invalidateOrderLists(queryClient);
          if (err.code === 'STALE_STAGE') {
            return;
          }
          showToast(err.message, 'error');
          return;
        }
        if (err.code === 'UNAUTHORIZED' && onUnauthorized) {
          if (vars.optimisticDelivered) {
            queryClient.setQueryData(vars.targetQueryKey, vars.previousBoard);
          }
          onUnauthorized();
          return;
        }
      }
      if (vars.optimisticDelivered) {
        queryClient.setQueryData(vars.targetQueryKey, vars.previousBoard);
      }
      showToast(
        err instanceof Error ? err.message : VI_MESSAGES.common.unexpectedError,
        'error',
      );
    },
  });

  const advanceStage = useCallback(
    (
      board: OrderBoard | null | undefined,
      targetQueryKey: readonly [string, string, string, string],
    ) => {
      if (!board || isPending) return;
      const optimisticDelivered = board.stage === 3 && !board.isCompleted;
      if (optimisticDelivered) {
        const optimisticBoard = createOptimisticDeliveredBoard(board);
        queryClient.setQueryData(targetQueryKey, optimisticBoard);
        void playOrderDeliveredSfx();
      }
      mutate({
        orderId: board.orderId,
        expectedStage: board.stage,
        previousBoard: board,
        optimisticDelivered,
        targetQueryKey,
      });
    },
    [isPending, mutate, queryClient],
  );

  return {
    isAdvancing: isPending,
    advanceStage,
  };
}
