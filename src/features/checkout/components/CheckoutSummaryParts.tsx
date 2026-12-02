import type { ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/Feedback';
import { formatVnd } from '@/lib/format';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { AppliedVoucherSummary, CartQuote } from '@/shared/types';

export function CheckoutAuthGate({ onRequestLogin }: { onRequestLogin: () => void }) {
  return (
    <EmptyState
      testId={TEST_IDS.orders.checkoutAuthGate}
      title={VI_MESSAGES.orders.checkoutAuthTitle}
      description={VI_MESSAGES.orders.checkoutAuthDesc}
      action={
        <Button variant="primary" data-testid={TEST_IDS.orders.checkoutAuthLogin} onClick={onRequestLogin}>
          {VI_MESSAGES.orders.checkoutAuthButton}
        </Button>
      }
    />
  );
}

const totalRowClasses = {
  cart: 'flex justify-between border-t-2 border-border pt-3 text-base font-bold',
  checkout: 'flex justify-between border-t-2 border-border pt-3 text-base font-bold',
  review: 'mt-1 flex justify-between border-t-2 border-border pt-2 font-bold text-ink',
  payment: 'flex justify-between border-t-2 border-border pt-2 text-base font-bold',
};

const amountTestIds = {
  cart: [TEST_IDS.cart.subtotal, TEST_IDS.cart.shipping, TEST_IDS.cart.total],
  checkout: [],
  'checkout-mobile': [],
  review: [TEST_IDS.checkout.reviewSubtotal, TEST_IDS.checkout.reviewShipping, TEST_IDS.checkout.reviewTotal],
  payment: [TEST_IDS.checkout.paymentSubtotal, TEST_IDS.checkout.paymentShipping, TEST_IDS.checkout.paymentTotal],
};

interface OrderTotalsRowsProps {
  variant: keyof typeof amountTestIds;
  totals: Pick<CartQuote, 'subtotalVnd' | 'shippingFeeVnd' | 'freeShipping' | 'totalVnd'> & {
    discountVnd?: number;
    appliedVoucher?: AppliedVoucherSummary | null;
  };
  beforeTotal?: ReactNode;
}

export function OrderTotalsRows({ variant, totals, beforeTotal }: OrderTotalsRowsProps) {
  const [subtotalTestId, shippingTestId, totalTestId] = amountTestIds[variant];
  const rowText = variant === 'review' || variant === 'payment' ? '' : ' text-sm';
  const subtotalClass = variant === 'review'
    ? 'mt-1 flex justify-between border-t border-border pt-2'
    : `flex justify-between${rowText}`;
  const shippingClass = `flex items-center justify-between${rowText || ' gap-2'}`;
  const subtotalWeight = variant === 'cart' ? 'font-semibold' : 'font-medium';
  const discountVnd = totals.discountVnd ?? 0;

  return (
    <>
      <div className={subtotalClass}>
        <span className="text-ink-muted">{VI_MESSAGES.cart.subtotal}</span>
        <span data-testid={subtotalTestId} className={`font-mono ${subtotalWeight} tabular-nums text-ink`}>
          {formatVnd(totals.subtotalVnd)}
        </span>
      </div>
      <div className={shippingClass}>
        <span className="text-ink-muted">{VI_MESSAGES.cart.shippingFee}</span>
        <span data-testid={shippingTestId} className="font-mono font-medium tabular-nums text-ink">
          {totals.freeShipping ? (
            <Badge variant="success">{VI_MESSAGES.common.freeShippingLabel}</Badge>
          ) : (
            formatVnd(totals.shippingFeeVnd)
          )}
        </span>
      </div>
      {discountVnd > 0 ? (
        <div
          data-testid={TEST_IDS.checkout.voucherDiscountRow}
          className={`flex items-center justify-between gap-2${rowText}`}
        >
          <span className="text-ink-muted">
            {VI_MESSAGES.cart.voucherDiscount}
            {totals.appliedVoucher ? ` (${totals.appliedVoucher.code})` : ''}
          </span>
          <span className="font-mono font-medium tabular-nums text-success">
            -{formatVnd(discountVnd)}
          </span>
        </div>
      ) : null}
      {beforeTotal}
      {variant !== 'checkout-mobile' ? (
        <div className={totalRowClasses[variant]}>
          <span className={variant === 'review' ? undefined : 'text-ink'}>{VI_MESSAGES.cart.total}</span>
          <span data-testid={totalTestId} className="font-mono tabular-nums text-accent-ink">
            {formatVnd(totals.totalVnd)}
          </span>
        </div>
      ) : null}
    </>
  );
}
