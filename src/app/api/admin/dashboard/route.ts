import { adminDashboardQuerySchema } from '@/shared/schemas';
import { jsonWithHeaders, withHandler } from '@/server/http/handler';
import { getAdminMonthlyDashboardStats } from '@/server/services/admin-order.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withHandler({ requireAdmin: true }, async (request) => {
  const { month } = adminDashboardQuerySchema.parse({
    month: request.nextUrl.searchParams.get('month') ?? undefined,
  });
  const stats = await getAdminMonthlyDashboardStats(undefined, undefined, month);
  return jsonWithHeaders(stats);
});
