import 'server-only';

import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { products } from './products';

export const voucherKindEnum = pgEnum('voucher_kind', ['order_percent', 'free_product']);
export const voucherSourceEnum = pgEnum('voucher_source', ['wheel', 'admin_gift']);
export const wheelOutcomeEnum = pgEnum('wheel_outcome', [
  'none',
  'discount_5',
  'discount_10',
  'discount_15',
  'hatsune_miku_5080',
]);

export const userVouchers = pgTable(
  'user_vouchers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: voucherKindEnum('kind').notNull(),
    discountPercent: smallint('discount_percent').notNull(),
    targetProductId: text('target_product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    source: voucherSourceEnum('source').notNull(),
    title: text('title').notNull(),
    note: text('note'),
    usedAt: timestamp('used_at', { withTimezone: true }),
    usedOrderId: text('used_order_id'),
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('user_vouchers_percent_chk', sql`${t.discountPercent} BETWEEN 1 AND 100`),
    check(
      'user_vouchers_kind_target_chk',
      sql`(${t.kind} = 'order_percent' AND ${t.targetProductId} IS NULL) OR (${t.kind} = 'free_product' AND ${t.targetProductId} IS NOT NULL AND ${t.discountPercent} = 100)`,
    ),
    check(
      'user_vouchers_title_len_chk',
      sql`char_length(btrim(${t.title})) BETWEEN 2 AND 120`,
    ),
    index('user_vouchers_user_created_idx').on(t.userId, t.createdAt.desc()),
    index('user_vouchers_user_unnotified_idx')
      .on(t.userId)
      .where(sql`${t.notifiedAt} IS NULL`),
  ],
);

export const wheelSpins = pgTable(
  'wheel_spins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    outcome: wheelOutcomeEnum('outcome').notNull(),
    voucherId: uuid('voucher_id').references(() => userVouchers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('wheel_spins_user_created_idx').on(t.userId, t.createdAt.desc())],
);
