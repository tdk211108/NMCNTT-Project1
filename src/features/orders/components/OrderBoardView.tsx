'use client';

import {
  ArrowRight,
  Check,
  ClipboardCheck,
  Navigation,
  Package,
  PackageCheck,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AlertDialog } from '@/components/ui/AlertDialog';
import { AnimatedCopyButton } from '@/components/ui/AnimatedCopyButton';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Badge, Card } from '@/components/ui/Card';
import { Button, ButtonLink } from '@/components/ui/Button';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';
import { ProductImage } from '@/components/ui/ProductImage';
import { ResponsiveTableWrapper } from '@/components/ui/Table';
import { formatDateTimeVi, formatVnd } from '@/lib/format';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { OrderBoard } from '@/shared/types';
import type { useOrderBoardController } from '../useOrderBoardController';

export type OrderBoardViewProps = ReturnType<typeof useOrderBoardController>;

export interface OrderBoardPanelProps {
  board: OrderBoard;
  isAdvancing?: boolean;
  isCancelling?: boolean;
  onCopyOrderId: () => void | Promise<void>;
  onAdvanceStage?: () => void;
  onCancelOrder?: () => void | Promise<void>;
  compactHeading?: boolean;
}

const STAGE_ICONS = [
  ClipboardCheck,
  Package,
  Truck,
  Navigation,
  PackageCheck,
] as const;

