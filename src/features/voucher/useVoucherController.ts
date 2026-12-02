'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { useAuthSession } from '@/features/auth/useAuthSession';
import { useCartStore } from '@/features/cart/store';
import { apiFetch, extractApiErrorMessage } from '@/lib/api-client';
import { prefersReducedMotionNow, usePrefersReducedMotion } from '@/lib/client-hooks';
import { playUiSound } from '@/lib/ui-sound';
import { HATSUNE_MIKU_GPU_PRODUCT_ID, WHEEL_RECENT_SPINS_LIMIT } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type {
  ProductDetail,
  VoucherHubResponse,
  WheelOutcome,
  WheelSpinResponse,
} from '@/shared/types';
import { computeNextWheelRotation } from './components/LuckyWheel';

const SPIN_ANIMATION_DURATION_MS = 4000;

export function useVoucherController() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { state: authState, actions: authActions } = useAuthSession();
  const addItem = useCartStore((s) => s.addItem);
  const prefersReducedMotion = usePrefersReducedMotion();

  const user = authState.user;
  const isCustomer = user?.role === 'customer';
  const isAdmin = user?.role === 'admin';
  const userId = user?.id ?? null;

  const [rotationDeg, setRotationDeg] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<WheelOutcome | null>(null);
  const [isClaimingMiku, setIsClaimingMiku] = useState(false);
  const spinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current);
      }
    };
  }, []);

  const hubQuery = useQuery({
    queryKey: ['vouchers', 'hub', userId],
    queryFn: () => apiFetch<VoucherHubResponse>('/api/vouchers'),
    enabled: isCustomer,
  });

  const spinMutation = useMutation({
    mutationFn: () =>
      apiFetch<WheelSpinResponse>('/api/vouchers/spin', {
        method: 'POST',
      }),
  });

  function applySpinOutcomeToCache(result: WheelSpinResponse) {
    queryClient.setQueryData<VoucherHubResponse>(['vouchers', 'hub', userId], (previous) => {
      if (!previous) {
        return {
          spinCredits: result.spinCredits,
          vouchers: result.voucher ? [result.voucher] : [],
          recentSpins: [result.spin],
        };
      }
      return {
        spinCredits: result.spinCredits,
        vouchers: result.voucher ? [result.voucher, ...previous.vouchers] : previous.vouchers,
        recentSpins: [result.spin, ...previous.recentSpins].slice(0, WHEEL_RECENT_SPINS_LIMIT),
      };
    });
    void queryClient.invalidateQueries({ queryKey: ['vouchers', 'hub'] });
  }

  function revealSpinResult(result: WheelSpinResponse) {
    setIsSpinning(false);
    setLastOutcome(result.outcome);
    applySpinOutcomeToCache(result);

    if (result.voucher) {
      playUiSound('success');
      showToast(VI_MESSAGES.voucher.spinWinToast(result.voucher.title), 'success');
    } else {
      showToast(VI_MESSAGES.voucher.spinLoseToast, 'info');
    }
  }

  async function onSpin() {
    if (!isCustomer || isSpinning) {
      return;
    }
    const availableSpins = hubQuery.data?.spinCredits ?? 0;
    if (availableSpins < 1) {
      showToast(VI_MESSAGES.voucher.noSpinsLeft, 'warning');
      return;
    }

    playUiSound('click');
    setIsSpinning(true);
    setLastOutcome(null);

    try {
      const result = await spinMutation.mutateAsync();
      setRotationDeg((prev) => computeNextWheelRotation(prev, result.outcome));

      const waitMs = prefersReducedMotionNow() ? 0 : SPIN_ANIMATION_DURATION_MS;
      if (waitMs === 0) {
        revealSpinResult(result);
        return;
      }

      if (spinTimerRef.current !== null) {
        window.clearTimeout(spinTimerRef.current);
      }
      spinTimerRef.current = window.setTimeout(() => {
        spinTimerRef.current = null;
        revealSpinResult(result);
      }, waitMs);
    } catch (error) {
      setIsSpinning(false);
      showToast(
        extractApiErrorMessage(error) ?? VI_MESSAGES.common.unexpectedError,
        'error',
      );
    }
  }

  async function onClaimMiku() {
    if (isClaimingMiku) return;
    setIsClaimingMiku(true);
    try {
      const hasMikuInCart = useCartStore
        .getState()
        .items.some((item) => item.productId === HATSUNE_MIKU_GPU_PRODUCT_ID);

      if (!hasMikuInCart) {
        try {
          const detail = await apiFetch<ProductDetail>(
            `/api/products/${encodeURIComponent(HATSUNE_MIKU_GPU_PRODUCT_ID)}`,
          );
          addItem({
            productId: detail.id,
            name: detail.name,
            unitPriceVnd: detail.priceVnd,
            quantity: 1,
          });
        } catch {
          addItem({
            productId: HATSUNE_MIKU_GPU_PRODUCT_ID,
            name: 'ASUS ROG Astral RTX 5080 Hatsune Miku Edition',
            unitPriceVnd: 0,
            quantity: 1,
          });
        }
      }
      router.push('/checkout');
    } finally {
      setIsClaimingMiku(false);
    }
  }

  return {
    state: {
      isAuthLoading: authState.isLoading,
      isAuthenticated: authState.isAuthenticated,
      isCustomer,
      isAdmin,
      isHubLoading: hubQuery.isLoading,
      errorMessage: extractApiErrorMessage(hubQuery.error),
      spinCredits: hubQuery.data?.spinCredits ?? 0,
      vouchers: hubQuery.data?.vouchers ?? [],
      recentSpins: hubQuery.data?.recentSpins ?? [],
      rotationDeg,
      isSpinning,
      lastOutcome,
      prefersReducedMotion,
      isClaimingMiku,
    },
    actions: {
      onOpenLogin: () => authActions.openAuthModal({ tab: 'login' }),
      onSpin,
      onClaimMiku,
      onRetry: () => void hubQuery.refetch(),
    },
  };
}
