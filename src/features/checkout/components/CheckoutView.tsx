'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';
import { ProductImage } from '@/components/ui/ProductImage';
import { SearchableSelect, type SearchableSelectGroup } from '@/components/ui/SearchableSelect';
import { formatVnd } from '@/lib/format';
import { OrderStatusModal } from '@/features/orders/components/OrderStatusModal';
import { HATSUNE_MIKU_GPU_PRODUCT_ID } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { paymentMethodSchema } from '@/shared/schemas';
import { TEST_IDS } from '@/shared/testids';
import type { AddressOption } from '@/shared/types';
import type { useCheckoutController } from '../useCheckoutController';
import { CheckoutAuthGate, OrderTotalsRows } from './CheckoutSummaryParts';
import { ReviewModal } from './ReviewModal';

export type CheckoutViewProps = ReturnType<typeof useCheckoutController>;

function CheckoutSummaryDetails({
  quote,
  imageSizeClass,
  dividerClass,
  showTotal = false,
}: {
  quote: NonNullable<CheckoutViewProps['state']['quote']>;
  imageSizeClass: string;
  dividerClass: string;
  showTotal?: boolean;
}) {
  return (
    <>
      <div className={`flex flex-col gap-2.5 pb-3 text-sm ${dividerClass}`}>
        {quote.lines.map((line) => (
          <div key={line.productId} className="flex items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <ProductImage
                src={line.imageUrl}
                alt={line.name}
                className={`${imageSizeClass} shrink-0 border border-border-strong object-contain p-0.5`}
              />
              <span className="line-clamp-2 text-ink-muted">
                {line.name} x {line.quantity}
              </span>
            </div>
            <span className="shrink-0 font-mono font-medium tabular-nums text-ink">
              {formatVnd(line.lineTotalVnd)}
            </span>
          </div>
        ))}
      </div>
      <OrderTotalsRows variant={showTotal ? 'checkout' : 'checkout-mobile'} totals={quote} />
    </>
  );
}

function buildAddressGroups(
  id: string,
  label: string,
  items: readonly AddressOption[],
): SearchableSelectGroup[] {
  if (items.length === 0) return [];
  return [
    {
      id,
      label,
      options: items.map((item) => ({
        value: item.code,
        label: item.name,
        keywords: item.code,
      })),
    },
  ];
}

