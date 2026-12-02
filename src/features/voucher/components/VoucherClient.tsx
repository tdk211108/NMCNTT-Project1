'use client';

import { VoucherView } from './VoucherView';
import { useVoucherController } from '../useVoucherController';

export function VoucherClient() {
  const vm = useVoucherController();
  return <VoucherView {...vm} />;
}
