import React, { useId, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { RestaurantActionButton } from './RestaurantActionButton';

export interface StockProductOption {
  product_id: number;
  product_nom: string;
  unite: string;
  quantite: number;
  prix_vente: number;
}

interface StockProductSearchSelectProps {
  options: StockProductOption[];
  value: number | null;
  onChange: (option: StockProductOption) => void;
  label: string;
  placeholder?: string;
  availableQuantity?: (option: StockProductOption) => number;
  disableOutOfStock?: boolean;
  disableUnpriced?: boolean;
}

const normalize = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('fr-FR');

export const StockProductSearchSelect: React.FC<StockProductSearchSelectProps> = ({
  options,
  value,
  onChange,
  label,
  placeholder = 'Rechercher un article…',
  availableQuantity,
  disableOutOfStock = false,
  disableUnpriced = false,
}) => {
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((option) => option.product_id === value);
  const matches = options.filter((option) => normalize(option.product_nom).includes(normalize(query)));

  const getQuantity = (option: StockProductOption) => Number(availableQuantity?.(option) ?? option.quantite);

  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-secondary">{label}</span>
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={open ? query : selected?.product_nom || ''}
          onFocus={() => { setQuery(''); setOpen(true); }}
          onClick={() => { if (!open) { setQuery(''); setOpen(true); } }}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { setOpen(false); setQuery(''); }
            if (event.key === 'Enter' && matches[0]) {
              event.preventDefault();
              const quantity = getQuantity(matches[0]);
              const hasPrice = Number(matches[0].prix_vente) > 0;
              if ((!disableOutOfStock || quantity > 0) && (!disableUnpriced || hasPrice)) {
                onChange(matches[0]);
                setOpen(false);
                setQuery('');
              }
            }
          }}
          placeholder={placeholder}
          className="h-11 w-full rounded-xl border border-base bg-surface-2 py-2 pl-9 pr-9 text-sm text-primary outline-none focus:border-accent"
        />
        <ChevronDown size={16} className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
        {open && (
          <div id={listboxId} role="listbox" className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-base bg-surface p-1 shadow-xl">
            {matches.length ? matches.map((option) => {
              const quantity = getQuantity(option);
              const hasPrice = Number(option.prix_vente) > 0;
              const unavailable = (disableOutOfStock && quantity <= 0) || (disableUnpriced && !hasPrice);
              return (
                <RestaurantActionButton
                  key={option.product_id}
                  type="button"
                  role="option"
                  aria-selected={option.product_id === value}
                  disabled={unavailable}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    onChange(option);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50 ${option.product_id === value ? 'bg-accent/10 text-accent' : 'text-primary'}`}
                >
                  <span>{option.product_nom}</span>
                  <span className="ml-3 flex shrink-0 flex-col items-end text-xs">
                    <span className={quantity > 0 ? 'text-muted' : 'text-red-400'}>
                      {quantity > 0 ? `${quantity} ${option.unite}` : 'Rupture'}
                    </span>
                    <span className={hasPrice ? 'text-accent' : 'text-red-400'}>
                      {hasPrice ? `${Number(option.prix_vente).toLocaleString('fr-FR')} MGA` : 'Prix à définir'}
                    </span>
                  </span>
                </RestaurantActionButton>
              );
            }) : <p className="px-3 py-3 text-sm text-muted">Aucun article trouvé.</p>}
          </div>
        )}
      </div>
      {selected && (
        <span className={`block text-xs ${getQuantity(selected) > 0 ? 'text-muted' : 'text-red-400'}`}>
          Stock disponible : {getQuantity(selected)} {selected.unite}
        </span>
      )}
    </label>
  );
};
