import 'server-only';

import { and, asc, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import {
  CATALOG_MAX_RESULTS,
  CPU_PER_BRAND_PAGE_SIZE,
  GPU_PAGE_SIZE,
  LANDING_FEATURED_CPU_IDS,
  LANDING_FEATURED_GPU_IDS,
  PACKAGING_DEFAULT,
  WARRANTY_MONTHS,
  compareCategoryVendors,
} from '@/shared/constants';
import type {
  Category,
  ChipVendor,
  CpuVendor,
  Facets,
  FeaturedProductsResponse,
  GpuVendor,
  ProductCard,
  ProductDetail,
  ProductListQuery,
  ProductListResponse,
  SpecGroup,
  SpecItem,
} from '@/shared/types';
import { getDb, type DbClient } from '../db/client';
import { cpuSpecs, gpuSeries, gpuVariants } from '../db/schema';
import { storefrontProductsV } from '../db/views';
import {
  formatCpuCoresThreads,
  formatViNumber,
  resolveSingleGpuCoresLabel,
} from '../domain/format';
import { resolveStockStatus } from '../domain/inventory';
import { AppError } from '../http/errors';

export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

function buildCpuSummary(row: {
  coresTotal: number;
  threadsTotal: number;
  boostClockGhz: number;
  socket: string;
  tdpW: number;
}): SpecItem[] {
  return [
    {
      key: 'coresThreads',
      label: 'Nhân / Luồng',
      value: formatCpuCoresThreads(row.coresTotal, row.threadsTotal),
    },
    {
      key: 'boostClock',
      label: 'Xung Boost',
      value: `${formatViNumber(row.boostClockGhz, 2)} GHz`,
    },
    {
      key: 'socket',
      label: 'Socket',
      value: row.socket,
    },
    {
      key: 'tdp',
      label: 'TDP',
      value: `${formatViNumber(row.tdpW)} W`,
    },
  ];
}

function buildGpuSummary(row: {
  vramGb: number;
  memoryType: string;
}): SpecItem[] {
  return [
    { key: 'vram', label: 'VRAM', value: `${formatViNumber(row.vramGb)} GB` },
    { key: 'memoryType', label: 'Loại bộ nhớ', value: row.memoryType },
  ];
}

const viCollator = new Intl.Collator('vi');

async function computeCategoryFacets(
  category: 'cpu' | 'gpu',
  db: DbClient,
): Promise<Facets> {
  const [rows, shopMaxRows] = await Promise.all([
    db
      .select({
        vendor: storefrontProductsV.vendor,
        priceVnd: storefrontProductsV.priceVnd,
        socket: storefrontProductsV.socket,
        vramGb: storefrontProductsV.vramGb,
        aibBrand: storefrontProductsV.aibBrand,
      })
      .from(storefrontProductsV)
      .where(eq(storefrontProductsV.category, category)),
    db
      .select({
        maxPrice: sql<number | null>`MAX(${storefrontProductsV.priceVnd})::int`,
      })
      .from(storefrontProductsV),
  ]);

  const shopMaxPriceVnd = shopMaxRows[0]?.maxPrice ?? null;

  if (rows.length === 0) {
    return {
      vendors: [],
      priceRange: null,
      shopMaxPriceVnd,
      ...(category === 'cpu' ? { sockets: [] } : { vramGb: [], aibBrands: [] }),
    };
  }

  const vendorsSet = new Set<ChipVendor>();
  const socketsSet = new Set<string>();
  const vramSet = new Set<number>();
  const aibSet = new Set<string>();

  let minPrice = Number.POSITIVE_INFINITY;
  let maxPrice = 0;

  for (const row of rows) {
    vendorsSet.add(row.vendor as ChipVendor);
    if (row.priceVnd < minPrice) minPrice = row.priceVnd;
    if (row.priceVnd > maxPrice) maxPrice = row.priceVnd;
    if (row.socket) socketsSet.add(row.socket);
    if (row.vramGb !== null) vramSet.add(row.vramGb);
    if (row.aibBrand) aibSet.add(row.aibBrand);
  }

  const vendors = [...vendorsSet].sort((a, b) => compareCategoryVendors(category, a, b));

  if (category === 'cpu') {
    return {
      vendors,
      priceRange: { min: minPrice, max: maxPrice },
      shopMaxPriceVnd,
      sockets: [...socketsSet].sort((a, b) => viCollator.compare(a, b)),
    };
  }

  return {
    vendors,
    priceRange: { min: minPrice, max: maxPrice },
    shopMaxPriceVnd,
    vramGb: [...vramSet].sort((a, b) => a - b),
    aibBrands: [...aibSet].sort((a, b) => viCollator.compare(a, b)),
  };
}

function buildVendorSortExpr(category: Category) {
  if (category === 'gpu') {
    return sql<number>`CASE ${storefrontProductsV.vendor}
      WHEN 'nvidia' THEN 0
      WHEN 'amd' THEN 1
      WHEN 'intel' THEN 2
      ELSE 3
    END`;
  }
  return asc(storefrontProductsV.vendor);
}

function buildSortOrder(sort: ProductListQuery['sort'], category: Category = 'cpu') {
  switch (sort) {
    case 'price_asc':
      return [asc(storefrontProductsV.priceVnd), asc(storefrontProductsV.id)];
    case 'price_desc':
      return [desc(storefrontProductsV.priceVnd), asc(storefrontProductsV.id)];
    case 'score_desc':
      return [
        desc(storefrontProductsV.normalizedScore),
        asc(storefrontProductsV.priceVnd),
        asc(storefrontProductsV.id),
      ];
    case 'default':
    default:
      return [
        buildVendorSortExpr(category),
        desc(storefrontProductsV.normalizedScore),
        asc(storefrontProductsV.priceVnd),
        asc(storefrontProductsV.id),
      ];
  }
}

async function queryCpuCardRows(
  whereClause: SQL | undefined,
  orderBy: ReturnType<typeof buildSortOrder>,
  limit: number,
  db: DbClient,
  offset = 0,
): Promise<ProductCard[]> {
  const rows = await db
    .select({
      id: storefrontProductsV.id,
      name: storefrontProductsV.name,
      priceVnd: storefrontProductsV.priceVnd,
      stockQuantity: storefrontProductsV.stockQuantity,
      ratingAvg: storefrontProductsV.ratingAvg,
      ratingCount: storefrontProductsV.ratingCount,
      imageUrl: storefrontProductsV.imageUrl,
      vendor: storefrontProductsV.vendor,
      passmarkRaw: storefrontProductsV.passmarkRaw,
      normalizedScore: storefrontProductsV.normalizedScore,
      coresTotal: cpuSpecs.coresTotal,
      threadsTotal: cpuSpecs.threadsTotal,
      boostClockGhz: cpuSpecs.boostClockGhz,
      socket: cpuSpecs.socket,
      tdpW: cpuSpecs.tdpW,
    })
    .from(storefrontProductsV)
    .innerJoin(cpuSpecs, eq(cpuSpecs.productId, storefrontProductsV.id))
    .where(whereClause)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);

  return rows.map((row) => ({
    id: row.id,
    category: 'cpu' as const,
    name: row.name,
    priceVnd: row.priceVnd,
    stockQuantity: row.stockQuantity,
    stockStatus: resolveStockStatus(row.stockQuantity),
    ratingAvg: row.ratingAvg !== null && row.ratingAvg !== undefined ? Number(row.ratingAvg) : null,
    ratingCount: row.ratingCount ?? 0,
    imageUrl: row.imageUrl,
    vendor: row.vendor as CpuVendor,
    aibBrand: null,
    isLimitedEdition: false,
    score: {
      raw: row.passmarkRaw,
      normalized: row.normalizedScore,
    },
    summary: buildCpuSummary(row),
  }));
}

