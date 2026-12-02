'use client';

import { CornerDownRight, MessageSquare, ShieldCheck, Trash2 } from 'lucide-react';
import { AlertDialog } from '@/components/ui/AlertDialog';
import { Button } from '@/components/ui/Button';
import { Badge, Card } from '@/components/ui/Card';
import { EmptyState, Spinner } from '@/components/ui/Feedback';
import { StarRatingDisplay, StarRatingInput } from '@/components/ui/StarRating';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { formatDateTimeVi } from '@/lib/format';
import { COMMENT_MAX_LEN, COMMENT_MIN_LEN } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { ProductCommentEligibility, ProductCommentItem } from '@/shared/types';
import type { useProductCommentsController } from '../useProductCommentsController';

export type ProductCommentsSectionProps = ReturnType<typeof useProductCommentsController>;

function CommentAvatar({
  commentId,
  authorName,
  avatarUrl,
  isAdmin,
}: {
  commentId: string;
  authorName: string;
  avatarUrl: string | null;
  isAdmin: boolean;
}) {
  if (isAdmin) {
    return (
      <span
        data-testid={TEST_IDS.detail.commentAvatar(commentId)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-signal bg-primary text-primary-fg"
        aria-hidden="true"
      >
        <ShieldCheck className="h-4 w-4" />
      </span>
    );
  }

  return (
    <UserAvatar
      src={avatarUrl}
      name={authorName}
      testId={TEST_IDS.detail.commentAvatar(commentId)}
      className="h-8 w-8 border-2 bg-surface-elevated"
      fallbackClassName="text-xs tracking-wider text-ink"
    />
  );
}

function CommentEntryContent({
  item,
  threadId,
  canReply,
  onStartReply,
  onRequestDelete,
}: {
  item: ProductCommentItem;
  threadId: string;
  canReply: boolean;
  onStartReply: (threadId: string, targetId: string, authorName: string) => void;
  onRequestDelete: (commentId: string) => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <CommentAvatar
            commentId={item.id}
            authorName={item.authorName}
            avatarUrl={item.authorAvatarUrl}
            isAdmin={item.isAdmin}
          />
          <span className="font-semibold text-ink">{item.authorName}</span>
          {item.isAdmin ? (
            <Badge variant="accent">{VI_MESSAGES.catalog.comments.adminBadge}</Badge>
          ) : (
            <Badge variant="success">{VI_MESSAGES.catalog.comments.verifiedBuyerBadge}</Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <time
            dateTime={item.createdAt}
            className="font-mono text-xs tabular-nums text-ink-muted"
          >
            {formatDateTimeVi(item.createdAt)}
          </time>
          {canReply ? (
            <Button
              variant="ghost"
              size="xs"
              cyber={false}
              data-testid={TEST_IDS.detail.commentReplyTrigger(item.id)}
              onClick={() => onStartReply(threadId, item.id, item.authorName)}
            >
              <CornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{VI_MESSAGES.catalog.comments.replyButton}</span>
            </Button>
          ) : null}
          {item.canDelete ? (
            <Button
              variant="ghost"
              size="xs"
              cyber={false}
              data-testid={TEST_IDS.detail.commentDelete(item.id)}
              aria-label={VI_MESSAGES.catalog.comments.deleteAria}
              onClick={() => onRequestDelete(item.id)}
              className="text-danger hover:border-danger/60 hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{VI_MESSAGES.catalog.comments.deleteButton}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {!item.isAdmin && item.rating !== null && item.rating !== undefined ? (
        <div className="mt-2 flex items-center gap-2">
          <StarRatingDisplay rating={item.rating} size="sm" />
          <span className="font-mono text-xs font-semibold tabular-nums text-ink-muted">
            {VI_MESSAGES.catalog.comments.ratingValueLabel(item.rating)}
          </span>
        </div>
      ) : null}

      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-ink">{item.content}</p>
    </>
  );
}

interface CommentComposerFormProps {
  content: string;
  rating?: number;
  error: string | null;
  isSubmitting: boolean;
  onChange: (value: string) => void;
  onChangeRating?: (value: number) => void;
  onSubmit: () => Promise<void>;
  reply?: {
    threadId: string;
    authorName: string;
    onCancel: () => void;
  };
}

function CommentComposerForm({
  content,
  rating = 5,
  error,
  isSubmitting,
  onChange,
  onChangeRating,
  onSubmit,
  reply,
}: CommentComposerFormProps) {
  const messages = VI_MESSAGES.catalog.comments;
  const ids = TEST_IDS.detail;
  const inputId = reply ? undefined : 'product-comment-textarea';
  const placeholder = reply ? messages.replyPlaceholder(reply.authorName) : messages.contentPlaceholder;
  const textarea = (
    <textarea
      id={inputId}
      aria-label={reply ? placeholder : undefined}
      data-testid={reply ? ids.commentReplyInput(reply.threadId) : ids.commentInput}
      rows={reply ? 2 : 3}
      minLength={COMMENT_MIN_LEN}
      maxLength={COMMENT_MAX_LEN}
      required
      value={content}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded-control border-2 border-border-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-signal focus:outline-none"
    />
  );
  const submitButton = (
    <Button
      type="submit"
      variant="primary"
      size={reply ? 'xs' : 'sm'}
      cyber={reply ? false : undefined}
      isLoading={isSubmitting}
      data-testid={reply ? ids.commentReplySubmit(reply.threadId) : ids.commentSubmit}
    >
      {reply ? messages.replySubmit : messages.submitButton}
    </Button>
  );

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        await onSubmit();
      }}
      className={reply
        ? 'flex flex-col gap-2.5 rounded-control border-2 border-signal/60 bg-surface p-3'
        : 'flex flex-col gap-3 rounded-card border-2 border-border-strong bg-surface-subtle/60 p-3.5'}
    >
      {reply ? textarea : (
        <>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">{messages.ratingLabel}</span>
            <StarRatingInput
              value={rating}
              onChange={(value) => onChangeRating?.(value)}
              disabled={isSubmitting}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-sm font-medium text-ink">
              {messages.contentLabel}
            </label>
            {textarea}
          </div>
        </>
      )}

      {error ? (
        <p
          role="alert"
          className={`rounded-control border-2 border-danger bg-danger/10 px-3 text-xs text-danger ${reply ? 'py-1.5' : 'py-2'}`}
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs tabular-nums text-ink-muted">
          {messages.charCountLabel(content.trim().length, COMMENT_MAX_LEN)}
        </span>
        {reply ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              cyber={false}
              disabled={isSubmitting}
              data-testid={ids.commentReplyCancel(reply.threadId)}
              onClick={reply.onCancel}
            >
              {messages.replyCancel}
            </Button>
            {submitButton}
          </div>
        ) : submitButton}
      </div>
    </form>
  );
}

function resolveNoticeMessage(eligibility: Exclude<ProductCommentEligibility, 'eligible' | 'login_required'>): string {
  switch (eligibility) {
    case 'admin_reply_only':
      return VI_MESSAGES.catalog.comments.adminReplyOnlyNotice;
    case 'already_reviewed':
      return VI_MESSAGES.catalog.comments.alreadyReviewedNotice;
    case 'not_purchased':
      return VI_MESSAGES.catalog.comments.notPurchasedNotice;
  }
}

export function ProductCommentsSection({ state, actions }: ProductCommentsSectionProps) {
  return (
    <Card
      data-testid={TEST_IDS.detail.commentsSection}
      className="flex flex-col gap-5 p-3.5 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 shrink-0 text-signal" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-ink sm:text-lg">
            {VI_MESSAGES.catalog.comments.sectionTitle}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {state.averageRating !== null && state.averageRating !== undefined ? (
            <div
              data-testid={TEST_IDS.detail.commentAverageRating}
              className="inline-flex items-center gap-2 rounded-control border-2 border-border-strong bg-surface-elevated px-2.5 py-1"
            >
              <StarRatingDisplay rating={state.averageRating} size="sm" />
              <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                {VI_MESSAGES.catalog.comments.averageLabel(
                  state.averageRating.toFixed(1),
                  state.ratingCount,
                )}
              </span>
            </div>
          ) : null}
          <Badge>{VI_MESSAGES.catalog.comments.countLabel(state.total)}</Badge>
        </div>
      </div>

      {state.isLoading ? (
        <Spinner />
      ) : state.errorMessage ? (
        <EmptyState title={state.errorMessage} />
      ) : (
        <>
          {state.eligibility === 'eligible' ? (
            <CommentComposerForm
              content={state.content}
              rating={state.rating}
              error={state.formError}
              isSubmitting={state.isSubmitting}
              onChange={actions.onChangeContent}
              onChangeRating={actions.onChangeRating}
              onSubmit={actions.onSubmit}
            />
          ) : state.eligibility === 'login_required' ? (
            <div
              data-testid={TEST_IDS.detail.commentEligibilityNotice}
              className="flex flex-col gap-3 rounded-card border-2 border-border-strong bg-surface-subtle/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-sm text-ink-muted">{VI_MESSAGES.catalog.comments.loginPrompt}</p>
              <Button
                variant="outline"
                size="sm"
                cyber={false}
                data-testid={TEST_IDS.detail.commentLoginButton}
                onClick={actions.onOpenLogin}
                className="shrink-0"
              >
                {VI_MESSAGES.catalog.comments.loginButton}
              </Button>
            </div>
          ) : (
            <div
              data-testid={TEST_IDS.detail.commentEligibilityNotice}
              className="rounded-card border-2 border-border-strong bg-surface-subtle/60 p-3.5 text-sm text-ink-muted"
            >
              {resolveNoticeMessage(state.eligibility)}
            </div>
          )}

          {state.items.length === 0 ? (
            <div data-testid={TEST_IDS.detail.commentEmpty}>
              <EmptyState title={VI_MESSAGES.catalog.comments.emptyState} />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {state.items.map((thread) => {
                const isReplyingHere = state.replyingTo?.threadId === thread.id;
                const canReplyToThread = state.canReply && thread.parentId === null;

                return (
                  <article
                    key={thread.id}
                    data-testid={TEST_IDS.detail.commentItem(thread.id)}
                    className="rounded-card border-2 border-border-strong bg-surface-subtle/40 p-3.5"
                  >
                    <CommentEntryContent
                      item={thread}
                      threadId={thread.id}
                      canReply={canReplyToThread}
                      onStartReply={actions.onStartReply}
                      onRequestDelete={actions.onRequestDelete}
                    />

                    {thread.replies.length > 0 || isReplyingHere ? (
                      <div className="mt-3 flex flex-col gap-2.5 border-l-2 border-border-strong pl-3 sm:ml-6 sm:pl-4">
                        {thread.replies.length > 0 ? (
                          <div
                            data-testid={TEST_IDS.detail.commentRepliesList(thread.id)}
                            className="flex flex-col gap-2.5"
                          >
                            {thread.replies.map((reply) => (
                              <div
                                key={reply.id}
                                data-testid={TEST_IDS.detail.commentItem(reply.id)}
                                className="rounded-control border border-border-strong bg-surface p-3"
                              >
                                <CommentEntryContent
                                  item={reply}
                                  threadId={thread.id}
                                  canReply={false}
                                  onStartReply={actions.onStartReply}
                                  onRequestDelete={actions.onRequestDelete}
                                />
                              </div>
                            ))}
                          </div>
                        ) : null}

                        {isReplyingHere && state.replyingTo ? (
                          <CommentComposerForm
                            content={state.replyContent}
                            error={state.replyError}
                            isSubmitting={state.isSubmittingReply}
                            onChange={actions.onChangeReplyContent}
                            onSubmit={actions.onSubmitReply}
                            reply={{
                              threadId: thread.id,
                              authorName: state.replyingTo.authorName,
                              onCancel: actions.onCancelReply,
                            }}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}

          <AlertDialog
            open={Boolean(state.pendingDeleteId)}
            title={VI_MESSAGES.catalog.comments.deleteConfirmTitle}
            description={VI_MESSAGES.catalog.comments.deleteConfirmBody}
            confirmLabel={VI_MESSAGES.catalog.comments.deleteConfirmAction}
            cancelLabel={VI_MESSAGES.common.cancel}
            variant="danger"
            isConfirming={state.isDeleting}
            confirmTestId={TEST_IDS.detail.commentDeleteConfirm}
            onConfirm={actions.onConfirmDelete}
            onCancel={actions.onCancelDelete}
          />
        </>
      )}
    </Card>
  );
}
