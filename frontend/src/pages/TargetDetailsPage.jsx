import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  incidentsService,
  monitoringService,
  targetsService,
} from '../services/endpoints';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import ConfirmModal from '../components/ui/ConfirmModal';
import PaginationBar from '../components/ui/PaginationBar';
import TargetFormModal from '../components/targets/TargetFormModal';
import ResponseTimeChart from '../components/charts/ResponseTimeChart';
import {
  formatDuration,
  formatLatency,
  formatLocalDateTime,
  formatRelativeTime,
  formatUptime,
} from '../utils/formatters';

export default function TargetDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [target, setTarget] = useState(null);
  const [period, setPeriod] = useState('24h');
  const [uptimeData, setUptimeData] = useState(null);
  const [responseData, setResponseData] = useState(null);
  const [checksData, setChecksData] = useState({ data: [], meta: { total: 0, page: 1, limit: 15, totalPages: 1 } });
  const [incidentsData, setIncidentsData] = useState({ ongoing: [], resolved: [], counts: { ongoing: 0, resolved: 0, total: 0 } });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [toggling, setToggling] = useState(false);

  // History filters & pagination
  const [activeTab, setActiveTab] = useState('history');
  const [checkPage, setCheckPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Public status inline editor
  const [pubEnabled, setPubEnabled] = useState(false);
  const [pubSlug, setPubSlug] = useState('');
  const [savingPub, setSavingPub] = useState(false);
  const [copied, setCopied] = useState(false);

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadAnalytics = useCallback(
    async (selectedPeriod) => {
      const [up, rt] = await Promise.all([
        monitoringService.getUptime(id, selectedPeriod),
        monitoringService.getResponseTimes(id, selectedPeriod),
      ]);
      setUptimeData(up);
      setResponseData(rt);
    },
    [id],
  );

  const loadChecks = useCallback(
    async (pageVal, filters) => {
      const res = await monitoringService.getChecks(id, {
        page: pageVal,
        limit: 15,
        status: filters.status || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
      });
      setChecksData(res);
    },
    [id],
  );

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [t, up, rt, ch, inc] = await Promise.all([
        targetsService.getById(id),
        monitoringService.getUptime(id, period),
        monitoringService.getResponseTimes(id, period),
        monitoringService.getChecks(id, {
          page: checkPage,
          limit: 15,
          status: statusFilter || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
        }),
        incidentsService.getByTarget(id),
      ]);
      setTarget(t);
      setPubEnabled(Boolean(t.isPublic));
      setPubSlug(t.publicSlug || '');
      setUptimeData(up);
      setResponseData(rt);
      setChecksData(ch);
      setIncidentsData(inc);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load monitoring target details.'));
    } finally {
      setLoading(false);
    }
  }, [id, period, checkPage, statusFilter, fromDate, toDate]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handlePeriodChange = async (nextPeriod) => {
    setPeriod(nextPeriod);
    try {
      await loadAnalytics(nextPeriod);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load analytics.'), 'error');
    }
  };

  const handleCheckNow = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const res = await monitoringService.checkNow(id);
      const status = res.check?.status || 'UNKNOWN';
      showToast(
        `Check complete: ${status}${res.check?.responseTime ? ` (${res.check.responseTime} ms)` : ''}`,
        status === 'UP' ? 'success' : 'error',
      );
      await loadAll();
    } catch (err) {
      showToast(getErrorMessage(err, 'Manual check failed.'), 'error');
    } finally {
      setChecking(false);
    }
  };

  const handleToggleActive = async () => {
    setToggling(true);
    try {
      const updated = await targetsService.toggleActive(id);
      setTarget(updated);
      showToast(`Monitoring ${updated.isActive ? 'resumed' : 'paused'}.`, 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to toggle monitoring.'), 'error');
    } finally {
      setToggling(false);
    }
  };

  const handleSavePublicSettings = async (e) => {
    e.preventDefault();
    setSavingPub(true);
    try {
      const cleanSlug = pubSlug.trim().toLowerCase();
      const updated = await targetsService.update(id, {
        isPublic: pubEnabled,
        publicSlug: cleanSlug || null,
      });
      setTarget(updated);
      setPubEnabled(Boolean(updated.isPublic));
      setPubSlug(updated.publicSlug || '');
      showToast('Public status page settings saved.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update public status settings.'), 'error');
    } finally {
      setSavingPub(false);
    }
  };

  const handleEditTarget = async (payload) => {
    const updated = await targetsService.update(id, payload);
    setTarget(updated);
    setPubEnabled(Boolean(updated.isPublic));
    setPubSlug(updated.publicSlug || '');
    showToast('Target updated.', 'success');
  };

  const handleDeleteTarget = async () => {
    setDeleting(true);
    try {
      await targetsService.remove(id);
      showToast('Target deleted.', 'info');
      navigate('/targets', { replace: true });
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not delete target.'), 'error');
      setDeleting(false);
    }
  };

  const applyFilters = async (e) => {
    e.preventDefault();
    setCheckPage(1);
    try {
      await loadChecks(1, { status: statusFilter, from: fromDate, to: toDate });
    } catch (err) {
      showToast(getErrorMessage(err, 'Invalid date or status filter.'), 'error');
    }
  };

  const resetFilters = async () => {
    setStatusFilter('');
    setFromDate('');
    setToDate('');
    setCheckPage(1);
    await loadChecks(1, { status: '', from: '', to: '' });
  };

  const copyPublicUrl = () => {
    if (!target?.publicSlug) return;
    const fullUrl = `${window.location.origin}/status/${target.publicSlug}`;
    navigator.clipboard?.writeText(fullUrl);
    setCopied(true);
    showToast('Public status URL copied to clipboard.', 'success');
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div className="p-8 space-y-5 max-w-[1440px] w-full mx-auto">
        <div className="h-10 w-64 rounded-lg bg-cloud animate-pulse" />
        <div className="h-32 rounded-2xl bg-white border border-mist animate-pulse" />
        <div className="h-72 rounded-2xl bg-white border border-mist animate-pulse" />
      </div>
    );
  }

  if (error || !target) {
    return (
      <div className="p-8 max-w-xl mx-auto">
        <div className="bg-white border border-mist rounded-2xl p-8 text-center space-y-4">
          <h1 className="font-heading text-xl uppercase text-ink">TARGET UNAVAILABLE</h1>
          <p className="text-sm text-statusDown-ink">{error || 'Target not found.'}</p>
          <Link to="/targets">
            <Button variant="primary" size="sm">
              ← Back to Targets
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const selectedUptime = uptimeData?.selected;

  return (
    <div className="flex-1 flex flex-col">
      {/* Header */}
      <header className="px-6 py-5 bg-canvas border-b border-mist">
        <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <Link
              to="/targets"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-ink-secondary hover:text-ink"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Targets
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-heading text-2xl sm:text-3xl uppercase tracking-tight text-ink">
                {target.name}
              </h1>
              <StatusBadge
                status={target.currentStatus}
                suffix={target.latestHttpStatusCode || ''}
              />
              {!target.isActive && <StatusBadge status="PAUSED" />}
            </div>
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-ink-secondary">
              <a
                href={target.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 hover:text-ink underline"
              >
                {target.url}
                <ExternalLink className="w-3 h-3" />
              </a>
              <span>·</span>
              <span>Last checked {formatRelativeTime(target.lastCheckedAt)}</span>
            </div>
            {target.description && (
              <p className="text-sm text-ink-secondary max-w-2xl">{target.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" loading={checking} onClick={handleCheckNow}>
              <RefreshCw className="w-3.5 h-3.5" />
              Check Now
            </Button>
            <Button variant="secondary" size="sm" loading={toggling} onClick={handleToggleActive}>
              {target.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {target.isActive ? 'Pause' : 'Resume'}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 className="w-3.5 h-3.5" />
              Edit
            </Button>
            <Button variant="dangerOutline" size="sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </Button>
          </div>
        </div>
      </header>

      <div className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
        {/* Period Switcher + Uptime & Latency Ledger */}
        <section className="bg-white border border-mist rounded-2xl overflow-hidden shadow-sheet">
          <div className="px-6 py-4 border-b border-cloud flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-heading text-sm uppercase tracking-wide text-ink">
                AVAILABILITY &amp; PERFORMANCE
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {uptimeData?.note ||
                  'Uptime is estimated from recorded monitoring checks within the selected period.'}
              </p>
            </div>

            <div className="inline-flex p-1 rounded-full bg-cloud border border-mist font-mono text-xs">
              {['24h', '7d', '30d'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handlePeriodChange(p)}
                  className={`px-3.5 py-1 rounded-full transition-colors ${
                    period === p
                      ? 'bg-ink text-white font-semibold'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  {p === '24h' ? 'Last 24h' : p === '7d' ? 'Last 7d' : 'Last 30d'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-cloud">
            <div className="p-5">
              <div className="font-mono text-xs uppercase text-ink-muted">Uptime ({period})</div>
              <div className="font-heading text-3xl text-ink mt-1 tabular-nums">
                {formatUptime(selectedUptime?.uptimePercentage)}
              </div>
              <div className="font-mono text-xs text-ink-muted mt-1">
                {selectedUptime
                  ? `${selectedUptime.successfulChecks} / ${selectedUptime.totalChecks} checks passed`
                  : '0 checks'}
              </div>
            </div>

            <div className="p-5">
              <div className="font-mono text-xs uppercase text-ink-muted">Latest Latency</div>
              <div className="font-mono text-2xl font-bold text-ink mt-1.5 tabular-nums">
                {formatLatency(responseData?.latestResponseTime)}
              </div>
              <div className="font-mono text-xs text-ink-muted mt-1">Most recent recorded check</div>
            </div>

            <div className="p-5">
              <div className="font-mono text-xs uppercase text-ink-muted">Average Latency</div>
              <div className="font-mono text-2xl font-bold text-sage-deep mt-1.5 tabular-nums">
                {formatLatency(responseData?.averageResponseTime)}
              </div>
              <div className="font-mono text-xs text-ink-muted mt-1">
                Across {responseData?.totalChecksInPeriod || 0} checks ({period})
              </div>
            </div>

            <div className="p-5">
              <div className="font-mono text-xs uppercase text-ink-muted">Min / Max Latency</div>
              <div className="font-mono text-xl font-bold text-ink mt-1.5 tabular-nums">
                {formatLatency(responseData?.minResponseTime)} /{' '}
                {formatLatency(responseData?.maxResponseTime)}
              </div>
              <div className="font-mono text-xs text-ink-muted mt-1">Period range</div>
            </div>
          </div>

          <div className="p-6 border-t border-cloud">
            <ResponseTimeChart points={responseData?.points || []} height={270} />
          </div>
        </section>

        {/* Public Status Settings Strip */}
        <section className="bg-white border border-mist rounded-2xl p-6 shadow-sheet">
          <form
            onSubmit={handleSavePublicSettings}
            className="flex flex-col lg:flex-row lg:items-end justify-between gap-5"
          >
            <div className="space-y-2 flex-1">
              <h2 className="font-heading text-sm uppercase tracking-wide text-ink">
                PUBLIC STATUS PAGE SETTINGS
              </h2>
              <label className="inline-flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pubEnabled}
                  onChange={(e) => setPubEnabled(e.target.checked)}
                  className="w-4 h-4 accent-sage rounded"
                />
                <span className="text-sm text-ink-secondary">
                  Make this target&apos;s availability publicly viewable without authentication
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <div className="flex items-center rounded-lg bg-canvas border border-mist overflow-hidden focus-within:border-sage max-w-sm w-full">
                  <span className="px-3 py-2 bg-cloud text-ink-muted font-mono text-xs border-r border-mist">
                    /status/
                  </span>
                  <input
                    type="text"
                    value={pubSlug}
                    onChange={(e) => setPubSlug(e.target.value.toLowerCase())}
                    placeholder="auto-generated-slug"
                    className="flex-1 px-3 py-2 bg-transparent font-mono text-xs text-ink focus:outline-none"
                  />
                </div>
                <Button type="submit" variant="primary" size="sm" loading={savingPub}>
                  Save Public Settings
                </Button>
              </div>
            </div>

            {target.isPublic && target.publicSlug && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button variant="secondary" size="sm" onClick={copyPublicUrl}>
                  {copied ? <Check className="w-3.5 h-3.5 text-statusUp-dot" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Link'}
                </Button>
                <Link to={`/status/${target.publicSlug}`} target="_blank" rel="noreferrer">
                  <Button variant="sage" size="sm">
                    Open Public Page
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </Link>
              </div>
            )}
          </form>
        </section>

        {/* Tabbed History & Incident Workspace */}
        <section className="bg-white border border-mist rounded-2xl overflow-hidden shadow-sheet">
          <div className="px-6 py-4 border-b border-cloud flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`px-4 py-1.5 rounded-full font-mono text-xs font-medium transition-colors ${
                  activeTab === 'history'
                    ? 'bg-ink text-white'
                    : 'bg-canvas text-ink-secondary hover:text-ink'
                }`}
              >
                Monitoring History ({checksData.meta?.total || 0})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('incidents')}
                className={`px-4 py-1.5 rounded-full font-mono text-xs font-medium transition-colors ${
                  activeTab === 'incidents'
                    ? 'bg-ink text-white'
                    : 'bg-canvas text-ink-secondary hover:text-ink'
                }`}
              >
                Incidents ({incidentsData.counts?.total || 0})
              </button>
            </div>
          </div>

          {activeTab === 'history' ? (
            <>
              {/* Filter Bar */}
              <form
                onSubmit={applyFilters}
                className="px-6 py-3.5 bg-canvas/70 border-b border-cloud flex flex-wrap items-end gap-3 text-xs"
              >
                <div>
                  <label className="block font-mono text-[11px] uppercase text-ink-muted mb-1">
                    Status
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-mist font-mono text-xs text-ink"
                  >
                    <option value="">All</option>
                    <option value="UP">UP</option>
                    <option value="DOWN">DOWN</option>
                  </select>
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase text-ink-muted mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-mist font-mono text-xs text-ink"
                  />
                </div>

                <div>
                  <label className="block font-mono text-[11px] uppercase text-ink-muted mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-mist font-mono text-xs text-ink"
                  />
                </div>

                <Button type="submit" variant="primary" size="sm">
                  Apply Filters
                </Button>
                {(statusFilter || fromDate || toDate) && (
                  <Button variant="ghost" size="sm" onClick={resetFilters}>
                    Reset
                  </Button>
                )}
              </form>

              {checksData.data.length === 0 ? (
                <div className="p-10 text-center text-sm text-ink-secondary">
                  No monitoring checks found for this filter. Click <strong>Check Now</strong> above
                  to record an immediate check.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-cloud/60 border-b border-mist font-mono text-xs uppercase tracking-wider text-ink-secondary">
                          <th className="py-2.5 px-6 font-medium">Checked At (Local)</th>
                          <th className="py-2.5 px-4 font-medium">Status</th>
                          <th className="py-2.5 px-4 font-medium">HTTP Code</th>
                          <th className="py-2.5 px-4 font-medium text-right">Response Time</th>
                          <th className="py-2.5 px-6 font-medium">Error Message</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cloud text-xs font-mono">
                        {checksData.data.map((chk) => (
                          <tr key={chk.id} className="hover:bg-canvas/60">
                            <td className="py-3 px-6 text-ink whitespace-nowrap">
                              {formatLocalDateTime(chk.checkedAt)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StatusBadge status={chk.status} />
                            </td>
                            <td className="py-3 px-4 text-ink">
                              {chk.httpStatusCode ?? '—'}
                            </td>
                            <td className="py-3 px-4 text-right text-ink tabular-nums">
                              {formatLatency(chk.responseTime)}
                            </td>
                            <td className="py-3 px-6 font-sans text-xs text-statusDown-ink max-w-md truncate">
                              {chk.errorMessage || (
                                <span className="text-ink-muted font-mono">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <PaginationBar
                    page={checksData.meta.page}
                    totalPages={checksData.meta.totalPages}
                    total={checksData.meta.total}
                    limit={checksData.meta.limit}
                    onPageChange={(nextPage) => setCheckPage(nextPage)}
                  />
                </>
              )}
            </>
          ) : (
            <div className="p-6 space-y-6">
              {incidentsData.ongoing.length > 0 && (
                <div className="space-y-3">
                  <h3 className="font-mono text-xs uppercase tracking-wider text-statusDown-ink font-semibold">
                    Ongoing Incidents ({incidentsData.ongoing.length})
                  </h3>
                  {incidentsData.ongoing.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-4 rounded-xl bg-statusDown-soft/60 border border-statusDown-border space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge status="ONGOING" />
                        <span className="font-mono text-xs text-statusDown-ink">
                          {formatDuration(inc.startedAt)} elapsed
                        </span>
                      </div>
                      <p className="text-sm font-medium text-ink">{inc.description}</p>
                      <p className="font-mono text-xs text-ink-secondary">
                        Started {formatLocalDateTime(inc.startedAt)}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-3">
                <h3 className="font-mono text-xs uppercase tracking-wider text-ink-secondary font-semibold">
                  Resolved Incidents ({incidentsData.resolved.length})
                </h3>
                {incidentsData.resolved.length === 0 ? (
                  <p className="text-sm text-ink-muted">No resolved incidents for this target.</p>
                ) : (
                  <div className="divide-y divide-cloud border border-mist rounded-xl overflow-hidden">
                    {incidentsData.resolved.map((inc) => (
                      <div key={inc.id} className="p-4 bg-white space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge status="RESOLVED" />
                          <span className="font-mono text-xs text-ink-secondary">
                            Duration: {formatDuration(inc.startedAt, inc.resolvedAt)}
                          </span>
                        </div>
                        <p className="text-sm text-ink">{inc.description}</p>
                        <p className="font-mono text-xs text-ink-muted">
                          {formatLocalDateTime(inc.startedAt)} → {formatLocalDateTime(inc.resolvedAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <TargetFormModal
        open={editOpen}
        initialTarget={target}
        onSubmit={handleEditTarget}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmModal
        open={deleteOpen}
        title="Delete Monitoring Target"
        message={`Permanently delete "${target.name}" and all of its checks and incidents?`}
        confirmLabel="Delete Target"
        loading={deleting}
        onConfirm={handleDeleteTarget}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
