import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';

interface BarActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  styled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

const wait = (duration: number) => new Promise((resolve) => window.setTimeout(resolve, duration));

export const BarActionButton: React.FC<BarActionButtonProps> = ({
  children, type = 'button', styled = false, variant = 'primary', size = 'md', icon, className = '', disabled = false, onClick, ...props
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

  return (
    <button
      {...props}
      type={type}
      onClick={type === 'submit' ? onClick : handleClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={styled
        ? `${size === 'sm' ? 'h-8 px-3 text-xs' : size === 'lg' ? 'h-12 px-6 text-base' : 'h-10 px-4 text-sm'} rounded-xl font-medium transition-colors flex items-center justify-center gap-2 ${variant === 'primary' ? 'bg-accent text-black hover:bg-accent-2 shadow-accent' : variant === 'secondary' ? 'bg-surface-2 text-secondary hover:bg-surface-3 border border-base' : 'bg-danger text-white hover:bg-danger-dark'} ${className}`
        : className}
      style={styled && variant === 'primary' ? { backgroundColor: 'var(--color-accent)', ...props.style } : props.style}
    >
      {loading && <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden="true" />}
      {!loading && icon}
      {children}
    </button>
  );
};
