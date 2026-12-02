import { AppError } from '@/server/http/errors';
import { jsonWithHeaders, withHandler } from '@/server/http/handler';
import { getCustomerVoucherHub } from '@/server/services/voucher.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withHandler({ requireAuth: true }, async (_request, _context, session) => {
  if (session.role !== 'customer') {
    throw new AppError('FORBIDDEN');
  }
  const hub = await getCustomerVoucherHub(session.id);
  return jsonWithHeaders(hub);
});
