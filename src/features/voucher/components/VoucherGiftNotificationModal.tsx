'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Card';
import { Modal } from '@/components/ui/Modal';
import { useAuthSession } from '@/features/auth/useAuthSession';
import { apiFetch } from '@/lib/api-client';
import { formatDateTimeVi } from '@/lib/format';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { VoucherNotificationItem } from '@/shared/types';

export function VoucherGiftNotificationModal() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { state: authState } = useAuthSession();

  const user = authState.user;
  const isCustomer = user?.role === 'customer';
  const userId = user?.id ?? null;

  const notificationsQuery = useQuery({
    queryKey: ['vouchers', 'notifications', userId],
    queryFn: () =>
      apiFetch<{ items: VoucherNotificationItem[] }>('/api/vouchers/notifications'),
    enabled: isCustomer,
  });

  const ackMutation = useMutation({
    mutationFn: (voucherIds: string[]) =>
      apiFetch<{ ok: boolean }>('/api/vouchers/notifications/ack', {
        method: 'POST',
        json: { voucherIds },
      }),
    onSuccess: async () => {
      queryClient.setQueryData<{ items: VoucherNotificationItem[] }>(
        ['vouchers', 'notifications', userId],
        { items: [] },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vouchers', 'notifications'] }),
        queryClient.invalidateQueries({ queryKey: ['vouchers', 'hub'] }),
      ]);
    },
  });

  const items = isCustomer ? (notificationsQuery.data?.items ?? []) : [];

  async function handleAck(navigateToWallet: boolean) {
    if (items.length === 0 || ackMutation.isPending) {
      return;
    }
    const ids = items.map((item) => item.id);
    try {
      await ackMutation.mutateAsync(ids);
    } catch {
      // Fall back to clearing local cache so user isn't trapped in modal.
      queryClient.setQueryData<{ items: VoucherNotificationItem[] }>(
        ['vouchers', 'notifications', userId],
        { items: [] },
      );
    }
    if (navigateToWallet) {
      router.push('/voucher');
    }
  }

  return (
    <Modal
      open={items.length > 0}
      title={VI_MESSAGES.voucher.giftModalTitle}
      subtitle={
        <p className="text-xs text-ink-muted">{VI_MESSAGES.voucher.giftModalSubtitle}</p>
      }
      titlePrefix={
        <span
          aria-hidden="true"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control border-2 border-signal bg-highlight text-highlight-fg"
        >
          <Gift className="h-5 w-5" />
        </span>
      }
      testId={TEST_IDS.voucher.giftModal}
      onClose={() => void handleAck(false)}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2.5">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-1.5 rounded-card border-2 border-border-strong bg-surface-subtle p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-ink">{item.title}</span>
                <Badge variant="accent">-{item.discountPercent}%</Badge>
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-xs text-ink-muted">
                <span className="font-bold text-ink">{item.code}</span>
                <span>{formatDateTimeVi(item.createdAt)}</span>
              </div>
              {item.note ? <p className="text-xs text-ink-muted">{item.note}</p> : null}
            </div>
          ))}
        </div>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            size="sm"
            disabled={ackMutation.isPending}
            data-testid={TEST_IDS.voucher.giftModalClose}
            onClick={() => void handleAck(false)}
          >
            {VI_MESSAGES.voucher.giftModalClose}
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={ackMutation.isPending}
            data-testid={TEST_IDS.voucher.giftModalViewWallet}
            onClick={() => void handleAck(true)}
          >
            {VI_MESSAGES.voucher.giftModalViewWallet}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