async function queryGpuCardRows(
  whereClause: SQL | undefined,
  orderBy: ReturnType<typeof buildSortOrder>,
  limit: number,
  db: DbClient,
  offset = 0,
): Promise<ProductCard[]> {
  const rows = await db
    .select({
      id: storefrontProductsV.id,
      name: storefrontProductsV.name,
      priceVnd: storefrontProductsV.priceVnd,
      stockQuantity: storefrontProductsV.stockQuantity,
      ratingAvg: storefrontProductsV.ratingAvg,
      ratingCount: storefrontProductsV.ratingCount,
      imageUrl: storefrontProductsV.imageUrl,
      vendor: storefrontProductsV.vendor,
      aibBrand: storefrontProductsV.aibBrand,
      isLimitedEdition: storefrontProductsV.isLimitedEdition,
      passmarkRaw: storefrontProductsV.passmarkRaw,
      normalizedScore: storefrontProductsV.normalizedScore,
      vramGb: gpuSeries.vramGb,
      memoryType: gpuSeries.memoryType,
    })
    .from(storefrontProductsV)
    .innerJoin(gpuSeries, eq(gpuSeries.id, storefrontProductsV.seriesId))
    .where(whereClause)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);

  return rows.map((row) => ({
    id: row.id,
    category: 'gpu' as const,
    name: row.name,
    priceVnd: row.priceVnd,
    stockQuantity: row.stockQuantity,
    stockStatus: resolveStockStatus(row.stockQuantity),
    ratingAvg: row.ratingAvg !== null && row.ratingAvg !== undefined ? Number(row.ratingAvg) : null,
    ratingCount: row.ratingCount ?? 0,
    imageUrl: row.imageUrl,
    vendor: row.vendor as GpuVendor,
    aibBrand: row.aibBrand,
    isLimitedEdition: row.isLimitedEdition,
    score: {
      raw: row.passmarkRaw,
      normalized: row.normalizedScore,
    },
    summary: buildGpuSummary({
      vramGb: row.vramGb,
      memoryType: row.memoryType ?? '',
    }),
  }));
}

