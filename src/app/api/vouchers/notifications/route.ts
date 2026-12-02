import { jsonWithHeaders, withHandler } from '@/server/http/handler';
import { listUnnotifiedGiftVouchers } from '@/server/services/voucher.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withHandler({ requireAuth: true }, async (_request, _context, session) => {
  if (session.role !== 'customer') {
    return jsonWithHeaders({ items: [] });
  }
  const items = await listUnnotifiedGiftVouchers(session.id);
  return jsonWithHeaders({ items });
});