export function CheckoutView({ state, actions }: CheckoutViewProps) {
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);

  if (!state.hasHydrated || state.isAuthLoading) {
    return <Spinner />;
  }

  if (!state.isAuthenticated) {
    return <CheckoutAuthGate onRequestLogin={actions.onRequestLogin} />;
  }

  const { form } = state;
  const errors = form.formState.errors;
  const provinceGroups = buildAddressGroups('provinces', VI_MESSAGES.checkout.province, state.provinces);
  const wardGroups = buildAddressGroups('wards', VI_MESSAGES.checkout.ward, state.wards);

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb
        items={[
          { label: VI_MESSAGES.nav.home, href: '/' },
          { label: VI_MESSAGES.cart.title, href: '/cart' },
          { label: VI_MESSAGES.checkout.title, href: '/checkout' },
        ]}
      />
      <h1 className="font-display text-2xl font-bold text-ink">{VI_MESSAGES.checkout.title}</h1>

      <div className="grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-3">
        {/* Mobile collapsible order summary above the address form */}
        {state.quote ? (
          <Card className="p-0 overflow-hidden lg:hidden">
            <button
              type="button"
              aria-expanded={mobileSummaryOpen}
              data-testid={TEST_IDS.checkout.mobileSummaryToggle}
              onClick={() => setMobileSummaryOpen((prev) => !prev)}
              className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-2 bg-surface-subtle px-4 py-3 text-left text-sm font-semibold text-ink"
            >
              <span className="truncate font-mono text-xs text-accent-ink sm:text-sm">
                {VI_MESSAGES.checkout.mobileOrderSummaryToggle(
                  state.quote.totalQuantity,
                  formatVnd(state.quote.totalVnd),
                )}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${
                  mobileSummaryOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {mobileSummaryOpen ? (
              <div className="flex flex-col gap-3 border-t border-border p-4 text-sm">
                <CheckoutSummaryDetails
                  quote={state.quote}
                  imageSizeClass="h-10 w-10"
                  dividerClass="border-b border-border"
                />
              </div>
            ) : null}
          </Card>
        ) : null}

        <form onSubmit={actions.onSubmitForm} className="flex flex-col gap-4 lg:col-span-2" noValidate>
          <Card className="flex flex-col gap-4">
            <Input
              label={VI_MESSAGES.checkout.fullName}
              autoComplete="name"
              required
              data-testid={TEST_IDS.checkout.fullName}
              error={errors.fullName?.message}
              {...form.register('fullName')}
            />

            <Input
              type="tel"
              inputMode="tel"
              label={VI_MESSAGES.checkout.phone}
              autoComplete="tel"
              required
              data-testid={TEST_IDS.checkout.phone}
              error={errors.phone?.message}
              {...form.register('phone')}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SearchableSelect
                label={VI_MESSAGES.checkout.province}
                value={state.selectedProvinceCode}
                groups={provinceGroups}
                placeholder={VI_MESSAGES.checkout.selectProvincePlaceholder}
                searchPlaceholder={VI_MESSAGES.checkout.searchProvincePlaceholder}
                required
                error={errors.provinceCode?.message}
                triggerTestId={TEST_IDS.checkout.province}
                searchTestId={TEST_IDS.checkout.provinceSearch}
                optionTestId={TEST_IDS.checkout.provinceOption}
                onChange={actions.onProvinceChange}
              />

              <SearchableSelect
                label={VI_MESSAGES.checkout.ward}
                value={state.selectedWardCode}
                groups={wardGroups}
                placeholder={
                  state.isLoadingWards
                    ? VI_MESSAGES.checkout.loadingWardsPlaceholder
                    : VI_MESSAGES.checkout.selectWardPlaceholder
                }
                searchPlaceholder={VI_MESSAGES.checkout.searchWardPlaceholder}
                required
                disabled={!state.selectedProvinceCode || state.isLoadingWards}
                error={errors.wardCode?.message}
                triggerTestId={TEST_IDS.checkout.ward}
                searchTestId={TEST_IDS.checkout.wardSearch}
                optionTestId={TEST_IDS.checkout.wardOption}
                onChange={actions.onWardChange}
              />
            </div>

            <Input
              label={VI_MESSAGES.checkout.streetAddress}
              autoComplete="street-address"
              required
              data-testid={TEST_IDS.checkout.street}
              error={errors.streetAddress?.message}
              {...form.register('streetAddress')}
            />

            <Input
              label={VI_MESSAGES.checkout.note}
              data-testid={TEST_IDS.checkout.note}
              error={errors.note?.message}
              {...form.register('note')}
            />
          </Card>

          <Card>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-semibold text-ink">
                {VI_MESSAGES.checkout.paymentMethod}
              </legend>
              {paymentMethodSchema.options.map((method) => (
                <label
                  key={method}
                  className="flex cursor-pointer items-center gap-3 rounded-control border-2 border-border-strong bg-surface-subtle px-3 py-2.5 text-sm font-medium text-ink"
                >
                  <input
                    type="radio"
                    value={method}
                    data-testid={TEST_IDS.checkout.payment(method)}
                    {...form.register('paymentMethod')}
                    className="h-4 w-4"
                  />
                  <span>{VI_MESSAGES.checkout.paymentMethods[method]}</span>
                </label>
              ))}
            </fieldset>
          </Card>

          <Card data-testid={TEST_IDS.checkout.voucherSelect}>
            <fieldset className="flex flex-col gap-2.5">
              <legend className="mb-2 text-sm font-semibold text-ink">
                {VI_MESSAGES.checkout.voucherSectionTitle}
              </legend>
              <label className="flex cursor-pointer items-center gap-3 rounded-control border-2 border-border-strong bg-surface-subtle px-3 py-2.5 text-sm font-medium text-ink">
                <input
                  type="radio"
                  name="checkout-voucher"
                  checked={state.selectedVoucherId === null}
                  data-testid={TEST_IDS.checkout.voucherOption('none')}
                  onChange={() => actions.onSelectVoucher(null)}
                  className="h-4 w-4 shrink-0"
                />
                <span>{VI_MESSAGES.checkout.voucherNoneOption}</span>
              </label>

              {state.vouchers.length === 0 && !state.isLoadingVouchers ? (
                <p className="text-xs text-ink-muted">{VI_MESSAGES.checkout.voucherEmptyNotice}</p>
              ) : null}

              {state.vouchers.map((voucher) => {
                const targetProductId = voucher.targetProductId ?? HATSUNE_MIKU_GPU_PRODUCT_ID;
                const isDisabled =
                  voucher.kind === 'free_product' &&
                  !state.cartProductIds.includes(targetProductId);

                return (
                  <label
                    key={voucher.id}
                    className={`flex items-start gap-3 rounded-control border-2 px-3 py-2.5 text-sm ${
                      isDisabled
                        ? 'cursor-not-allowed border-border bg-surface-subtle/50 opacity-60'
                        : 'cursor-pointer border-border-strong bg-surface-subtle'
                    }`}
                  >
                    <input
                      type="radio"
                      name="checkout-voucher"
                      disabled={isDisabled}
                      checked={state.selectedVoucherId === voucher.id}
                      data-testid={TEST_IDS.checkout.voucherOption(voucher.id)}
                      onChange={() => actions.onSelectVoucher(voucher.id)}
                      className="mt-1 h-4 w-4 shrink-0"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-accent-ink">
                          {voucher.code}
                        </span>
                        <span className="wrap-anywhere font-medium text-ink">{voucher.title}</span>
                      </div>
                      {isDisabled ? (
                        <span className="text-xs text-danger">
                          {VI_MESSAGES.checkout.voucherNotApplicableReason}
                        </span>
                      ) : voucher.note ? (
                        <span className="wrap-anywhere text-xs text-ink-muted">{voucher.note}</span>
                      ) : null}
                    </div>
                  </label>
                );
              })}
            </fieldset>
          </Card>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={state.isPreparing}
            data-testid={TEST_IDS.checkout.submit}
          >
            {VI_MESSAGES.checkout.submitOrder}
          </Button>
        </form>

        <aside className="lg:col-span-1">
          <Card className="flex flex-col gap-3">
            <h2 className="font-display text-base font-bold text-ink">{VI_MESSAGES.orders.summaryHeading}</h2>
            {state.quote ? (
              <CheckoutSummaryDetails
                quote={state.quote}
                imageSizeClass="h-11 w-11"
                dividerClass="border-b-2 border-border"
                showTotal
              />
            ) : (
              <Spinner />
            )}
          </Card>
        </aside>
      </div>

      <ReviewModal
        attempt={state.reviewAttempt}
        countdown={state.countdown}
        isSubmitting={state.isSubmittingOrder}
        onCancel={actions.onCancelReview}
        onConfirmNow={actions.onConfirmReviewNow}
      />

      <OrderStatusModal
        placedOrder={state.placedOrderModal.placedOrder}
        isCancelling={state.placedOrderModal.isCancelling}
        onCopyOrderId={actions.placedOrderActions.onCopyOrderId}
        onCancelOrder={actions.placedOrderActions.onCancelOrder}
        onContinueShopping={actions.placedOrderActions.onContinueShopping}
        onViewMyOrders={actions.placedOrderActions.onViewMyOrders}
        onClose={actions.placedOrderActions.onClose}
      />
    </div>
  );
}
