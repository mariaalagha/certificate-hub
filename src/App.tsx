import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { WorkshopsPage } from './pages/WorkshopsPage';
import { ParticipantsPage } from './pages/ParticipantsPage';
import { CertificatesPage } from './pages/CertificatesPage';
import { OrganizationsPage } from './pages/OrganizationsPage';
import { AuditAndExportsPage } from './pages/AuditAndExportsPage';
import { PublicVerifyPage } from './pages/PublicVerifyPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authLoading, t } = useApp();
  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FDF8F8] text-[#722731] font-bold">
        {t('loading')}
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const RoleRoute: React.FC<{
  allowed: Array<'super_admin' | 'admin' | 'issuer'>;
  children: React.ReactNode;
}> = ({ allowed, children }) => {
  const { user } = useApp();
  if (!user || !allowed.includes(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

const AppRoutes: React.FC = () => {
  const { user } = useApp();
  return (
    <Routes>
      {/* Completely public verification portal */}
      <Route path="/verify" element={<PublicVerifyPage />} />
      <Route path="/verify/:code" element={<PublicVerifyPage />} />

      {/* Auth */}
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />

      {/* Protected Admin App */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="certificates" element={<CertificatesPage />} />
        <Route path="templates" element={<TemplatesPage />} />
        <Route path="workshops" element={<WorkshopsPage />} />
        <Route path="participants" element={<ParticipantsPage />} />
        <Route
          path="organizations"
          element={
            <RoleRoute allowed={['super_admin', 'admin']}>
              <OrganizationsPage />
            </RoleRoute>
          }
        />
        <Route
          path="audit"
          element={
            <RoleRoute allowed={['super_admin', 'admin']}>
              <AuditAndExportsPage />
            </RoleRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;
