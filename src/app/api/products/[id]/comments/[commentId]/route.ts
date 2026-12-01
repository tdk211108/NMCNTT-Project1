import { commentIdSchema, productIdSchema } from '@/shared/schemas';
import { AppError } from '@/server/http/errors';
import { jsonWithHeaders, withHandler } from '@/server/http/handler';
import { deleteProductComment } from '@/server/services/comment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = withHandler<{ params: Promise<{ id: string; commentId: string }> }>(
  { requireAuth: true, requireSameOrigin: true },
  async (_request, context, session) => {
    const { id, commentId } = await context.params;
    const parsedProductId = productIdSchema.safeParse(id);
    const parsedCommentId = commentIdSchema.safeParse(commentId);
    if (!parsedProductId.success || !parsedCommentId.success) {
      throw new AppError('NOT_FOUND');
    }
    const result = await deleteProductComment(
      parsedProductId.data,
      parsedCommentId.data,
      session,
    );
    return jsonWithHeaders(result);
  },
);
