'use client';

import Link from 'next/link';
import { Gift, History, Sparkles, Ticket } from 'lucide-react';
import { AnimatedCopyButton } from '@/components/ui/AnimatedCopyButton';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { ResponsiveTableWrapper } from '@/components/ui/Table';
import { formatDateTimeVi } from '@/lib/format';
import { HATSUNE_MIKU_GPU_PRODUCT_ID } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { UserVoucherItem, WheelOutcome } from '@/shared/types';
import type { useVoucherController } from '../useVoucherController';
import { LUCKY_WHEEL_SEGMENTS, LuckyWheel } from './LuckyWheel';

export type VoucherViewProps = ReturnType<typeof useVoucherController>;

const PRIZE_TABLE_ROWS: readonly { outcome: WheelOutcome; rate: string }[] = [
  { outcome: 'hatsune_miku_5080', rate: '0,1%' },
  { outcome: 'discount_15', rate: '5%' },
  { outcome: 'discount_10', rate: '10%' },
  { outcome: 'discount_5', rate: '15%' },
  { outcome: 'none', rate: '69,9%' },
];

function VoucherWalletCard({
  voucher,
  isClaimingMiku,
  onClaimMiku,
}: {
  voucher: UserVoucherItem;
  isClaimingMiku: boolean;
  onClaimMiku: () => void;
}) {
  const isUsed = voucher.usedAt !== null;
  const isMikuPrize = voucher.kind === 'free_product';

  return (
    <Card
      data-testid={TEST_IDS.voucher.walletItem(voucher.code)}
      className={`flex flex-col justify-between gap-3 ${
        isUsed ? 'opacity-70' : isMikuPrize ? 'border-signal' : ''
      }`}
    >
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={voucher.source === 'admin_gift' ? 'accent' : 'default'}>
              {voucher.source === 'admin_gift'
                ? VI_MESSAGES.voucher.sourceAdminBadge
                : VI_MESSAGES.voucher.sourceWheelBadge}
            </Badge>
            <Badge variant={isUsed ? 'default' : 'success'}>
              {isUsed ? VI_MESSAGES.voucher.statusUsed : VI_MESSAGES.voucher.statusAvailable}
            </Badge>
          </div>
          <span className="font-mono text-xs font-bold text-accent-ink">
            -{voucher.discountPercent}%
          </span>
        </div>

        <h3 className="font-display text-base font-bold text-ink">
          {isMikuPrize ? (
            <Link
              href={`/products/${voucher.targetProductId ?? HATSUNE_MIKU_GPU_PRODUCT_ID}`}
              data-testid={TEST_IDS.voucher.walletMikuProductLink(voucher.code)}
              className="underline decoration-border-strong underline-offset-4 transition-colors hover:text-accent-ink hover:decoration-accent-ink"
            >
              {voucher.title}
            </Link>
          ) : (
            voucher.title
          )}
        </h3>

        <div className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface-subtle px-2.5 py-1.5">
          <span className="truncate font-mono text-xs font-bold tracking-wider text-ink">
            {voucher.code}
          </span>
          <AnimatedCopyButton
            textToCopy={voucher.code}
            label={VI_MESSAGES.common.copyAction}
            copiedLabel={VI_MESSAGES.common.copiedAction}
            size="sm"
          />
        </div>

        {voucher.note ? (
          <p className="rounded-control border border-border bg-surface-subtle px-2.5 py-2 text-xs text-ink-muted">
            {voucher.note}
          </p>
        ) : null}

        <p className="font-mono text-xs text-ink-muted">
          {formatDateTimeVi(voucher.createdAt)}
          {voucher.usedOrderId ? ` · ${voucher.usedOrderId}` : ''}
        </p>
      </div>

      {!isUsed ? (
        isMikuPrize ? (
          <Button
            variant="primary"
            size="sm"
            isLoading={isClaimingMiku}
            data-testid={TEST_IDS.voucher.claimMikuButton(voucher.code)}
            onClick={onClaimMiku}
            className="w-full"
          >
            <Gift className="h-4 w-4" aria-hidden="true" />
            <span>{VI_MESSAGES.voucher.claimMikuCta}</span>
          </Button>
        ) : (
          <ButtonLink href="/checkout" variant="outline" size="sm" className="w-full">
            <span>{VI_MESSAGES.voucher.goCheckoutCta}</span>
          </ButtonLink>
        )
      ) : null}
    </Card>
  );
}

