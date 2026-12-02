// Routes and navigation, following the state machine of the design: Login is the start screen.
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import type { SessionInfo } from './api/appController';
import { appController } from './api/appController';
import { onUnauthorized } from './api/http';
import { Layout } from './components/Layout';
import { Protected, SessionContext } from './components/session';
import { RoutedAddApplianceForm } from './forms/AddApplianceForm';
import { RoutedAuthForm } from './forms/AuthForm';
import { RoutedDiagnoseForm } from './forms/DiagnoseForm';
import { RoutedRecordServiceForm } from './forms/RecordServiceForm';
import { RoutedScheduleForm } from './forms/ScheduleForm';
import { MSG } from './messages';
import { DashboardScreen } from './screens/DashboardScreen';
import { MaintenanceScheduleScreen } from './screens/MaintenanceScheduleScreen';
import { RecoveryNotice } from './screens/RecoveryNotice';

export function App() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const navigate = useNavigate();
  const context = useMemo(() => ({ session, setSession }), [session]);

  // Any refused session sends the homeowner to Login (with the session-expired message when it expired).
  useEffect(() => {
    onUnauthorized((code) => {
      appController.clear();
      setSession(null);
      const state = code === 'SESSION_EXPIRED' ? { notice: MSG.login.sessionExpired, kind: 'warning' } : {};
      navigate('/login', { replace: true, state });
    });
    return () => onUnauthorized(null);
  }, [navigate]);

  const guard = (element: ReactElement) => <Protected>{element}</Protected>;

  return (
    <SessionContext.Provider value={context}>
      <Layout>
        <Routes>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/login" element={<RoutedAuthForm mode="login" />} />
          <Route path="/register" element={<RoutedAuthForm mode="register" />} />
          <Route path="/password-recovery" element={<RecoveryNotice />} />
          <Route path="/dashboard" element={guard(<DashboardScreen />)} />
          <Route path="/account" element={guard(<RoutedAuthForm mode="accountMenu" />)} />
          <Route path="/logout" element={guard(<RoutedAuthForm mode="logoutConfirm" />)} />
          <Route path="/appliances/new" element={guard(<RoutedAddApplianceForm />)} />
          <Route path="/diagnose" element={guard(<RoutedDiagnoseForm />)} />
          <Route path="/schedule" element={guard(<MaintenanceScheduleScreen />)} />
          <Route path="/schedule/new" element={guard(<RoutedScheduleForm />)} />
          <Route path="/schedule/record" element={guard(<RoutedRecordServiceForm />)} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Layout>
    </SessionContext.Provider>
  );
}
