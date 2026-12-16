export interface MonthlyProductSale {
  productName: string;
  categoryName?: string | null;
  month: number;
  quantity: number;
}

export interface MonthlyProductTotal {
  key: string;
  productName: string;
  categoryName: string;
  months: number[];
  total: number;
}

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

export function getMonthIndex(value?: string): number | null {
  const match = value?.match(/^\d{4}-(\d{2})/);
  if (!match) return null;
  const month = Number(match[1]);
  return month >= 1 && month <= 12 ? month - 1 : null;
}

export function aggregateMonthlyProductSales(entries: MonthlyProductSale[]): MonthlyProductTotal[] {
  const products = new Map<string, MonthlyProductTotal>();
  for (const entry of entries) {
    const productName = entry.productName.trim() || 'Article sans nom';
    const categoryName = entry.categoryName?.trim() || '';
    const key = `${normalize(categoryName)}|${normalize(productName)}`;
    let product = products.get(key);
    if (!product) {
      product = { key, productName, categoryName, months: Array(12).fill(0), total: 0 };
      products.set(key, product);
    }
    const quantity = Number(entry.quantity) || 0;
    product.months[entry.month] += quantity;
    product.total += quantity;
  }
  return [...products.values()].sort((left, right) =>
    left.categoryName.localeCompare(right.categoryName, 'fr') || left.productName.localeCompare(right.productName, 'fr')
  );
}
