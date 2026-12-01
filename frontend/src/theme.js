import { createTheme } from '@mui/material/styles';

const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: {
      main: '#38bdf8', // Crisp Sky Blue
      dark: '#0284c7',
      light: '#7dd3fc',
      contrastText: '#0f172a',
    },
    secondary: {
      main: '#818cf8', // Soft Indigo
      dark: '#4f46e5',
      light: '#a5b4fc',
      contrastText: '#ffffff',
    },
    success: {
      main: '#10b981',
      light: '#34d399',
      dark: '#059669',
    },
    warning: {
      main: '#f59e0b',
    },
    error: {
      main: '#ef4444',
    },
    info: {
      main: '#38bdf8',
    },
    background: {
      default: '#1a2335', // Soft Twilight Slate (lighter than #070b14)
      paper: '#233044',   // Elevated Steel-Slate card surface
    },
    text: {
      primary: '#f8fafc',
      secondary: '#cbd5e1',
    },
    divider: 'rgba(148, 163, 184, 0.2)',
  },
  typography: {
    fontFamily: '"Outfit", "Inter", "Roboto", sans-serif',
    h4: {
      fontWeight: 700,
      letterSpacing: '-0.4px',
    },
    h5: {
      fontWeight: 700,
      letterSpacing: '-0.3px',
    },
    h6: {
      fontWeight: 600,
      letterSpacing: '0.1px',
    },
    subtitle1: {
      fontWeight: 500,
      color: '#cbd5e1',
    },
  },
  shape: {
    borderRadius: 14,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          overflowX: 'hidden',
          WebkitTapHighlightColor: 'transparent',
        },
        body: {
          backgroundColor: '#1a2335',
          color: '#f8fafc',
          overflowX: 'hidden',
          scrollbarColor: '#3b4d68 #1a2335',
          '&::-webkit-scrollbar, & *::-webkit-scrollbar': {
            width: 8,
            height: 8,
          },
          '&::-webkit-scrollbar-thumb, & *::-webkit-scrollbar-thumb': {
            borderRadius: 8,
            backgroundColor: '#3b4d68',
            border: '2px solid #1a2335',
          },
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          backgroundColor: '#233044',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.28)',
          borderRadius: 18,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          backgroundColor: '#29384e',
          border: '1px solid rgba(148, 163, 184, 0.2)',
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
            boxShadow: '0 4px 16px rgba(56, 189, 248, 0.22)',
            transform: 'translateY(-1px)',
          },
        },
        containedPrimary: {
          background: 'linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)',
          color: '#ffffff',
          fontWeight: 700,
          '&:hover': {
            background: 'linear-gradient(135deg, #0369a1 0%, #0284c7 100%)',
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderBottom: '1px solid rgba(148, 163, 184, 0.14)',
          color: '#e2e8f0',
        },
        head: {
          fontWeight: 700,
          color: '#cbd5e1',
          backgroundColor: '#1e2a3c',
          textTransform: 'uppercase',
          fontSize: '0.73rem',
          letterSpacing: '0.7px',
        },
      },
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-root': {
            borderRadius: 10,
            backgroundColor: '#2b3a52',
            '& fieldset': {
              borderColor: 'rgba(148, 163, 184, 0.28)',
            },
            '&:hover fieldset': {
              borderColor: 'rgba(56, 189, 248, 0.6)',
            },
            '&.Mui-focused fieldset': {
              borderColor: '#38bdf8',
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
