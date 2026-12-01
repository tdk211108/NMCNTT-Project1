import 'server-only';

import { and, eq, isNull } from 'drizzle-orm';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type {
  Category,
  CpuVendor,
  GpuVendor,
  UpgradeCpuOption,
  UpgradeCurrentSummary,
  UpgradeGpuOption,
  UpgradeOptionsResponse,
  UpgradeQuery,
  UpgradeResponse,
} from '@/shared/types';
import { getDb, type DbClient } from '../db/client';
import { cpuSpecs, gpuSeries, gpuVariants, legacyCpus } from '../db/schema';
import { storefrontProductsV } from '../db/views';
import { pickBetterRepresentativeGpu } from '../domain/format';
import { recommendCpuUpgrades, recommendGpuUpgrades } from '../domain/upgrade-advisor';
import { AppError } from '../http/errors';
import {
  LEGACY_CPU_PREFIX,
  loadHardwareSelectorRows,
  parsePrefixedCpuId,
  STORE_CPU_PREFIX,
} from './hardware-options';

/**
 * Lists retail and legacy CPU/GPU options for the Upgrade Advisor selector,
 * keeping store/legacy IDs aligned with PSU Estimator and exposing `hasPassmark`.
 */
export async function getUpgradeOptions(
  category?: Category,
  db: DbClient = getDb(),
): Promise<UpgradeOptionsResponse> {
  const rows = await loadHardwareSelectorRows(db, {
    loadCpus: !category || category === 'cpu',
    loadGpus: !category || category === 'gpu',
  });

  const cpus: UpgradeCpuOption[] = [
    ...rows.retailCpus.map((r) => ({
      id: `${STORE_CPU_PREFIX}${r.id}`,
      name: r.name,
      vendor: r.vendor,
      source: 'store' as const,
      socket: r.socket,
      hasPassmark: true,
    })),
    ...rows.legacyCpus.map((r) => ({
      id: `${LEGACY_CPU_PREFIX}${r.id}`,
      name: r.name,
      vendor: r.vendor,
      source: 'legacy' as const,
      socket: r.socket,
      hasPassmark: r.passmarkRaw !== null,
    })),
  ];

  const gpus: UpgradeGpuOption[] = [
    ...rows.retailGpus.map((r) => ({
      id: r.id,
      name: r.name,
      vendor: r.vendor,
      source: 'store' as const,
      vramGb: r.vramGb,
      hasPassmark: r.passmarkRaw !== null,
    })),
    ...rows.legacyGpus.map((r) => ({
      id: r.id,
      name: r.name,
      vendor: r.vendor,
      source: 'legacy' as const,
      vramGb: r.vramGb,
      hasPassmark: r.passmarkRaw !== null,
    })),
  ];

  return { cpus, gpus };
}

async function resolveCurrentLegacyCpu(
  currentId: string,
  legacyId: string,
  db: DbClient,
): Promise<UpgradeCurrentSummary | null> {
  const [row] = await db
    .select()
    .from(legacyCpus)
    .where(and(eq(legacyCpus.id, legacyId), isNull(legacyCpus.deletedAt)))
    .limit(1);

  if (!row) return null;
  return {
    id: currentId,
    retailProductId: null,
    category: 'cpu',
    source: 'legacy',
    name: row.name,
    vendor: row.vendor,
    socket: row.socket,
    coresTotal: row.coresTotal,
    threadsTotal: row.threadsTotal,
    psuPowerW: row.psuPowerW,
    ramSupport: null,
    vramGb: null,
    tbpW: null,
    passmarkRaw: row.passmarkRaw,
    normalizedScore: null,
    hasPassmark: row.passmarkRaw !== null,
  };
}

function buildCurrentGpu(
  series: Pick<typeof gpuSeries.$inferSelect, 'id' | 'name' | 'vendor' | 'vramGb' | 'tbpW' | 'passmarkRaw'>,
  representative?: { id: string; normalizedScore: number | null },
): UpgradeCurrentSummary {
  return {
    id: series.id,
    retailProductId: representative?.id ?? null,
    category: 'gpu',
    source: representative ? 'store' : 'legacy',
    name: series.name,
    vendor: series.vendor,
    socket: null,
    coresTotal: null,
    threadsTotal: null,
    psuPowerW: null,
    ramSupport: null,
    vramGb: series.vramGb,
    tbpW: series.tbpW,
    passmarkRaw: series.passmarkRaw,
    normalizedScore: representative?.normalizedScore ?? null,
    hasPassmark: series.passmarkRaw !== null,
  };
}

async function resolveCurrentLegacyGpu(
  seriesId: string,
  db: DbClient,
): Promise<UpgradeCurrentSummary | null> {
  const [series] = await db
    .select()
    .from(gpuSeries)
    .where(and(eq(gpuSeries.id, seriesId), eq(gpuSeries.kind, 'legacy'), isNull(gpuSeries.deletedAt)))
    .limit(1);

  return series ? buildCurrentGpu(series) : null;
}

/**
 * Resolves the user's current hardware (store or legacy), evaluates all eligible
 * active retail upgrades via pure domain logic, and returns grouped recommendations + warnings.
 */
