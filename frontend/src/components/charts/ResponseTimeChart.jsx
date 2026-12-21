import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatLocalDateTime, formatShortTime } from '../../utils/formatters';

function CustomTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  const isDown = item.status === 'DOWN';

  return (
    <div className="bg-void text-white rounded-2xl px-3.5 py-2.5 shadow-float border border-white/15 font-mono text-xs space-y-1">
      {item.targetName && <div className="text-white/75 font-sans font-medium">{item.targetName}</div>}
      <div className="flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full ${isDown ? 'bg-statusDown-dot' : 'bg-[#4ADE80]'}`}
        />
        <span className="font-semibold">
          {item.responseTime !== null && item.responseTime !== undefined
            ? `${item.responseTime} ms`
            : 'No response'}
        </span>
        {item.httpStatusCode && <span className="text-white/60">HTTP {item.httpStatusCode}</span>}
      </div>
      <div className="text-white/50">{formatLocalDateTime(item.checkedAt)}</div>
    </div>
  );
}

/**
 * Recharts response-time visualization bound strictly to real PostgreSQL monitoring checks.
 */
export default function ResponseTimeChart({ points = [], height = 260, emptyMessage }) {
  if (!points || points.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex flex-col items-center justify-center text-center px-6 bg-cloud rounded-2xl border border-dashed border-black/15"
      >
        <p className="text-sm font-medium text-ink">No response-time records yet</p>
        <p className="text-xs text-ink-muted mt-1 max-w-sm">
          {emptyMessage ||
            'Trigger a manual check or wait for the 1-minute scheduler to plot live latency measurements.'}
        </p>
      </div>
    );
  }

  const chartData = points.map((p) => ({
    ...p,
    timeLabel: formatShortTime(p.checkedAt),
    value: typeof p.responseTime === 'number' ? p.responseTime : 0,
  }));

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 26, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="sybLatencyFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FE4701" stopOpacity={0.2} />
              <stop offset="100%" stopColor="#FE4701" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#E5E5E5" strokeDasharray="3 4" vertical={false} />
          <XAxis
            dataKey="timeLabel"
            tick={{ fontSize: 11, fill: '#686868', fontFamily: 'IBM Plex Mono, monospace' }}
            axisLine={{ stroke: '#E0E0E0' }}
            tickLine={false}
            minTickGap={28}
          />
          <YAxis
            tick={{ fontSize: 11, fill: '#686868', fontFamily: 'IBM Plex Mono, monospace' }}
            axisLine={false}
            tickLine={false}
            unit="ms"
            width={54}
          />
          <Tooltip content={<CustomTooltip />} />
          <Area
            type="monotone"
            dataKey="value"
            stroke="#FE4701"
            strokeWidth={2.2}
            fill="url(#sybLatencyFill)"
            dot={(dotProps) => {
              const { cx, cy, payload, index } = dotProps;
              if (cx === undefined || cy === undefined) return null;
              const isDown = payload.status === 'DOWN';
              if (!isDown && chartData.length > 35) return null;
              return (
                <circle
                  key={`dot-${index}`}
                  cx={cx}
                  cy={cy}
                  r={isDown ? 4.5 : 3}
                  fill={isDown ? '#E91923' : '#FE4701'}
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              );
            }}
            activeDot={{ r: 5.5, fill: '#111111', stroke: '#FFFFFF', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
