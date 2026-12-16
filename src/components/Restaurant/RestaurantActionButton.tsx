import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';

interface RestaurantActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  styled?: boolean;
}

const wait = (duration: number) => new Promise((resolve) => window.setTimeout(resolve, duration));

export const RestaurantActionButton: React.FC<RestaurantActionButtonProps> = ({
  children, type = 'button', variant = 'primary', size = 'md', icon, styled = false,
  className = '', disabled = false, onClick, ...props
}) => {
  const [loading, setLoading] = useState(false);

  const handleClick: React.MouseEventHandler<HTMLButtonElement> = async (event) => {
    if (disabled || loading) {
      event.preventDefault();
      return;
    }

    setLoading(true);
    const startedAt = Date.now();
    try {
      const callback = onClick as ((clickEvent: React.MouseEvent<HTMLButtonElement>) => unknown) | undefined;
      const result = callback?.(event);
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        await Promise.all([result, wait(Math.max(250 - (Date.now() - startedAt), 0))]);
      } else {
        await wait(Math.max(250 - (Date.now() - startedAt), 0));
      }
    } finally {
      setLoading(false);
    }
  };

  const variants = {
    primary: 'app-button-primary font-semibold',
    secondary: 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700/50',
    danger: 'bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 text-white',
    ghost: 'bg-transparent hover:bg-slate-800 text-slate-400 hover:text-white',
  };
  const sizes = { sm: 'h-8 px-3 text-xs', md: 'h-10 px-4 text-sm', lg: 'h-12 px-6 text-base' };

  return (
    <button
      {...props}
      type={type}
      onClick={type === 'submit' ? onClick : handleClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={styled
        ? `flex items-center gap-2 rounded-xl transition-all duration-200 ${variants[variant]} ${sizes[size]} ${className}`
        : className}
    >
      {loading ? <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden="true" /> : icon && <span>{icon}</span>}
      {children}
    </button>
  );
};