export async function listProducts(
  query: ProductListQuery,
  db: DbClient = getDb(),
): Promise<ProductListResponse> {
  const facetsPromise = computeCategoryFacets(query.category, db);

  const conditions = [eq(storefrontProductsV.category, query.category)];
  if (query.vendor?.length) {
    conditions.push(inArray(storefrontProductsV.vendor, query.vendor));
  }
  if (query.priceMin !== undefined) {
    conditions.push(gte(storefrontProductsV.priceVnd, query.priceMin));
  }
  if (query.priceMax !== undefined) {
    conditions.push(lte(storefrontProductsV.priceVnd, query.priceMax));
  }
  if (query.vramGb?.length) {
    conditions.push(inArray(storefrontProductsV.vramGb, query.vramGb));
  }
  if (query.aibBrand?.length) {
    conditions.push(inArray(storefrontProductsV.aibBrand, query.aibBrand));
  }
  if (query.socket?.length) {
    conditions.push(inArray(storefrontProductsV.socket, query.socket));
  }
  if (query.seriesId) {
    conditions.push(eq(storefrontProductsV.seriesId, query.seriesId));
  }
  if (query.limitedEdition === true) {
    conditions.push(eq(storefrontProductsV.isLimitedEdition, true));
  }
  if (query.q && query.q.trim().length > 0) {
    const pattern = `%${escapeIlikePattern(query.q.trim().toLowerCase())}%`;
    conditions.push(sql`${storefrontProductsV.searchText} ILIKE ${pattern}`);
  }

  const orderBy = buildSortOrder(query.sort, query.category);
  const whereClause = and(...conditions);
  const defaultPageSize =
    query.category === 'cpu' ? CPU_PER_BRAND_PAGE_SIZE : GPU_PAGE_SIZE;

  if (query.perVendor) {
    const pageSize = query.pageSize ?? defaultPageSize;
    const [facets, rawVendorCountRows] = await Promise.all([
      facetsPromise,
      db
        .select({
          vendor: storefrontProductsV.vendor,
          count: sql<number>`count(*)::int`,
        })
        .from(storefrontProductsV)
        .where(whereClause)
        .groupBy(storefrontProductsV.vendor)
        .orderBy(asc(storefrontProductsV.vendor)),
    ]);

    const vendorCountRows = [...rawVendorCountRows].sort((a, b) =>
      compareCategoryVendors(query.category, a.vendor, b.vendor),
    );

    const vendorTotals: Partial<Record<ChipVendor, number>> = {};
    let total = 0;
    for (const row of vendorCountRows) {
      vendorTotals[row.vendor as ChipVendor] = row.count;
      total += row.count;
    }

    const perVendorRows = await Promise.all(
      vendorCountRows
        .filter((row) => row.count > 0)
        .map((row) => {
          const vendorKey = row.vendor as ChipVendor;
          const totalPages = Math.max(1, Math.ceil(row.count / pageSize));
          const safePage = Math.min(Math.max(1, query.vendorPages?.[vendorKey] ?? 1), totalPages);
          const offset = (safePage - 1) * pageSize;
          const vendorWhere = whereClause
            ? and(whereClause, eq(storefrontProductsV.vendor, row.vendor))
            : eq(storefrontProductsV.vendor, row.vendor);
          return query.category === 'cpu'
            ? queryCpuCardRows(vendorWhere, orderBy, pageSize, db, offset)
            : queryGpuCardRows(vendorWhere, orderBy, pageSize, db, offset);
        }),
    );

    return {
      items: perVendorRows.flat(),
      facets,
      total,
      vendorTotals,
    };
  }

  if (query.page !== undefined || query.pageSize !== undefined) {
    const pageSize = query.pageSize ?? defaultPageSize;
    const [facets, [{ count: total }]] = await Promise.all([
      facetsPromise,
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(storefrontProductsV)
        .where(whereClause),
    ]);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(Math.max(1, query.page ?? 1), totalPages);
    const offset = (safePage - 1) * pageSize;

    const rows =
      query.category === 'cpu'
        ? await queryCpuCardRows(whereClause, orderBy, pageSize, db, offset)
        : await queryGpuCardRows(whereClause, orderBy, pageSize, db, offset);

    return {
      items: rows,
      facets,
      total,
      pagination: {
        page: safePage,
        pageSize,
        totalPages,
      },
    };
  }

  const [facets, rows] = await Promise.all([
    facetsPromise,
    query.category === 'cpu'
      ? queryCpuCardRows(whereClause, orderBy, CATALOG_MAX_RESULTS, db)
      : queryGpuCardRows(whereClause, orderBy, CATALOG_MAX_RESULTS, db),
  ]);

  return {
    items: rows,
    facets,
    total: rows.length,
  };
}

