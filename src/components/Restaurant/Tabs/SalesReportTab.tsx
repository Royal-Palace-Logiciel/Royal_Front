import React, { useEffect, useState } from 'react';
import { MonthlyProductSalesReport } from '../../MonthlyProductSalesReport';
import { getRestaurantSalesQuantities } from '../../../services/restaurantService';
import { getMonthIndex, MonthlyProductSale } from '../../../utils/monthlyProductSales';

export const SalesReportTab: React.FC = () => {
  const [year, setYear] = useState(new Date().getFullYear());
  const [entries, setEntries] = useState<MonthlyProductSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getRestaurantSalesQuantities(year)
      .then((response) => {
        if (!response.success) throw new Error(response.message || 'Impossible de charger le rapport de vente.');

        const sales: MonthlyProductSale[] = (response.data || []).flatMap((row) => {
          const month = getMonthIndex(row.date_vente);
          if (month === null) return [];
          return [{
            productName: row.produit,
            categoryName: row.categorie,
            month,
            quantity: Number(row.quantite_totale || 0),
          }];
        });
        if (active) setEntries(sales);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        console.error('Erreur chargement rapport de vente restaurant:', cause);
        setError(cause instanceof Error ? cause.message : 'Impossible de charger le rapport de vente.');
        setEntries([]);
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [year, reloadKey]);

  return (
    <MonthlyProductSalesReport
      moduleLabel="Restaurant"
      filePrefix="restaurant"
      year={year}
      onYearChange={setYear}
      entries={entries}
      loading={loading}
      error={error}
      onRefresh={() => setReloadKey((key) => key + 1)}
    />
  );
};
