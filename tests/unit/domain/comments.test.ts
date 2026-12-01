import { describe, expect, it } from 'vitest';
import {
  buildCommentThreads,
  canDeleteComment,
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
    content: 'Nội dung mẫu',
    createdAt: '2026-11-30T10:00:00.000Z',
    canDelete: false,
    ...overrides,
  };
}

describe('domain/comments', () => {
  it('resolves eligibility for guest, non-buyer, delivered buyer, and admin', () => {
    expect(resolveCommentEligibility(null, false)).toBe('login_required');
    expect(resolveCommentEligibility(null, true)).toBe('login_required');
    expect(resolveCommentEligibility(adminUser, false)).toBe('eligible');
    expect(resolveCommentEligibility(customerUser, false)).toBe('not_purchased');
    expect(resolveCommentEligibility(customerUser, true)).toBe('eligible');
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
        authorName: 'Quản trị viên',
        createdAt: '2026-11-30T12:05:00.000Z',
      }),
      makeItem({
        id: 'rep-1',
        parentId: 'r-new',
        createdAt: '2026-11-30T12:02:00.000Z',
      }),
      makeItem({
        id: 'rep-orphan',
        parentId: 'missing-root',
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
