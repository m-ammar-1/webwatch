import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { incidentsService } from '../services/endpoints';
import { getErrorMessage } from '../services/api';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import PaginationBar from '../components/ui/PaginationBar';
import { formatDuration, formatLocalDateTime } from '../utils/formatters';

export default function IncidentsPage() {
  const [data, setData] = useState({
    ongoing: [],
    resolved: [],
    counts: { ongoing: 0, resolved: 0, total: 0 },
    meta: { page: 1, limit: 20, totalResolved: 0, totalPages: 1 },
  });
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadIncidents = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      setError('');
      try {
        const res = await incidentsService.getAll({
          status: statusFilter === 'ALL' ? undefined : statusFilter,
          page,
          limit: 20,
        });
        setData(res);
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to load incidents.'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [statusFilter, page],
  );

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  return (
    <div className="flex-1 flex flex-col">
      <header className="min-h-16 px-6 py-3 bg-canvas border-b border-mist flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl uppercase tracking-tight text-ink">INCIDENTS</h1>
          <p className="font-mono text-xs text-ink-muted">
            Automatic downtime detection and resolution log
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={() => loadIncidents(true)}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      </header>

      {/* Top Summary Ledger */}
      <section className="grid grid-cols-3 border-b border-mist bg-white">
        <div className="px-6 py-4 border-r border-mist">
          <div className="font-mono text-xs uppercase text-ink-muted">Ongoing</div>
          <div className="font-heading text-2xl text-statusDown-ink mt-1 tabular-nums">
            {data.counts.ongoing}
          </div>
        </div>
        <div className="px-6 py-4 border-r border-mist">
          <div className="font-mono text-xs uppercase text-ink-muted">Resolved</div>
          <div className="font-heading text-2xl text-statusUp-ink mt-1 tabular-nums">
            {data.counts.resolved}
          </div>
        </div>
        <div className="px-6 py-4">
          <div className="font-mono text-xs uppercase text-ink-muted">Total Recorded</div>
          <div className="font-heading text-2xl text-ink mt-1 tabular-nums">
            {data.counts.total}
          </div>
        </div>
      </section>

      <div className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
        <div className="flex items-center gap-1.5 font-mono text-xs">
          {['ALL', 'ONGOING', 'RESOLVED'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStatusFilter(tab);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-full border transition-colors ${
                statusFilter === tab
                  ? 'bg-ink text-white border-ink'
                  : 'bg-white text-ink-secondary border-mist hover:border-sage'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-sm">
            {error}
          </div>
        )}

        {/* Ongoing Incidents Section */}
        {statusFilter !== 'RESOLVED' && (
          <section className="space-y-3">
            <h2 className="font-heading text-sm uppercase tracking-wide text-ink">
              ONGOING INCIDENTS ({data.ongoing.length})
            </h2>

            {loading ? (
              <div className="h-24 rounded-2xl bg-white border border-mist animate-pulse" />
            ) : data.ongoing.length === 0 ? (
              <div className="bg-white border border-mist rounded-2xl p-6 flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-statusUp-dot shrink-0" />
                <p className="text-sm text-ink-secondary">
                  No ongoing downtime incidents right now. All monitored targets are steady.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.ongoing.map((inc) => (
                  <div
                    key={inc.id}
                    className="bg-white border border-statusDown-border border-l-4 border-l-statusDown-dot rounded-2xl p-5 shadow-sheet flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status="ONGOING" />
                        <Link
                          to={`/targets/${inc.targetId}`}
                          className="font-semibold text-base text-ink hover:text-sage-deep"
                        >
                          {inc.targetName}
                        </Link>
                      </div>
                      <p className="text-sm text-statusDown-ink flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        {inc.description}
                      </p>
                      <div className="font-mono text-xs text-ink-muted">
                        Started {formatLocalDateTime(inc.startedAt)} · Elapsed{' '}
                        <strong className="text-statusDown-ink">
                          {formatDuration(inc.startedAt)}
                        </strong>
                      </div>
                    </div>
                    <Link to={`/targets/${inc.targetId}`}>
                      <Button variant="secondary" size="sm">
                        Inspect Target →
                      </Button>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Resolved Incidents Section */}
        {statusFilter !== 'ONGOING' && (
          <section className="bg-white border border-mist rounded-2xl overflow-hidden shadow-sheet">
            <div className="px-6 py-4 border-b border-cloud">
              <h2 className="font-heading text-sm uppercase tracking-wide text-ink">
                RESOLVED INCIDENTS ({data.counts.resolved})
              </h2>
            </div>

            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2].map((n) => (
                  <div key={n} className="h-14 rounded-lg bg-cloud animate-pulse" />
                ))}
              </div>
            ) : data.resolved.length === 0 ? (
              <div className="p-10 text-center text-sm text-ink-secondary">
                No resolved incidents recorded yet.
              </div>
            ) : (
              <>
                <div className="divide-y divide-cloud">
                  {data.resolved.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-5 hover:bg-canvas/60 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status="RESOLVED" />
                          <Link
                            to={`/targets/${inc.targetId}`}
                            className="font-semibold text-sm text-ink hover:text-sage-deep"
                          >
                            {inc.targetName}
                          </Link>
                        </div>
                        <p className="text-sm text-ink-secondary">{inc.description}</p>
                      </div>
                      <div className="font-mono text-xs text-ink-muted md:text-right shrink-0 space-y-0.5">
                        <div className="text-ink font-medium">
                          Duration: {formatDuration(inc.startedAt, inc.resolvedAt)}
                        </div>
                        <div>
                          {formatLocalDateTime(inc.startedAt)} →{' '}
                          {formatLocalDateTime(inc.resolvedAt)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <PaginationBar
                  page={data.meta.page}
                  totalPages={data.meta.totalPages}
                  total={data.meta.totalResolved}
                  limit={data.meta.limit}
                  onPageChange={(p) => setPage(p)}
                />
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
