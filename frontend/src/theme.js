import { createTheme } from '@mui/material/styles';

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#0284c7', // Telecom Sky Blue
      dark: '#0369a1',
      light: '#38bdf8',
      contrastText: '#ffffff',
    },
    secondary: {
      main: '#4f46e5', // Clean Indigo
      dark: '#4338ca',
      light: '#818cf8',
      contrastText: '#ffffff',
    },
    success: {
      main: '#10b981', // Emerald
      light: '#34d399',
      dark: '#047857',
      contrastText: '#ffffff',
    },
    warning: {
      main: '#f59e0b', // Amber
      dark: '#b45309',
    },
    error: {
      main: '#ef4444', // Red
      dark: '#dc2626',
    },
    info: {
      main: '#0284c7',
    },
    background: {
      default: '#f1f5f9', // Soft cool slate canvas
      paper: '#ffffff',   // Crisp white card surface
    },
    text: {
      primary: '#0f172a',   // Deep slate for sharp readability
      secondary: '#475569', // Balanced muted slate
    },
    divider: '#e2e8f0',
  },
  typography: {
    fontFamily: '"Outfit", "Inter", "Roboto", -apple-system, BlinkMacSystemFont, sans-serif',
    h4: {
      fontWeight: 700,
      letterSpacing: '-0.4px',
      color: '#0f172a',
    },
    h5: {
      fontWeight: 700,
      letterSpacing: '-0.3px',
      color: '#0f172a',
    },
    h6: {
      fontWeight: 600,
      letterSpacing: '-0.1px',
      color: '#0f172a',
    },
    subtitle1: {
      fontWeight: 500,
      color: '#475569',
    },
  },
  shape: {
    borderRadius: 12,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          overflowX: 'hidden',
          WebkitTapHighlightColor: 'transparent',
        },
        body: {
          backgroundColor: '#f1f5f9',
          color: '#0f172a',
          overflowX: 'hidden',
          scrollbarColor: '#cbd5e1 #f1f5f9',
          '&::-webkit-scrollbar, & *::-webkit-scrollbar': {
            width: 7,
            height: 7,
          },
          '&::-webkit-scrollbar-thumb, & *::-webkit-scrollbar-thumb': {
            borderRadius: 8,
            backgroundColor: '#cbd5e1',
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05), 0 4px 12px rgba(15, 23, 42, 0.04)',
          borderRadius: 16,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
          borderRadius: 14,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: 10,
          padding: '8px 18px',
          boxShadow: 'none',
          transition: 'all 0.2s ease',
          '&:hover': {
            boxShadow: '0 4px 12px rgba(2, 132, 199, 0.18)',
          },
        },
        containedPrimary: {
          backgroundColor: '#0284c7',
          color: '#ffffff',
          fontWeight: 600,
          '&:hover': {
            backgroundColor: '#0369a1',
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderBottom: '1px solid #e2e8f0',
          color: '#1e293b',
        },
        head: {
          fontWeight: 700,
          color: '#475569',
          backgroundColor: '#f8fafc',
          textTransform: 'uppercase',
          fontSize: '0.72rem',
          letterSpacing: '0.6px',
        },
      },
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-root': {
            borderRadius: 10,
            backgroundColor: '#ffffff',
            '& fieldset': {
              borderColor: '#cbd5e1',
            },
            '&:hover fieldset': {
              borderColor: '#0284c7',
            },
            '&.Mui-focused fieldset': {
              borderColor: '#0284c7',
              borderWidth: 2,
            },
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          fontWeight: 600,
        },
      },
    },
  },
});

export default theme;
