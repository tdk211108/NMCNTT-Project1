import { jsonWithHeaders, parseJsonBody, withHandler } from '@/server/http/handler';
import { getClientIpHash } from '@/server/security/client-ip';
import { lookupOrder } from '@/server/services/order.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withHandler({}, async (request) => {
  const rawBody = await parseJsonBody(request);
  const ipHash = getClientIpHash(request);
  const result = await lookupOrder(rawBody, ipHash);
  return jsonWithHeaders(result);
});
