import 'server-only';

import { COMMENT_RATING_MAX, COMMENT_RATING_MIN } from '@/shared/constants';
import type {
  ProductCommentEligibility,
  ProductCommentItem,
  ProductCommentThread,
  SessionUser,
} from '@/shared/types';

/**
 * Validates that a rating is a finite half-star increment within [COMMENT_RATING_MIN, COMMENT_RATING_MAX].
 */
export function isValidHalfStarRating(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= COMMENT_RATING_MIN &&
    value <= COMMENT_RATING_MAX &&
    Number.isInteger(value * 2)
  );
}

/**
 * Computes the 1-decimal arithmetic average of ratings, or null when no ratings exist.
 */
export function computeAverageRating(ratings: readonly number[]): number | null {
  if (ratings.length === 0) {
    return null;
  }
  const sum = ratings.reduce((acc, rating) => acc + rating, 0);
  return Math.round((sum / ratings.length) * 10) / 10;
}

/**
 * Only authenticated admin accounts may post replies to customer product reviews.
 */
export function canReplyToComment(session: SessionUser | null): boolean {
  return session?.role === 'admin';
}

/**
 * Determines whether the current session may post a new root review on a product.
 * Customers qualify once per product after a delivered non-cancelled purchase;
 * admins only reply to existing reviews.
 */
export function resolveCommentEligibility(
  session: SessionUser | null,
  hasDeliveredPurchase: boolean,
  hasAlreadyReviewed: boolean,
): ProductCommentEligibility {
  if (!session) {
    return 'login_required';
  }
  if (session.role === 'admin') {
    return 'admin_reply_only';
  }
  if (!hasDeliveredPurchase) {
    return 'not_purchased';
  }
  if (hasAlreadyReviewed) {
    return 'already_reviewed';
  }
  return 'eligible';
}

/**
 * Admins may delete any comment; customers may only delete their own comments.
 */
export function canDeleteComment(
  session: SessionUser | null,
  author: { isAdmin: boolean; userId: string | null },
): boolean {
  if (!session) {
    return false;
  }
  if (session.role === 'admin') {
    return true;
  }
  return !author.isAdmin && author.userId === session.id;
}

function compareCommentsAsc(a: ProductCommentItem, b: ProductCommentItem): number {
  if (a.createdAt !== b.createdAt) {
    return a.createdAt.localeCompare(b.createdAt);
  }
  return a.id.localeCompare(b.id);
}

/**
 * Groups flat product comments into root threads (newest first) with
 * chronological replies (oldest first), ignoring orphaned replies.
 */
export function buildCommentThreads(
  items: readonly ProductCommentItem[],
): ProductCommentThread[] {
  const roots: ProductCommentItem[] = [];
  const repliesByParent = new Map<string, ProductCommentItem[]>();

  for (const item of items) {
    if (item.parentId === null) {
      roots.push(item);
      continue;
    }
    const bucket = repliesByParent.get(item.parentId);
    if (bucket) {
      bucket.push(item);
    } else {
      repliesByParent.set(item.parentId, [item]);
    }
  }

  roots.sort((a, b) => compareCommentsAsc(b, a));

  return roots.map((root) => {
    const replies = repliesByParent.get(root.id);
    if (!replies) {
      return { ...root, replies: [] };
    }
    return {
      ...root,
      replies: replies.slice().sort(compareCommentsAsc),
    };
  });
}
