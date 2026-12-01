import { sql as rawSql } from 'drizzle-orm';
import {
  cpuSpecs,
  gpuSeries,
  gpuVariants,
  legacyCpus,
  orders,
  productComments,
  products,
} from '../src/server/db/schema';
import { seedCatalog, TRUNCATE_SAMPLE_TABLES_SQL } from '../src/server/db/seed/seed-catalog';
import { loadProjectEnv, withMigrationDb } from './lib/load-env';

async function main(): Promise<void> {
  loadProjectEnv();

  const force = process.argv.includes('--force');
  await withMigrationDb(async (db) => {
    const result = await db.transaction(async (tx) => {
      if (force) {
        await tx.execute(rawSql.raw(TRUNCATE_SAMPLE_TABLES_SQL));
      } else {
        // Keep the guard valid until the catalog replacement commits.
        await tx.execute(rawSql`LOCK TABLE orders, product_comments IN SHARE ROW EXCLUSIVE MODE`);
        const [existingOrders, existingComments] = await Promise.all([
          tx.select({ id: orders.id }).from(orders).limit(1),
          tx.select({ id: productComments.id }).from(productComments).limit(1),
        ]);
        if (existingOrders.length > 0 || existingComments.length > 0) {
          throw new Error(
            'Database contains orders or product comments. Re-run with -- --force to truncate them and re-seed.',
          );
        }

        await tx.delete(gpuVariants);
        await tx.delete(cpuSpecs);
        await tx.delete(products);
        await tx.delete(gpuSeries);
        await tx.delete(legacyCpus);
      }

      return seedCatalog(tx);
    });

    console.log('Seed completed:', result);
  });
}

main().catch((err) => {
  console.error('Database seed failed:', err);
  process.exit(1);
});
