'use client';

import { ProductCommentsSection } from './ProductCommentsSection';
import { ProductDetailView } from './ProductDetailView';
import { useProductCommentsController } from '../useProductCommentsController';
import { useProductDetailController } from '../useProductDetailController';

export function ProductDetailClient({ id }: { id: string }) {
  const vm = useProductDetailController(id);
  const commentsVm = useProductCommentsController(id, Boolean(vm.state.detail));
  return (
    <ProductDetailView
      {...vm}
      commentsSlot={vm.state.detail ? <ProductCommentsSection {...commentsVm} /> : null}
    />
  );
}
