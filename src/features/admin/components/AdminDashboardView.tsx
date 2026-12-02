import {
  ArrowRight,
  Banknote,
  Calendar,
  ClipboardList,
  Clock,
  Cpu,
  Layers,
  Package,
  ShoppingBag,
  Ticket,
  Trophy,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { AlertDialog } from '@/components/ui/AlertDialog';
import { Button } from '@/components/ui/Button';
import { Badge, Card, orderStatusBadgeVariant } from '@/components/ui/Card';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { ProductImage } from '@/components/ui/ProductImage';
import { Select } from '@/components/ui/Select';
import { ResponsiveTableWrapper } from '@/components/ui/Table';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { formatNumberVi, formatVnd } from '@/lib/format';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { useAdminDashboardController } from '../useAdminDashboardController';
import { RevenueBarChart } from './RevenueBarChart';

export type AdminDashboardViewProps = ReturnType<typeof useAdminDashboardController>;

const DASHBOARD_SHORTCUTS = [
  {
    href: '/admin/products',
    code: '01',
    label: VI_MESSAGES.admin.navProducts,
    testId: TEST_IDS.admin.dashboardCardProducts,
    Icon: Package,
  },
  {
    href: '/admin/gpu-series',
    code: '02',
    label: VI_MESSAGES.admin.navGpuSeries,
    testId: TEST_IDS.admin.dashboardCardGpuSeries,
    Icon: Layers,
  },
  {
    href: '/admin/legacy-cpus',
    code: '03',
    label: VI_MESSAGES.admin.navLegacyCpus,
    testId: TEST_IDS.admin.dashboardCardLegacyCpus,
    Icon: Cpu,
  },
  {
    href: '/admin/orders',
    code: '04',
    label: VI_MESSAGES.admin.navOrders,
    testId: TEST_IDS.admin.dashboardCardOrders,
    Icon: ClipboardList,
  },
  {
    href: '/admin/vouchers',
    code: '05',
    label: VI_MESSAGES.admin.navVouchers,
    testId: TEST_IDS.admin.dashboardCardVouchers,
    Icon: Ticket,
  },
] as const;

const MONTH_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const FALLBACK_YEAR = new Date().getFullYear();

export function AdminDashboardView({ state, actions }: AdminDashboardViewProps) {
  const { stats } = state;
  const displayYear = stats?.year ?? FALLBACK_YEAR;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-display text-2xl font-bold text-ink">{VI_MESSAGES.admin.dashboardTitle}</h1>
        {stats ? (
          <Badge variant="accent" className="w-fit gap-1.5 px-3 py-1">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{VI_MESSAGES.admin.stats.sectionTitle(stats.monthLabel)}</span>
          </Badge>
        ) : null}
      </div>

      <section data-testid={TEST_IDS.admin.statsSection} className="flex flex-col gap-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-lg font-bold text-ink">
              {stats
                ? VI_MESSAGES.admin.stats.sectionTitle(stats.monthLabel)
                : VI_MESSAGES.admin.navDashboard}
            </h2>
            <p className="text-xs text-ink-muted">{VI_MESSAGES.admin.stats.resetNote}</p>
          </div>

          <div className="w-full sm:w-52">
            <Select
              aria-label={VI_MESSAGES.admin.stats.monthSelectLabel}
              data-testid={TEST_IDS.admin.statsMonthSelect}
              value={String(state.selectedMonth)}
              onChange={(e) => actions.onChangeMonth(Number(e.target.value))}
            >
              {MONTH_NUMBERS.map((month) => (
                <option key={month} value={String(month)}>
                  {VI_MESSAGES.admin.stats.monthOptionLabel(month, displayYear)}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {state.isLoadingStats ? (
          <Spinner />
        ) : state.statsError ? (
          <EmptyState title={state.statsError} />
        ) : stats ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card data-testid={TEST_IDS.admin.statTotalOrders} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-ink-muted">
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    {VI_MESSAGES.admin.stats.totalOrdersLabel}
                  </span>
                  <ClipboardList className="h-4 w-4 text-signal" aria-hidden="true" />
                </div>
                <p className="font-mono text-2xl font-bold tabular-nums text-ink">
                  {formatNumberVi(stats.summary.totalOrders)}
                </p>
                <p className="text-xs text-ink-muted">{VI_MESSAGES.admin.stats.totalOrdersSub}</p>
              </Card>

              <Card data-testid={TEST_IDS.admin.statRevenue} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-ink-muted">
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    {VI_MESSAGES.admin.stats.revenueLabel}
                  </span>
                  <Banknote className="h-4 w-4 text-success" aria-hidden="true" />
                </div>
                <p className="font-mono text-2xl font-bold tabular-nums text-accent-ink">
                  {formatVnd(stats.summary.revenueVnd)}
                </p>
                <p className="text-xs text-ink-muted">{VI_MESSAGES.admin.stats.revenueSub}</p>
              </Card>

              <Card data-testid={TEST_IDS.admin.statPendingAmount} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-ink-muted">
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    {VI_MESSAGES.admin.stats.pendingAmountLabel}
                  </span>
                  <Clock className="h-4 w-4 text-warning" aria-hidden="true" />
                </div>
                <p className="font-mono text-2xl font-bold tabular-nums text-ink">
                  {formatVnd(stats.summary.pendingAmountVnd)}
                </p>
                <p className="text-xs text-ink-muted">
                  {VI_MESSAGES.admin.stats.pendingAmountSub(stats.summary.pendingOrders)}
                </p>
              </Card>

              <Card data-testid={TEST_IDS.admin.statProductsSold} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-ink-muted">
                  <span className="text-xs font-semibold uppercase tracking-wide">
                    {VI_MESSAGES.admin.stats.productsSoldLabel}
                  </span>
                  <ShoppingBag className="h-4 w-4 text-signal" aria-hidden="true" />
                </div>
                <p className="font-mono text-2xl font-bold tabular-nums text-ink">
                  {formatNumberVi(stats.summary.totalProductsSold)}
                </p>
                <p className="text-xs text-ink-muted">{VI_MESSAGES.admin.stats.productsSoldSub}</p>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <RevenueBarChart dailyRevenue={stats.dailyRevenue} />
              </div>

              <Card className="flex flex-col gap-4 lg:col-span-5">
                <h3 className="font-display text-base font-bold text-ink">
                  {VI_MESSAGES.admin.stats.statusTableTitle}
                </h3>
                <ResponsiveTableWrapper label={VI_MESSAGES.admin.stats.statusTableTitle}>
                  <table
                    data-testid={TEST_IDS.admin.statusBreakdownTable}
                    className="w-full border-collapse text-left text-sm"
                  >
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle">
                        <th className="px-3 py-2 font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.statusColStage}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.statusColCount}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.statusColAmount}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.statusBreakdown.map((row) => (
                        <tr
                          key={row.stage}
                          data-testid={TEST_IDS.admin.statusBreakdownRow(row.stage)}
                          className="border-b border-border last:border-b-0"
                        >
                          <td className="px-3 py-2">
                            <Badge
                              variant={orderStatusBadgeVariant(
                                { isCancelled: false, stage: row.stage },
                                'default',
                              )}
                            >
                              {row.label}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-ink">
                            {formatNumberVi(row.orderCount)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                            {formatVnd(row.totalVnd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </Card>
            </div>

            <Card className="flex flex-col gap-4">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold text-ink">
                    {VI_MESSAGES.admin.stats.topProductsTitle}
                  </h3>
                </div>
                <p className="text-xs text-ink-muted">
                  {VI_MESSAGES.admin.stats.topProductsSubtitle}
                </p>
              </div>

              {stats.topProducts.length === 0 ? (
                <div data-testid={TEST_IDS.admin.topProductsEmpty}>
                  <EmptyState title={VI_MESSAGES.admin.stats.topProductsEmpty} />
                </div>
              ) : (
                <ResponsiveTableWrapper label={VI_MESSAGES.admin.stats.topProductsTitle}>
                  <table
                    data-testid={TEST_IDS.admin.topProductsTable}
                    className="w-full min-w-[540px] border-collapse text-left text-sm"
                  >
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle">
                        <th className="px-3 py-2 font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topColRank}
                        </th>
                        <th className="px-3 py-2 font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topColProduct}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topColSold}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topColRevenue}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.topProducts.map((item, idx) => (
                        <tr
                          key={item.productId}
                          data-testid={TEST_IDS.admin.topProductRow(item.productId)}
                          className="border-b border-border last:border-b-0"
                        >
                          <td className="px-3 py-2 font-mono font-bold tabular-nums text-accent-ink">
                            #{idx + 1}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2.5">
                              <ProductImage
                                src={item.imageUrl}
                                alt={item.productName}
                                className="h-10 w-10 shrink-0 border border-border-strong object-contain p-0.5"
                              />
                              <span className="font-medium text-ink">{item.productName}</span>
                              <Badge>{item.category.toUpperCase()}</Badge>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-ink">
                            {formatNumberVi(item.soldQuantity)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-accent-ink">
                            {formatVnd(item.revenueVnd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </Card>

            <Card className="flex flex-col gap-4">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
                  <h3 className="font-display text-base font-bold text-ink">
                    {VI_MESSAGES.admin.stats.topBuyersTitle}
                  </h3>
                </div>
                <p className="text-xs text-ink-muted">
                  {VI_MESSAGES.admin.stats.topBuyersSubtitle}
                </p>
              </div>

              {stats.topBuyers.length === 0 ? (
                <div data-testid={TEST_IDS.admin.topBuyersEmpty}>
                  <EmptyState title={VI_MESSAGES.admin.stats.topBuyersEmpty} />
                </div>
              ) : (
                <ResponsiveTableWrapper label={VI_MESSAGES.admin.stats.topBuyersTitle}>
                  <table
                    data-testid={TEST_IDS.admin.topBuyersTable}
                    className="w-full min-w-[540px] border-collapse text-left text-sm"
                  >
                    <thead>
                      <tr className="border-b border-border bg-surface-subtle">
                        <th className="px-3 py-2 font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topColRank}
                        </th>
                        <th className="px-3 py-2 font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topBuyerColCustomer}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topBuyerColOrders}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topBuyerColItems}
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-ink-muted">
                          {VI_MESSAGES.admin.stats.topBuyerColSpent}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.topBuyers.map((buyer, idx) => (
                        <tr
                          key={buyer.buyerKey}
                          data-testid={TEST_IDS.admin.topBuyerRow(buyer.buyerKey)}
                          className="border-b border-border last:border-b-0"
                        >
                          <td className="px-3 py-2 font-mono font-bold tabular-nums text-accent-ink">
                            #{idx + 1}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2.5">
                              <UserAvatar
                                src={buyer.avatarUrl}
                                name={buyer.displayName}
                                className="h-8 w-8 border border-border-strong bg-surface-subtle"
                                fallbackClassName="text-xs text-ink"
                              />
                              <div className="flex flex-col">
                                <span className="font-medium text-ink">{buyer.displayName}</span>
                                {buyer.username ? (
                                  <span className="font-mono text-xs text-ink-muted">
                                    @{buyer.username}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-ink">
                            {formatNumberVi(buyer.orderCount)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-ink">
                            {formatNumberVi(buyer.totalItems)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-accent-ink">
                            {formatVnd(buyer.totalSpentVnd)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </Card>
          </>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {DASHBOARD_SHORTCUTS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            data-testid={item.testId}
            className="group block rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
          >
            <Card className="flex h-full flex-col justify-between gap-3 motion-safe:transition-[transform,box-shadow,border-color,background-color] duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 group-hover:border-signal group-hover:bg-surface-elevated group-hover:shadow-[6px_6px_0_0_var(--color-primary)] group-active:translate-x-[3px] group-active:translate-y-[3px] group-active:border-primary group-active:shadow-none">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                <span className="font-mono text-[11px] font-bold tracking-widest text-accent-ink">
                  ADMIN // {item.code}
                </span>
                <item.Icon
                  className="h-4 w-4 text-ink-muted motion-safe:transition-colors duration-150 group-hover:text-signal"
                  aria-hidden="true"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-semibold text-ink motion-safe:transition-colors duration-150 group-hover:text-accent-ink">
                  {item.label}
                </h2>
                <ArrowRight
                  className="h-4 w-4 shrink-0 text-ink-muted motion-safe:transition-[transform,color] duration-150 group-hover:translate-x-1 group-hover:text-signal group-active:translate-x-1.5"
                  aria-hidden="true"
                />
              </div>
            </Card>
          </Link>
        ))}
      </div>

      <Card className="flex flex-col gap-4 border-danger/40">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">{VI_MESSAGES.admin.resetSectionTitle}</h2>
          <p className="mt-1 text-sm text-ink-muted">{VI_MESSAGES.admin.resetSectionDesc}</p>
        </div>
        <div>
          <Button
            variant="danger"
            cyberTag="RST"
            data-testid={TEST_IDS.admin.resetButton}
            onClick={actions.onOpenConfirm}
          >
            {VI_MESSAGES.admin.resetButton}
          </Button>
        </div>

        {state.lastResetResult ? (
          <p className="text-xs text-ink-muted">
            Đã khôi phục {state.lastResetResult.productsRestored} sản phẩm, xóa{' '}
            {state.lastResetResult.ordersDeleted} đơn hàng, dọn{' '}
            {state.lastResetResult.imagesPurged} ảnh tải lên.
          </p>
        ) : null}
      </Card>

      <AlertDialog
        open={state.confirmOpen}
        title={VI_MESSAGES.admin.resetConfirmTitle}
        description={VI_MESSAGES.admin.resetConfirmBody}
        confirmLabel={VI_MESSAGES.common.confirm}
        cancelLabel={VI_MESSAGES.common.cancel}
        isConfirming={state.isResetting}
        confirmTestId={TEST_IDS.admin.resetConfirm}
        onConfirm={actions.onConfirmReset}
        onCancel={actions.onCloseConfirm}
      />
    </div>
  );
}
