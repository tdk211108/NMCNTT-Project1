import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Button, CyberButtonLayers, getButtonClassNames } from '@/components/ui/Button';
import { AdminDashboardView } from '@/features/admin/components/AdminDashboardView';
import { AdminDeleteConfirmDialog } from '@/features/admin/components/AdminDeleteConfirmDialog';
import type { AdminDashboardStatsResponse } from '@/shared/types';

const SAMPLE_STATS: AdminDashboardStatsResponse = {
  month: 11,
  year: 2026,
  monthLabel: '11/2026',
  daysInMonth: 30,
  summary: {
    totalOrders: 3,
    revenueVnd: 26_980_000,
    pendingAmountVnd: 13_490_000,
    pendingOrders: 1,
    totalProductsSold: 2,
  },
  dailyRevenue: Array.from({ length: 30 }, (_, i) => ({
    day: i + 1,
    dateLabel: `${String(i + 1).padStart(2, '0')}/11`,
    revenueVnd: i === 9 ? 26_980_000 : 0,
    orderCount: i === 9 ? 2 : 0,
  })),
  statusBreakdown: [
    { stage: 0, label: 'Đã đặt hàng', orderCount: 1, totalVnd: 13_490_000 },
    { stage: 1, label: 'Đang chuẩn bị hàng', orderCount: 0, totalVnd: 0 },
    { stage: 2, label: 'Đang vận chuyển', orderCount: 0, totalVnd: 0 },
    { stage: 3, label: 'Đang giao hàng', orderCount: 0, totalVnd: 0 },
    { stage: 4, label: 'Giao hàng thành công', orderCount: 2, totalVnd: 26_980_000 },
  ],
  topProducts: [
    {
      productId: 'cpu-amd-ryzen-7-9800x3d',
      productName: 'AMD Ryzen 7 9800X3D',
      category: 'cpu',
      imageUrl: '/icons/placeholder-product.svg',
      soldQuantity: 2,
      revenueVnd: 26_980_000,
    },
  ],
};

describe('Admin UI views and cyber danger triggers', () => {
  it.each(['success', 'error'])('closes the delete dialog after the mutation settles with %s', async (outcome) => {
    const deletion = Promise.withResolvers<void>();
    const onDelete = vi.fn(() => deletion.promise);
    const onClose = vi.fn();
    const dialog = AdminDeleteConfirmDialog({ pendingDeleteId: 'record', isDeleting: false, onDelete, onClose });

    const confirmation: Promise<void> = dialog.props.onConfirm();
    expect(onDelete).toHaveBeenCalledExactlyOnceWith('record');
    expect(onClose).not.toHaveBeenCalled();

    if (outcome === 'error') deletion.reject(new Error('Delete failed'));
    else deletion.resolve();

    await confirmation;
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('renders Admin Dashboard monthly KPIs, bar chart, status table, Top 5, shortcuts, and Cyber reset trigger', () => {
    const dangerButtonHtml = renderToStaticMarkup(
      createElement(Button, { variant: 'danger', cyberTag: 'RST' }, 'Reset'),
    );
    expect(dangerButtonHtml).toContain('mtx-cyber-btn');
    expect(dangerButtonHtml).toContain('mtx-cyber-danger');
    expect(dangerButtonHtml).toContain('mtx-cyber-glitch');
    expect(dangerButtonHtml).toContain('>RST<');

    const { classes: tabClasses } = getButtonClassNames({
      size: 'sm',
      variant: 'outline',
      cyber: true,
    });
    expect(tabClasses).toContain('mtx-cyber-outline');
    const layersHtml = renderToStaticMarkup(
      createElement(CyberButtonLayers, { glitchContent: 'Tab' }),
    );
    expect(layersHtml).toContain('mtx-cyber-face');
    expect(layersHtml).toContain('mtx-cyber-glitch');

    const dashboardHtml = renderToStaticMarkup(
      createElement(AdminDashboardView, {
        state: {
          confirmOpen: false,
          isResetting: false,
          lastResetResult: null,
          stats: SAMPLE_STATS,
          isLoadingStats: false,
          statsError: null,
        },
        actions: {
          onOpenConfirm: vi.fn(),
          onCloseConfirm: vi.fn(),
          onConfirmReset: vi.fn(),
        },
      }),
    );

    expect(dashboardHtml).toContain('data-testid="admin-stats-section"');
    expect(dashboardHtml).toContain('data-testid="admin-stat-total-orders"');
    expect(dashboardHtml).toContain('data-testid="admin-stat-revenue"');
    expect(dashboardHtml).toContain('data-testid="admin-stat-pending-amount"');
    expect(dashboardHtml).toContain('data-testid="admin-stat-products-sold"');
    expect(dashboardHtml).toContain('data-testid="admin-revenue-chart"');
    expect(dashboardHtml).toContain('data-testid="admin-revenue-bar-10"');
    expect(dashboardHtml).toContain('data-testid="admin-status-breakdown-table"');
    expect(dashboardHtml).toContain('data-testid="admin-status-row-4"');
    expect(dashboardHtml).toContain('data-testid="admin-top-products-table"');
    expect(dashboardHtml).toContain('data-testid="admin-top-product-cpu-amd-ryzen-7-9800x3d"');
    expect(dashboardHtml).toContain('data-testid="admin-card-products"');
    expect(dashboardHtml).toContain('data-testid="admin-card-gpu-series"');
    expect(dashboardHtml).toContain('data-testid="admin-card-legacy-cpus"');
    expect(dashboardHtml).toContain('data-testid="admin-card-orders"');
    expect(dashboardHtml).not.toContain('hover:border-border-strong');
    expect(dashboardHtml).toContain('group-hover:border-signal');
    expect(dashboardHtml).toContain('group-active:translate-x-[3px]');
    expect(dashboardHtml).toContain('mtx-cyber-danger');
    expect(dashboardHtml).toContain('data-testid="admin-reset-button"');
    expect(dashboardHtml).not.toContain('<ul');
    expect(dashboardHtml).not.toContain('<ol');

    const emptyStatsHtml = renderToStaticMarkup(
      createElement(AdminDashboardView, {
        state: {
          confirmOpen: false,
          isResetting: false,
          lastResetResult: null,
          stats: {
            ...SAMPLE_STATS,
            summary: {
              totalOrders: 0,
              revenueVnd: 0,
              pendingAmountVnd: 0,
              pendingOrders: 0,
              totalProductsSold: 0,
            },
            dailyRevenue: SAMPLE_STATS.dailyRevenue.map((d) => ({
              ...d,
              revenueVnd: 0,
              orderCount: 0,
            })),
            topProducts: [],
          },
          isLoadingStats: false,
          statsError: null,
        },
        actions: {
          onOpenConfirm: vi.fn(),
          onCloseConfirm: vi.fn(),
          onConfirmReset: vi.fn(),
        },
      }),
    );
    expect(emptyStatsHtml).toContain('data-testid="admin-top-products-empty"');
    expect(emptyStatsHtml).not.toContain('data-testid="admin-top-products-table"');
  });
});