export function VoucherView({ state, actions }: VoucherViewProps) {
  return (
    <div data-testid={TEST_IDS.voucher.page} className="flex flex-col gap-6">
      <Breadcrumb
        items={[
          { label: VI_MESSAGES.nav.home, href: '/' },
          { label: VI_MESSAGES.nav.voucher, href: '/voucher' },
        ]}
      />

      <div className="flex flex-col gap-1.5 border-b border-border pb-4">
        <div className="flex items-center gap-2.5">
          <Ticket className="h-6 w-6 shrink-0 text-accent-ink" aria-hidden="true" />
          <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">
            {VI_MESSAGES.voucher.pageTitle}
          </h1>
        </div>
        <p className="text-sm text-ink-muted">{VI_MESSAGES.voucher.pageSubtitle}</p>
      </div>

      {state.isAuthLoading ? (
        <Spinner />
      ) : !state.isAuthenticated ? (
        <EmptyState
          title={VI_MESSAGES.voucher.loginPromptTitle}
          description={VI_MESSAGES.voucher.loginPromptDesc}
          action={
            <Button variant="primary" onClick={actions.onOpenLogin}>
              {VI_MESSAGES.voucher.loginButton}
            </Button>
          }
        />
      ) : state.isAdmin ? (
        <EmptyState
          title={VI_MESSAGES.voucher.adminNotice}
          action={
            <ButtonLink href="/admin/vouchers" variant="primary">
              {VI_MESSAGES.voucher.adminManageButton}
            </ButtonLink>
          }
        />
      ) : state.isHubLoading ? (
        <Spinner />
      ) : state.errorMessage ? (
        <EmptyState
          title={state.errorMessage}
          action={
            <Button variant="outline" onClick={actions.onRetry}>
              {VI_MESSAGES.common.retry}
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Lucky Wheel Card */}
            <Card className="flex flex-col gap-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-accent-ink" aria-hidden="true" />
                  <span className="font-display text-lg font-bold text-ink">
                    {VI_MESSAGES.voucher.spinCreditsLabel}
                  </span>
                </div>
                <Badge
                  variant={state.spinCredits > 0 ? 'accent' : 'default'}
                  data-testid={TEST_IDS.voucher.spinCredits}
                  className="px-3 py-1 text-sm tabular-nums"
                >
                  {state.spinCredits}
                </Badge>
              </div>

              <p className="rounded-control border border-border bg-surface-subtle px-3 py-2 text-xs text-ink-muted">
                {VI_MESSAGES.voucher.spinHowToEarn}
              </p>

              <LuckyWheel
                rotationDeg={state.rotationDeg}
                isSpinning={state.isSpinning}
                spinCredits={state.spinCredits}
                prefersReducedMotion={state.prefersReducedMotion}
                lastOutcome={state.lastOutcome}
                onSpin={() => void actions.onSpin()}
              />
            </Card>

            {/* Prize Odds Table */}
            <div className="flex flex-col gap-4 lg:col-span-5">
              <Card className="flex flex-col gap-3">
                <h2 className="font-display text-lg font-bold text-ink">
                  {VI_MESSAGES.voucher.oddsTitle}
                </h2>
                <ResponsiveTableWrapper label={VI_MESSAGES.voucher.oddsTitle}>
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle">
                        <th className="px-3 py-2 font-semibold text-ink-muted">
                          {VI_MESSAGES.voucher.oddsColPrize}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.voucher.oddsColRate}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {PRIZE_TABLE_ROWS.map((row) => {
                        const segmentMeta = LUCKY_WHEEL_SEGMENTS.find(
                          (item) => item.outcome === row.outcome,
                        );
                        return (
                          <tr key={row.outcome} className="border-b border-border last:border-b-0">
                            <td className="px-3 py-2.5 text-ink">
                              <div className="flex items-center gap-2">
                                <span
                                  aria-hidden="true"
                                  className="inline-block h-3 w-3 shrink-0 rounded-full border border-border-strong"
                                  style={{ backgroundColor: segmentMeta?.fill ?? '#334155' }}
                                />
                                {row.outcome === 'hatsune_miku_5080' ? (
                                  <Link
                                    href={`/products/${HATSUNE_MIKU_GPU_PRODUCT_ID}`}
                                    data-testid={TEST_IDS.voucher.mikuProductLink}
                                    className="font-medium text-ink underline decoration-border-strong underline-offset-4 transition-colors hover:text-accent-ink hover:decoration-accent-ink"
                                  >
                                    {VI_MESSAGES.voucher.prizes[row.outcome]}
                                  </Link>
                                ) : (
                                  <span>{VI_MESSAGES.voucher.prizes[row.outcome]}</span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-accent-ink">
                              {row.rate}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </Card>

              {/* Recent Spin History */}
              <Card className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-accent-ink" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold text-ink">
                    {VI_MESSAGES.voucher.historyTitle}
                  </h2>
                </div>

                <div data-testid={TEST_IDS.voucher.historyList} className="flex flex-col gap-2">
                  {state.recentSpins.length === 0 ? (
                    <p className="py-3 text-sm text-ink-muted">{VI_MESSAGES.voucher.historyEmpty}</p>
                  ) : (
                    state.recentSpins.map((spin) => (
                      <div
                        key={spin.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface-subtle px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-ink">
                            {VI_MESSAGES.voucher.prizes[spin.outcome]}
                          </p>
                          <p className="font-mono text-[11px] text-ink-muted">
                            {formatDateTimeVi(spin.createdAt)}
                          </p>
                        </div>
                        {spin.voucherCode ? (
                          <Badge variant="success" className="shrink-0 font-mono">
                            {spin.voucherCode}
                          </Badge>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          </div>

          {/* My Vouchers Wallet */}
          <section aria-labelledby="voucher-wallet-heading" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id="voucher-wallet-heading" className="font-display text-xl font-bold text-ink">
                {VI_MESSAGES.voucher.walletTitle}
              </h2>
              <Badge variant="default" className="font-mono tabular-nums">
                {state.vouchers.length}
              </Badge>
            </div>

            <div data-testid={TEST_IDS.voucher.walletList}>
              {state.vouchers.length === 0 ? (
                <EmptyState title={VI_MESSAGES.voucher.walletEmpty} />
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {state.vouchers.map((voucher) => (
                    <VoucherWalletCard
                      key={voucher.id}
                      voucher={voucher}
                      isClaimingMiku={state.isClaimingMiku}
                      onClaimMiku={() => void actions.onClaimMiku()}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
