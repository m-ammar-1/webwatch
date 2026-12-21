import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-accent text-white hover:bg-accent-deep border-transparent',
  dark: 'bg-ink text-white hover:bg-ink-hover border-transparent',
  secondary: 'bg-white text-ink border-black/20 hover:border-ink',
  sage: 'bg-ink text-white hover:bg-ink-hover border-transparent',
  ghost: 'bg-transparent text-ink-secondary border-transparent hover:bg-cloud hover:text-ink',
  danger: 'bg-statusDown-dot text-white hover:bg-statusDown-ink border-transparent',
  dangerOutline:
    'bg-white text-statusDown-ink border-statusDown-border hover:bg-statusDown-soft',
};

const SIZES = {
  sm: 'px-3.5 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
  lg: 'px-6 py-3 text-sm',
};

export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className = '',
  type = 'button',
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-full font-medium tracking-[-0.02em] border transition-all duration-150 active:scale-[0.97] focus:outline-none focus:ring-2 focus:ring-accent/35 disabled:opacity-50 disabled:cursor-not-allowed ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
      {children}
    </button>
  );
}
