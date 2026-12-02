import { adminCreateVoucherSchema } from '@/shared/schemas';
import { jsonWithHeaders, parseJsonBody, withHandler } from '@/server/http/handler';
import { createAdminGiftVoucher, listAdminVouchersAndUsers } from '@/server/services/voucher.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withHandler({ requireAdmin: true }, async () => {
  const data = await listAdminVouchersAndUsers();
  return jsonWithHeaders(data);
});

export const POST = withHandler(
  { requireAdmin: true, requireSameOrigin: true },
  async (request) => {
    const body = await parseJsonBody(request);
    const parsed = adminCreateVoucherSchema.parse(body);
    const created = await createAdminGiftVoucher(parsed);
    return jsonWithHeaders(created, { status: 201 });
  },
);
