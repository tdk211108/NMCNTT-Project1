import 'server-only';

import type {
  ProductCommentEligibility,
  ProductCommentItem,
  ProductCommentThread,
  SessionUser,
} from '@/shared/types';

/**
 * Determines whether the current session may post or reply to comments on a product.
 * Admins and logged-in customers with a delivered non-cancelled purchase qualify.
 */
export function resolveCommentEligibility(
  session: SessionUser | null,
  hasDeliveredPurchase: boolean,
): ProductCommentEligibility {
  if (!session) {
    return 'login_required';
  }
  if (session.role === 'admin' || hasDeliveredPurchase) {
    return 'eligible';
  }
  return 'not_purchased';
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
