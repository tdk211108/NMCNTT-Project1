'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { showToast } from '@/components/ui/toast-store';
import { useAuthSession } from '@/features/auth/useAuthSession';
import { apiFetch, extractApiErrorMessage } from '@/lib/api-client';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { createProductCommentSchema } from '@/shared/schemas';
import type { ProductCommentItem, ProductCommentsResponse } from '@/shared/types';

export interface ReplyingToState {
  threadId: string;
  targetId: string;
  authorName: string;
}

export function useProductCommentsController(productId: string, enabled = true) {
  const queryClient = useQueryClient();
  const { state: authState, actions: authActions } = useAuthSession();

  const [content, setContent] = useState('');
  const [rating, setRating] = useState<number>(5);
  const [formError, setFormError] = useState<string | null>(null);
  const [replyingTo, setReplyingTo] = useState<ReplyingToState | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const queryKey = [
    'products',
    'comments',
    productId,
    authState.user?.id ?? 'anon',
  ] as const;

  const commentsQuery = useQuery({
    queryKey,
    queryFn: () =>
      apiFetch<ProductCommentsResponse>(`/api/products/${encodeURIComponent(productId)}/comments`),
    enabled: Boolean(productId) && enabled && !authState.isLoading,
  });

  const createMutation = useMutation({
    mutationFn: (payload: { content: string; parentId?: string | null; rating?: number | null }) =>
      apiFetch<ProductCommentItem>(`/api/products/${encodeURIComponent(productId)}/comments`, {
        method: 'POST',
        json: payload,
      }),
    onSuccess: async (_created, vars) => {
      if (vars.parentId) {
        setReplyingTo(null);
        setReplyContent('');
        setReplyError(null);
        showToast(VI_MESSAGES.catalog.comments.replySuccessToast, 'success');
      } else {
        setContent('');
        setRating(5);
        setFormError(null);
        showToast(VI_MESSAGES.catalog.comments.createSuccessToast, 'success');
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products', 'comments', productId] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ]);
    },
    onError: (err, vars) => {
      const msg = extractApiErrorMessage(err) ?? VI_MESSAGES.common.unexpectedError;
      if (vars.parentId) {
        setReplyError(msg);
      } else {
        setFormError(msg);
      }
      showToast(msg, 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (commentId: string) =>
      apiFetch<{ deleted: true; id: string }>(
        `/api/products/${encodeURIComponent(productId)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' },
      ),
    onSuccess: async (_res, deletedId) => {
      setPendingDeleteId(null);
      if (replyingTo && (replyingTo.threadId === deletedId || replyingTo.targetId === deletedId)) {
        setReplyingTo(null);
        setReplyContent('');
        setReplyError(null);
      }
      showToast(VI_MESSAGES.catalog.comments.deleteSuccessToast, 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products', 'comments', productId] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ]);
    },
    onError: (err) => {
      setPendingDeleteId(null);
      showToast(extractApiErrorMessage(err) ?? VI_MESSAGES.common.unexpectedError, 'error');
    },
  });

  async function submitEntry(text: string, parentId?: string) {
    const setError = parentId ? setReplyError : setFormError;
    const rawPayload = parentId ? { content: text, parentId } : { content: text, rating };
    const parsed = createProductCommentSchema.safeParse(rawPayload);
    if (!parsed.success) {
      const hasRatingIssue = parsed.error.issues.some((issue) => issue.path.includes('rating'));
      const { commentLengthError, replyLengthError, ratingRequiredError } =
        VI_MESSAGES.catalog.comments;
      setError(
        parentId ? replyLengthError : hasRatingIssue ? ratingRequiredError : commentLengthError,
      );
      return;
    }
    setError(null);
    try {
      await createMutation.mutateAsync(
        parentId
          ? { content: parsed.data.content, parentId: parsed.data.parentId }
          : { content: parsed.data.content, rating: parsed.data.rating },
      );
    } catch {
      // Error handled via createMutation.onError.
    }
  }

  const isSubmittingRoot = createMutation.isPending && !createMutation.variables?.parentId;
  const isSubmittingReply = createMutation.isPending && Boolean(createMutation.variables?.parentId);

  return {
    state: {
      items: commentsQuery.data?.items ?? [],
      total: commentsQuery.data?.total ?? 0,
      averageRating: commentsQuery.data?.averageRating ?? null,
      ratingCount: commentsQuery.data?.ratingCount ?? 0,
      eligibility: commentsQuery.data?.eligibility ?? 'login_required',
      canReply: commentsQuery.data?.canReply ?? false,
      isLoading: authState.isLoading || commentsQuery.isLoading,
      errorMessage: commentsQuery.error?.message ?? null,
      content,
      rating,
      formError,
      isSubmitting: isSubmittingRoot,
      replyingTo,
      replyContent,
      replyError,
      isSubmittingReply,
      pendingDeleteId,
      isDeleting: deleteMutation.isPending,
    },
    actions: {
      onChangeContent: (value: string) => {
        setContent(value);
        setFormError(null);
      },
      onChangeRating: (value: number) => {
        setRating(value);
        setFormError(null);
      },
      onSubmit: () => submitEntry(content),
      onStartReply: (threadId: string, targetId: string, authorName: string) => {
        setReplyingTo({ threadId, targetId, authorName });
        setReplyContent('');
        setReplyError(null);
      },
      onCancelReply: () => {
        if (!isSubmittingReply) {
          setReplyingTo(null);
          setReplyContent('');
          setReplyError(null);
        }
      },
      onChangeReplyContent: (value: string) => {
        setReplyContent(value);
        setReplyError(null);
      },
      onSubmitReply: async () => {
        if (replyingTo) await submitEntry(replyContent, replyingTo.targetId);
      },
      onOpenLogin: () => authActions.openAuthModal({ tab: 'login' }),
      onRequestDelete: (commentId: string) => setPendingDeleteId(commentId),
      onCancelDelete: () => {
        if (!deleteMutation.isPending) {
          setPendingDeleteId(null);
        }
      },
      onConfirmDelete: async () => {
        if (!pendingDeleteId) return;
        try {
          await deleteMutation.mutateAsync(pendingDeleteId);
        } catch {
          // Error handled via deleteMutation.onError.
        }
      },
    },
  };
}
