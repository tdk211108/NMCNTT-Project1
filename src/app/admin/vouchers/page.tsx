'use client';

import { AdminVouchersView } from '@/features/admin/components/AdminVouchersView';
import { useAdminVouchersController } from '@/features/admin/useAdminVouchersController';

export default function AdminVouchersPage() {
  const vm = useAdminVouchersController();
  return <AdminVouchersView {...vm} />;
}
