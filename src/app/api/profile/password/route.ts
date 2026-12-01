import { jsonWithHeaders, parseJsonBody, withHandler } from '@/server/http/handler';
import { getClientIpHash } from '@/server/security/client-ip';
import { changeCustomerPassword } from '@/server/services/auth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withHandler(
  { requireCustomer: true, requireSameOrigin: true },
  async (request, _context, session) => {
    const body = await parseJsonBody(request);
    const ipHash = getClientIpHash(request);
    await changeCustomerPassword(session.id, body, ipHash);
    return jsonWithHeaders({ ok: true }, { status: 200 });
  },
);
