import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Edit3,
  ExternalLink,
  Globe,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { monitoringService, targetsService } from '../services/endpoints';
import { getErrorMessage } from '../services/api';
import { useToast } from '../context/ToastContext';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import ConfirmModal from '../components/ui/ConfirmModal';
import TargetFormModal from '../components/targets/TargetFormModal';
import {
  formatLatency,
  formatLocalDateTime,
  formatRelativeTime,
  formatUptime,
} from '../utils/formatters';

export default function TargetsPage() {
  const { showToast } = useToast();
  const [targets, setTargets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [checkingIds, setCheckingIds] = useState({});
  const [togglingIds, setTogglingIds] = useState({});
  const [formOpen, setFormOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState(null);
  const [deletingTarget, setDeletingTarget] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const loadTargets = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setError('');
    try {
      const list = await targetsService.getAll();
      setTargets(list);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load targets.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTargets();
  }, [loadTargets]);

  const handleSave = async (payload) => {
    if (editingTarget) {
      await targetsService.update(editingTarget.id, payload);
      showToast(`Updated "${payload.name}".`, 'success');
    } else {
      await targetsService.create(payload);
      showToast(`Added "${payload.name}".`, 'success');
    }
    setEditingTarget(null);
    await loadTargets();
  };

  const handleCheckNow = async (target) => {
    if (checkingIds[target.id]) return;
    setCheckingIds((prev) => ({ ...prev, [target.id]: true }));
    try {
      const res = await monitoringService.checkNow(target.id);
      const status = res.check?.status || 'UNKNOWN';
      showToast(
        `${target.name}: ${status}${res.check?.responseTime ? ` (${res.check.responseTime} ms)` : ''}`,
        status === 'UP' ? 'success' : 'error',
      );
      await loadTargets();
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
      await loadTargets();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not toggle monitoring.'), 'error');
    } finally {
      setTogglingIds((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }
  };

  const handleDelete = async () => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    try {
      await targetsService.remove(deletingTarget.id);
      showToast(`Deleted "${deletingTarget.name}".`, 'info');
      setDeletingTarget(null);
      await loadTargets();
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not delete target.'), 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return targets.filter((t) => {
      const matches =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.url.toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q);
      if (!matches) return false;
      if (filter === 'ACTIVE') return t.isActive;
      if (filter === 'PAUSED') return !t.isActive;
      if (filter === 'UP') return t.currentStatus === 'UP';
      if (filter === 'DOWN') return t.currentStatus === 'DOWN';
      return true;
    });
  }, [targets, search, filter]);

  return (
    <div className="flex-1 flex flex-col">
      <header className="min-h-16 px-6 py-3 bg-canvas border-b border-mist flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-xl uppercase tracking-tight text-ink">
            MONITORED TARGETS
          </h1>
          <p className="font-mono text-xs text-ink-muted">
            {targets.length} registered {targets.length === 1 ? 'endpoint' : 'endpoints'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="secondary" size="sm" loading={refreshing} onClick={() => loadTargets(true)}>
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

      <div className="p-6 space-y-5 max-w-[1440px] w-full mx-auto">
        {error && (
          <div className="p-4 rounded-xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-sm">
            {error}
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, URL, description..."
              className="w-full pl-9 pr-4 py-2 rounded-full bg-white border border-mist text-sm text-ink placeholder-ink-muted focus:outline-none focus:border-sage"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
            {['ALL', 'ACTIVE', 'PAUSED', 'UP', 'DOWN'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-full border transition-colors ${
                  filter === f
                    ? 'bg-ink text-white border-ink'
                    : 'bg-white text-ink-secondary border-mist hover:border-sage'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Targets Sheet */}
        <div className="bg-white border border-mist rounded-2xl overflow-hidden shadow-sheet">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-14 rounded-lg bg-cloud animate-pulse" />
              ))}
            </div>
          ) : targets.length === 0 ? (
            <div className="p-12 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-sage-soft text-sage-deep flex items-center justify-center mx-auto">
                <Globe className="w-6 h-6" />
              </div>
              <h2 className="font-heading text-lg uppercase text-ink">NO TARGETS YET</h2>
              <p className="text-sm text-ink-secondary max-w-md mx-auto">
                Add your first website or API endpoint to start recording availability and latency.
              </p>
              <Button variant="primary" size="md" onClick={() => setFormOpen(true)}>
                <Plus className="w-4 h-4" />
                Add Target
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-ink-secondary">
              No targets match your current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-cloud/70 border-b border-mist font-mono text-xs uppercase tracking-wider text-ink-secondary">
                    <th className="py-3 px-5 font-medium">Target</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-3 font-medium">Public Page</th>
                    <th className="py-3 px-3 font-medium text-right">Latency</th>
                    <th className="py-3 px-3 font-medium text-right">24h Uptime</th>
                    <th className="py-3 px-3 font-medium text-right">Last Checked</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cloud text-sm">
                  {filtered.map((target) => (
                    <tr key={target.id} className="hover:bg-canvas/70 transition-colors">
                      <td className="py-3.5 px-5 min-w-[220px]">
                        <Link
                          to={`/targets/${target.id}`}
                          className="font-semibold text-ink hover:text-sage-deep inline-flex items-center gap-1"
                        >
                          {target.name}
                          <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted" />
                        </Link>
                        <div className="font-mono text-xs text-ink-muted truncate max-w-[280px]">
                          {target.url}
                        </div>
                        {target.description && (
                          <div className="text-xs text-ink-secondary truncate max-w-[280px] mt-0.5">
                            {target.description}
                          </div>
                        )}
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
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {target.isPublic && target.publicSlug ? (
                          <Link
                            to={`/status/${target.publicSlug}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sage-soft border border-sage-border font-mono text-xs text-sage-deep hover:underline"
                          >
                            /status/{target.publicSlug}
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        ) : (
                          <span className="font-mono text-xs text-ink-muted">Private</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs text-ink tabular-nums">
                        {formatLatency(target.latestResponseTime)}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs font-semibold text-sage-deep tabular-nums">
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
                            loading={Boolean(checkingIds[target.id])}
                            onClick={() => handleCheckNow(target)}
                          >
                            Check Now
                          </Button>
                          <button
                            type="button"
                            disabled={Boolean(togglingIds[target.id])}
                            onClick={() => handleToggle(target)}
                            title={target.isActive ? 'Pause monitoring' : 'Resume monitoring'}
                            className="p-1.5 rounded-lg border border-mist text-ink-secondary hover:text-ink hover:border-sage"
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
                            className="p-1.5 rounded-lg border border-mist text-ink-secondary hover:text-ink hover:border-sage"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingTarget(target)}
                            title="Delete target"
                            className="p-1.5 rounded-lg border border-mist text-ink-secondary hover:text-statusDown-dot hover:border-statusDown-border"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <TargetFormModal
        open={formOpen}
        initialTarget={editingTarget}
        onSubmit={handleSave}
        onClose={() => {
          setFormOpen(false);
          setEditingTarget(null);
        }}
      />

      <ConfirmModal
        open={Boolean(deletingTarget)}
        title="Delete Monitoring Target"
        message={
          deletingTarget
            ? `Delete "${deletingTarget.name}" permanently? All of its monitoring history and incidents will also be deleted.`
            : ''
        }
        confirmLabel="Delete Target"
        loading={deletingBusy}
        onConfirm={handleDelete}
        onCancel={() => setDeletingTarget(null)}
      />
    </div>
  );
}
