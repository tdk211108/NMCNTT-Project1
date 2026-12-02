import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Button, CyberButtonLayers, getButtonClassNames } from '@/components/ui/Button';
import { AdminDashboardView } from '@/features/admin/components/AdminDashboardView';
import { AdminDeleteConfirmDialog } from '@/features/admin/components/AdminDeleteConfirmDialog';
import { AdminProductsView } from '@/features/admin/components/AdminProductsView';
import type { AdminCpuListItem, AdminDashboardStatsResponse } from '@/shared/types';

const SAMPLE_STATS: AdminDashboardStatsResponse = {
  month: 11,
  currentMonth: 12,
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
  topBuyers: [
    {
      buyerKey: 'user:u-1',
      userId: 'u-1',
      displayName: 'Nguyễn Văn An',
      username: 'nguyenvanan',
      avatarUrl: null,
      orderCount: 2,
      totalItems: 2,
      totalSpentVnd: 26_980_000,
    },
    {
      buyerKey: 'phone:0901234567',
      userId: null,
      displayName: 'Khách Vãng Lai',
      username: null,
      avatarUrl: null,
      orderCount: 1,
      totalItems: 1,
      totalSpentVnd: 5_000_000,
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
          selectedMonth: 11,
          isResetting: false,
          lastResetResult: null,
          stats: SAMPLE_STATS,
          isLoadingStats: false,
          statsError: null,
        },
        actions: {
          onChangeMonth: vi.fn(),
          onOpenConfirm: vi.fn(),
          onCloseConfirm: vi.fn(),
          onConfirmReset: vi.fn(),
        },
      }),
    );

    expect(dashboardHtml).toContain('data-testid="admin-stats-section"');
    expect(dashboardHtml).toContain('data-testid="admin-stats-month-select"');
    expect(dashboardHtml).toContain('Tháng 01/2026');
    expect(dashboardHtml).toContain('Tháng 12/2026');
    expect(dashboardHtml).toContain('data-testid="admin-stat-total-orders"');
    expect(dashboardHtml).toContain('data-testid="admin-stat-revenue"');
    expect(dashboardHtml).toContain('data-testid="admin-stat-pending-amount"');
    expect(dashboardHtml).toContain('data-testid="admin-stat-products-sold"');
    expect(dashboardHtml).toContain('data-testid="admin-revenue-chart"');
    expect(dashboardHtml).toContain('data-testid="admin-revenue-bar-10"');
    expect(dashboardHtml).not.toContain('data-testid="admin-revenue-bar-1"');
    expect(dashboardHtml).toContain('data-testid="admin-status-breakdown-table"');
    expect(dashboardHtml).toContain('data-testid="admin-status-row-4"');
    expect(dashboardHtml).toContain('data-testid="admin-top-products-table"');
    expect(dashboardHtml).toContain('data-testid="admin-top-product-cpu-amd-ryzen-7-9800x3d"');
    expect(dashboardHtml).toContain('data-testid="admin-top-buyers-table"');
    expect(dashboardHtml).toContain('data-testid="admin-top-buyer-user:u-1"');
    expect(dashboardHtml).toContain('data-testid="admin-top-buyer-phone:0901234567"');
    expect(dashboardHtml).toContain('@nguyenvanan');
    expect(dashboardHtml).toContain('data-testid="admin-card-products"');
    expect(dashboardHtml).toContain('data-testid="admin-card-gpu-series"');
    expect(dashboardHtml).toContain('data-testid="admin-card-legacy-cpus"');
    expect(dashboardHtml).toContain('data-testid="admin-card-orders"');
    expect(dashboardHtml).toContain('data-testid="admin-card-vouchers"');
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
          selectedMonth: 11,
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
            topBuyers: [],
          },
          isLoadingStats: false,
          statsError: null,
        },
        actions: {
          onChangeMonth: vi.fn(),
          onOpenConfirm: vi.fn(),
          onCloseConfirm: vi.fn(),
          onConfirmReset: vi.fn(),
        },
      }),
    );
    expect(emptyStatsHtml).toContain('data-testid="admin-top-products-empty"');
    expect(emptyStatsHtml).not.toContain('data-testid="admin-top-products-table"');
    expect(emptyStatsHtml).toContain('data-testid="admin-top-buyers-empty"');
    expect(emptyStatsHtml).not.toContain('data-testid="admin-top-buyers-table"');
    // Empty revenue chart keeps full axes/grid frame visible while rendering zero bars
    expect(emptyStatsHtml).toContain('data-testid="admin-revenue-chart"');
    expect(emptyStatsHtml).toContain('border-b-2 border-l-2');
    expect(emptyStatsHtml).toContain('Chưa có doanh thu hoàn tất trong tháng này.');
    expect(emptyStatsHtml).toContain('>30<');
    expect(emptyStatsHtml).not.toContain('data-testid="admin-revenue-bar-');
  });

  it('renders Admin Products inventory +/- stock controls, out-of-stock badge, and stock input', () => {
    const sampleCpuInStock: AdminCpuListItem = {
      id: 'cpu-in-stock',
      category: 'cpu',
      name: 'AMD Ryzen 7 9800X3D',
      priceVnd: 13_490_000,
      stockQuantity: 10,
      imageUrl: null,
      imageStoragePath: null,
      isSeed: true,
      updatedAt: '2026-11-20T00:00:00.000Z',
      vendor: 'amd',
      architecture: 'Zen 5',
      socket: 'AM5',
      processNode: '4nm',
      coresTotal: 8,
      threadsTotal: 16,
      pCores: null,
      eCores: null,
      baseClockGhz: 4.7,
      boostClockGhz: 5.2,
      cacheText: '96MB',
      l3CacheMb: 96,
      tdpW: 120,
      psuPowerW: 162,
      ramSupport: 'DDR5',
      passmarkRaw: 40000,
      passmarkSource: 'PassMark',
    };
    const sampleCpuOutOfStock: AdminCpuListItem = {
      ...sampleCpuInStock,
      id: 'cpu-zero-stock',
      name: 'Intel Core i5-14600K',
      stockQuantity: 0,
    };

    const html = renderToStaticMarkup(
      createElement(AdminProductsView, {
        state: {
          category: 'cpu',
          items: [sampleCpuInStock, sampleCpuOutOfStock],
          total: 2,
          page: 1,
          pageSize: 25,
          retailSeries: [],
          selectedSeries: null,
          existingSockets: ['AM5'],
          existingAibBrands: [],
          form: {
            mode: 'create',
            editingId: null,
            category: 'cpu',
            name: '',
            priceVnd: '',
            stockQuantity: '100',
            imageMode: 'none',
            imageUrl: '',
            uploadedStoragePath: '',
            uploadedPreviewUrl: '',
            vendor: 'intel',
            architecture: '',
            socket: '',
            processNode: '',
            coresTotal: '',
            threadsTotal: '',
            pCores: '',
            eCores: '',
            baseClockGhz: '',
            boostClockGhz: '',
            cacheText: '',
            l3CacheMb: '',
            tdpW: '',
            psuPowerW: '',
            ramSupport: '',
            passmarkRaw: '',
            passmarkSource: 'PassMark',
            seriesId: '',
            aibBrand: '',
            isLimitedEdition: false,
            lengthMm: '',
            slotThickness: '',
            hdmiCount: '',
            dpCount: '',
          },
          isLoading: false,
          errorMessage: null,
          retailSeriesErrorMessage: null,
          isFetching: false,
          isUploading: false,
          isSaving: false,
          isDeleting: false,
          isAdjustingStockId: null,
        },
        actions: {
          onChangeCategory: vi.fn(),
          onChangePage: vi.fn(),
          onStartCreate: vi.fn(),
          onStartEdit: vi.fn(),
          onCancelForm: vi.fn(),
          onUpdateFormField: vi.fn(),
          onUploadFile: vi.fn(),
          onSave: vi.fn(),
          onDelete: vi.fn(),
          onAdjustStock: vi.fn(),
        },
      }),
    );

    expect(html).toContain('data-testid="admin-product-stock-input"');
    expect(html).toContain('data-testid="admin-product-stock-cpu-in-stock"');
    expect(html).toContain('data-testid="admin-product-stock-inc-cpu-in-stock"');
    expect(html).toContain('data-testid="admin-product-stock-dec-cpu-in-stock"');
    expect(html).toContain('data-testid="admin-product-stock-cpu-zero-stock"');
    expect(html).toContain('Hết hàng');
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*data-testid="admin-product-stock-dec-cpu-zero-stock"/,
    );
  });
});
