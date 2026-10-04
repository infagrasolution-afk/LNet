import React, { useState, useEffect, useRef } from 'react';
import { ThemeProvider, CssBaseline, Box } from '@mui/material';
import theme from './theme';

import Login from './components/Login';
import Navbar from './components/Navbar';
import DashboardOverview from './components/DashboardOverview';
import FormSection from './components/FormSection';
import HistorySection from './components/HistorySection';
import InventorySection from './components/InventorySection';
import AdminPanel from './components/AdminPanel';
import ErrorBoundary from './components/ErrorBoundary';

import { loginUser, saveRecord, getCurrentUserProfile, getStoredUser, clearSession } from './services/api';

// 15 minutes of inactivity limit in milliseconds
const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;

export default function App() {
  const [currentUser, setCurrentUser] = useState(getStoredUser());
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'form' | 'history' | 'inventory' | 'admin'
  const [sessionMessage, setSessionMessage] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const inactivityTimerRef = useRef(null);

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
          backgroundColor: '#070b14',
          backgroundImage: 'radial-gradient(circle at 50% 0%, rgba(14, 30, 60, 0.45) 0%, rgba(7, 11, 20, 0) 70%)',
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
