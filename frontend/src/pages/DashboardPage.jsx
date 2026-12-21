import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Edit3,
  Globe,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  dashboardService,
  monitoringService,
  targetsService,
} from '../services/endpoints';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import ConfirmModal from '../components/ui/ConfirmModal';
import TargetFormModal from '../components/targets/TargetFormModal';
import ResponseTimeChart from '../components/charts/ResponseTimeChart';
import {
  formatDuration,
  formatLatency,
  formatLocalDateTime,
  formatRelativeTime,
  formatUptime,
} from '../utils/formatters';

export default function DashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // UI filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [chartTargetId, setChartTargetId] = useState('ALL');

  // Action states
  const [checkingIds, setCheckingIds] = useState({});
  const [togglingIds, setTogglingIds] = useState({});
  const [formOpen, setFormOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState(null);
  const [deletingTarget, setDeletingTarget] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const loadDashboard = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    setError('');
    try {
      const summary = await dashboardService.getSummary();
      setData(summary);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load dashboard summary.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSaveTarget = async (payload) => {
    if (editingTarget) {
      await targetsService.update(editingTarget.id, payload);
      showToast(`Updated "${payload.name}".`, 'success');
    } else {
      await targetsService.create(payload);
      showToast(`Added "${payload.name}" to monitoring.`, 'success');
    }
    setEditingTarget(null);
    await loadDashboard();
  };

  const handleCheckNow = async (target) => {
    if (checkingIds[target.id]) return;
    setCheckingIds((prev) => ({ ...prev, [target.id]: true }));
    try {
      const res = await monitoringService.checkNow(target.id);
      const status = res.check?.status || 'UNKNOWN';
      const ms = res.check?.responseTime;
      showToast(
        `${target.name}: ${status}${ms ? ` (${ms} ms)` : ''}`,
        status === 'UP' ? 'success' : 'error',
      );
      await loadDashboard();
    } catch (err) {
      showToast(getErrorMessage(err, 'Manual check failed.'), 'error');
    } finally {
      setCheckingIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }
  };

  const handleToggle = async (target) => {
    if (togglingIds[target.id]) return;
    setTogglingIds((prev) => ({ ...prev, [target.id]: true }));
    try {
      const updated = await targetsService.toggleActive(target.id);
      showToast(
        `${target.name} monitoring ${updated.isActive ? 'resumed' : 'paused'}.`,
        'info',
      );
      await loadDashboard();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update target state.'), 'error');
    } finally {
      setTogglingIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    try {
      await targetsService.remove(deletingTarget.id);
      showToast(`Deleted "${deletingTarget.name}".`, 'info');
      setDeletingTarget(null);
      await loadDashboard();
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete target.'), 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  const targets = data?.targets || [];
  const summary = data?.summary || {
    totalTargets: 0,
    activeTargets: 0,
    pausedTargets: 0,
    upTargets: 0,
    downTargets: 0,
    uncheckedTargets: 0,
    ongoingIncidents: 0,
    averageResponseTime: null,
    overallUptimePercentage: null,
  };
  const recentIncidents = data?.recentIncidents || [];
  const ongoingIncidents = recentIncidents.filter((i) => i.status === 'ONGOING');
  const recentChecks = useMemo(() => {
    const list =
      Array.isArray(data?.recentChecks) && data.recentChecks.length > 0
        ? data.recentChecks
        : [...(data?.responseTimeTrend || [])].reverse();
    if (chartTargetId === 'ALL') return list;
    return list.filter((c) => c.targetId === chartTargetId);
  }, [data, chartTargetId]);

  const filteredTargets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return targets.filter((t) => {
      const matchesQuery =
        !q || t.name.toLowerCase().includes(q) || t.url.toLowerCase().includes(q);
      if (!matchesQuery) return false;
      if (statusFilter === 'UP') return t.currentStatus === 'UP';
      if (statusFilter === 'DOWN') return t.currentStatus === 'DOWN';
      if (statusFilter === 'PAUSED') return !t.isActive;
      return true;
    });
  }, [targets, search, statusFilter]);

  const chartPoints = useMemo(() => {
    const trend = data?.responseTimeTrend || [];
    if (chartTargetId === 'ALL') return trend;
    return trend.filter((p) => p.targetId === chartTargetId);
  }, [data, chartTargetId]);

  return (
    <div className="flex-1 flex flex-col">
      {/* Top Utility Bar */}
      <header className="min-h-16 px-6 py-3.5 bg-white/85 backdrop-blur-md border-b border-black/10 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <span className="w-2 h-2 rounded-full bg-accent" />
          <h1 className="font-heading text-2xl text-ink">System overview.</h1>
          <span className="hidden sm:inline-block font-mono text-xs text-ink-muted">
            Live PostgreSQL telemetry
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            loading={refreshing}
            onClick={() => loadDashboard(true)}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setEditingTarget(null);
              setFormOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Target
          </Button>
        </div>
      </header>

      {/* Unified Hairline Telemetry Ledger (No 5 identical cards) */}
      <section className="grid grid-cols-2 xl:grid-cols-12 border-b border-mist bg-white">
        <div className="col-span-2 xl:col-span-4 px-6 py-5 border-b xl:border-b-0 xl:border-r border-mist flex items-center justify-between gap-4">
          <div>
            <div className="font-mono text-xs uppercase tracking-wider text-ink-muted">
              Overall Uptime (24h)
            </div>
            <div className="font-heading text-3xl sm:text-4xl tracking-tight text-ink mt-1 tabular-nums">
              {loading ? '—' : formatUptime(summary.overallUptimePercentage)}
            </div>
          </div>
          <svg width="98" height="34" viewBox="0 0 108 36" className="shrink-0" aria-hidden="true">
            <polyline
              fill="none"
              stroke="#FE4701"
              strokeWidth="2.2"
              strokeLinejoin="round"
              points="2,22 18,22 26,8 34,30 42,16 54,20 72,20 80,6 88,26 96,18 106,18"
            />
          </svg>
        </div>

        <div className="xl:col-span-3 px-6 py-5 border-r border-mist">
          <div className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Monitored Websites
          </div>
          <div className="flex items-baseline gap-2.5 mt-1.5 font-mono tabular-nums">
            <span className="text-2xl font-bold text-statusUp-ink">
              {loading ? '—' : summary.upTargets}{' '}
              <span className="text-xs font-medium">UP</span>
            </span>
            <span className="text-mist">/</span>
            <span className="text-2xl font-bold text-statusDown-ink">
              {loading ? '—' : summary.downTargets}{' '}
              <span className="text-xs font-medium">DOWN</span>
            </span>
          </div>
          <div className="font-mono text-xs text-ink-muted mt-1">
            {summary.totalTargets} total · {summary.activeTargets} active · {summary.pausedTargets}{' '}
            paused
          </div>
        </div>

        <div className="xl:col-span-3 px-6 py-5 xl:border-r border-mist">
          <div className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Avg Response (24h)
          </div>
          <div className="font-mono text-2xl font-bold text-ink mt-1.5 tabular-nums">
            {loading ? '—' : formatLatency(summary.averageResponseTime)}
          </div>
          <div className="font-mono text-xs text-ink-muted mt-1">
            Across recorded checks in last 24h
          </div>
        </div>

        <div
          className={`col-span-2 xl:col-span-2 px-6 py-5 border-t xl:border-t-0 border-mist flex xl:flex-col justify-between ${
            summary.ongoingIncidents > 0 ? 'bg-statusDown-soft/50' : ''
          }`}
        >
          <div className="font-mono text-xs uppercase tracking-wider text-ink-muted">
            Ongoing Incidents
          </div>
          <div className="flex items-center gap-2 mt-1 font-mono tabular-nums">
            <span
              className={`w-2 h-2 rounded-full ${
                summary.ongoingIncidents > 0 ? 'bg-statusDown-dot' : 'bg-statusUp-dot'
              }`}
            />
            <span
              className={`text-2xl font-bold ${
                summary.ongoingIncidents > 0 ? 'text-statusDown-ink' : 'text-statusUp-ink'
              }`}
            >
              {loading ? '—' : summary.ongoingIncidents}
            </span>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
        {error && (
          <div className="p-4 rounded-xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-sm flex items-center justify-between gap-4">
            <span>{error}</span>
            <Button variant="secondary" size="sm" onClick={() => loadDashboard(true)}>
              Retry
            </Button>
          </div>
        )}

        {!loading && targets.length === 0 ? (
          /* Clean First-Run Empty State */
          <div className="bg-white border border-mist rounded-2xl p-10 text-center max-w-xl mx-auto shadow-sheet space-y-4">
            <div className="w-12 h-12 rounded-xl bg-sage-soft text-sage-deep flex items-center justify-center mx-auto">
              <Globe className="w-6 h-6" />
            </div>
            <h2 className="font-heading text-xl uppercase text-ink">
              ADD YOUR FIRST MONITORING TARGET
            </h2>
            <p className="text-sm text-ink-secondary leading-relaxed">
              You have no websites or API endpoints registered yet. Add a public URL such as{' '}
              <span className="font-mono text-ink">https://example.com</span> to begin 1-minute
              automated monitoring and real uptime tracking.
            </p>
            <div className="pt-2">
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  setEditingTarget(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="w-4 h-4" />
                Add Your First Target
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Asymmetric 8/4 Operational Split */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* Left 8 Cols: Monitored Websites Table */}
              <div className="xl:col-span-8 bg-white border border-mist rounded-2xl overflow-hidden shadow-sheet">
                <div className="px-5 py-4 border-b border-cloud flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-heading text-sm uppercase tracking-wide text-ink">
                    MONITORED TARGETS
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Filter targets..."
                        className="pl-8 pr-3 py-1.5 rounded-full bg-canvas border border-mist text-xs text-ink placeholder-ink-muted focus:bg-white focus:outline-none focus:border-sage w-40 sm:w-48"
                      />
                    </div>
                    <div className="flex items-center gap-1 font-mono text-xs">
                      {['ALL', 'UP', 'DOWN', 'PAUSED'].map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setStatusFilter(tab)}
                          className={`px-2.5 py-1 rounded-full transition-colors ${
                            statusFilter === tab
                              ? 'bg-ink text-white'
                              : 'text-ink-secondary hover:bg-cloud'
                          }`}
                        >
                          {tab}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {loading ? (
                  <div className="p-6 space-y-3">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="h-12 rounded-lg bg-cloud animate-pulse" />
                    ))}
                  </div>
                ) : filteredTargets.length === 0 ? (
                  <div className="p-8 text-center text-sm text-ink-secondary">
                    No targets match your current search or filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-cloud/70 border-b border-mist font-mono text-xs uppercase tracking-wider text-ink-secondary">
                          <th className="py-2.5 px-5 font-medium">Website / API</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium text-right">Latency</th>
                          <th className="py-2.5 px-3 font-medium text-right">24h Uptime</th>
                          <th className="py-2.5 px-3 font-medium text-right">Last Checked</th>
                          <th className="py-2.5 px-5 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-cloud text-sm">
                        {filteredTargets.map((target) => {
                          const isChecking = Boolean(checkingIds[target.id]);
                          const isToggling = Boolean(togglingIds[target.id]);
                          return (
                            <tr
                              key={target.id}
                              className="hover:bg-canvas/70 transition-colors"
                            >
                              <td className="py-3.5 px-5 min-w-[200px]">
                                <Link
                                  to={`/targets/${target.id}`}
                                  className="font-semibold text-ink hover:text-sage-deep transition-colors inline-flex items-center gap-1"
                                >
                                  {target.name}
                                  <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted" />
                                </Link>
                                <div className="font-mono text-xs text-ink-muted truncate max-w-[260px]">
                                  {target.url}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <StatusBadge
                                    status={target.currentStatus}
                                    suffix={target.latestHttpStatusCode || ''}
                                  />
                                  {!target.isActive && <StatusBadge status="PAUSED" />}
                                </div>
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono text-xs text-ink tabular-nums whitespace-nowrap">
                                {formatLatency(target.latestResponseTime)}
                              </td>
                              <td className="py-3.5 px-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap text-sage-deep">
                                {formatUptime(target.uptime24h)}
                              </td>
                              <td
                                className="py-3.5 px-3 text-right font-mono text-xs text-ink-muted whitespace-nowrap"
                                title={formatLocalDateTime(target.lastCheckedAt)}
                              >
                                {formatRelativeTime(target.lastCheckedAt)}
                              </td>
                              <td className="py-3.5 px-5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    loading={isChecking}
                                    onClick={() => handleCheckNow(target)}
                                  >
                                    Check Now
                                  </Button>
                                  <button
                                    type="button"
                                    disabled={isToggling}
                                    onClick={() => handleToggle(target)}
                                    title={target.isActive ? 'Pause monitoring' : 'Resume monitoring'}
                                    className="p-1.5 rounded-lg border border-mist text-ink-secondary hover:text-ink hover:border-sage transition-colors disabled:opacity-50"
                                  >
                                    {target.isActive ? (
                                      <Pause className="w-3.5 h-3.5" />
                                    ) : (
                                      <Play className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTarget(target);
                                      setFormOpen(true);
                                    }}
                                    title="Edit target"
                                    className="p-1.5 rounded-lg border border-mist text-ink-secondary hover:text-ink hover:border-sage transition-colors"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingTarget(target)}
                                    title="Delete target"
                                    className="p-1.5 rounded-lg border border-mist text-ink-secondary hover:text-statusDown-dot hover:border-statusDown-border transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Right 4 Cols: Recent & Ongoing Incidents */}
              <div className="xl:col-span-4 space-y-5">
                {ongoingIncidents.length > 0 ? (
                  <div className="bg-white border border-statusDown-border border-l-4 border-l-statusDown-dot rounded-2xl p-5 space-y-3 shadow-sheet">
                    <div className="flex items-center justify-between font-mono text-xs">
                      <span className="text-statusDown-ink font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        ACTIVE OUTAGE ({ongoingIncidents.length})
                      </span>
                      <Link
                        to="/incidents"
                        className="text-ink-secondary hover:text-ink underline"
                      >
                        All Incidents
                      </Link>
                    </div>
                    <div className="divide-y divide-cloud">
                      {ongoingIncidents.slice(0, 3).map((inc) => (
                        <div key={inc.id} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                          <Link
                            to={`/targets/${inc.targetId}`}
                            className="font-semibold text-sm text-ink hover:text-sage-deep"
                          >
                            {inc.targetName}
                          </Link>
                          <p className="text-xs text-statusDown-ink">{inc.description}</p>
                          <div className="font-mono text-[11px] text-ink-muted">
                            Started {formatLocalDateTime(inc.startedAt)} ·{' '}
                            {formatDuration(inc.startedAt)} elapsed
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="bg-white border border-mist rounded-2xl p-5 flex items-start gap-3 shadow-sheet">
                    <CheckCircle2 className="w-5 h-5 text-statusUp-dot shrink-0 mt-0.5" />
                    <div>
                      <div className="font-heading text-xs uppercase tracking-wide text-ink">
                        NO ONGOING INCIDENTS
                      </div>
                      <p className="text-xs text-ink-secondary mt-1">
                        All checked targets are currently steady with no active downtime incidents.
                      </p>
                    </div>
                  </div>
                )}

                <div className="bg-white border border-mist rounded-2xl p-5 space-y-3 shadow-sheet">
                  <div className="flex items-center justify-between">
                    <h2 className="font-heading text-xs uppercase tracking-wider text-ink">
                      RECENT INCIDENTS
                    </h2>
                    <Link
                      to="/incidents"
                      className="font-mono text-xs text-sage-deep font-medium hover:underline"
                    >
                      View all →
                    </Link>
                  </div>

                  {recentIncidents.length === 0 ? (
                    <p className="text-xs text-ink-muted py-4 text-center">
                      No downtime incidents have been recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-cloud">
                      {recentIncidents.slice(0, 6).map((inc) => (
                        <div key={inc.id} className="py-3 first:pt-1 last:pb-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              to={`/targets/${inc.targetId}`}
                              className="text-sm font-semibold text-ink hover:text-sage-deep truncate"
                            >
                              {inc.targetName}
                            </Link>
                            <StatusBadge status={inc.status} />
                          </div>
                          <p className="text-xs text-ink-secondary line-clamp-2">
                            {inc.description}
                          </p>
                          <div className="font-mono text-[11px] text-ink-muted">
                            {formatLocalDateTime(inc.startedAt)}
                            {inc.resolvedAt
                              ? ` → ${formatDuration(inc.startedAt, inc.resolvedAt)}`
                              : ' · Ongoing'}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Full-Width Response-Time Chart */}
            <section className="bg-white border border-mist rounded-2xl p-6 shadow-sheet space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading text-sm uppercase tracking-wide text-ink">
                    RESPONSE TIME TREND (24H)
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Actual response times recorded in PostgreSQL (hover points for details)
                  </p>
                </div>

                {targets.length > 0 && (
                  <select
                    value={chartTargetId}
                    onChange={(e) => setChartTargetId(e.target.value)}
                    className="px-3 py-1.5 rounded-full bg-canvas border border-mist font-mono text-xs text-ink focus:outline-none focus:border-sage"
                  >
                    <option value="ALL">All Targets</option>
                    {targets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <ResponseTimeChart points={chartPoints} height={260} />
            </section>

            {/* Recent Monitoring Checks History */}
            <section className="bg-white border border-mist rounded-2xl shadow-sheet overflow-hidden">
              <div className="px-6 py-4 border-b border-cloud flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-heading text-sm uppercase tracking-wide text-ink">
                    RECENT MONITORING CHECKS
                  </h2>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Latest checks recorded in PostgreSQL (click any target for full paginated history)
                  </p>
                </div>
                <span className="font-mono text-xs text-ink-muted">
                  Showing {recentChecks.length} latest check{recentChecks.length === 1 ? '' : 's'}
                </span>
              </div>

              {recentChecks.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-ink-muted">
                  No monitoring checks recorded in the last 24 hours yet. Click{' '}
                  <strong className="text-ink">Check Now</strong> on a target or wait for the
                  1-minute scheduler.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-cloud bg-canvas/60 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                        <th className="py-3 px-5">Timestamp</th>
                        <th className="py-3 px-4">Target</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">HTTP</th>
                        <th className="py-3 px-4">Response Time</th>
                        <th className="py-3 px-5">Error / Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-cloud">
                      {recentChecks.map((chk) => (
                        <tr key={chk.id} className="hover:bg-canvas/50 transition-colors">
                          <td className="py-3 px-5 font-mono text-xs text-ink-secondary whitespace-nowrap">
                            {formatLocalDateTime(chk.checkedAt)}
                          </td>
                          <td className="py-3 px-4">
                            <Link
                              to={`/targets/${chk.targetId}`}
                              className="font-medium text-ink hover:text-accent transition-colors"
                            >
                              {chk.targetName}
                            </Link>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <StatusBadge status={chk.status} />
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-ink tabular-nums">
                            {chk.httpStatusCode ?? '—'}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-ink tabular-nums whitespace-nowrap">
                            {formatLatency(chk.responseTime)}
                          </td>
                          <td className="py-3 px-5 text-xs text-statusDown-ink max-w-xs truncate">
                            {chk.errorMessage || (
                              <span className="text-ink-muted font-mono">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Add / Edit Target Modal */}
      <TargetFormModal
        open={formOpen}
        initialTarget={editingTarget}
        onSubmit={handleSaveTarget}
        onClose={() => {
          setFormOpen(false);
          setEditingTarget(null);
        }}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmModal
        open={Boolean(deletingTarget)}
        title="Delete Monitoring Target"
        message={
          deletingTarget
            ? `Are you sure you want to delete "${deletingTarget.name}"? All associated monitoring checks and incident history will be permanently removed.`
            : ''
        }
        confirmLabel="Delete Target"
        loading={deletingBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingTarget(null)}
      />
    </div>
  );
}
