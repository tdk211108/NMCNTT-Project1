'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { adminCreateVoucherSchema } from '@/shared/schemas';
import type { AdminVoucherListResponse, AdminVoucherRow } from '@/shared/types';
import { apiFetch } from '@/lib/api-client';
import { adminApiFetch, handleAdminApiError } from './admin-error';

export function useAdminVouchersController() {
  const queryClient = useQueryClient();

  const [userId, setUserId] = useState('');
  const [discountPercentInput, setDiscountPercentInput] = useState('10');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [userError, setUserError] = useState<string | undefined>(undefined);
  const [percentError, setPercentError] = useState<string | undefined>(undefined);
  const [titleError, setTitleError] = useState<string | undefined>(undefined);

  const listQuery = useQuery({
    queryKey: ['admin', 'vouchers'],
    queryFn: () => adminApiFetch<AdminVoucherListResponse>(queryClient, '/api/admin/vouchers'),
  });

  const createMutation = useMutation({
    mutationFn: (payload: {
      userId: string;
      discountPercent: number;
      title?: string;
      note?: string;
    }) =>
      apiFetch<AdminVoucherRow>('/api/admin/vouchers', {
        method: 'POST',
        json: payload,
      }),
    onSuccess: async () => {
      showToast(VI_MESSAGES.admin.vouchers.sendSuccessToast, 'success');
      setDiscountPercentInput('10');
      setTitle('');
      setNote('');
      setUserError(undefined);
      setPercentError(undefined);
      setTitleError(undefined);
      await queryClient.invalidateQueries({ queryKey: ['admin', 'vouchers'] });
    },
    onError: (error) => {
      handleAdminApiError(error, queryClient);
    },
  });

  function onSubmit() {
    setUserError(undefined);
    setPercentError(undefined);
    setTitleError(undefined);

    const parsedPercent = Number(discountPercentInput.trim());
    const trimmedTitle = title.trim();
    const trimmedNote = note.trim();

    if (!userId) {
      setUserError(VI_MESSAGES.admin.vouchers.selectUserPlaceholder);
      return;
    }

    if (!Number.isInteger(parsedPercent) || parsedPercent < 1 || parsedPercent > 100) {
      setPercentError('Mức giảm giá phải là số nguyên từ 1 đến 100.');
      return;
    }

    if (trimmedTitle.length === 1 || trimmedTitle.length > 120) {
      setTitleError('Tiêu đề voucher phải từ 2 đến 120 ký tự hoặc để trống.');
      return;
    }

    const payload = {
      userId,
      discountPercent: parsedPercent,
      ...(trimmedTitle ? { title: trimmedTitle } : {}),
      ...(trimmedNote ? { note: trimmedNote } : {}),
    };

    const validated = adminCreateVoucherSchema.safeParse(payload);
    if (!validated.success) {
      showToast(VI_MESSAGES.common.unexpectedError, 'error');
      return;
    }

    createMutation.mutate(validated.data);
  }

  return {
    state: {
      users: listQuery.data?.users ?? [],
      vouchers: listQuery.data?.vouchers ?? [],
      isLoading: listQuery.isLoading,
      errorMessage: listQuery.error?.message ?? null,
      userId,
      discountPercentInput,
      title,
      note,
      userError,
      percentError,
      titleError,
      isSubmitting: createMutation.isPending,
    },
    actions: {
      onChangeUserId: (nextUserId: string) => {
        setUserId(nextUserId);
        setUserError(undefined);
      },
      onChangeDiscountPercent: (value: string) => {
        setDiscountPercentInput(value);
        setPercentError(undefined);
      },
      onChangeTitle: (value: string) => {
        setTitle(value);
        setTitleError(undefined);
      },
      onChangeNote: (value: string) => {
        setNote(value);
      },
      onSubmit,
    },
  };
}
