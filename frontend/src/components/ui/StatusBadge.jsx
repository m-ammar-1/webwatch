const STATUS_STYLES = {
  UP: {
    wrap: 'bg-statusUp-soft border-statusUp-border text-statusUp-ink',
    dot: 'bg-statusUp-dot',
    label: 'UP',
  },
  DOWN: {
    wrap: 'bg-statusDown-soft border-statusDown-border text-statusDown-ink',
    dot: 'bg-statusDown-dot',
    label: 'DOWN',
  },
  UNKNOWN: {
    wrap: 'bg-cloud border-black/10 text-ink-secondary',
    dot: 'bg-ink-muted',
    label: 'UNCHECKED',
  },
  PAUSED: {
    wrap: 'bg-statusWarn-soft border-statusWarn-border text-statusWarn-ink',
    dot: 'bg-statusWarn-dot',
    label: 'PAUSED',
  },
  ONGOING: {
    wrap: 'bg-statusDown-soft border-statusDown-border text-statusDown-ink',
    dot: 'bg-statusDown-dot',
    label: 'ONGOING',
  },
  RESOLVED: {
    wrap: 'bg-statusUp-soft border-statusUp-border text-statusUp-ink',
    dot: 'bg-statusUp-dot',
    label: 'RESOLVED',
  },
};

export default function StatusBadge({ status = 'UNKNOWN', suffix = '', className = '' }) {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.UNKNOWN;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-mono text-[11px] font-medium whitespace-nowrap ${cfg.wrap} ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      <span>
        {cfg.label}
        {suffix ? ` ${suffix}` : ''}
      </span>
    </span>
  );
}
