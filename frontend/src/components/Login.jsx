import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  TextField,
  Button,
  FormControlLabel,
  Checkbox,
  Alert,
  CircularProgress,
  IconButton,
  InputAdornment,
  Paper,
} from '@mui/material';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PersonOutlineIcon from '@mui/icons-material/PersonOutline';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import HubIcon from '@mui/icons-material/Hub';

const SAVED_CREDS_KEY = 'lnet_remembered_credentials';

export default function Login({ onLoginSuccess, sessionMessage }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SAVED_CREDS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.username && parsed.password) {
          setUsername(parsed.username);
          setPassword(parsed.password);
          setRememberMe(true);
        }
      }
    } catch (e) {
      console.error('Error loading saved credentials', e);
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password.trim()) {
      setError('Por favor ingrese su usuario y contraseña.');
      return;
    }

    setLoading(true);
    try {
      if (rememberMe) {
        localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify({ username, password }));
      } else {
        localStorage.removeItem(SAVED_CREDS_KEY);
      }

      await onLoginSuccess(username.trim(), password.trim());
    } catch (err) {
      setError(err.message || 'Error al conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        width: '100%',
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        px: { xs: 2, sm: 3 },
        py: 4,
        '@keyframes fiberDrift': {
          '0%': { transform: 'scale(1.04) translate3d(0px, 0px, 0)' },
          '50%': { transform: 'scale(1.11) translate3d(-1.5%, -1%, 0)' },
          '100%': { transform: 'scale(1.04) translate3d(0px, 0px, 0)' },
        },
        '@keyframes pulseBeam': {
          '0%': { transform: 'translateX(-120%)', opacity: 0 },
          '20%': { opacity: 0.85 },
          '80%': { opacity: 0.85 },
          '100%': { transform: 'translateX(220%)', opacity: 0 },
        },
        '@keyframes pulseGlow': {
          '0%, 100%': { opacity: 0.35, transform: 'scale(1)' },
          '50%': { opacity: 0.7, transform: 'scale(1.08)' },
        },
      }}
    >
      {/* Full-bleed animated fiber optic background image */}
      <Box
        sx={{
          position: 'absolute',
          inset: -20,
          backgroundImage: "url('/images/lnet-fiber-login.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          animation: 'fiberDrift 22s ease-in-out infinite',
          willChange: 'transform',
          zIndex: 0,
        }}
      />

      {/* Balanced dark-cyan tint overlay so card pops cleanly */}
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(circle at 30% 40%, rgba(2, 132, 199, 0.28) 0%, rgba(15, 23, 42, 0.62) 70%, rgba(15, 23, 42, 0.78) 100%)',
          zIndex: 1,
        }}
      />

      {/* Animated fiber optic light pulses flowing across screen */}
      <Box sx={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2, overflow: 'hidden' }}>
        {[
          { top: '18%', color: 'rgba(56, 189, 248, 0.85)', duration: '7s', delay: '0s', height: 2 },
          { top: '34%', color: 'rgba(251, 191, 36, 0.75)', duration: '9.5s', delay: '1.8s', height: 2 },
          { top: '62%', color: 'rgba(56, 189, 248, 0.8)', duration: '8s', delay: '3.2s', height: 2.5 },
          { top: '79%', color: 'rgba(249, 115, 22, 0.7)', duration: '11s', delay: '0.7s', height: 2 },
        ].map((beam, idx) => (
          <Box
            key={idx}
            sx={{
              position: 'absolute',
              top: beam.top,
              left: 0,
              width: '45%',
              height: beam.height,
              background: `linear-gradient(90deg, transparent 0%, ${beam.color} 50%, transparent 100%)`,
              boxShadow: `0 0 14px ${beam.color}`,
              animation: `pulseBeam ${beam.duration} linear ${beam.delay} infinite`,
            }}
          />
        ))}
        {/* Soft ambient optical node glow */}
        <Box
          sx={{
            position: 'absolute',
            top: '12%',
            right: '14%',
            width: 240,
            height: 240,
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(56, 189, 248, 0.25) 0%, transparent 70%)',
            animation: 'pulseGlow 6s ease-in-out infinite',
          }}
        />
      </Box>

      {/* Centered Frosted Glass Login Card */}
      <Paper
        elevation={0}
        sx={{
          position: 'relative',
          zIndex: 3,
          width: '100%',
          maxWidth: 420,
          p: { xs: 3, sm: 4.5 },
          borderRadius: 4,
          backgroundColor: 'rgba(255, 255, 255, 0.90)',
          backdropFilter: 'blur(18px)',
          WebkitBackdropFilter: 'blur(18px)',
          border: '1px solid rgba(255, 255, 255, 0.65)',
          boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.55)',
        }}
      >
        <Box sx={{ textAlign: 'center', mb: 3 }}>
          <Box
            sx={{
              width: 54,
              height: 54,
              mx: 'auto',
              mb: 1.5,
              borderRadius: 3,
              background: 'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 10px 24px -6px rgba(2, 132, 199, 0.55)',
            }}
          >
            <HubIcon sx={{ color: '#ffffff', fontSize: 28 }} />
          </Box>
          <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', letterSpacing: '-0.4px' }}>
            L<span style={{ color: '#0284c7' }}>Net</span> Operaciones
          </Typography>
          <Typography variant="body2" sx={{ color: '#475569', mt: 0.4 }}>
            Control de instalaciones y fibra óptica
          </Typography>
        </Box>

        {sessionMessage && (
          <Alert severity="info" sx={{ mb: 2.2, borderRadius: 2 }}>
            {sessionMessage}
          </Alert>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2.2, borderRadius: 2 }}>
            {error}
          </Alert>
        )}

        <Box component="form" onSubmit={handleSubmit} noValidate>
          <TextField
            fullWidth
            label="Usuario"
            placeholder="Ej. linfante"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
            sx={{ mb: 2.2 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <PersonOutlineIcon sx={{ color: '#64748b', fontSize: 20 }} />
                </InputAdornment>
              ),
            }}
          />

          <TextField
            fullWidth
            label="Contraseña"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            sx={{ mb: 1.5 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <LockOutlinedIcon sx={{ color: '#64748b', fontSize: 20 }} />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton
                    onClick={() => setShowPassword(!showPassword)}
                    edge="end"
                    size="small"
                    aria-label="Mostrar contraseña"
                  >
                    {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
          />

          <FormControlLabel
            control={
              <Checkbox
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                size="small"
                color="primary"
              />
            }
            label={<Typography variant="body2" sx={{ color: '#334155', fontWeight: 500 }}>Recordar mis credenciales</Typography>}
            sx={{ mb: 2.5 }}
          />

          <Button
            type="submit"
            fullWidth
            variant="contained"
            size="large"
            disabled={loading}
            sx={{
              py: 1.35,
              fontSize: '0.98rem',
              fontWeight: 700,
              borderRadius: 2.5,
            }}
          >
            {loading ? <CircularProgress size={22} color="inherit" /> : 'Ingresar'}
          </Button>
        </Box>
      </Paper>

      <Typography
        variant="caption"
        sx={{
          position: 'relative',
          zIndex: 3,
          color: 'rgba(255, 255, 255, 0.8)',
          mt: 3,
          textShadow: '0 1px 4px rgba(0,0,0,0.6)',
        }}
      >
        Sistema de Gestión LNet • Acceso Seguro
      </Typography>
    </Box>
  );
}
