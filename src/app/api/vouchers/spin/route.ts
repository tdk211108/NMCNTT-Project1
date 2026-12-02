import { AppError } from '@/server/http/errors';
import { jsonWithHeaders, withHandler } from '@/server/http/handler';
import { spinLuckyWheel } from '@/server/services/voucher.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withHandler(
  { requireAuth: true, requireSameOrigin: true },
  async (_request, _context, session) => {
    if (session.role !== 'customer') {
      throw new AppError('FORBIDDEN');
    }
    const result = await spinLuckyWheel(session.id);
    return jsonWithHeaders(result, { status: 201 });
  },
);
