// src/components/UI/Button.tsx
import React from 'react';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: React.ReactNode;
  loading?: boolean;
}

export const Button: React.FC<ButtonProps> = ({ variant = 'primary', children, className, icon, loading = false, disabled, ...props }) => {
  const baseClasses = 'h-10 px-4 rounded-xl font-medium transition-colors flex items-center justify-center';
  let variantClasses = '';
  if (variant === 'primary') variantClasses = 'bg-accent text-black hover:bg-accent-2 shadow-accent';
  else if (variant === 'secondary') variantClasses = 'bg-surface-2 text-secondary hover:bg-surface-3 border border-base';
  else if (variant === 'danger') variantClasses = 'bg-danger text-white hover:bg-danger-dark';

  return (
    <button className={`${baseClasses} ${variantClasses} ${className}`} style={{ backgroundColor: variant === 'primary' ? 'var(--color-accent)' : undefined }} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading ? <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
};