import { ackVoucherNotificationsSchema } from '@/shared/schemas';
import { AppError } from '@/server/http/errors';
import { jsonWithHeaders, parseJsonBody, withHandler } from '@/server/http/handler';
import { acknowledgeGiftVouchers } from '@/server/services/voucher.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withHandler(
  { requireAuth: true, requireSameOrigin: true },
  async (request, _context, session) => {
    if (session.role !== 'customer') {
      throw new AppError('FORBIDDEN');
    }
    const body = await parseJsonBody(request);
    const parsed = ackVoucherNotificationsSchema.parse(body);
    await acknowledgeGiftVouchers(session.id, parsed.voucherIds);
    return jsonWithHeaders({ ok: true });
  },
);