function orderCardsByIds(cards: ProductCard[], orderedIds: readonly string[]): ProductCard[] {
  const byId = new Map(cards.map((card) => [card.id, card]));
  return orderedIds.map((id) => byId.get(id)).filter((card): card is ProductCard => Boolean(card));
}

export async function getLandingShowcaseProducts(
  db: DbClient = getDb(),
): Promise<FeaturedProductsResponse> {
  const orderBy = buildSortOrder('default');
  const [cpuRows, gpuRows] = await Promise.all([
    queryCpuCardRows(
      and(
        eq(storefrontProductsV.category, 'cpu'),
        inArray(storefrontProductsV.id, [...LANDING_FEATURED_CPU_IDS]),
      ),
      orderBy,
      LANDING_FEATURED_CPU_IDS.length,
      db,
    ),
    queryGpuCardRows(
      and(
        eq(storefrontProductsV.category, 'gpu'),
        inArray(storefrontProductsV.id, [...LANDING_FEATURED_GPU_IDS]),
      ),
      orderBy,
      LANDING_FEATURED_GPU_IDS.length,
      db,
    ),
  ]);

  return {
    cpus: orderCardsByIds(cpuRows, LANDING_FEATURED_CPU_IDS),
    gpus: orderCardsByIds(gpuRows, LANDING_FEATURED_GPU_IDS),
  };
}

