import 'server-only';

import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { products } from './products';

export const productComments = pgTable(
  'product_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    isAdmin: boolean('is_admin').notNull().default(false),
    parentId: uuid('parent_id'),
    rating: numeric('rating', { precision: 2, scale: 1, mode: 'number' }),
    content: text('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.parentId],
      foreignColumns: [t.id],
      name: 'product_comments_parent_id_fk',
    }).onDelete('cascade'),
    check(
      'product_comments_author_chk',
      sql`(${t.isAdmin} = true AND ${t.userId} IS NULL) OR (${t.isAdmin} = false AND ${t.userId} IS NOT NULL)`,
    ),
    check(
      'product_comments_rating_range_chk',
      sql`${t.rating} IS NULL OR (${t.rating} >= 1 AND ${t.rating} <= 5 AND (${t.rating} * 2) = floor(${t.rating} * 2))`,
    ),
    check(
      'product_comments_role_structure_chk',
      sql`(${t.isAdmin} = false AND ${t.parentId} IS NULL AND ${t.rating} IS NOT NULL) OR (${t.isAdmin} = true AND ${t.parentId} IS NOT NULL AND ${t.rating} IS NULL)`,
    ),
    check(
      'product_comments_content_len_chk',
      sql`char_length(btrim(${t.content})) BETWEEN 2 AND 1000`,
    ),
    uniqueIndex('product_comments_user_product_root_uq')
      .on(t.productId, t.userId)
      .where(sql`${t.parentId} IS NULL AND ${t.isAdmin} = false`),
    index('product_comments_product_created_idx').on(t.productId, t.createdAt.desc()),
    index('product_comments_user_idx').on(t.userId),
    index('product_comments_parent_idx').on(t.parentId),
  ],
);
