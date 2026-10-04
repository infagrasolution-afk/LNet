import React from 'react';
import { Box, Paper, Typography, Button } from '@mui/material';
import ReplayIcon from '@mui/icons-material/Replay';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('LNet ErrorBoundary caught an error:', error, errorInfo);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <Box sx={{ p: { xs: 2, sm: 4 }, display: 'flex', justifyContent: 'center' }}>
          <Paper
            elevation={3}
            sx={{
              p: 4,
              maxWidth: 550,
              width: '100%',
              borderRadius: 3,
              backgroundColor: '#0f172a',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              textAlign: 'center',
            }}
          >
            <ErrorOutlineIcon sx={{ fontSize: 52, color: '#ef4444', mb: 1.5 }} />
            <Typography variant="h6" sx={{ color: '#f8fafc', fontWeight: 800, mb: 1 }}>
              Ocurrió un inconveniente al cargar esta sección
            </Typography>
            <Typography variant="body2" sx={{ color: '#94a3b8', mb: 3 }}>
              {this.state.error?.message || 'Error inesperado en la interfaz.'}
            </Typography>
            <Button
              variant="contained"
              startIcon={<ReplayIcon />}
              onClick={this.handleReload}
              sx={{
                background: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
                color: '#070b14',
                fontWeight: 700,
                textTransform: 'none',
                px: 3,
                py: 1,
              }}
            >
              Recargar y Continuar
            </Button>
          </Paper>
        </Box>
      );
    }

    return this.props.children;
  }
}