export async function getUpgradeRecommendations(
  query: UpgradeQuery,
  db: DbClient = getDb(),
): Promise<UpgradeResponse> {
  const notes: string[] = [
    VI_MESSAGES.tools.disclaimers.passmark,
    VI_MESSAGES.tools.disclaimers.upgrade,
  ];

  if (query.category === 'cpu') {
    const parsed = parsePrefixedCpuId(query.current);
    const [legacyCurrent, candidateRows] = await Promise.all([
      parsed?.source === 'legacy'
        ? resolveCurrentLegacyCpu(query.current, parsed.legacyId, db)
        : null,
      db
        .select({
          id: storefrontProductsV.id,
          name: storefrontProductsV.name,
          vendor: storefrontProductsV.vendor,
          priceVnd: storefrontProductsV.priceVnd,
          imageUrl: storefrontProductsV.imageUrl,
          socket: cpuSpecs.socket,
          coresTotal: cpuSpecs.coresTotal,
          threadsTotal: cpuSpecs.threadsTotal,
          psuPowerW: cpuSpecs.psuPowerW,
          ramSupport: cpuSpecs.ramSupport,
          passmarkRaw: storefrontProductsV.passmarkRaw,
          normalizedScore: storefrontProductsV.normalizedScore,
        })
        .from(storefrontProductsV)
        .innerJoin(cpuSpecs, eq(cpuSpecs.productId, storefrontProductsV.id))
        .where(eq(storefrontProductsV.category, 'cpu')),
    ]);

    const retailCurrent = parsed?.source === 'store'
      ? candidateRows.find((row) => row.id === parsed.productId)
      : undefined;
    const current: UpgradeCurrentSummary | null = retailCurrent
      ? {
          id: query.current,
          retailProductId: retailCurrent.id,
          category: 'cpu',
          source: 'store',
          name: retailCurrent.name,
          vendor: retailCurrent.vendor as CpuVendor,
          socket: retailCurrent.socket,
          coresTotal: retailCurrent.coresTotal,
          threadsTotal: retailCurrent.threadsTotal,
          psuPowerW: retailCurrent.psuPowerW,
          ramSupport: retailCurrent.ramSupport,
          vramGb: null,
          tbpW: null,
          passmarkRaw: retailCurrent.passmarkRaw,
          normalizedScore: retailCurrent.normalizedScore,
          hasPassmark: true,
        }
      : legacyCurrent;

    if (!current) {
      throw new AppError('NOT_FOUND');
    }

    if (!current.hasPassmark) {
      notes.unshift(VI_MESSAGES.tools.upgrade.missingPassmarkNote);
    }

    const result = recommendCpuUpgrades({
      current,
      candidates: candidateRows.map((row) => ({
        ...row,
        vendor: row.vendor as CpuVendor,
      })),
      budgetVnd: query.budgetVnd,
      sameSocketOnly: query.sameSocketOnly,
      vendor: query.vendor as CpuVendor[] | undefined,
      sort: query.sort,
    });

    return {
      category: 'cpu',
      current,
      hasSameSocketInCatalog: result.hasSameSocketInCatalog,
      isTopTier: result.isTopTier,
      minUpgradePriceVnd: result.minUpgradePriceVnd,
      sameSocketCpus: result.sameSocketCpus,
      platformSwapCpus: result.platformSwapCpus,
      gpus: [],
      notes,
    };
  }

  const variantRows = await db
    .select({
      id: storefrontProductsV.id,
      seriesId: gpuSeries.id,
      seriesName: gpuSeries.name,
      name: storefrontProductsV.name,
      aibBrand: gpuVariants.aibBrand,
      isLimitedEdition: gpuVariants.isLimitedEdition,
      vendor: gpuSeries.vendor,
      priceVnd: storefrontProductsV.priceVnd,
      imageUrl: storefrontProductsV.imageUrl,
      vramGb: gpuSeries.vramGb,
      tbpW: gpuSeries.tbpW,
      lengthMm: gpuVariants.lengthMm,
      slotThickness: gpuVariants.slotThickness,
      passmarkRaw: storefrontProductsV.passmarkRaw,
      normalizedScore: storefrontProductsV.normalizedScore,
    })
    .from(storefrontProductsV)
    .innerJoin(gpuVariants, eq(gpuVariants.productId, storefrontProductsV.id))
    .innerJoin(gpuSeries, eq(gpuSeries.id, gpuVariants.seriesId))
    .where(eq(storefrontProductsV.category, 'gpu'));

  const currentVariants = variantRows.filter((row) => row.seriesId === query.current);
  const bestRep = currentVariants.length > 0
    ? currentVariants.reduce((best, row) => pickBetterRepresentativeGpu(best, row))
    : null;
  const current = bestRep
    ? buildCurrentGpu(
        {
          id: bestRep.seriesId,
          name: bestRep.seriesName,
          vendor: bestRep.vendor,
          vramGb: bestRep.vramGb,
          tbpW: bestRep.tbpW,
          passmarkRaw: bestRep.passmarkRaw,
        },
        bestRep,
      )
    : await resolveCurrentLegacyGpu(query.current, db);

  if (!current) {
    throw new AppError('NOT_FOUND');
  }

  if (!current.hasPassmark) {
    notes.unshift(VI_MESSAGES.tools.upgrade.missingPassmarkNote);
  }

  const result = recommendGpuUpgrades({
    current,
    variants: variantRows,
    budgetVnd: query.budgetVnd,
    vendor: query.vendor as GpuVendor[] | undefined,
    sort: query.sort,
  });

  return {
    category: 'gpu',
    current,
    hasSameSocketInCatalog: false,
    isTopTier: result.isTopTier,
    minUpgradePriceVnd: result.minUpgradePriceVnd,
    sameSocketCpus: [],
    platformSwapCpus: [],
    gpus: result.gpus,
    notes,
  };
}
