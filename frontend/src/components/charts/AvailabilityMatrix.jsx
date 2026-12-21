import { useState } from 'react';
import { formatLatency, formatLocalDateTime } from '../../utils/formatters';

/**
 * Interactive 30-slot availability bar visualizing recent real checks.
 */
export default function AvailabilityMatrix({ checks = [], maxSlots = 30 }) {
  const [hovered, setHovered] = useState(null);

  const recent = checks.slice(-maxSlots);
  const emptySlots = Math.max(0, maxSlots - recent.length);
  const slots = [
    ...Array.from({ length: emptySlots }, (_, idx) => ({ empty: true, key: `empty-${idx}` })),
    ...recent.map((check, idx) => ({ empty: false, check, key: check.id || `chk-${idx}` })),
  ];

  const activeInfo = hovered
    ? `${formatLocalDateTime(hovered.checkedAt)} · ${hovered.status}${
        hovered.httpStatusCode ? ` (HTTP ${hovered.httpStatusCode})` : ''
      } · ${formatLatency(hovered.responseTime)}`
    : recent.length > 0
      ? `Hover any bar to inspect check details (${recent.length} recorded)`
      : 'No checks recorded yet';

  return (
    <div className="space-y-3">
      <div className="font-mono text-xs text-ink-secondary min-h-[18px]">{activeInfo}</div>

      <div
        className="grid gap-1.5 h-12"
        style={{ gridTemplateColumns: `repeat(${maxSlots}, minmax(0, 1fr))` }}
      >
        {slots.map((slot) => {
          if (slot.empty) {
            return (
              <div
                key={slot.key}
                className="h-full rounded-[4px] bg-cloud border border-black/5"
                title="No check recorded for this slot"
              />
            );
          }

          const isUp = slot.check.status === 'UP';
          return (
            <button
              key={slot.key}
              type="button"
              onMouseEnter={() => setHovered(slot.check)}
              onFocus={() => setHovered(slot.check)}
              onMouseLeave={() => setHovered(null)}
              className={`h-full rounded-[4px] transition-transform duration-150 hover:-translate-y-0.5 focus:outline-none ${
                isUp ? 'bg-statusUp-dot hover:bg-ink' : 'bg-statusDown-dot hover:bg-statusDown-ink'
              }`}
              aria-label={`${slot.check.status} at ${formatLocalDateTime(slot.check.checkedAt)}`}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between font-mono text-xs text-ink-muted pt-1.5 border-t border-black/10">
        <span>{recent.length > 0 ? `${recent.length} checks ago` : 'Oldest'}</span>
        <span className="text-ink font-medium">Latest</span>
      </div>
    </div>
  );
}
