import { cartQuoteRequestSchema } from '@/shared/schemas';
import { getSessionUser } from '@/server/auth/session';
import { jsonWithHeaders, parseJsonBody, withHandler } from '@/server/http/handler';
import { assertCartEnvelope } from '@/server/http/route-helpers';
import { quoteCart } from '@/server/services/cart.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withHandler({}, async (request) => {
  const body = await parseJsonBody(request);
  assertCartEnvelope(body, { allowEmpty: true });
  const { items, voucherId } = cartQuoteRequestSchema.parse(body);
  const session = await getSessionUser(request);
  const userId = session?.role === 'customer' ? session.id : null;
  const quote = await quoteCart(items, undefined, {
    voucherId: voucherId ?? null,
    userId,
  });
  return jsonWithHeaders(quote);
});
