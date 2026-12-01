'use client';

import { useRef } from 'react';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CatalogPagination } from '@/components/ui/CatalogPagination';
import { ComboboxSelect } from '@/components/ui/ComboboxSelect';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { ProductCard } from '@/features/catalog/components/ProductCard';
import { paginateItems, PRODUCT_SORT_OPTIONS } from '@/lib/pagination';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { SearchTab, useSearchResultsController } from '../useSearchResultsController';

export type SearchResultsViewProps = ReturnType<typeof useSearchResultsController>;

function SearchResultSection({
  category,
  products,
  page,
  pageSize,
  onPageChange,
  actions,
}: {
  category: 'cpu' | 'gpu';
  products: SearchResultsViewProps['state']['cpus'];
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  actions: Pick<SearchResultsViewProps['actions'], 'onBuyNow' | 'onAddToCart' | 'onCompare'>;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const paged = paginateItems(products, page, pageSize);
  const title = category === 'cpu' ? VI_MESSAGES.catalog.cpuPageTitle : VI_MESSAGES.catalog.gpuPageTitle;

  return (
    <section ref={sectionRef} className="flex scroll-mt-24 flex-col gap-3">
      <h2 className="font-display border-b-2 border-border-strong pb-2 text-lg font-bold text-ink">
        {title} ({products.length})
      </h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {paged.items.map((item) => (
          <ProductCard
            key={item.id}
            product={item}
            onBuyNow={actions.onBuyNow}
            onAddToCart={actions.onAddToCart}
            onCompare={actions.onCompare}
          />
        ))}
      </div>
      <CatalogPagination
        scope={category === 'cpu' ? 'search-cpu' : 'search-gpu'}
        currentPage={paged.page}
        totalItems={products.length}
        pageSize={pageSize}
        onPageChange={(nextPage) => {
          onPageChange(nextPage);
          sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
      />
    </section>
  );
}

export function SearchResultsView({ state, actions }: SearchResultsViewProps) {
  const showCpuSection =
    state.cpus.length > 0 && (state.activeTab === 'all' || state.activeTab === 'cpu');
  const showGpuSection =
    state.gpus.length > 0 && (state.activeTab === 'all' || state.activeTab === 'gpu');

  const tabs: Array<{ key: SearchTab; label: string; testId: string }> = [
    { key: 'all', label: `${VI_MESSAGES.catalog.searchTabAll} (${state.total})`, testId: TEST_IDS.search.tabAll },
    { key: 'cpu', label: `${VI_MESSAGES.catalog.searchTabCpu} (${state.cpus.length})`, testId: TEST_IDS.search.tabCpu },
    { key: 'gpu', label: `${VI_MESSAGES.catalog.searchTabGpu} (${state.gpus.length})`, testId: TEST_IDS.search.tabGpu },
  ];

  return (
    <div className="flex flex-col gap-6">
      <Breadcrumb
        items={[
          { label: VI_MESSAGES.nav.home, href: '/' },
          {
            label: VI_MESSAGES.catalog.searchResultsTitle,
            href: state.query ? `/search?q=${encodeURIComponent(state.query)}` : '/search',
          },
        ]}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">{VI_MESSAGES.catalog.searchResultsTitle}</h1>
          {state.query ? (
            <p className="mt-1 font-mono text-xs tabular-nums text-ink-muted">
              {VI_MESSAGES.catalog.searchQueryLabel}: {state.query} ({state.total})
            </p>
          ) : null}
        </div>

        {state.validQuery ? (
          <div className="w-full sm:w-64">
            <ComboboxSelect
              label={VI_MESSAGES.catalog.sortLabel}
              value={state.sort}
              options={PRODUCT_SORT_OPTIONS}
              testId={TEST_IDS.search.sortSelect}
              onChange={(nextSort) => actions.onChangeSort(nextSort)}
            />
          </div>
        ) : null}
      </div>

      {!state.validQuery ? (
        <EmptyState title={VI_MESSAGES.catalog.searchEmptyPrompt} />
      ) : state.isLoading ? (
        <Spinner />
      ) : state.errorMessage ? (
        <EmptyState title={state.errorMessage} />
      ) : state.total === 0 ? (
        <EmptyState
          title={VI_MESSAGES.catalog.searchNoResults}
          action={
            <ButtonLink href="/cpu" variant="secondary">{VI_MESSAGES.common.backToStore}</ButtonLink>
          }
        />
      ) : (
        <div className="flex flex-col gap-8">
          <div
            role="tablist"
            aria-label={VI_MESSAGES.catalog.searchResultsTitle}
            className="mtx-no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-border pb-3"
          >
            {tabs.map((tab) => {
              const selected = state.activeTab === tab.key;
              return (
                <Button
                  key={tab.key}
                  role="tab"
                  aria-selected={selected}
                  size="sm"
                  cyber={false}
                  sfx="toggle"
                  className="shrink-0"
                  variant={selected ? 'primary' : 'outline'}
                  data-testid={tab.testId}
                  onClick={() => actions.onChangeTab(tab.key)}
                >
                  {tab.label}
                </Button>
              );
            })}
          </div>

          {!showCpuSection && !showGpuSection ? (
            <EmptyState title={VI_MESSAGES.catalog.noProductsFound} />
          ) : null}

          {showCpuSection ? (
            <SearchResultSection
              category="cpu"
              products={state.cpus}
              page={state.cpuPage}
              pageSize={state.pageSize}
              onPageChange={actions.onChangeCpuPage}
              actions={actions}
            />
          ) : null}

          {showGpuSection ? (
            <SearchResultSection
              category="gpu"
              products={state.gpus}
              page={state.gpuPage}
              pageSize={state.pageSize}
              onPageChange={actions.onChangeGpuPage}
              actions={actions}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
