import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Globe,
  Info,
  Mail,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { adminService } from '../services/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../services/api';
import Button from '../components/ui/Button';
import StatusBadge from '../components/ui/StatusBadge';
import PaginationBar from '../components/ui/PaginationBar';
import ConfirmModal from '../components/ui/ConfirmModal';
import {
  formatDuration,
  formatLatency,
  formatLocalDateTime,
} from '../utils/formatters';

const TABS = [
  { id: 'users', label: 'Users', icon: Users },
  { id: 'targets', label: 'Websites & APIs', icon: Globe },
  { id: 'incidents', label: 'Incidents', icon: AlertTriangle },
  { id: 'health', label: 'System Health', icon: Server },
];

export default function AdminPortalPage() {
  const { user: currentAdmin } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('users');
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Users state
  const [usersData, setUsersData] = useState({ data: [], meta: { total: 0, page: 1, totalPages: 1 } });
  const [usersLoading, setUsersLoading] = useState(true);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('');
  const [usersPage, setUsersPage] = useState(1);
  const [pendingStatusUser, setPendingStatusUser] = useState(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [pendingRoleUser, setPendingRoleUser] = useState(null);
  const [updatingRole, setUpdatingRole] = useState(false);

  // Targets state
  const [targetsData, setTargetsData] = useState({ data: [], meta: { total: 0, page: 1, totalPages: 1 } });
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [targetSearch, setTargetSearch] = useState('');
  const [targetStateFilter, setTargetStateFilter] = useState('');
  const [targetsPage, setTargetsPage] = useState(1);

  // Incidents state
  const [incidentsData, setIncidentsData] = useState({ data: [], meta: { total: 0, page: 1, totalPages: 1 } });
  const [incidentsLoading, setIncidentsLoading] = useState(false);
  const [incidentStatusFilter, setIncidentStatusFilter] = useState('');
  const [incidentsPage, setIncidentsPage] = useState(1);

  // System Health state
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState('');
  const [healthRefreshedAt, setHealthRefreshedAt] = useState(null);
  const [autoRefreshHealth, setAutoRefreshHealth] = useState(true);

  const loadOverview = useCallback(async () => {
    try {
      const res = await adminService.getOverview();
      setOverview(res);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load admin overview.'), 'error');
    } finally {
      setLoadingOverview(false);
    }
  }, [showToast]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await adminService.listUsers({
        search: userSearch.trim(),
        role: userRoleFilter,
        status: userStatusFilter,
        page: usersPage,
        limit: 15,
      });
      setUsersData(res);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load users.'), 'error');
    } finally {
      setUsersLoading(false);
    }
  }, [userSearch, userRoleFilter, userStatusFilter, usersPage, showToast]);

  const loadTargets = useCallback(async () => {
    setTargetsLoading(true);
    try {
      const res = await adminService.listTargets({
        search: targetSearch.trim(),
        state: targetStateFilter,
        page: targetsPage,
        limit: 15,
      });
      setTargetsData(res);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load monitored targets.'), 'error');
    } finally {
      setTargetsLoading(false);
    }
  }, [targetSearch, targetStateFilter, targetsPage, showToast]);

  const loadIncidents = useCallback(async () => {
    setIncidentsLoading(true);
    try {
      const res = await adminService.listIncidents({
        status: incidentStatusFilter,
        page: incidentsPage,
        limit: 15,
      });
      setIncidentsData(res);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load incidents.'), 'error');
    } finally {
      setIncidentsLoading(false);
    }
  }, [incidentStatusFilter, incidentsPage, showToast]);

  const loadHealth = useCallback(
    async (forceRefresh = false) => {
      setHealthLoading(true);
      setHealthError('');
      try {
        const res = await adminService.getHealth(forceRefresh);
        setHealth(res);
        setHealthRefreshedAt(new Date().toISOString());
      } catch (err) {
        const msg = getErrorMessage(
          err,
          'Backend is unreachable or sleeping (Render free tier may take up to 50s to wake).',
        );
        setHealthError(msg);
      } finally {
        setHealthLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (activeTab === 'users') loadUsers();
  }, [activeTab, loadUsers]);

  useEffect(() => {
    if (activeTab === 'targets') loadTargets();
  }, [activeTab, loadTargets]);

  useEffect(() => {
    if (activeTab === 'incidents') loadIncidents();
  }, [activeTab, loadIncidents]);

  useEffect(() => {
    if (activeTab === 'health') loadHealth(false);
  }, [activeTab, loadHealth]);

  // Automatic 30-second refresh when viewing System Health
  useEffect(() => {
    if (activeTab !== 'health' || !autoRefreshHealth) return undefined;
    const timer = setInterval(() => {
      loadHealth(false);
    }, 30_000);
    return () => clearInterval(timer);
  }, [activeTab, autoRefreshHealth, loadHealth]);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await loadOverview();
      if (activeTab === 'users') await loadUsers();
      else if (activeTab === 'targets') await loadTargets();
      else if (activeTab === 'incidents') await loadIncidents();
      else if (activeTab === 'health') await loadHealth(true);
    } finally {
      setRefreshing(false);
    }
  };

  const handleConfirmUserStatus = async () => {
    if (!pendingStatusUser) return;
    setUpdatingStatus(true);
    try {
      const nextActive = !pendingStatusUser.isActive;
      const res = await adminService.updateUserStatus(pendingStatusUser.id, nextActive);
      showToast(res.message || 'User status updated.', 'success');
      setPendingStatusUser(null);
      await Promise.all([loadOverview(), loadUsers()]);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update account status.'), 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleConfirmUserRole = async () => {
    if (!pendingRoleUser) return;
    setUpdatingRole(true);
    try {
      const nextRole = pendingRoleUser.role === 'ADMIN' ? 'USER' : 'ADMIN';
      const res = await adminService.updateUserRole(pendingRoleUser.id, nextRole);
      showToast(res.message || 'User role updated.', 'success');
      setPendingRoleUser(null);
      await Promise.all([loadOverview(), loadUsers()]);
    } catch (err) {
      showToast(getErrorMessage(err, 'Could not update user role.'), 'error');
    } finally {
      setUpdatingRole(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      {/* Top Admin Header Bar */}
      <header className="min-h-16 px-6 py-3.5 bg-white/85 backdrop-blur-md border-b border-black/10 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-xl bg-ink text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-accent" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-heading text-2xl text-ink leading-none">Admin portal.</h1>
              <span className="px-2.5 py-0.5 rounded-full bg-accent-soft border border-accent-border font-mono text-[11px] font-medium text-accent-deep">
                ADMIN RBAC
              </span>
            </div>
            <p className="font-mono text-[11px] text-ink-muted mt-0.5">
              Platform-wide oversight backed by PostgreSQL
            </p>
          </div>
        </div>

        <Button variant="secondary" size="sm" loading={refreshing} onClick={handleRefreshAll}>
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </Button>
      </header>

      <div className="p-6 space-y-6 max-w-[1440px] w-full mx-auto">
        {/* Overview KPI Strip (4 Real PostgreSQL Metrics) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="syb-panel p-6 space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="font-mono text-xs uppercase tracking-wider">Registered Users</span>
              <Users className="w-4 h-4 text-accent" />
            </div>
            <div className="font-heading text-4xl text-ink tabular-nums">
              {loadingOverview ? '—' : overview?.totalUsers ?? 0}
            </div>
            <p className="font-mono text-xs text-ink-muted">
              {loadingOverview
                ? 'Loading...'
                : `${overview?.verifiedUsers ?? 0} verified · ${overview?.activeUsers ?? 0} active`}
            </p>
          </div>

          <div className="syb-panel p-6 space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="font-mono text-xs uppercase tracking-wider">Total Targets</span>
              <Globe className="w-4 h-4 text-accent" />
            </div>
            <div className="font-heading text-4xl text-ink tabular-nums">
              {loadingOverview ? '—' : overview?.totalTargets ?? 0}
            </div>
            <p className="font-mono text-xs text-ink-muted">
              {loadingOverview
                ? 'Loading...'
                : `${overview?.checksLast24h ?? 0} checks in last 24h`}
            </p>
          </div>

          <div className="syb-panel p-6 space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="font-mono text-xs uppercase tracking-wider">Active Targets</span>
              <Activity className="w-4 h-4 text-statusUp-dot" />
            </div>
            <div className="font-heading text-4xl text-ink tabular-nums">
              {loadingOverview ? '—' : overview?.activeTargets ?? 0}
            </div>
            <p className="font-mono text-xs text-ink-muted">
              {loadingOverview ? 'Loading...' : `${overview?.pausedTargets ?? 0} paused`}
            </p>
          </div>

          <div className="syb-panel p-6 space-y-2">
            <div className="flex items-center justify-between text-ink-muted">
              <span className="font-mono text-xs uppercase tracking-wider">Ongoing Incidents</span>
              <AlertTriangle
                className={`w-4 h-4 ${
                  (overview?.ongoingIncidents ?? 0) > 0 ? 'text-statusDown-dot' : 'text-statusUp-dot'
                }`}
              />
            </div>
            <div className="font-heading text-4xl text-ink tabular-nums">
              {loadingOverview ? '—' : overview?.ongoingIncidents ?? 0}
            </div>
            <p className="font-mono text-xs text-ink-muted">
              {loadingOverview ? 'Loading...' : `${overview?.resolvedIncidents ?? 0} resolved total`}
            </p>
          </div>
        </section>

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium transition-all ${
                  active
                    ? 'bg-ink text-white'
                    : 'bg-white border border-black/10 text-ink-secondary hover:text-ink hover:border-black/25'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-accent' : ''}`} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* ============================================================ */}
        {/* TAB 1: USER MANAGEMENT                                       */}
        {/* ============================================================ */}
        {activeTab === 'users' && (
          <section className="syb-panel p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-xl text-ink">User management</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Search accounts, inspect verification state, and safely deactivate or reactivate access.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[210px]">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value);
                      setUsersPage(1);
                    }}
                    placeholder="Search name or email..."
                    className="syb-input pl-9 pr-3.5 py-2 text-xs"
                  />
                </div>

                <select
                  aria-label="Filter users by role"
                  value={userRoleFilter}
                  onChange={(e) => {
                    setUserRoleFilter(e.target.value);
                    setUsersPage(1);
                  }}
                  className="syb-input !w-auto px-3 py-2 text-xs"
                >
                  <option value="">All Roles</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="USER">USER</option>
                </select>

                <select
                  aria-label="Filter users by status"
                  value={userStatusFilter}
                  onChange={(e) => {
                    setUserStatusFilter(e.target.value);
                    setUsersPage(1);
                  }}
                  className="syb-input !w-auto px-3 py-2 text-xs"
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Deactivated</option>
                  <option value="verified">Email Verified</option>
                  <option value="unverified">Unverified</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-black/10 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    <th className="py-3 pr-4">User</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Verification</th>
                    <th className="py-3 px-3">Account</th>
                    <th className="py-3 px-3">Targets</th>
                    <th className="py-3 px-3">Created</th>
                    <th className="py-3 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {usersLoading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-ink-muted font-mono">
                        Loading registered users...
                      </td>
                    </tr>
                  ) : usersData.data.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-ink-muted">
                        No users matched your search criteria.
                      </td>
                    </tr>
                  ) : (
                    usersData.data.map((u) => {
                      const isSelf = u.id === currentAdmin?.id;
                      return (
                        <tr key={u.id} className="hover:bg-cloud/50 transition-colors">
                          <td className="py-3.5 pr-4">
                            <div className="font-medium text-ink">{u.name}</div>
                            <div className="font-mono text-xs text-ink-muted">{u.email}</div>
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-mono text-[11px] font-medium border ${
                                u.role === 'ADMIN'
                                  ? 'bg-accent-soft border-accent-border text-accent-deep'
                                  : 'bg-cloud border-black/10 text-ink-secondary'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="py-3.5 px-3">
                            {u.emailVerified ? (
                              <span className="inline-flex items-center gap-1 font-mono text-xs text-statusUp-ink">
                                <CheckCircle2 className="w-3.5 h-3.5 text-statusUp-dot" />
                                Verified
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-statusWarn-ink">Unverified</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-mono text-[11px] ${
                                u.isActive
                                  ? 'bg-statusUp-soft border-statusUp-border text-statusUp-ink'
                                  : 'bg-statusDown-soft border-statusDown-border text-statusDown-ink'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  u.isActive ? 'bg-statusUp-dot' : 'bg-statusDown-dot'
                                }`}
                              />
                              {u.isActive ? 'ACTIVE' : 'DEACTIVATED'}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 font-mono text-xs text-ink tabular-nums">
                            {u.targetCount}
                          </td>
                          <td className="py-3.5 px-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                            {formatLocalDateTime(u.createdAt)}
                          </td>
                          <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2 justify-end">
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={isSelf}
                                title={
                                  isSelf
                                    ? 'You cannot demote your own admin account'
                                    : u.role === 'ADMIN'
                                      ? 'Demote to regular USER'
                                      : 'Promote to ADMIN'
                                }
                                onClick={() => setPendingRoleUser(u)}
                              >
                                {u.role === 'ADMIN' ? (
                                  <>
                                    <ShieldOff className="w-3.5 h-3.5" />
                                    Demote
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    Promote
                                  </>
                                )}
                              </Button>

                              <Button
                                variant={u.isActive ? 'dangerOutline' : 'secondary'}
                                size="sm"
                                disabled={isSelf}
                                title={isSelf ? 'You cannot deactivate your own admin account' : ''}
                                onClick={() => setPendingStatusUser(u)}
                              >
                                {u.isActive ? (
                                  <>
                                    <UserX className="w-3.5 h-3.5" />
                                    Deactivate
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" />
                                    Reactivate
                                  </>
                                )}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={usersData.meta?.page || 1}
              totalPages={usersData.meta?.totalPages || 1}
              total={usersData.meta?.total || 0}
              onPageChange={setUsersPage}
            />
          </section>
        )}

        {/* ============================================================ */}
        {/* TAB 2: WEBSITE & API MANAGEMENT                              */}
        {/* ============================================================ */}
        {activeTab === 'targets' && (
          <section className="syb-panel p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-xl text-ink">All monitored targets</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Platform-wide websites and API endpoints registered across all users.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={targetSearch}
                    onChange={(e) => {
                      setTargetSearch(e.target.value);
                      setTargetsPage(1);
                    }}
                    placeholder="Search target, URL, or owner..."
                    className="syb-input pl-9 pr-3.5 py-2 text-xs"
                  />
                </div>

                <select
                  aria-label="Filter targets by monitoring state"
                  value={targetStateFilter}
                  onChange={(e) => {
                    setTargetStateFilter(e.target.value);
                    setTargetsPage(1);
                  }}
                  className="syb-input !w-auto px-3 py-2 text-xs"
                >
                  <option value="">All States</option>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-black/10 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    <th className="py-3 pr-4">Target</th>
                    <th className="py-3 px-3">Owner</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Latency</th>
                    <th className="py-3 px-3">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {targetsLoading ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-ink-muted font-mono">
                        Loading monitored targets...
                      </td>
                    </tr>
                  ) : targetsData.data.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-ink-muted">
                        No monitored targets found.
                      </td>
                    </tr>
                  ) : (
                    targetsData.data.map((t) => (
                      <tr key={t.id} className="hover:bg-cloud/50 transition-colors">
                        <td className="py-3.5 pr-4 max-w-xs">
                          <div className="font-medium text-ink truncate">{t.name}</div>
                          <div className="font-mono text-xs text-ink-muted truncate">{t.url}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="text-xs font-medium text-ink">{t.owner?.name}</div>
                          <div className="font-mono text-[11px] text-ink-muted">
                            {t.owner?.email}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <StatusBadge
                              status={t.currentStatus}
                              suffix={t.latestHttpStatusCode ? String(t.latestHttpStatusCode) : ''}
                            />
                            {!t.isActive && <StatusBadge status="PAUSED" />}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-ink tabular-nums whitespace-nowrap">
                          {formatLatency(t.latestResponseTime)}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                          {formatLocalDateTime(t.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={targetsData.meta?.page || 1}
              totalPages={targetsData.meta?.totalPages || 1}
              total={targetsData.meta?.total || 0}
              onPageChange={setTargetsPage}
            />
          </section>
        )}

        {/* ============================================================ */}
        {/* TAB 3: PLATFORM-WIDE INCIDENTS                               */}
        {/* ============================================================ */}
        {activeTab === 'incidents' && (
          <section className="syb-panel p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-xl text-ink">Platform-wide incidents</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  All downtime incidents recorded across every monitored target.
                </p>
              </div>

              <select
                aria-label="Filter incidents by status"
                value={incidentStatusFilter}
                onChange={(e) => {
                  setIncidentStatusFilter(e.target.value);
                  setIncidentsPage(1);
                }}
                className="syb-input !w-auto px-3 py-2 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="ONGOING">ONGOING</option>
                <option value="RESOLVED">RESOLVED</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-black/10 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    <th className="py-3 pr-4">Target</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3">Started</th>
                    <th className="py-3 px-3">Resolved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10">
                  {incidentsLoading ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-ink-muted font-mono">
                        Loading platform incidents...
                      </td>
                    </tr>
                  ) : incidentsData.data.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-ink-muted">
                        No incidents recorded.
                      </td>
                    </tr>
                  ) : (
                    incidentsData.data.map((inc) => (
                      <tr key={inc.id} className="hover:bg-cloud/50 transition-colors">
                        <td className="py-3.5 pr-4">
                          <div className="font-medium text-ink">{inc.targetName}</div>
                          <div className="font-mono text-[11px] text-ink-muted">
                            Owner: {inc.ownerName}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <StatusBadge status={inc.status} />
                        </td>
                        <td className="py-3.5 px-3 text-xs text-ink-secondary max-w-sm">
                          {inc.description}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                          {formatLocalDateTime(inc.startedAt)}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-ink-muted whitespace-nowrap">
                          {inc.resolvedAt ? (
                            <span>
                              {formatLocalDateTime(inc.resolvedAt)} (
                              {formatDuration(inc.startedAt, inc.resolvedAt)})
                            </span>
                          ) : (
                            <span className="text-statusDown-ink font-medium">Ongoing</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <PaginationBar
              page={incidentsData.meta?.page || 1}
              totalPages={incidentsData.meta?.totalPages || 1}
              total={incidentsData.meta?.total || 0}
              onPageChange={setIncidentsPage}
            />
          </section>
        )}

        {/* ============================================================ */}
        {/* TAB 4: SYSTEM HEALTH (REAL BACKEND, DB, SCHEDULER & EMAIL)   */}
        {/* ============================================================ */}
        {activeTab === 'health' && (
          <section className="space-y-5">
            {/* Overall System Status Banner */}
            <div className="syb-panel p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      healthError
                        ? 'bg-statusDown-dot'
                        : health?.overallStatus === 'OPERATIONAL'
                          ? 'bg-statusUp-dot'
                          : health?.overallStatus === 'MAJOR_ISSUE'
                            ? 'bg-statusDown-dot'
                            : 'bg-statusWarn-dot'
                    }`}
                  />
                  <h2 className="font-heading text-2xl text-ink">
                    {healthError
                      ? 'Backend Offline or Sleeping'
                      : !health
                        ? 'Checking System Health...'
                        : health.overallStatus === 'OPERATIONAL'
                          ? 'All Systems Operational'
                          : health.overallStatus === 'MAJOR_ISSUE'
                            ? 'Major System Issue Detected'
                            : 'System Degraded'}
                  </h2>
                  {health && !healthError && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full border font-mono text-[11px] font-medium ${
                        health.overallStatus === 'OPERATIONAL'
                          ? 'bg-statusUp-soft border-statusUp-border text-statusUp-ink'
                          : health.overallStatus === 'MAJOR_ISSUE'
                            ? 'bg-statusDown-soft border-statusDown-border text-statusDown-ink'
                            : 'bg-statusWarn-soft border-statusWarn-border text-statusWarn-ink'
                      }`}
                    >
                      {health.overallStatus}
                    </span>
                  )}
                </div>
                <p className="font-mono text-xs text-ink-muted">
                  Last refreshed:{' '}
                  {healthRefreshedAt ? formatLocalDateTime(healthRefreshedAt) : 'Not yet refreshed'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoRefreshHealth}
                    onChange={(e) => setAutoRefreshHealth(e.target.checked)}
                    className="rounded border-black/20 accent-accent"
                  />
                  <span>Auto-refresh (30s)</span>
                </label>

                <Button
                  variant="secondary"
                  size="sm"
                  loading={healthLoading}
                  onClick={() => loadHealth(true)}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Check Health Now
                </Button>
              </div>
            </div>

            {healthError && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-statusDown-soft border border-statusDown-border text-statusDown-ink text-xs flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">Unable to reach backend health endpoint</div>
                  <div>{healthError}</div>
                </div>
              </div>
            )}

            {/* 4 Subsystem Health Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* A. Backend Health */}
              <div className="syb-panel p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-medium text-ink">
                    <Server className="w-4 h-4 text-accent" />
                    Backend API
                  </div>
                  <StatusBadge
                    status={healthError ? 'DOWN' : health?.backend?.status === 'UP' ? 'UP' : 'UNKNOWN'}
                  />
                </div>
                {!health ? (
                  <p className="text-xs text-ink-muted font-mono">Checking backend runtime...</p>
                ) : (
                  <dl className="space-y-2 text-xs font-mono">
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Status</dt>
                      <dd className="text-ink font-semibold">{health.backend.label || 'Online'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Health Response Time</dt>
                      <dd className="text-ink">{health.backend.responseTimeMs ?? 0} ms</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Process Uptime</dt>
                      <dd className="text-ink">{formatUptimeSeconds(health.backend.uptimeSeconds)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Runtime / Env</dt>
                      <dd className="text-ink">
                        {health.backend.nodeVersion} ({health.backend.environment})
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Memory (RSS / Heap)</dt>
                      <dd className="text-ink">
                        {health.backend.memoryRssMb} MB / {health.backend.memoryHeapUsedMb} MB
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Last Check</dt>
                      <dd className="text-ink">{formatLocalDateTime(health.backend.lastCheckedAt)}</dd>
                    </div>
                  </dl>
                )}
              </div>

              {/* B. Database Health */}
              <div className="syb-panel p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-medium text-ink">
                    <Database className="w-4 h-4 text-accent" />
                    Database (PostgreSQL)
                  </div>
                  <StatusBadge status={health?.database?.status === 'UP' ? 'UP' : 'DOWN'} />
                </div>
                {!health ? (
                  <p className="text-xs text-ink-muted font-mono">Probing PostgreSQL...</p>
                ) : (
                  <dl className="space-y-2 text-xs font-mono">
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Engine</dt>
                      <dd className="text-ink">{health.database.engine}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Connection</dt>
                      <dd className="text-ink font-semibold">
                        {health.database.status === 'UP' ? 'Connected' : 'Unavailable'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Query Latency (SELECT 1)</dt>
                      <dd className="text-ink">
                        {health.database.latencyMs !== null ? `${health.database.latencyMs} ms` : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Last Successful Probe</dt>
                      <dd className="text-ink">
                        {health.database.lastSuccessAt
                          ? formatLocalDateTime(health.database.lastSuccessAt)
                          : '—'}
                      </dd>
                    </div>
                    {health.database.error && (
                      <div className="pt-2 text-statusDown-ink break-words">
                        Error: {health.database.error}
                      </div>
                    )}
                  </dl>
                )}
              </div>

              {/* C. Monitoring Scheduler Health */}
              <div className="syb-panel p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-medium text-ink">
                    <Clock className="w-4 h-4 text-accent" />
                    Monitoring Scheduler (1-Min Heartbeat)
                  </div>
                  <StatusBadge
                    status={
                      health?.scheduler?.healthStatus === 'OPERATIONAL'
                        ? 'UP'
                        : health?.scheduler?.healthStatus === 'DISABLED' ||
                            health?.scheduler?.healthStatus === 'ERROR'
                          ? 'DOWN'
                          : 'PAUSED'
                    }
                    suffix={health?.scheduler?.healthStatus || ''}
                  />
                </div>
                {!health ? (
                  <p className="text-xs text-ink-muted font-mono">Reading scheduler heartbeat...</p>
                ) : (
                  <div className="space-y-3">
                    <dl className="space-y-2 text-xs font-mono">
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-muted">Cron Registered</dt>
                        <dd className="text-ink">
                          {health.scheduler.activeJobs} / {health.scheduler.registeredJobs} active (
                          {health.scheduler.cronExpression})
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-muted">Expected Interval</dt>
                        <dd className="text-ink">Every 1 minute ({health.scheduler.expectedIntervalSeconds}s)</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-muted">Last Scheduled Cycle</dt>
                        <dd className="text-ink">
                          {health.scheduler.lastCycleAt
                            ? formatLocalDateTime(health.scheduler.lastCycleAt)
                            : 'Waiting for first cycle'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-muted">Last Successful Cycle</dt>
                        <dd className="text-ink">
                          {health.scheduler.lastSuccessfulCycleAt
                            ? formatLocalDateTime(health.scheduler.lastSuccessfulCycleAt)
                            : 'None recorded yet'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-muted">Last Cycle Breakdown</dt>
                        <dd className="text-ink">
                          {health.scheduler.targetsProcessed} targets ({health.scheduler.successfulChecks}{' '}
                          UP / {health.scheduler.failedChecks} DOWN)
                        </dd>
                      </div>
                    </dl>
                    <p
                      className={`text-xs leading-relaxed p-3 rounded-xl border ${
                        health.scheduler.healthStatus === 'OPERATIONAL'
                          ? 'bg-statusUp-soft/50 border-statusUp-border text-statusUp-ink'
                          : 'bg-statusWarn-soft border-statusWarn-border text-statusWarn-ink'
                      }`}
                    >
                      {health.scheduler.note}
                    </p>
                  </div>
                )}
              </div>

              {/* D. Email Service Health */}
              <div className="syb-panel p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-medium text-ink">
                    <Mail className="w-4 h-4 text-accent" />
                    Email Service ({health?.email?.provider === 'brevo' ? 'Brevo HTTPS API' : 'SMTP'})
                  </div>
                  <StatusBadge
                    status={
                      health?.email?.status === 'OPERATIONAL'
                        ? 'UP'
                        : health?.email?.status === 'UNCONFIGURED'
                          ? 'PAUSED'
                          : 'DOWN'
                    }
                    suffix={health?.email?.status || ''}
                  />
                </div>
                {!health ? (
                  <p className="text-xs text-ink-muted font-mono">Verifying SMTP connectivity...</p>
                ) : (
                  <dl className="space-y-2 text-xs font-mono">
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Configuration</dt>
                      <dd className="text-ink font-semibold">
                        {health.email.configured ? 'Configured' : 'Not Configured'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">SMTP Handshake</dt>
                      <dd className="text-ink">
                        {health.email.status}
                        {health.email.responseTimeMs !== null
                          ? ` (${health.email.responseTimeMs} ms)`
                          : ''}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Last Verified</dt>
                      <dd className="text-ink">{formatLocalDateTime(health.email.checkedAt)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-muted">Last Successful Delivery</dt>
                      <dd className="text-ink">
                        {health.email.lastSuccessAt
                          ? formatLocalDateTime(health.email.lastSuccessAt)
                          : 'No emails sent since tracking started'}
                      </dd>
                    </div>
                    {health.email.lastError && (
                      <div className="pt-2 text-statusDown-ink break-words">
                        Last Error: {health.email.lastError}
                      </div>
                    )}
                  </dl>
                )}
              </div>
            </div>

            {/* Free Hosting Infrastructure Transparency Note */}
            <div className="syb-panel p-5 bg-cloud/70 flex items-start gap-3 text-xs text-ink-secondary">
              <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-ink">
                  Free-Tier Hosting &amp; Self-Monitoring Limitation
                </div>
                <p className="leading-relaxed">
                  {health?.infrastructureNote ||
                    'On free hosting tiers such as Render Free Web Service, the backend sleeps after inactivity. Automated 1-minute monitoring checks cannot execute while asleep, and WebWatch cannot self-detect a complete backend outage internally. Use external monitoring (e.g., UptimeRobot) on /health for independent outage alerts.'}
                </p>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Confirmation Dialog for Account Deactivation / Reactivation */}
      <ConfirmModal
        open={Boolean(pendingStatusUser)}
        title={
          pendingStatusUser?.isActive ? 'Deactivate User Account?' : 'Reactivate User Account?'
        }
        message={
          pendingStatusUser?.isActive
            ? `Deactivating "${pendingStatusUser?.email}" will immediately block sign-in and invalidate active sessions.`
            : `Reactivating "${pendingStatusUser?.email}" will allow them to sign in and access their workspace again.`
        }
        confirmLabel={pendingStatusUser?.isActive ? 'Deactivate Account' : 'Reactivate Account'}
        variant={pendingStatusUser?.isActive ? 'danger' : 'primary'}
        loading={updatingStatus}
        onCancel={() => setPendingStatusUser(null)}
        onConfirm={handleConfirmUserStatus}
      />

      {/* Confirmation Dialog for Admin Promotion / Demotion */}
      <ConfirmModal
        open={Boolean(pendingRoleUser)}
        title={
          pendingRoleUser?.role === 'ADMIN'
            ? 'Demote Administrator to User?'
            : 'Promote User to Administrator?'
        }
        message={
          pendingRoleUser?.role === 'ADMIN'
            ? `Demoting "${pendingRoleUser?.email}" to USER will immediately revoke their access to the Admin Portal.`
            : `Promoting "${pendingRoleUser?.email}" to ADMIN grants full platform oversight over users, targets, incidents, and health.`
        }
        confirmLabel={
          pendingRoleUser?.role === 'ADMIN' ? 'Demote to USER' : 'Promote to ADMIN'
        }
        variant={pendingRoleUser?.role === 'ADMIN' ? 'danger' : 'primary'}
        loading={updatingRole}
        onCancel={() => setPendingRoleUser(null)}
        onConfirm={handleConfirmUserRole}
      />
    </div>
  );
}

function formatUptimeSeconds(totalSeconds = 0) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}