export function OrderBoardPanel({
  board,
  isAdvancing = false,
  isCancelling = false,
  onCopyOrderId,
  onAdvanceStage,
  onCancelOrder,
  compactHeading = false,
}: OrderBoardPanelProps) {
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const canShowCancel = Boolean(board.canCancel && onCancelOrder);
  const showFooterRow =
    board.isCancelled || board.isCompleted || Boolean(onAdvanceStage) || canShowCancel;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {compactHeading ? (
            <h3 className="font-display text-lg font-bold text-ink">{VI_MESSAGES.orders.boardTitle}</h3>
          ) : (
            <h1 className="font-display text-2xl font-bold text-ink">{VI_MESSAGES.orders.boardTitle}</h1>
          )}
          <p className="mt-1 text-sm text-ink-muted">{VI_MESSAGES.orders.saveIdReminder}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid={TEST_IDS.orders.idDisplay}
            className="rounded-control border-2 border-border-strong bg-surface-elevated px-3 py-1.5 font-mono text-lg font-bold tabular-nums text-accent-ink"
          >
            {board.orderId}
          </span>
          <AnimatedCopyButton
            textToCopy={board.orderId}
            label={VI_MESSAGES.orders.copyOrderId}
            copiedLabel={VI_MESSAGES.orders.copiedOrderId}
            testId={TEST_IDS.orders.idCopy}
            onCopied={onCopyOrderId}
          />
        </div>
      </div>

      <Card className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-0 sm:grid-cols-5">
          {board.stages.map((entry, idx) => {
            const reached = entry.reachedAt !== null;
            const current = !board.isCancelled && entry.stage === board.stage;
            const hasNext = idx < board.stages.length - 1;
            const nextReached = hasNext && board.stages[idx + 1]?.reachedAt !== null;
            const StageIcon = STAGE_ICONS[entry.stage] ?? Check;

            const iconBoxClasses =
              board.isCancelled && entry.stage === 0
                ? 'border-danger bg-danger/15 text-danger'
                : current
                  ? 'border-border-strong bg-primary text-primary-fg mtx-shadow-sm'
                  : reached
                    ? 'border-border-strong bg-success text-success-fg'
                    : 'border-border-strong bg-surface-elevated text-ink-muted';

            return (
              <div
                key={entry.stage}
                data-testid={TEST_IDS.orders.stage(entry.stage)}
                data-active={current ? 'true' : 'false'}
                data-reached={reached ? 'true' : 'false'}
                className="relative flex items-start gap-3 pb-6 last:pb-0 sm:flex-col sm:items-center sm:px-2 sm:pb-0 sm:text-center"
              >
                {hasNext ? (
                  <>
                    <div
                      aria-hidden="true"
                      className={`absolute top-12 bottom-0 left-[23px] z-0 w-1 -translate-x-1/2 sm:hidden ${
                        nextReached ? 'bg-success' : 'bg-border'
                      }`}
                    />
                    <div
                      aria-hidden="true"
                      className={`absolute top-6 left-[calc(50%+30px)] z-0 hidden h-1 w-[calc(100%-60px)] sm:block ${
                        nextReached ? 'bg-success' : 'bg-border'
                      }`}
                    />
                  </>
                ) : null}

                {/* Opaque bg-surface wrapper guarantees zero track line pixels bleed behind the milestone icon */}
                <div className="relative z-10 shrink-0 bg-surface p-1">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${iconBoxClasses}`}
                  >
                    <StageIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  </div>
                </div>

                <div className="relative z-10 flex min-w-0 flex-col gap-0.5 pt-1 sm:items-center sm:pt-2">
                  <span
                    className={`font-mono text-[11px] font-bold tracking-wider tabular-nums ${
                      current ? 'text-accent-ink' : 'text-ink-muted'
                    }`}
                  >
                    0{idx + 1}
                  </span>
                  <span
                    className={`text-sm font-semibold ${
                      current || reached ? 'text-ink' : 'text-ink-muted'
                    }`}
                  >
                    {entry.label}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {entry.reachedAt ? formatDateTimeVi(entry.reachedAt) : ''}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {showFooterRow ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-border pt-3">
            {board.isCancelled ? (
              <Badge
                variant="danger"
                data-testid={TEST_IDS.orders.cancelledMessage}
                className="px-3 py-1.5 text-sm"
              >
                {VI_MESSAGES.orders.cancelledBanner}
                {board.cancelledAt ? ` (${formatDateTimeVi(board.cancelledAt)})` : ''}
              </Badge>
            ) : board.isCompleted ? (
              <Badge
                variant="success"
                data-testid={TEST_IDS.orders.completedMessage}
                className="px-3 py-1.5 text-sm"
              >
                {VI_MESSAGES.orders.completedMessage}
              </Badge>
            ) : (
              <>
                {onAdvanceStage ? (
                  <Button
                    variant="demo"
                    sfx={board.stage === 3 ? 'none' : undefined}
                    isLoading={isAdvancing}
                    disabled={isCancelling}
                    className="w-full sm:w-auto"
                    data-testid={TEST_IDS.orders.controlAdvance}
                    onClick={onAdvanceStage}
                  >
                    <span>{VI_MESSAGES.orders.controlAdvanceButton}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Button>
                ) : null}
                {canShowCancel ? (
                  <Button
                    variant="danger"
                    size="sm"
                    cyber={false}
                    isLoading={isCancelling}
                    disabled={isAdvancing}
                    className="min-h-10 w-full sm:w-auto"
                    data-testid={TEST_IDS.orders.cancelButton}
                    onClick={() => setConfirmCancelOpen(true)}
                  >
                    {VI_MESSAGES.orders.cancelButton}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </Card>

      {board.canCancel && onCancelOrder ? (
        <AlertDialog
          open={confirmCancelOpen}
          title={VI_MESSAGES.orders.cancelConfirmTitle}
          description={VI_MESSAGES.orders.cancelConfirmBody}
          confirmLabel={VI_MESSAGES.orders.cancelConfirmAction}
          cancelLabel={VI_MESSAGES.common.close}
          variant="danger"
          isConfirming={isCancelling}
          confirmTestId={TEST_IDS.orders.cancelConfirm}
          cancelTestId={TEST_IDS.orders.cancelDismiss}
          onConfirm={async () => {
            await onCancelOrder();
            setConfirmCancelOpen(false);
          }}
          onCancel={() => {
            if (!isCancelling) {
              setConfirmCancelOpen(false);
            }
          }}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="flex flex-col gap-2 text-sm lg:col-span-1">
          <h2 className="font-display text-base font-bold text-ink">{VI_MESSAGES.orders.customerHeading}</h2>
          <p className="font-medium text-ink">{board.customer.fullName}</p>
          <p className="font-mono tabular-nums text-ink-muted">{board.customer.phoneMasked}</p>
          <p className="text-ink-muted">{board.customer.addressLine}</p>
          {board.customer.note ? (
            <p className="text-ink-muted">{board.customer.note}</p>
          ) : null}
          <div className="mt-2 border-t-2 border-border pt-2">
            <p className="text-ink-muted">
              {VI_MESSAGES.orders.paymentMethodLabel}:{' '}
              <span className="text-ink">{VI_MESSAGES.checkout.paymentMethods[board.paymentMethod]}</span>
            </p>
            <p className="text-ink-muted">
              {VI_MESSAGES.orders.paymentReferenceLabel}:{' '}
              <span className="font-mono tabular-nums text-ink">{board.paymentReference}</span>
            </p>
            <p className="text-ink-muted">
              {VI_MESSAGES.orders.createdAtLabel}:{' '}
              <span className="font-mono tabular-nums text-ink">{formatDateTimeVi(board.createdAt)}</span>
            </p>
          </div>
        </Card>

        <Card className="flex flex-col gap-3 lg:col-span-2">
          <h2 className="font-display text-base font-bold text-ink">{VI_MESSAGES.orders.itemsHeading}</h2>

          <div className="divide-y divide-border rounded-card border-2 border-border-strong bg-surface-subtle/50 sm:hidden">
            {board.items.map((item, idx) => (
              <div key={idx} className="flex items-start gap-3 p-3 text-sm">
                <Link
                  href={`/products/${item.productId}`}
                  data-testid={TEST_IDS.orders.itemLinkMobile(item.productId)}
                  className="group flex min-w-0 flex-1 items-start gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                >
                  <ProductImage
                    src={item.imageUrl}
                    alt={item.productName}
                    className="h-12 w-12 shrink-0 border border-border-strong object-contain p-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink group-hover:text-accent-ink group-hover:underline">
                      {item.productName}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 font-mono text-xs tabular-nums">
                      <span className="text-ink-muted">
                        {formatVnd(item.unitPriceVnd)} x {item.quantity}
                      </span>
                      <span className="font-semibold text-ink">{formatVnd(item.lineTotalVnd)}</span>
                    </div>
                  </div>
                </Link>
              </div>
            ))}
          </div>

          <div className="hidden sm:block">
            <ResponsiveTableWrapper label={VI_MESSAGES.orders.itemsHeading}>
              <table className="w-full min-w-[460px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-border bg-surface-subtle">
                    <th className="px-3 py-2 font-semibold text-ink-muted">
                      {VI_MESSAGES.orders.columns.product}
                    </th>
                    <th className="px-3 py-2 font-semibold text-ink-muted">
                      {VI_MESSAGES.cart.unitPriceLabel}
                    </th>
                    <th className="px-3 py-2 font-semibold text-ink-muted">
                      {VI_MESSAGES.cart.quantityLabel}
                    </th>
                    <th className="px-3 py-2 font-semibold text-ink-muted">
                      {VI_MESSAGES.cart.lineTotalLabel}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {board.items.map((item, idx) => (
                    <tr key={idx} className="border-b border-border last:border-b-0">
                      <td className="px-3 py-2 font-medium text-ink">
                        <Link
                          href={`/products/${item.productId}`}
                          data-testid={TEST_IDS.orders.itemLink(item.productId)}
                          className="group inline-flex items-center gap-2.5 hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
                        >
                          <ProductImage
                            src={item.imageUrl}
                            alt={item.productName}
                            className="h-11 w-11 shrink-0 border border-border-strong object-contain p-0.5"
                          />
                          <span className="group-hover:underline">{item.productName}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums text-ink-muted">
                        {formatVnd(item.unitPriceVnd)}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums text-ink">{item.quantity}</td>
                      <td className="px-3 py-2 font-mono font-semibold tabular-nums text-ink">
                        {formatVnd(item.lineTotalVnd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </div>

          <div className="flex flex-col gap-1 border-t-2 border-border pt-3 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-muted">{VI_MESSAGES.cart.subtotal}</span>
              <span className="font-mono tabular-nums text-ink">{formatVnd(board.subtotalVnd)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">{VI_MESSAGES.cart.shippingFee}</span>
              <span className="font-mono tabular-nums text-ink">
                {board.shippingFeeVnd === 0
                  ? VI_MESSAGES.common.freeShippingLabel
                  : formatVnd(board.shippingFeeVnd)}
              </span>
            </div>
            {(board.discountVnd ?? 0) > 0 ? (
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">
                  {VI_MESSAGES.cart.voucherDiscount}
                  {board.appliedVoucher ? ` (${board.appliedVoucher.code})` : ''}
                </span>
                <span className="font-mono tabular-nums text-success">
                  -{formatVnd(board.discountVnd)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between text-base font-bold">
              <span className="text-ink">{VI_MESSAGES.cart.total}</span>
              <span className="font-mono tabular-nums text-accent-ink">{formatVnd(board.totalVnd)}</span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function OrderBoardView({ state, actions }: OrderBoardViewProps) {
  if (state.isLoading) {
    return <Spinner />;
  }

  if (state.needsLookup) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <h1 className="font-display text-2xl font-bold text-ink">{VI_MESSAGES.orders.lookupTitle}</h1>
        <Card>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await actions.onSubmitLookup();
              } catch {
                // Error shown via state.lookupError.
              }
            }}
            className="flex flex-col gap-4"
          >
            <p className="text-sm text-ink-muted">{VI_MESSAGES.orders.sessionExpiredLookupPrompt}</p>
            <Input
              label={VI_MESSAGES.orders.lookupOrderIdLabel}
              value={state.orderId}
              readOnly
              data-testid={TEST_IDS.orders.lookupOrderId}
            />
            <Input
              type="tel"
              inputMode="tel"
              label={VI_MESSAGES.orders.lookupPhoneLabel}
              required
              autoComplete="tel"
              value={state.lookupPhone}
              data-testid={TEST_IDS.orders.lookupPhone}
              onChange={(e) => actions.onChangeLookupPhone(e.target.value)}
            />
            {state.lookupError ? (
              <p
                role="alert"
                data-testid={TEST_IDS.orders.lookupError}
                className="rounded-control border-2 border-danger bg-danger/10 px-3 py-2 text-sm text-danger"
              >
                {state.lookupError}
              </p>
            ) : null}
            <Button
              type="submit"
              variant="primary"
              isLoading={state.isLookingUp}
              data-testid={TEST_IDS.orders.lookupSubmit}
            >
              {VI_MESSAGES.orders.lookupSubmit}
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  if (state.fetchError || !state.board) {
    return (
      <EmptyState
        title={state.fetchError ?? VI_MESSAGES.orders.lookupGenericError}
        action={
          <ButtonLink href="/orders/lookup" variant="primary">
            {VI_MESSAGES.orders.lookupTitle}
          </ButtonLink>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb
        items={[
          { label: VI_MESSAGES.nav.home, href: '/' },
          { label: VI_MESSAGES.orders.lookupTitle, href: '/orders/lookup' },
          { label: state.board.orderId, href: `/orders/${state.board.orderId}` },
        ]}
      />
      <OrderBoardPanel
        board={state.board}
        isAdvancing={state.isAdvancing}
        isCancelling={state.isCancelling}
        onCopyOrderId={actions.onCopyOrderId}
        onAdvanceStage={state.canAdvance ? actions.onAdvanceStage : undefined}
        onCancelOrder={actions.onCancelOrder}
      />
    </div>
  );
}
