import fs from 'fs';
import path from 'path';
import { initialProducts, isFakeStudioProduct } from '../src/data/initialProducts';
import { buildProductsFeedCsv } from '../src/utils/productFeedCsv';

function run() {
  console.log('[PRODUCTS CSV] Running static products.csv feed generator (USD)...');

  let products: any[] = [...initialProducts];
  let sourceLabel = 'src/data/products.json';

  const dbPath = path.join(process.cwd(), 'data', 'store_database.json');
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf-8');
      const db = JSON.parse(raw);
      if (db && Array.isArray(db.products) && db.products.length > 0) {
        products = db.products;
        sourceLabel = 'data/store_database.json';
      }
    } catch {
      console.warn('[PRODUCTS CSV] Could not parse data/store_database.json, falling back to initialProducts.ts');
    }
  }

  const { csv, exportedCount, skippedCount } = buildProductsFeedCsv(products, {
    onlyActive: true,
    isFakeProduct: isFakeStudioProduct,
  });

  const publicDir = path.join(process.cwd(), 'public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }
  const publicCsvPath = path.join(publicDir, 'products.csv');
  fs.writeFileSync(publicCsvPath, csv, 'utf-8');

  console.log(
    `[PRODUCTS CSV] Generated public/products.csv from ${sourceLabel} (${exportedCount} exported, ${skippedCount} skipped, currency=USD).`
  );

  const distDir = path.join(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    fs.writeFileSync(path.join(distDir, 'products.csv'), csv, 'utf-8');
    console.log('[PRODUCTS CSV] Copied products.csv to dist/products.csv.');
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('generate-products-csv.ts')) {
  run();
}
