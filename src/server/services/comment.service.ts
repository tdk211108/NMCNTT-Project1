import 'server-only';

import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { PRODUCT_COMMENTS_MAX_ROWS } from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import type {
  ProductCommentItem,
  ProductCommentsResponse,
  SessionUser,
} from '@/shared/types';
import { getDb, type DbClient, type DbExecutor } from '../db/client';
import { orderItems, orders, productComments, products, users } from '../db/schema';
import {
  buildCommentThreads,
  canDeleteComment,
  canReplyToComment,
  isValidHalfStarRating,
  resolveCommentEligibility,
} from '../domain/comments';
import { AppError, extractPgError } from '../http/errors';

const ADMIN_DISPLAY_NAME = 'Quản trị viên';

async function assertActiveProduct(productId: string, db: DbExecutor): Promise<void> {
  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.id, productId), isNull(products.deletedAt)))
    .limit(1);

  if (!product) {
    throw new AppError('NOT_FOUND');
  }
}

async function resolveEffectiveParentId(
  productId: string,
  parentId: string,
  db: DbExecutor,
): Promise<string> {
  const [parent] = await db
    .select({
      id: productComments.id,
      parentId: productComments.parentId,
    })
    .from(productComments)
    .where(and(eq(productComments.id, parentId), eq(productComments.productId, productId)))
    .limit(1);

  if (!parent) {
    throw new AppError('NOT_FOUND');
  }

  // Keep replies cleanly grouped at 1 level under the root comment.
  return parent.parentId ?? parent.id;
}

/**
 * Checks whether a logged-in customer has at least one non-cancelled,
 * successfully delivered order (stage 4) containing the specified product.
 */
async function hasVerifiedDeliveredPurchase(
  userId: string,
  productId: string,
  db: DbExecutor,
): Promise<boolean> {
  const [match] = await db
    .select({ id: orders.id })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(
      and(
        eq(orders.userId, userId),
        isNull(orders.cancelledAt),
        eq(orders.statusStage, 4),
        eq(orderItems.productId, productId),
      ),
    )
    .limit(1);

  return Boolean(match);
}

async function hasCustomerReviewedProduct(
  userId: string,
  productId: string,
  db: DbExecutor,
): Promise<boolean> {
  const [existing] = await db
    .select({ id: productComments.id })
    .from(productComments)
    .where(
      and(
        eq(productComments.productId, productId),
        eq(productComments.userId, userId),
        isNull(productComments.parentId),
        eq(productComments.isAdmin, false),
      ),
    )
    .limit(1);

  return Boolean(existing);
}

/** Lists threaded comments, rating summary, and comment/reply eligibility for an active product. */
export async function listProductComments(
  productId: string,
  session: SessionUser | null,
  db: DbClient = getDb(),
): Promise<ProductCommentsResponse> {
  await assertActiveProduct(productId, db);

  const [rows, ratingStatsRows, hasDeliveredPurchase, hasAlreadyReviewed] = await Promise.all([
    db
      .select({
        id: productComments.id,
        productId: productComments.productId,
        parentId: productComments.parentId,
        userId: productComments.userId,
        isAdmin: productComments.isAdmin,
        authorName: users.displayName,
        authorAvatarUrl: users.avatarUrl,
        rating: productComments.rating,
        content: productComments.content,
        createdAt: productComments.createdAt,
      })
      .from(productComments)
      .leftJoin(users, eq(productComments.userId, users.id))
      .where(eq(productComments.productId, productId))
      .orderBy(desc(productComments.createdAt), desc(productComments.id))
      .limit(PRODUCT_COMMENTS_MAX_ROWS),
    db
      .select({
        averageRating: sql<number | string | null>`round(avg(${productComments.rating})::numeric, 1)::float8`,
        ratingCount: sql<number>`count(*)::int`,
      })
      .from(productComments)
      .where(
        and(
          eq(productComments.productId, productId),
          isNull(productComments.parentId),
          eq(productComments.isAdmin, false),
          isNotNull(productComments.rating),
        ),
      ),
    session?.role === 'customer'
      ? hasVerifiedDeliveredPurchase(session.id, productId, db)
      : Promise.resolve(false),
    session?.role === 'customer'
      ? hasCustomerReviewedProduct(session.id, productId, db)
      : Promise.resolve(false),
  ]);

  const flatItems: ProductCommentItem[] = rows.map((row) => ({
    id: row.id,
    productId: row.productId,
    parentId: row.parentId,
    authorName: row.isAdmin ? ADMIN_DISPLAY_NAME : (row.authorName ?? 'Khách hàng'),
    authorAvatarUrl: row.isAdmin ? null : row.authorAvatarUrl,
    isAdmin: row.isAdmin,
    rating: row.rating !== null ? Number(row.rating) : null,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    canDelete: canDeleteComment(session, { isAdmin: row.isAdmin, userId: row.userId }),
  }));

  const threads = buildCommentThreads(flatItems);
  const ratingStats = ratingStatsRows[0];
  const averageRating =
    ratingStats?.averageRating !== null && ratingStats?.averageRating !== undefined
      ? Number(ratingStats.averageRating)
      : null;

  return {
    items: threads,
    total: threads.reduce((count, thread) => count + 1 + thread.replies.length, 0),
    averageRating,
    ratingCount: ratingStats?.ratingCount ?? 0,
    eligibility: resolveCommentEligibility(session, hasDeliveredPurchase, hasAlreadyReviewed),
    canReply: canReplyToComment(session),
  };
}