export async function getProductDetail(
  id: string,
  db: DbClient = getDb(),
): Promise<ProductDetail> {
  const [viewRow] = await db
    .select()
    .from(storefrontProductsV)
    .where(eq(storefrontProductsV.id, id))
    .limit(1);

  if (!viewRow) {
    throw new AppError('NOT_FOUND');
  }

  if (viewRow.category === 'cpu') {
    const [cpu] = await db
      .select()
      .from(cpuSpecs)
      .where(eq(cpuSpecs.productId, id))
      .limit(1);

    if (!cpu) {
      throw new AppError('NOT_FOUND');
    }

    const coresValue = formatCpuCoresThreads(
      cpu.coresTotal,
      cpu.threadsTotal,
      cpu.pCores,
      cpu.eCores,
    );

    const specGroups: SpecGroup[] = [
      {
        key: 'specs',
        title: 'Thông số kỹ thuật',
        items: [
          { key: 'architecture', label: 'Kiến trúc', value: cpu.architecture },
          { key: 'socket', label: 'Socket', value: cpu.socket },
          { key: 'processNode', label: 'Tiến trình', value: cpu.processNode },
          { key: 'coresThreads', label: 'Số nhân / luồng', value: coresValue },
          {
            key: 'baseClock',
            label: 'Xung nhịp cơ bản',
            value: `${formatViNumber(cpu.baseClockGhz, 2)} GHz`,
          },
          {
            key: 'boostClock',
            label: 'Xung nhịp boost',
            value: `${formatViNumber(cpu.boostClockGhz, 2)} GHz`,
          },
          { key: 'cache', label: 'Bộ nhớ đệm', value: cpu.cacheText },
          {
            key: 'tdp',
            label: 'Công suất tỏa nhiệt (TDP)',
            value: `${formatViNumber(cpu.tdpW)} W`,
          },
          {
            key: 'psuPower',
            label: 'Công suất tối đa tham chiếu (PSU)',
            value: `${formatViNumber(cpu.psuPowerW)} W`,
          },
          { key: 'ramSupport', label: 'Chuẩn RAM hỗ trợ', value: cpu.ramSupport },
        ],
      },
    ];

    return {
      id: viewRow.id,
      category: 'cpu',
      name: viewRow.name,
      priceVnd: viewRow.priceVnd,
      stockQuantity: viewRow.stockQuantity,
      stockStatus: resolveStockStatus(viewRow.stockQuantity),
      ratingAvg:
        viewRow.ratingAvg !== null && viewRow.ratingAvg !== undefined
          ? Number(viewRow.ratingAvg)
          : null,
      ratingCount: viewRow.ratingCount ?? 0,
      imageUrl: viewRow.imageUrl,
      vendor: cpu.vendor,
      aibBrand: null,
      isLimitedEdition: false,
      warrantyMonths: WARRANTY_MONTHS,
      packaging: PACKAGING_DEFAULT,
      score: {
        raw: cpu.passmarkRaw,
        normalized: viewRow.normalizedScore,
        source: cpu.passmarkSource,
      },
      summary: buildCpuSummary(cpu),
      specGroups,
      series: null,
      psuPrefill: { cpu: `store:${viewRow.id}` },
    };
  }

  const [gpuJoin] = await db
    .select({
      variant: gpuVariants,
      series: gpuSeries,
    })
    .from(gpuVariants)
    .innerJoin(gpuSeries, eq(gpuSeries.id, gpuVariants.seriesId))
    .where(and(eq(gpuVariants.productId, id), isNull(gpuSeries.deletedAt)))
    .limit(1);

  if (!gpuJoin) {
    throw new AppError('NOT_FOUND');
  }

  const { variant, series } = gpuJoin;
  const coresLabel = resolveSingleGpuCoresLabel(series.vendor);

  const specGroups: SpecGroup[] = [
    {
      key: 'specs',
      title: 'Thông số kỹ thuật',
      items: [
        { key: 'vram', label: 'Dung lượng VRAM', value: `${formatViNumber(series.vramGb)} GB` },
        { key: 'cores', label: coresLabel, value: formatViNumber(series.cores ?? 0) },
        { key: 'tbp', label: 'Công suất tiêu thụ (TBP)', value: `${formatViNumber(series.tbpW)} W` },
        {
          key: 'baseClock',
          label: 'Xung nhịp cơ bản',
          value: `${formatViNumber(series.baseClockMhz ?? 0)} MHz`,
        },
        {
          key: 'boostClock',
          label: 'Xung nhịp boost',
          value: `${formatViNumber(series.boostClockMhz ?? 0)} MHz`,
        },
        { key: 'memoryType', label: 'Loại bộ nhớ', value: series.memoryType ?? '' },
        {
          key: 'busWidth',
          label: 'Độ rộng bus bộ nhớ',
          value: `${formatViNumber(series.busWidthBit ?? 0)} bit`,
        },
      ],
    },
    {
      key: 'physical',
      title: 'Kích thước vật lý',
      items: [
        { key: 'lengthMm', label: 'Chiều dài card', value: `${formatViNumber(variant.lengthMm)} mm` },
        {
          key: 'slotThickness',
          label: 'Độ dày',
          value: `${formatViNumber(variant.slotThickness, 1)} slot`,
        },
      ],
    },
    {
      key: 'outputs',
      title: 'Cổng xuất hình',
      items: [
        { key: 'hdmiCount', label: 'Cổng HDMI', value: String(variant.hdmiCount) },
        { key: 'dpCount', label: 'Cổng DisplayPort', value: String(variant.dpCount) },
      ],
    },
  ];

  return {
    id: viewRow.id,
    category: 'gpu',
    name: viewRow.name,
    priceVnd: viewRow.priceVnd,
    stockQuantity: viewRow.stockQuantity,
    stockStatus: resolveStockStatus(viewRow.stockQuantity),
    ratingAvg:
      viewRow.ratingAvg !== null && viewRow.ratingAvg !== undefined
        ? Number(viewRow.ratingAvg)
        : null,
    ratingCount: viewRow.ratingCount ?? 0,
    imageUrl: viewRow.imageUrl,
    vendor: series.vendor,
    aibBrand: variant.aibBrand,
    isLimitedEdition: variant.isLimitedEdition,
    warrantyMonths: WARRANTY_MONTHS,
    packaging: PACKAGING_DEFAULT,
    score: {
      raw: series.passmarkRaw ?? viewRow.passmarkRaw,
      normalized: viewRow.normalizedScore,
      source: series.passmarkSource ?? 'PassMark',
    },
    summary: buildGpuSummary({
      vramGb: series.vramGb,
      memoryType: series.memoryType ?? '',
    }),
    specGroups,
    series: { id: series.id, name: series.name },
    psuPrefill: { gpu: series.id },
  };
}
