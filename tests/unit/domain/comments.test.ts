import { describe, expect, it } from 'vitest';
import {
  buildCommentThreads,
  canDeleteComment,
  canReplyToComment,
  computeAverageRating,
  isValidHalfStarRating,
  resolveCommentEligibility,
} from '@/server/domain/comments';
import type { ProductCommentItem, SessionUser } from '@/shared/types';

const customerUser: SessionUser = {
  id: '11111111-1111-4111-8111-111111111111',
  role: 'customer',
  username: 'buyer',
  displayName: 'Người Mua',
  avatarUrl: null,
  provider: 'password',
};

const otherCustomer: SessionUser = {
  ...customerUser,
  id: '22222222-2222-4222-8222-222222222222',
  username: 'other',
};

const adminUser: SessionUser = {
  id: 'admin',
  role: 'admin',
  username: 'admin',
  displayName: 'Quản trị viên',
  avatarUrl: null,
  provider: 'admin',
};

function makeItem(overrides: Partial<ProductCommentItem> & { id: string }): ProductCommentItem {
  return {
    productId: 'cpu-amd-ryzen-7-9800x3d',
    parentId: null,
    authorName: 'Người Mua',
    authorAvatarUrl: null,
    isAdmin: false,
    rating: 5,
    content: 'Nội dung mẫu',
    createdAt: '2026-11-30T10:00:00.000Z',
    canDelete: false,
    ...overrides,
  };
}

describe('domain/comments', () => {
  it('validates half-star ratings between 1 and 5', () => {
    for (const valid of [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]) {
      expect(isValidHalfStarRating(valid)).toBe(true);
    }
    for (const invalid of [Number.NaN, Number.POSITIVE_INFINITY, 0, 0.5, -1, 5.5, 6, 1.2, 4.75]) {
      expect(isValidHalfStarRating(invalid)).toBe(false);
    }
  });

  it('computes 1-decimal average ratings or null when empty', () => {
    expect(computeAverageRating([])).toBeNull();
    expect(computeAverageRating([4.5])).toBe(4.5);
    expect(computeAverageRating([5, 4, 4.5])).toBe(4.5);
    expect(computeAverageRating([5, 4, 4])).toBe(4.3);
    expect(computeAverageRating([5, 5, 4])).toBe(4.7);
  });

  it('allows replies strictly for admin sessions', () => {
    expect(canReplyToComment(null)).toBe(false);
    expect(canReplyToComment(customerUser)).toBe(false);
    expect(canReplyToComment(adminUser)).toBe(true);
  });

  it('resolves eligibility for guest, admin, non-buyer, repeat reviewer, and eligible buyer', () => {
    expect(resolveCommentEligibility(null, false, false)).toBe('login_required');
    expect(resolveCommentEligibility(null, true, true)).toBe('login_required');
    expect(resolveCommentEligibility(adminUser, false, false)).toBe('admin_reply_only');
    expect(resolveCommentEligibility(customerUser, false, false)).toBe('not_purchased');
    expect(resolveCommentEligibility(customerUser, true, true)).toBe('already_reviewed');
    expect(resolveCommentEligibility(customerUser, true, false)).toBe('eligible');
  });

  it('authorizes deletion for admin on all comments and customer on own comments only', () => {
    expect(canDeleteComment(null, { isAdmin: false, userId: customerUser.id })).toBe(false);
    expect(canDeleteComment(otherCustomer, { isAdmin: false, userId: customerUser.id })).toBe(
      false,
    );
    expect(canDeleteComment(customerUser, { isAdmin: true, userId: null })).toBe(false);
    expect(canDeleteComment(customerUser, { isAdmin: false, userId: customerUser.id })).toBe(
      true,
    );
    expect(canDeleteComment(adminUser, { isAdmin: false, userId: customerUser.id })).toBe(true);
    expect(canDeleteComment(adminUser, { isAdmin: true, userId: null })).toBe(true);
  });

  it('groups flat comments into newest-first threads with chronological replies and skips orphans', () => {
    const items: ProductCommentItem[] = [
      makeItem({ id: 'r-old-b', createdAt: '2026-11-30T08:00:00.000Z' }),
      makeItem({ id: 'r-old-a', createdAt: '2026-11-30T08:00:00.000Z' }),
      makeItem({ id: 'r-new', createdAt: '2026-11-30T12:00:00.000Z' }),
      makeItem({
        id: 'rep-2',
        parentId: 'r-new',
        isAdmin: true,
        rating: null,
        authorName: 'Quản trị viên',
        createdAt: '2026-11-30T12:05:00.000Z',
      }),
      makeItem({
        id: 'rep-1',
        parentId: 'r-new',
        isAdmin: true,
        rating: null,
        authorName: 'Quản trị viên',
        createdAt: '2026-11-30T12:02:00.000Z',
      }),
      makeItem({
        id: 'rep-orphan',
        parentId: 'missing-root',
        isAdmin: true,
        rating: null,
        createdAt: '2026-11-30T12:03:00.000Z',
      }),
    ];

    const threads = buildCommentThreads(items);
    expect(threads.map((t) => t.id)).toEqual(['r-new', 'r-old-b', 'r-old-a']);
    expect(threads[0].replies.map((r) => r.id)).toEqual(['rep-1', 'rep-2']);
    expect(threads[1].replies).toEqual([]);
    expect(threads[2].replies).toEqual([]);
  });
});
