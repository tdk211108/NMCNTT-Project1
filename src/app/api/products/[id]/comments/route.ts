import { createProductCommentSchema, productIdSchema } from '@/shared/schemas';
import { getSessionUser } from '@/server/auth/session';
import { AppError } from '@/server/http/errors';
import { jsonWithHeaders, parseJsonBody, withHandler } from '@/server/http/handler';
import { createProductComment, listProductComments } from '@/server/services/comment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withHandler<{ params: Promise<{ id: string }> }>(
  {},
  async (request, context) => {
    const { id } = await context.params;
    const parsedId = productIdSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError('NOT_FOUND');
    }
    const session = await getSessionUser(request);
    const data = await listProductComments(parsedId.data, session);
    return jsonWithHeaders(data);
  },
);

export const POST = withHandler<{ params: Promise<{ id: string }> }>(
  { requireAuth: true, requireSameOrigin: true },
  async (request, context, session) => {
    const { id } = await context.params;
    const parsedId = productIdSchema.safeParse(id);
    if (!parsedId.success) {
      throw new AppError('NOT_FOUND');
    }
    const body = await parseJsonBody(request);
    const input = createProductCommentSchema.parse(body);
    const created = await createProductComment(parsedId.data, input, session);
    return jsonWithHeaders(created, { status: 201 });
  },
);
