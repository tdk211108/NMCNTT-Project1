import { jsonWithHeaders, withHandler } from '@/server/http/handler';
import { getUserProfile } from '@/server/services/profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withHandler({ requireCustomer: true }, async (_request, _context, session) => {
  const profile = await getUserProfile(session.id);
  return jsonWithHeaders(profile);
});
