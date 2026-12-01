import React, { useState, useEffect, useRef } from 'react';
import { ThemeProvider, CssBaseline, Box, Alert, Button } from '@mui/material';
import theme from './theme';

import Login from './components/Login';
import Navbar from './components/Navbar';
import DashboardOverview from './components/DashboardOverview';
import FormSection from './components/FormSection';
import HistorySection from './components/HistorySection';
import InventorySection from './components/InventorySection';
import AdminPanel from './components/AdminPanel';
import ErrorBoundary from './components/ErrorBoundary';

import {
  loginUser,
  saveRecord,
  getCurrentUserProfile,
  getStoredUser,
  clearSession,
  getOfflineQueue,
  syncPendingOfflineRecords,
} from './services/api';

// 15 minutes of inactivity limit in milliseconds
const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;

export default function App() {
  const [currentUser, setCurrentUser] = useState(getStoredUser());
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'form' | 'history' | 'inventory' | 'admin'
  const [sessionMessage, setSessionMessage] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState(() => getOfflineQueue());
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineSyncNotice, setOfflineSyncNotice] = useState(null);
  const inactivityTimerRef = useRef(null);

  // Sincronización automática y visibilidad de planillas pendientes en cola offline
  useEffect(() => {
    const refreshQueue = () => setOfflineQueue(getOfflineQueue());
    window.addEventListener('lnet-offline-queue-updated', refreshQueue);
    window.addEventListener('storage', refreshQueue);
    return () => {
      window.removeEventListener('lnet-offline-queue-updated', refreshQueue);
      window.removeEventListener('storage', refreshQueue);
    };
  }, []);

  const handleSyncOfflineNow = async () => {
    if (syncingOffline) return;
    setSyncingOffline(true);
    setOfflineSyncNotice(null);
    try {
      const res = await syncPendingOfflineRecords();
      setOfflineQueue(getOfflineQueue());
      if (res.synced > 0 && res.remaining === 0) {
        setOfflineSyncNotice(`Se sincronizaron ${res.synced} planilla(s) pendiente(s) con el servidor.`);
      } else if (res.remaining > 0 && res.errors?.length > 0) {
        setOfflineSyncNotice(`Quedan ${res.remaining} planilla(s) sin subir (${res.errors[0].detail}).`);
      }
    } finally {
      setSyncingOffline(false);
    }
  };

  useEffect(() => {
    if (!currentUser) return;
    // Intentar sincronizar al abrir sesión/cargar la app y cada 60s si hay pendientes
    if (getOfflineQueue().length > 0 && navigator.onLine) {
      handleSyncOfflineNow();
    }
    const intervalId = setInterval(() => {
      if (getOfflineQueue().length > 0 && navigator.onLine) {
        handleSyncOfflineNow();
      }
    }, 60000);
    return () => clearInterval(intervalId);
  }, [currentUser]);

  // Restaurar y validar sesión con el servidor al abrir o recargar
  useEffect(() => {
    let isMounted = true;
    async function restoreSession() {
      try {
        const user = await getCurrentUserProfile();
        if (isMounted) {
          if (user) {
            setCurrentUser(user);
          } else {
            setCurrentUser(null);
          }
        }
      } catch (err) {
        if (isMounted) setCurrentUser(null);
      } finally {
        if (isMounted) setCheckingAuth(false);
      }
    }
    restoreSession();

    const handleSessionExpired = () => {
      handleLogout('Su sesión ha expirado. Por favor, ingrese de nuevo.');
    };
    window.addEventListener('lnet-session-expired', handleSessionExpired);

    return () => {
      isMounted = false;
      window.removeEventListener('lnet-session-expired', handleSessionExpired);
    };
  }, []);

  const handleLogout = (reason = null) => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
    }
    setCurrentUser(null);
    clearSession();
    setSessionMessage(reason);
  };

  const handleLogin = async (username, password) => {
    const res = await loginUser(username, password);
    setCurrentUser(res.user);
    setSessionMessage(null);
    setActiveTab('dashboard');
  };


  // Inactivity auto-logout tracker (10 minutes)
  useEffect(() => {
    if (!currentUser) return;

    const resetTimer = () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      inactivityTimerRef.current = setTimeout(() => {
        handleLogout('Su sesión ha expirado automáticamente por inactividad (10 minutos).');
      }, INACTIVITY_TIMEOUT_MS);
    };

    // Events indicating user activity
    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    activityEvents.forEach((evt) => {
      window.addEventListener(evt, resetTimer, { passive: true });
    });

    // Start initial timer
    resetTimer();

    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, resetTimer);
      });
    };
  }, [currentUser]);

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box
        sx={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#f1f5f9',
          backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(2, 132, 199, 0.06) 0%, rgba(241, 245, 249, 0) 60%)',
          overflowX: 'hidden',
        }}
      >
        {!currentUser ? (
          <Login onLoginSuccess={handleLogin} sessionMessage={sessionMessage} />
        ) : (
          <>
            <Navbar
              currentUser={currentUser}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              onLogout={() => handleLogout()}
            />

            {offlineQueue.length > 0 && (
              <Box sx={{ px: { xs: 2, md: 4 }, pt: 2 }}>
                <Alert
                  severity="warning"
                  variant="filled"
                  action={
                    <Button
                      color="inherit"
                      size="small"
                      disabled={syncingOffline}
                      onClick={handleSyncOfflineNow}
                      sx={{ fontWeight: 700 }}
                    >
                      {syncingOffline ? 'Sincronizando...' : 'Sincronizar ahora'}
                    </Button>
                  }
                >
                  Tienes <strong>{offlineQueue.length}</strong> planilla(s) guardada(s) solo en este dispositivo sin subir al servidor
                  {offlineQueue.length <= 5
                    ? ` (Solicitudes: ${offlineQueue.map((i) => i.data?.solicitud_num || '?').join(', ')})`
                    : ''}
                  . No borres los datos del navegador hasta sincronizarlas.
                </Alert>
              </Box>
            )}

            {offlineSyncNotice && offlineQueue.length === 0 && (
              <Box sx={{ px: { xs: 2, md: 4 }, pt: 2 }}>
                <Alert severity="success" onClose={() => setOfflineSyncNotice(null)}>
                  {offlineSyncNotice}
                </Alert>
              </Box>
            )}

            <Box sx={{ flexGrow: 1, pb: 4 }}>
              <ErrorBoundary>
                {activeTab === 'dashboard' && (
                  <DashboardOverview currentUser={currentUser} onNavigate={setActiveTab} />
                )}
                {activeTab === 'form' && (
                  <FormSection currentUser={currentUser} onSaveRecord={saveRecord} />
                )}
                {activeTab === 'history' && <HistorySection currentUser={currentUser} />}
                {activeTab === 'inventory' && (
                  <InventorySection currentUser={currentUser} />
                )}
                {activeTab === 'admin' && currentUser.role === 'admin' && <AdminPanel />}
              </ErrorBoundary>
            </Box>
          </>
        )}
      </Box>
    </ThemeProvider>
  );
}
