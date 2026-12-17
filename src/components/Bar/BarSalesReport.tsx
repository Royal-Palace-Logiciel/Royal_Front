import React, { useEffect, useState } from 'react';
import { MonthlyProductSalesReport } from '../MonthlyProductSalesReport';
import { getBarSalesHistory } from '../../services/bar.service';
import { getMonthIndex, MonthlyProductSale } from '../../utils/monthlyProductSales';

type BarSalesOrder = Awaited<ReturnType<typeof getBarSalesHistory>>[number];

export const BarSalesReport: React.FC = () => {
  const [year, setYear] = useState(new Date().getFullYear());
  const [entries, setEntries] = useState<MonthlyProductSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getBarSalesHistory()
      .then((orders: BarSalesOrder[]) => {
        const sales: MonthlyProductSale[] = [];
        for (const order of orders) {
          const month = getMonthIndex(order.created_at);
          if (month === null || !order.created_at?.startsWith(String(year))) continue;
          for (const item of order.items || []) {
            sales.push({
              productName: item.nom,
              month,
              quantity: Number(item.quantite || 0),
            });
          }
        }
        if (active) setEntries(sales);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        console.error('Erreur chargement rapport de vente du bar:', cause);
        setError(cause instanceof Error ? cause.message : 'Impossible de charger le rapport de vente.');
        setEntries([]);
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [year, reloadKey]);

  return (
    <MonthlyProductSalesReport
      moduleLabel="Bar & Lounge"
      filePrefix="bar"
      year={year}
      onYearChange={setYear}
      entries={entries}
      loading={loading}
      error={error}
      onRefresh={() => setReloadKey((key) => key + 1)}
    />
  );
};