async function requireVerifiedCommentAuthor(userId: string, productId: string, db: DbExecutor) {
  const [userRow, hasDeliveredPurchase] = await Promise.all([
    db
      .select({
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    hasVerifiedDeliveredPurchase(userId, productId, db),
  ]);

  if (!userRow) {
    throw new AppError('UNAUTHORIZED');
  }

  if (!hasDeliveredPurchase) {
    throw new AppError('COMMENT_NOT_ELIGIBLE');
  }
  return userRow;
}

/** Creates a 1-level admin reply or a verified delivered customer's single half-star review. */
export async function createProductComment(
  productId: string,
  input: { content: string; parentId?: string | null; rating?: number | null },
  session: SessionUser,
  db: DbClient = getDb(),
): Promise<ProductCommentItem> {
  await assertActiveProduct(productId, db);

  if (session.role === 'admin') {
    if (!input.parentId) {
      throw new AppError('FORBIDDEN');
    }

    const effectiveParentId = await resolveEffectiveParentId(productId, input.parentId, db);
    const [inserted] = await db
      .insert(productComments)
      .values({
        productId,
        userId: null,
        isAdmin: true,
        parentId: effectiveParentId,
        rating: null,
        content: input.content.trim(),
      })
      .returning();

    if (!inserted) {
      throw new AppError('INTERNAL');
    }

    return {
      id: inserted.id,
      productId: inserted.productId,
      parentId: inserted.parentId,
      authorName: ADMIN_DISPLAY_NAME,
      authorAvatarUrl: null,
      isAdmin: true,
      rating: null,
      content: inserted.content,
      createdAt: inserted.createdAt.toISOString(),
      canDelete: true,
    };
  }

  if (input.parentId) {
    throw new AppError('FORBIDDEN');
  }

  if (
    input.rating === null ||
    input.rating === undefined ||
    !isValidHalfStarRating(input.rating)
  ) {
    throw new AppError('VALIDATION_ERROR', {
      message: VI_MESSAGES.catalog.comments.ratingRequiredError,
    });
  }

  const author = await requireVerifiedCommentAuthor(session.id, productId, db);
  const alreadyReviewed = await hasCustomerReviewedProduct(session.id, productId, db);
  if (alreadyReviewed) {
    throw new AppError('COMMENT_ALREADY_EXISTS');
  }

  let inserted;
  try {
    [inserted] = await db
      .insert(productComments)
      .values({
        productId,
        userId: session.id,
        isAdmin: false,
        parentId: null,
        rating: input.rating,
        content: input.content.trim(),
      })
      .returning();
  } catch (err) {
    const pg = extractPgError(err);
    if (
      pg.code === '23505' &&
      (!pg.constraint || pg.constraint === 'product_comments_user_product_root_uq')
    ) {
      throw new AppError('COMMENT_ALREADY_EXISTS');
    }
    throw err;
  }

  if (!inserted) {
    throw new AppError('INTERNAL');
  }

  return {
    id: inserted.id,
    productId: inserted.productId,
    parentId: inserted.parentId,
    authorName: author.displayName,
    authorAvatarUrl: author.avatarUrl,
    isAdmin: false,
    rating: inserted.rating !== null ? Number(inserted.rating) : null,
    content: inserted.content,
    createdAt: inserted.createdAt.toISOString(),
    canDelete: true,
  };
}

/** Deletes a comment (or reply; root deletions cascade) if caller is author or admin. */
export async function deleteProductComment(
  productId: string,
  commentId: string,
  session: SessionUser,
  db: DbClient = getDb(),
): Promise<{ deleted: true; id: string }> {
  const [existing] = await db
    .select({
      id: productComments.id,
      userId: productComments.userId,
      isAdmin: productComments.isAdmin,
    })
    .from(productComments)
    .where(and(eq(productComments.id, commentId), eq(productComments.productId, productId)))
    .limit(1);

  if (!existing) {
    throw new AppError('NOT_FOUND');
  }

  if (!canDeleteComment(session, { isAdmin: existing.isAdmin, userId: existing.userId })) {
    throw new AppError('FORBIDDEN');
  }

  await db
    .delete(productComments)
    .where(and(eq(productComments.id, commentId), eq(productComments.productId, productId)));

  return { deleted: true, id: commentId };
}
