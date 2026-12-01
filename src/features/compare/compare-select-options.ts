import type { SearchableSelectGroup, SearchableSelectOption } from '@/components/ui/SearchableSelect';
import type { CartStoredItem } from '@/features/cart/store';
import { formatVnd } from '@/lib/format';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type { Category, ProductCard } from '@/shared/types';

export interface BuildCompareSelectGroupsInput {
  cpus: readonly ProductCard[];
  gpus: readonly ProductCard[];
  lockedCategory: Category | null;
  currentId: string;
  otherSelected: ReadonlySet<string>;
  cartProductIds: readonly string[];
}

/**
 * Returns unique cart product IDs ordered newest-added first (`addedAt` desc, array index desc tie-breaker).
 */
export function getCartProductIdsNewestFirst(
  cartItems: readonly Pick<CartStoredItem, 'productId' | 'addedAt'>[],
): string[] {
  const ranked = cartItems
    .map((item, index) => ({
      productId: item.productId,
      index,
      addedAtMs: Date.parse(item.addedAt),
    }))
    .sort((a, b) => {
      const aValid = Number.isFinite(a.addedAtMs);
      const bValid = Number.isFinite(b.addedAtMs);
      if (aValid && bValid && a.addedAtMs !== b.addedAtMs) {
        return b.addedAtMs - a.addedAtMs;
      }
      if (aValid !== bValid) {
        return bValid ? 1 : -1;
      }
      return b.index - a.index;
    });

  const seen = new Set<string>();
  const orderedIds: string[] = [];
  for (const entry of ranked) {
    if (!seen.has(entry.productId)) {
      seen.add(entry.productId);
      orderedIds.push(entry.productId);
    }
  }
  return orderedIds;
}

function prioritizeInCart(
  items: readonly ProductCard[],
  cartRank: ReadonlyMap<string, number>,
): ProductCard[] {
  if (cartRank.size === 0 || items.length === 0) {
    return [...items];
  }
  const inCart: ProductCard[] = [];
  const rest: ProductCard[] = [];
  for (const item of items) {
    if (cartRank.has(item.id)) {
      inCart.push(item);
    } else {
      rest.push(item);
    }
  }
  inCart.sort((a, b) => (cartRank.get(a.id) ?? 0) - (cartRank.get(b.id) ?? 0));
  return [...inCart, ...rest];
}

function toCompareOption(
  item: ProductCard,
  inCart: boolean,
): SearchableSelectOption {
  const isGpu = item.category === 'gpu';
  return {
    value: item.id,
    label: item.name,
    badge: inCart ? VI_MESSAGES.tools.compare.inCartBadge : undefined,
    meta: isGpu
      ? `${item.vendor.toUpperCase()}${item.aibBrand ? ` / ${item.aibBrand}` : ''} | ${formatVnd(item.priceVnd)}`
      : `${item.vendor.toUpperCase()} | ${formatVnd(item.priceVnd)}`,
    keywords: isGpu ? `${item.vendor} ${item.aibBrand ?? ''}` : item.vendor,
  };
}

/**
 * Builds grouped Compare dropdown options with cart items pushed to the top of each category group.
 */
export function buildCompareSelectGroups({
  cpus,
  gpus,
  lockedCategory,
  currentId,
  otherSelected,
  cartProductIds,
}: BuildCompareSelectGroupsInput): SearchableSelectGroup[] {
  const cartRank = new Map<string, number>();
  cartProductIds.forEach((id, index) => {
    if (!cartRank.has(id)) {
      cartRank.set(id, index);
    }
  });

  const filteredCpus =
    lockedCategory === 'gpu'
      ? []
      : cpus.filter((cpu) => !otherSelected.has(cpu.id) || cpu.id === currentId);
  const filteredGpus =
    lockedCategory === 'cpu'
      ? []
      : gpus.filter((gpu) => !otherSelected.has(gpu.id) || gpu.id === currentId);

  const orderedCpus = prioritizeInCart(filteredCpus, cartRank);
  const orderedGpus = prioritizeInCart(filteredGpus, cartRank);

  const cpuGroup: SearchableSelectGroup | null =
    orderedCpus.length > 0
      ? {
          id: 'cpu',
          label: VI_MESSAGES.tools.compare.cpuGroupLabel,
          options: orderedCpus.map((cpu) => toCompareOption(cpu, cartRank.has(cpu.id))),
        }
      : null;

  const gpuGroup: SearchableSelectGroup | null =
    orderedGpus.length > 0
      ? {
          id: 'gpu',
          label: VI_MESSAGES.tools.compare.gpuGroupLabel,
          options: orderedGpus.map((gpu) => toCompareOption(gpu, cartRank.has(gpu.id))),
        }
      : null;

  const hasVisibleCartCpu = orderedCpus.some((cpu) => cartRank.has(cpu.id));
  const hasVisibleCartGpu = orderedGpus.some((gpu) => cartRank.has(gpu.id));
  const promoteGpuGroup = lockedCategory === null && hasVisibleCartGpu && !hasVisibleCartCpu;

  const orderedGroups = promoteGpuGroup ? [gpuGroup, cpuGroup] : [cpuGroup, gpuGroup];
  return orderedGroups.filter((group): group is SearchableSelectGroup => group !== null);
}
