import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './layouts/ProtectedRoute';
import AdminRoute from './layouts/AdminRoute';
import DashboardLayout from './layouts/DashboardLayout';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import DashboardPage from './pages/DashboardPage';
import TargetsPage from './pages/TargetsPage';
import TargetDetailsPage from './pages/TargetDetailsPage';
import IncidentsPage from './pages/IncidentsPage';
import PublicStatusPage from './pages/PublicStatusPage';
import SettingsPage from './pages/SettingsPage';
import AdminPortalPage from './pages/AdminPortalPage';

const ROUTE_TITLES = [
  { match: (p) => p === '/', title: 'WebWatch | Website Monitoring' },
  { match: (p) => p === '/login', title: 'Login | WebWatch' },
  { match: (p) => p === '/register', title: 'Register | WebWatch' },
  { match: (p) => p === '/verify-email', title: 'Verify Email | WebWatch' },
  { match: (p) => p === '/forgot-password', title: 'Reset Password | WebWatch' },
  { match: (p) => p === '/dashboard', title: 'Dashboard | WebWatch' },
  { match: (p) => p === '/targets', title: 'Targets | WebWatch' },
  { match: (p) => p.startsWith('/targets/'), title: 'Target Details | WebWatch' },
  { match: (p) => p === '/incidents', title: 'Incidents | WebWatch' },
  { match: (p) => p === '/settings', title: 'Settings | WebWatch' },
  { match: (p) => p === '/admin', title: 'Admin Portal | WebWatch' },
  { match: (p) => p.startsWith('/status/'), title: 'Status | WebWatch' },
];

function PageTitleManager() {
  const { pathname } = useLocation();

  useEffect(() => {
    const entry = ROUTE_TITLES.find((r) => r.match(pathname));
    document.title = entry ? entry.title : 'WebWatch | Website Monitoring';
  }, [pathname]);

  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <PageTitleManager />
      <AuthProvider>
        <ToastProvider>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/status/:slug" element={<PublicStatusPage />} />

            {/* Authenticated monitoring application */}
            <Route
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/targets" element={<TargetsPage />} />
              <Route path="/targets/:id" element={<TargetDetailsPage />} />
              <Route path="/incidents" element={<IncidentsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route
                path="/admin"
                element={
                  <AdminRoute>
                    <AdminPortalPage />
                  </AdminRoute>
                }
              />
            </Route>

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
