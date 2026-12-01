import type { QueryClient } from '@tanstack/react-query';
import { showToast } from '@/components/ui/toast-store';
import { AUTH_SESSION_QUERY_KEY, useAuthUiStore } from '@/features/auth/useAuthSession';
import { ApiClientError, apiFetch } from '@/lib/api-client';
import { VI_MESSAGES } from '@/shared/messages/vi';

export function handleAdminApiError(
  error: unknown,
  queryClient: QueryClient,
): void {
  if (error instanceof ApiClientError && error.code === 'UNAUTHORIZED') {
    void queryClient.invalidateQueries({ queryKey: AUTH_SESSION_QUERY_KEY });
    useAuthUiStore.getState().openAuthModal({ tab: 'login' });
    showToast(VI_MESSAGES.admin.loginRequiredNotice, 'warning');
    return;
  }
  showToast(
    error instanceof Error ? error.message : VI_MESSAGES.common.unexpectedError,
    'error',
  );
}

export async function adminApiFetch<T>(queryClient: QueryClient, url: string): Promise<T> {
  try {
    return await apiFetch<T>(url);
  } catch (error) {
    handleAdminApiError(error, queryClient);
    throw error;
  }
}

export async function invalidateAdminCatalogCaches(queryClient: QueryClient): Promise<void> {
  const queryKeys = [
    ['admin', 'products'],
    ['admin', 'gpu-series'],
    ['admin', 'legacy-cpus'],
    ['admin', 'dashboard'],
    ['products'],
    ['psu'],
    ['upgrade'],
    ['combo'],
    ['compare'],
    ['perf-per-price'],
    ['search'],
  ];
  await Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}
