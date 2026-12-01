import { NextResponse } from 'next/server';
import { productIdSchema } from '@/shared/schemas';
import { AppError } from '@/server/http/errors';
import { jsonWithHeaders, parseJsonBody, withHandler } from '@/server/http/handler';
import {
  softDeleteAdminProduct,
  updateAdminProduct,
} from '@/server/services/admin-products.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withHandler<{ params: Promise<{ id: string }> }>(
  { requireAdmin: true, requireSameOrigin: true },
  async (request, context) => {
    const { id } = await context.params;
    const validId = productIdSchema.safeParse(id);
    if (!validId.success) {
      throw new AppError('NOT_FOUND');
    }

    // Capture body errors before opening a transaction and prioritize product existence.
    const readPatch = await parseJsonBody(request).then(
      (body) => () => body,
      (error: unknown) => () => { throw error; },
    );
    const updated = await updateAdminProduct(validId.data, readPatch);
    return jsonWithHeaders(updated);
  },
);

export const DELETE = withHandler<{ params: Promise<{ id: string }> }>(
  { requireAdmin: true, requireSameOrigin: true },
  async (_request, context) => {
    const { id } = await context.params;
    const validId = productIdSchema.safeParse(id);
    if (!validId.success) {
      throw new AppError('NOT_FOUND');
    }
    await softDeleteAdminProduct(validId.data);
    return new NextResponse(null, {
      status: 204,
      headers: { 'Cache-Control': 'no-store' },
    });
  },
);
