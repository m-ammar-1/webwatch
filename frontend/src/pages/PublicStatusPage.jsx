import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { publicStatusService } from '../services/endpoints';
import WebWatchLogo from '../components/brand/WebWatchLogo';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import AvailabilityMatrix from '../components/charts/AvailabilityMatrix';
import ResponseTimeChart from '../components/charts/ResponseTimeChart';
import {
  formatDuration,
  formatLatency,
  formatLocalDateTime,
  formatRelativeTime,
  formatUptime,
} from '../utils/formatters';

/**
 * Unauthenticated public status page (/status/:slug).
 * Styled in Sybiosme paper-and-ink + halftone mesh tile aesthetic.
 */
export default function PublicStatusPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const loadStatus = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      setNotFound(false);
      try {
        const res = await publicStatusService.getBySlug(slug);
        setData(res);
      } catch {
        setNotFound(true);
        setData(null);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [slug],
  );

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (data?.name) {
      document.title = `${data.name} Status | WebWatch`;
    }
  }, [data?.name]);

  const tileClass =
    data?.currentStatus === 'DOWN'
      ? 'syb-tile-void'
      : data?.currentStatus === 'UP'
        ? 'syb-tile-orange'
        : 'syb-tile-graphite';

  return (
    <div className="min-h-screen halftone-paper-surface text-ink flex flex-col">
      <header className="bg-white/85 backdrop-blur-md border-b border-black/10 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-6 h-16 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/">
              <WebWatchLogo size={25} />
            </Link>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cloud border border-black/10 font-mono text-[11px] text-ink uppercase font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              Public Status
            </span>
          </div>

          {data && (
            <div className="flex items-center gap-3 font-mono text-xs text-ink-muted">
              <span>Last checked {formatRelativeTime(data.lastCheckedAt)}</span>
              <Button
                variant="secondary"
                size="sm"
                loading={refreshing}
                onClick={() => loadStatus(true)}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </Button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10">
        {loading ? (
          <div className="space-y-6">
            <div className="h-48 rounded-[28px] bg-white border border-black/10 animate-pulse" />
            <div className="h-36 rounded-[28px] bg-white border border-black/10 animate-pulse" />
          </div>
        ) : notFound || !data ? (
          <div className="syb-panel p-12 text-center max-w-lg mx-auto space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-cloud text-ink-secondary flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h1 className="font-heading text-2xl text-ink">Status page unavailable</h1>
            <p className="text-sm text-ink-muted">
              The public status page <span className="font-mono text-ink">/status/{slug}</span> does
              not exist or has been set to private by its owner.
            </p>
            <div className="pt-2">
              <Link to="/">
                <Button variant="primary" size="sm">
                  Go to WebWatch Home
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Asymmetric 7/5 Sybiosme Squircle Hero */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 syb-panel p-7 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status={data.currentStatus}
                      suffix={
                        data.currentStatus === 'UP'
                          ? '· OPERATIONAL'
                          : data.currentStatus === 'DOWN'
                            ? '· DISRUPTED'
                            : ''
                      }
                    />
                    {!data.monitoringActive && <StatusBadge status="PAUSED" />}
                  </div>

                  <h1 className="font-heading text-3xl sm:text-[42px] leading-[1.03] tracking-[-0.05em] text-ink">
                    {data.name}
                  </h1>

                  {data.description && (
                    <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                      {data.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-black/10 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-ink-muted">
                  <span>/status/{data.publicSlug}</span>
                  <span>Updated {formatLocalDateTime(data.lastCheckedAt)}</span>
                </div>
              </div>

              {/* Signature Halftone Mesh Uptime Tile */}
              <div
                className={`lg:col-span-5 rounded-[28px] p-7 text-white flex flex-col justify-between overflow-hidden syb-tile-dots ${tileClass}`}
              >
                <div className="relative z-10">
                  <div className="font-mono text-xs uppercase tracking-widest text-white/80">
                    30-Day Uptime Estimate
                  </div>
                  <div className="font-heading text-5xl sm:text-[56px] leading-none text-white mt-3 tabular-nums">
                    {formatUptime(data.uptime?.['30d']?.uptimePercentage)}
                  </div>
                  <p className="text-xs text-white/80 mt-2.5 leading-relaxed">{data.uptimeNote}</p>
                </div>

                <div className="relative z-10 grid grid-cols-3 divide-x divide-white/20 pt-5 mt-6 border-t border-white/20 font-mono tabular-nums">
                  <div className="pr-3">
                    <div className="text-[11px] text-white/70">24H</div>
                    <div className="text-sm font-semibold text-white mt-0.5">
                      {formatUptime(data.uptime?.['24h']?.uptimePercentage)}
                    </div>
                  </div>
                  <div className="px-3">
                    <div className="text-[11px] text-white/70">7D</div>
                    <div className="text-sm font-semibold text-white mt-0.5">
                      {formatUptime(data.uptime?.['7d']?.uptimePercentage)}
                    </div>
                  </div>
                  <div className="pl-3">
                    <div className="text-[11px] text-white/70">LATEST</div>
                    <div className="text-sm font-semibold text-white mt-0.5">
                      {formatLatency(data.latestResponseTime)}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 30-Check Availability History */}
            <section className="syb-panel p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading text-lg text-ink">Recent availability history</h2>
                <span className="font-mono text-xs text-ink-muted">
                  Last {Math.min(30, data.recentHistory?.length || 0)} recorded checks
                </span>
              </div>
              <AvailabilityMatrix checks={data.recentHistory || []} maxSlots={30} />
            </section>

            {/* Lower Split: Latency Chart + Sanitized Incidents */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 syb-panel p-6 sm:p-7 space-y-4">
                <h2 className="font-heading text-lg text-ink">Response latency</h2>
                <ResponseTimeChart
                  points={data.recentHistory || []}
                  height={210}
                  emptyMessage="No response-time history recorded for this service yet."
                />
              </div>

              <div className="lg:col-span-5 syb-panel p-6 sm:p-7 space-y-4">
                <h2 className="font-heading text-lg text-ink">Recent incidents</h2>

                {!data.recentIncidents || data.recentIncidents.length === 0 ? (
                  <p className="text-sm text-ink-muted py-6 text-center">
                    No recent incidents recorded for this service.
                  </p>
                ) : (
                  <div className="divide-y divide-black/10">
                    {data.recentIncidents.map((inc, idx) => (
                      <div key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge status={inc.status} />
                          <span className="font-mono text-xs text-ink-muted">
                            {formatDuration(inc.startedAt, inc.resolvedAt)}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-ink">{inc.summary}</div>
                        <div className="font-mono text-xs text-ink-muted">
                          {formatLocalDateTime(inc.startedAt)}
                          {inc.resolvedAt ? ` → ${formatLocalDateTime(inc.resolvedAt)}` : ' · Ongoing'}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      <footer className="bg-accent text-white py-3">
        <div className="max-w-5xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider">
          <span>Uptime percentage is estimated from periodic 1-minute HTTP checks.</span>
          <Link to="/" className="font-semibold hover:underline">
            Powered by WebWatch
          </Link>
        </div>
      </footer>
    </div>
  );
}
