import { ArrowRight } from 'lucide-react';

/**
 * Sybiosme signature expanding-disc pill button:
 * At rest, a circular disc frames the arrow on the left; on hover, the disc expands
 * seamlessly across the full pill width while the arrow nudges right.
 */
export default function ActionPill({
  children,
  subtitle = '',
  variant = 'orange', // 'orange' | 'darkOutline' | 'lightOutline'
  className = '',
  type = 'button',
  onClick,
  ...props
}) {
  const variantClass =
    variant === 'darkOutline'
      ? 'syb-pill-dark-outline'
      : variant === 'lightOutline'
        ? 'syb-pill-light-outline'
        : 'syb-pill-orange';

  return (
    <button
      type={type}
      onClick={onClick}
      className={`syb-pill ${variantClass} ${className}`}
      {...props}
    >
      <span className="syb-pill-disc" aria-hidden="true" />
      <span className="syb-pill-arrow" aria-hidden="true">
        <ArrowRight className="w-4 h-4 stroke-[2.2]" />
      </span>
      <span className="syb-pill-label text-left leading-tight">
        <span className="block text-[15px] font-medium">{children}</span>
        {subtitle && (
          <span className="block text-[11px] opacity-80 font-normal leading-none mt-0.5">
            {subtitle}
          </span>
        )}
      </span>
    </button>
  );
}
