/**
 * Custom original WebWatch hexagonal geometric monogram inspired by precision industrial marks.
 */
export default function WebWatchLogo({
  size = 28,
  showWordmark = true,
  inverted = false,
  className = '',
}) {
  const strokeColor = inverted ? '#FFFFFF' : '#111111';
  const dotColor = '#FE4701';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M9.5 2.5H26.5L33.5 16L26.5 29.5H9.5L2.5 16L9.5 2.5Z"
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="M10.5 11L14.2 21.5L18 13.5L21.8 21.5L25.5 11"
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="18" cy="7.2" r="2.1" fill={dotColor} />
      </svg>
      {showWordmark && (
        <span
          className={`font-heading text-base font-semibold tracking-[-0.04em] ${
            inverted ? 'text-white' : 'text-ink'
          }`}
        >
          WebWatch
        </span>
      )}
    </span>
  );
}
