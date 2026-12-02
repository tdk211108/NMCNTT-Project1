import type { Metadata } from 'next';
import { VoucherClient } from '@/features/voucher/components/VoucherClient';
import { buildPageMetadata } from '@/lib/metadata';
import { VI_MESSAGES } from '@/shared/messages/vi';

export const metadata: Metadata = buildPageMetadata({
  title: VI_MESSAGES.voucher.pageTitle,
  description: VI_MESSAGES.voucher.pageSubtitle,
});

export default function VoucherPage() {
  return <VoucherClient />;
}
