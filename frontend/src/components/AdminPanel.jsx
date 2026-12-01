import React, { useState, useEffect } from 'react';
import {
  Container,
  Paper,
  Box,
  Typography,
  Grid,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  Snackbar,
  CircularProgress,
  Divider,
  Card,
  CardContent,
} from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import KeyResetIcon from '@mui/icons-material/VpnKey';
import DeleteIcon from '@mui/icons-material/Delete';
import EmailIcon from '@mui/icons-material/Email';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import AssessmentIcon from '@mui/icons-material/Assessment';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import StorageIcon from '@mui/icons-material/Storage';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import SecurityIcon from '@mui/icons-material/Security';

import {
  getUsers,
  createUser,
  updateUserStatus,
  updateUserRole,
  resetPassword,
  deleteUser,
  getSettings,
  saveSettings,
  testEmailConnection,
  downloadRecordsExcel,
  downloadNetunoRelacionExcel,
  downloadFullSystemBackup,
  downloadSqliteDatabase,
  restoreSystemBackup,
  clearAllRecords,
  getAuditLogs,
} from '../services/api';

export default function AdminPanel() {
  const [users, setUsers] = useState([]);
  const [settings, setSettingsData] = useState({ gmail_user: '', gmail_app_password: '', default_recipients: '' });
  const [selectedExportUser, setSelectedExportUser] = useState('ALL');
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');

  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [clearingRecords, setClearingRecords] = useState(false);

  // New User Dialog State
  const [openNewUserModal, setOpenNewUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserCedula, setNewUserCedula] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserRole, setNewUserRole] = useState('user');

  // Test Email Dialog State
  const [openTestEmailModal, setOpenTestEmailModal] = useState(false);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);

  // Audit Logs State
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditFilterUser, setAuditFilterUser] = useState('ALL');

  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });

  const loadAuditLogsData = async (filterUser = auditFilterUser) => {
    setLoadingAudit(true);
    try {
      const data = await getAuditLogs(150, filterUser);
      setAuditLogs(data || []);
    } catch (err) {
      console.error('Error cargando auditoría:', err);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    loadAuditLogsData('ALL');
  }, []);

  const handleClearAllTestRecords = async () => {
    const confirm = window.confirm(
      "¿Está seguro de que desea eliminar todas las planillas de prueba del sistema?\n\nEsta acción vaciará el historial para dejar el sistema limpio y listo para las planillas reales en campo.\n\nLos usuarios registrados y los materiales del inventario NO se verán afectados."
    );
    if (!confirm) return;

    setClearingRecords(true);
    try {
      const res = await clearAllRecords();
      setToast({
        open: true,
        message: res.message || 'Se eliminaron las planillas con éxito. El sistema ha quedado listo para planillas reales.',
        severity: 'success',
      });
      loadData();
    } catch (err) {
      setToast({
        open: true,
        message: err.message || 'Error al eliminar planillas',
        severity: 'error',
      });
    } finally {
      setClearingRecords(false);
    }
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoringBackup(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await restoreSystemBackup(json);
      setToast({
        open: true,
        message: `¡Respaldo procesado con éxito! Se incorporaron ${res.result?.records_restored || 0} registros nuevos de forma segura.`,
        severity: 'success',
      });
      loadData();
    } catch (err) {
      setToast({
        open: true,
        message: `Error al procesar archivo de respaldo: ${err.message}`,
        severity: 'error',
      });
    } finally {
      setRestoringBackup(false);
      e.target.value = '';
    }
  };


  const loadData = async () => {
    setLoadingUsers(true);
    try {
      const usersData = await getUsers();
      setUsers(usersData);
      const settingsData = await getSettings();
      setSettingsData(settingsData);
    } catch (err) {
      setToast({ open: true, message: err.message || 'Error al cargar datos del panel', severity: 'error' });
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleStatus = async (user) => {
    const newStatus = user.status === 'activo' ? 'bloqueado' : 'activo';
    try {
      await updateUserStatus(user.username, newStatus);
      setToast({
        open: true,
        message: `Usuario ${user.username} ${newStatus === 'bloqueado' ? 'bloqueado' : 'desbloqueado'} con éxito.`,
        severity: 'info',
      });
      loadData();
    } catch (err) {
      setToast({ open: true, message: err.message || 'Error al actualizar estado', severity: 'error' });
    }
  };

  const handleRoleChange = async (user, newRole) => {
    try {
      const res = await updateUserRole(user.username, newRole);
      setToast({
        open: true,
        message: res.message || `Rol de ${user.name} cambiado a ${newRole}`,
        severity: 'success',
      });
      setUsers(users.map((u) => (u.id === user.id ? { ...u, role: newRole } : u)));
    } catch (err) {
      setToast({ open: true, message: err.message || 'Error al actualizar el rol', severity: 'error' });
    }
  };

  const handleResetPassword = async (user) => {
    if (window.confirm(`¿Desea restablecer la contraseña de ${user.name} a su número de cédula (${user.cedula})?`)) {
      try {
        const res = await resetPassword(user.username);
        setToast({ open: true, message: res.message, severity: 'success' });
      } catch (err) {
        setToast({ open: true, message: err.message, severity: 'error' });
      }
    }
  };

  const handleDeleteUser = async (user) => {
    if (window.confirm(`¿Está seguro de eliminar al usuario ${user.name} (${user.username})?`)) {
      try {
        const res = await deleteUser(user.username);
        setToast({ open: true, message: res.message, severity: 'success' });
        loadData();
      } catch (err) {
        setToast({ open: true, message: err.message, severity: 'error' });
      }
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!newUserName.trim() || !newUserCedula.trim()) {
      setToast({ open: true, message: 'El nombre y cédula son obligatorios.', severity: 'error' });
      return;
    }

    try {
      const res = await createUser({
        name: newUserName.trim(),
        cedula: newUserCedula.trim(),
        username: newUserUsername.trim() || undefined,
        role: newUserRole,
      });

      setToast({ open: true, message: res.message, severity: 'success' });
      setOpenNewUserModal(false);
      setNewUserName('');
      setNewUserCedula('');
      setNewUserUsername('');
      setNewUserRole('user');
      loadData();
    } catch (err) {
      setToast({ open: true, message: err.message, severity: 'error' });
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setLoadingSettings(true);
    try {
      const res = await saveSettings(settings);
      setToast({ open: true, message: res.message, severity: 'success' });
    } catch (err) {
      setToast({ open: true, message: err.message, severity: 'error' });
    } finally {
      setLoadingSettings(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!testRecipient.trim()) {
      setToast({ open: true, message: 'Ingrese un correo de prueba.', severity: 'error' });
      return;
    }

    setSendingTestEmail(true);
    try {
      const res = await testEmailConnection(testRecipient.trim());
      setToast({ open: true, message: res.message, severity: 'success' });
      setOpenTestEmailModal(false);
    } catch (err) {
      setToast({ open: true, message: err.message, severity: 'error' });
    } finally {
      setSendingTestEmail(false);
    }
  };

  return (
    <Container maxWidth="lg" sx={{ mt: { xs: 2, sm: 4 }, mb: { xs: 4, sm: 6 }, px: { xs: 1.5, sm: 3 } }}>
      {/* User Management Section */}
      <Paper elevation={3} sx={{ p: { xs: 2, sm: 4 }, borderRadius: { xs: 2, sm: 3 }, mb: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'stretch', sm: 'center' }, flexDirection: { xs: 'column', sm: 'row' }, gap: 2, mb: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <AdminPanelSettingsIcon sx={{ color: '#38bdf8', fontSize: { xs: 28, sm: 32 } }} />
            <Box>
              <Typography variant="h5" sx={{ fontWeight: 800, color: '#f8fafc', fontSize: { xs: '1.2rem', sm: '1.5rem' } }}>
                Gestión de Usuarios del Sistema
              </Typography>
              <Typography variant="body2" sx={{ color: '#94a3b8' }}>
                Administrar permisos, crear usuarios y bloquear / desbloquear accesos
              </Typography>
            </Box>
          </Box>

          <Button
            variant="contained"
            color="primary"
            startIcon={<PersonAddIcon />}
            onClick={() => setOpenNewUserModal(true)}
            sx={{ width: { xs: '100%', sm: 'auto' } }}
          >
            Crear Nuevo Usuario
          </Button>
        </Box>

        <Divider sx={{ mb: 3 }} />

        {loadingUsers ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress sx={{ color: '#38bdf8' }} />
          </Box>
        ) : (
          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 3, overflowX: 'auto', backgroundColor: 'rgba(15, 23, 42, 0.4)' }}>
            <Table size="medium" sx={{ minWidth: 600 }}>
              <TableHead sx={{ backgroundColor: 'rgba(56, 189, 248, 0.12)', borderBottom: '1px solid rgba(56, 189, 248, 0.3)' }}>
                <TableRow>
                  <TableCell sx={{ color: '#38bdf8', fontWeight: 700 }}>Nombre y Apellido</TableCell>
                  <TableCell sx={{ color: '#38bdf8', fontWeight: 700 }}>Usuario</TableCell>
                  <TableCell sx={{ color: '#38bdf8', fontWeight: 700 }}>Cédula</TableCell>
                  <TableCell sx={{ color: '#38bdf8', fontWeight: 700 }}>Rol</TableCell>
                  <TableCell align="center" sx={{ color: '#38bdf8', fontWeight: 700 }}>
                    Estado
                  </TableCell>
                  <TableCell align="center" sx={{ color: '#38bdf8', fontWeight: 700 }}>
                    Acciones
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {users.map((u) => {
                  const isBlocked = u.status === 'bloqueado';
                  return (
                    <TableRow key={u.id} hover>
                      <TableCell fontWeight="500">{u.name}</TableCell>
                      <TableCell>
                        <code>{u.username}</code>
                      </TableCell>
                      <TableCell>{u.cedula}</TableCell>
                      <TableCell>
                        {u.username.toLowerCase() === 'linfante' ? (
                          <Chip
                            label="Admin Principal"
                            color="secondary"
                            size="small"
                            sx={{ fontWeight: 700 }}
                          />
                        ) : (
                          <FormControl size="small" variant="standard" sx={{ minWidth: 120 }}>
                            <Select
                              value={u.role}
                              onChange={(e) => handleRoleChange(u, e.target.value)}
                              sx={{
                                color: u.role === 'admin' ? '#a5b4fc' : '#38bdf8',
                                fontWeight: 700,
                                fontSize: '0.85rem',
                                '&:before': { borderBottomColor: 'rgba(255,255,255,0.15)' },
                                '&:hover:not(.Mui-disabled):before': { borderBottomColor: '#38bdf8' },
                              }}
                            >
                              <MenuItem value="user">Usuario (Técnico)</MenuItem>
                              <MenuItem value="admin">Administrador</MenuItem>
                            </Select>
                          </FormControl>
                        )}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          label={isBlocked ? 'Bloqueado' : 'Activo'}
                          color={isBlocked ? 'error' : 'success'}
                          size="small"
                          sx={{ fontWeight: 'bold' }}
                        />
                      </TableCell>
                      <TableCell align="center">
                        {u.username.toLowerCase() !== 'linfante' && (
                          <>
                            <Tooltip title={isBlocked ? 'Desbloquear Usuario' : 'Bloquear Usuario'}>
                              <IconButton
                                color={isBlocked ? 'success' : 'warning'}
                                onClick={() => handleToggleStatus(u)}
                              >
                                {isBlocked ? <LockOpenIcon /> : <LockIcon />}
                              </IconButton>
                            </Tooltip>

                            <Tooltip title="Restablecer Contraseña (Cédula)">
                              <IconButton color="info" onClick={() => handleResetPassword(u)}>
                                <KeyResetIcon />
                              </IconButton>
                            </Tooltip>

                            <Tooltip title="Eliminar Usuario">
                              <IconButton color="error" onClick={() => handleDeleteUser(u)}>
                                <DeleteIcon />
                              </IconButton>
                            </Tooltip>
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Gmail Email SMTP Configuration Section */}
      <Paper elevation={3} sx={{ p: 4, borderRadius: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 2, gap: 1.5 }}>
          <EmailIcon sx={{ color: '#38bdf8', fontSize: 32 }} />
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 800, color: '#f8fafc' }}>
              Configuración del Servicio de Correo Gmail
            </Typography>
            <Typography variant="body2" sx={{ color: '#94a3b8' }}>
              Establezca las credenciales remitentes de Gmail para el envío automático de reportes
            </Typography>
          </Box>
        </Box>

        <Divider sx={{ mb: 3 }} />

        <Box component="form" onSubmit={handleSaveSettings}>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Correo Remitente de Gmail"
                placeholder="ejemplo@gmail.com"
                value={settings.gmail_user}
                onChange={(e) => setSettingsData({ ...settings, gmail_user: e.target.value })}
                helperText="Dirección de la cuenta de Gmail utilizada para enviar correos"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                type="password"
                label="Contraseña de Aplicación (Gmail App Password)"
                placeholder="•••• •••• •••• ••••"
                value={settings.gmail_app_password}
                onChange={(e) => setSettingsData({ ...settings, gmail_app_password: e.target.value })}
                helperText="Generada en Google Account > Seguridad > Contraseñas de aplicación"
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Correos Destinatarios Predeterminados (Separados por coma)"
                placeholder="supervisor@netuno.net, contraloria@netuno.net"
                value={settings.default_recipients}
                onChange={(e) => setSettingsData({ ...settings, default_recipients: e.target.value })}
                helperText="Destinatarios automáticos si el usuario no especifica uno en el formulario"
              />
            </Grid>
          </Grid>

          <Box sx={{ mt: 3, display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
            <Button
              variant="outlined"
              color="info"
              startIcon={<CheckCircleIcon />}
              onClick={() => setOpenTestEmailModal(true)}
            >
              Probar Conexión Gmail
            </Button>

            <Button
              type="submit"
              variant="contained"
              color="primary"
              disabled={loadingSettings}
            >
              {loadingSettings ? <CircularProgress size={24} color="inherit" /> : 'Guardar Configuración'}
            </Button>
          </Box>
        </Box>
      </Paper>

      {/* Modal: Create User */}
      <Dialog open={openNewUserModal} onClose={() => setOpenNewUserModal(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 'bold' }}>Crear Nuevo Usuario</DialogTitle>
        <DialogContent>
          <Box component="form" sx={{ pt: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <TextField
              required
              fullWidth
              label="Nombre y Apellido"
              placeholder="Ej: Pedro Pérez"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
            />
            <TextField
              required
              fullWidth
              label="Número de Cédula"
              placeholder="Ej: 20123456"
              value={newUserCedula}
              onChange={(e) => setNewUserCedula(e.target.value)}
            />
            <TextField
              fullWidth
              label="Usuario (Opcional - Autogenerado si se omite)"
              placeholder="Ej: pperez"
              value={newUserUsername}
              onChange={(e) => setNewUserUsername(e.target.value)}
              helperText="Por defecto: Inicial del nombre + Apellido"
            />
            <FormControl fullWidth>
              <InputLabel>Rol del Usuario</InputLabel>
              <Select
                value={newUserRole}
                label="Rol del Usuario"
                onChange={(e) => setNewUserRole(e.target.value)}
              >
                <MenuItem value="user">Usuario Estándar</MenuItem>
                <MenuItem value="admin">Administrador</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpenNewUserModal(false)} color="inherit">
            Cancelar
          </Button>
          <Button variant="contained" onClick={handleCreateUser}>
            Crear Usuario
          </Button>
        </DialogActions>
      </Dialog>

      {/* Modal: Test Email Connection */}
      <Dialog open={openTestEmailModal} onClose={() => setOpenTestEmailModal(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 'bold' }}>Prueba de Conexión Gmail</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>
            Ingrese una dirección de correo donde recibir el mensaje de prueba:
          </Typography>
          <TextField
            autoFocus
            fullWidth
            type="email"
            label="Correo de Destino"
            placeholder="su_correo@gmail.com"
            value={testRecipient}
            onChange={(e) => setTestRecipient(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setOpenTestEmailModal(false)} color="inherit">
            Cancelar
          </Button>
          <Button variant="contained" onClick={handleSendTestEmail} disabled={sendingTestEmail}>
            {sendingTestEmail ? <CircularProgress size={24} color="inherit" /> : 'Enviar Correo Prueba'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Section 2: Data Export & Downloads for Administrator */}
      <Paper elevation={3} sx={{ p: { xs: 2, sm: 4 }, borderRadius: { xs: 2, sm: 3 }, mb: 4 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
          <FileDownloadIcon color="primary" sx={{ fontSize: { xs: 28, sm: 32 } }} />
          <Box>
            <Typography variant="h5" color="primary.dark" fontWeight="bold" sx={{ fontSize: { xs: '1.2rem', sm: '1.5rem' } }}>
              Descarga y Exportación de Información Guardada
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Exportar planillas y actividades filtradas por usuario y por rango de fechas (Reporte General o Relación NetUno)
            </Typography>
          </Box>
        </Box>

        <Divider sx={{ mb: 3 }} />

        <Grid container spacing={2.5} alignItems="center">
          {/* User selector */}
          <Grid item xs={12} sm={6} md={4}>
            <FormControl fullWidth size="small">
              <InputLabel>Seleccionar Usuario a Exportar</InputLabel>
              <Select
                value={selectedExportUser}
                label="Seleccionar Usuario a Exportar"
                onChange={(e) => setSelectedExportUser(e.target.value)}
              >
                <MenuItem value="ALL">-- Todos los Usuarios (Reporte Master) --</MenuItem>
                {users.map((u) => (
                  <MenuItem key={u.id} value={u.username}>
                    {u.name} ({u.username})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          {/* Fecha Inicio */}
          <Grid item xs={12} sm={3} md={4}>
            <TextField
              fullWidth
              label="Fecha Inicio (Desde)"
              type="date"
              size="small"
              value={exportStartDate}
              onChange={(e) => setExportStartDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>

          {/* Fecha Fin */}
          <Grid item xs={12} sm={3} md={4}>
            <TextField
              fullWidth
              label="Fecha Fin (Hasta)"
              type="date"
              size="small"
              value={exportEndDate}
              onChange={(e) => setExportEndDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>

          {/* Active Period Indicator */}
          {(exportStartDate || exportEndDate) && (
            <Grid item xs={12}>
              <Chip
                icon={<CalendarMonthIcon sx={{ color: '#38bdf8 !important' }} />}
                label={`Filtro de período para exportación: ${exportStartDate ? `Desde ${exportStartDate}` : 'Desde el inicio'} ${exportEndDate ? `hasta ${exportEndDate}` : 'hasta hoy'}`}
                onDelete={() => {
                  setExportStartDate('');
                  setExportEndDate('');
                }}
                sx={{
                  backgroundColor: 'rgba(56, 189, 248, 0.12)',
                  color: '#38bdf8',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  fontWeight: 600,
                }}
              />
            </Grid>
          )}

          {/* Action buttons */}
          <Grid item xs={12}>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}>
              {/* General Excel Report */}
              <Button
                variant="contained"
                color="success"
                size="large"
                startIcon={<FileDownloadIcon />}
                onClick={() => {
                  const target = selectedExportUser === 'ALL' ? null : selectedExportUser;
                  downloadRecordsExcel(target, null, exportStartDate || null, exportEndDate || null);
                  setToast({
                    open: true,
                    message: `Generando Reporte General Excel${exportStartDate && exportEndDate ? ` (${exportStartDate} al ${exportEndDate})` : ''}...`,
                    severity: 'info',
                  });
                }}
                sx={{ fontWeight: 'bold', textTransform: 'none' }}
              >
                Descargar Reporte General (.xlsx)
              </Button>

              {/* Relación NetUno Report */}
              <Button
                variant="contained"
                size="large"
                startIcon={<AssessmentIcon />}
                onClick={() => {
                  const target = selectedExportUser === 'ALL' ? null : selectedExportUser;
                  downloadNetunoRelacionExcel(exportStartDate || null, exportEndDate || null, target);
                  setToast({
                    open: true,
                    message: `Generando Relación NetUno Excel${exportStartDate && exportEndDate ? ` (${exportStartDate} al ${exportEndDate})` : ''}...`,
                    severity: 'info',
                  });
                }}
                sx={{
                  backgroundColor: '#0284c7',
                  color: '#ffffff',
                  fontWeight: 'bold',
                  textTransform: 'none',
                  '&:hover': { backgroundColor: '#0369a1' },
                }}
              >
                Descargar Relación NetUno (.xlsx)
              </Button>

              {/* Reset Dates Button */}
              {(exportStartDate || exportEndDate) && (
                <Button
                  variant="outlined"
                  size="large"
                  startIcon={<RestartAltIcon />}
                  onClick={() => {
                    setExportStartDate('');
                    setExportEndDate('');
                  }}
                  sx={{
                    color: '#94a3b8',
                    borderColor: 'rgba(255, 255, 255, 0.2)',
                    textTransform: 'none',
                    '&:hover': { borderColor: '#ef4444', color: '#ef4444' },
                  }}
                >
                  Limpiar Fechas
                </Button>
              )}
            </Box>
          </Grid>
        </Grid>
      </Paper>

      {/* 4. SECCIÓN DE SEGURIDAD Y RESPALDOS INDESTRUCTIBLES */}
      <Paper
        elevation={0}
        sx={{
          p: 3,
          backgroundColor: '#0f172a',
          borderRadius: 3,
          border: '1px solid rgba(56, 189, 248, 0.25)',
          mb: 4,
          position: 'relative',
          overflow: 'hidden',
          '&::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '4px',
            background: 'linear-gradient(90deg, #10b981 0%, #38bdf8 100%)',
          },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2, flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <SecurityIcon sx={{ color: '#10b981', fontSize: 30 }} />
            <Box>
              <Typography variant="h6" sx={{ color: '#f8fafc', fontWeight: 700 }}>
                Centro de Seguridad, Respaldos y Protección Permanente de Datos
              </Typography>
              <Typography variant="body2" sx={{ color: '#94a3b8' }}>
                Garantiza que la información jamás se pierda. Descarga copias de seguridad a tu PC o restaura registros en segundos.
              </Typography>
            </Box>
          </Box>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Chip label="🛡️ Redundancia Dual Activa" size="small" sx={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', color: '#10b981', fontWeight: 600 }} />
            <Chip label="En línea • Neon PostgreSQL" size="small" sx={{ backgroundColor: 'rgba(16, 185, 129, 0.16)', color: '#34d399', border: '1px solid rgba(52, 211, 153, 0.35)', fontWeight: 700 }} />
            <Chip label="☁️ Render /var/data" size="small" sx={{ backgroundColor: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', fontWeight: 600 }} />
          </Box>
        </Box>

        <Divider sx={{ my: 2, borderColor: 'rgba(255, 255, 255, 0.08)' }} />

        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            <Card sx={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 2 }}>
              <CardContent>
                <Typography variant="subtitle2" sx={{ color: '#38bdf8', fontWeight: 700, mb: 0.5 }}>
                  Respaldo Completo (.JSON)
                </Typography>
                <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', mb: 2 }}>
                  Descarga un archivo con todas las planillas, usuarios, materiales e historial.
                </Typography>
                <Button
                  variant="contained"
                  fullWidth
                  startIcon={<CloudDownloadIcon />}
                  onClick={async () => {
                    try {
                      await downloadFullSystemBackup();
                      setToast({ open: true, message: '¡Copia de seguridad descargada con éxito!', severity: 'success' });
                    } catch (e) {
                      setToast({ open: true, message: e.message, severity: 'error' });
                    }
                  }}
                  sx={{
                    backgroundColor: '#10b981',
                    color: '#ffffff',
                    fontWeight: 700,
                    textTransform: 'none',
                    '&:hover': { backgroundColor: '#059669' },
                  }}
                >
                  Descargar Respaldo JSON
                </Button>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card sx={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 2 }}>
              <CardContent>
                <Typography variant="subtitle2" sx={{ color: '#38bdf8', fontWeight: 700, mb: 0.5 }}>
                  Base de Datos Directa (.DB)
                </Typography>
                <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', mb: 2 }}>
                  Descarga el archivo físico SQLite lnet.db para guardarlo en una memoria o disco externo.
                </Typography>
                <Button
                  variant="outlined"
                  fullWidth
                  startIcon={<StorageIcon />}
                  onClick={async () => {
                    try {
                      await downloadSqliteDatabase();
                      setToast({ open: true, message: '¡Base de datos SQLite descargada con éxito!', severity: 'success' });
                    } catch (e) {
                      setToast({ open: true, message: e.message, severity: 'error' });
                    }
                  }}
                  sx={{
                    borderColor: '#38bdf8',
                    color: '#38bdf8',
                    fontWeight: 700,
                    textTransform: 'none',
                    '&:hover': { borderColor: '#0284c7', backgroundColor: 'rgba(56, 189, 248, 0.08)' },
                  }}
                >
                  Descargar lnet.db
                </Button>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Card sx={{ backgroundColor: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255, 255, 255, 0.08)', borderRadius: 2 }}>
              <CardContent>
                <Typography variant="subtitle2" sx={{ color: '#38bdf8', fontWeight: 700, mb: 0.5 }}>
                  Restaurar / Importar Respaldo
                </Typography>
                <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', mb: 2 }}>
                  Carga un respaldo previo. Incorpora planillas nuevas sin borrar nada de lo existente.
                </Typography>
                <Button
                  variant="outlined"
                  component="label"
                  fullWidth
                  disabled={restoringBackup}
                  startIcon={restoringBackup ? <CircularProgress size={18} /> : <CloudUploadIcon />}
                  sx={{
                    borderColor: 'rgba(255, 255, 255, 0.25)',
                    color: '#f8fafc',
                    fontWeight: 700,
                    textTransform: 'none',
                    '&:hover': { borderColor: '#10b981', color: '#10b981' },
                  }}
                >
                  {restoringBackup ? 'Restaurando...' : 'Seleccionar Archivo JSON'}
                  <input type="file" accept=".json" hidden onChange={handleRestoreFile} />
                </Button>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* Limpieza de Planillas de Prueba */}
        <Box
          sx={{
            mt: 3,
            p: 2.5,
            backgroundColor: 'rgba(239, 68, 68, 0.07)',
            borderRadius: 2.5,
            border: '1px dashed rgba(239, 68, 68, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 2,
          }}
        >
          <Box sx={{ maxWidth: { xs: '100%', md: '75%' } }}>
            <Typography variant="subtitle2" sx={{ color: '#f87171', fontWeight: 800, fontSize: '0.95rem' }}>
              Limpieza y Puesta a Punto (Vaciar Planillas de Prueba)
            </Typography>
            <Typography variant="body2" sx={{ color: '#94a3b8', fontSize: '0.85rem' }}>
              Elimina todas las planillas registradas (datos de prueba/falsos) para dejar el historial completamente en blanco y listo para las planillas reales de los técnicos en campo. Los usuarios, contraseñas y catálogo de materiales se mantendrán intactos.
            </Typography>
          </Box>
          <Button
            variant="outlined"
            color="error"
            disabled={clearingRecords}
            onClick={handleClearAllTestRecords}
            startIcon={clearingRecords ? <CircularProgress size={16} color="inherit" /> : <DeleteIcon />}
            sx={{
              borderColor: '#ef4444',
              color: '#f87171',
              fontWeight: 700,
              textTransform: 'none',
              px: 2.5,
              py: 1,
              '&:hover': {
                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                borderColor: '#dc2626',
              },
            }}
          >
            {clearingRecords ? 'Limpiando base de datos...' : 'Vaciar Planillas de Prueba'}
          </Button>
        </Box>
      </Paper>

      {/* Section 5: Bitácora de Auditoría */}
      <Paper elevation={3} sx={{ p: { xs: 2, sm: 4 }, mt: 4, borderRadius: { xs: 2, sm: 3 } }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2, mb: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <SecurityIcon color="primary" sx={{ fontSize: 30 }} />
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 800, color: '#f8fafc' }}>
                Bitácora de Auditoría (Registro de Actividad)
              </Typography>
              <Typography variant="body2" sx={{ color: '#94a3b8' }}>
                Registra automáticamente cada acción realizada en el sistema y qué usuario la ejecutó
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
            <FormControl size="small" sx={{ minWidth: 180 }}>
              <InputLabel>Filtrar por Usuario</InputLabel>
              <Select
                value={auditFilterUser}
                label="Filtrar por Usuario"
                onChange={(e) => {
                  const val = e.target.value;
                  setAuditFilterUser(val);
                  loadAuditLogsData(val);
                }}
              >
                <MenuItem value="ALL">Todos los usuarios</MenuItem>
                {users.map((u) => (
                  <MenuItem key={u.username} value={u.username}>
                    {u.name} ({u.username})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Button
              variant="outlined"
              size="small"
              onClick={() => loadAuditLogsData(auditFilterUser)}
              disabled={loadingAudit}
              sx={{ fontWeight: 700, textTransform: 'none' }}
            >
              {loadingAudit ? 'Cargando...' : 'Actualizar'}
            </Button>
          </Box>
        </Box>

        <TableContainer sx={{ maxHeight: 420, borderRadius: 2, border: '1px solid rgba(255,255,255,0.08)' }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700 }}>Fecha / Hora (VE)</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Usuario</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Acción</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Detalle</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>IP</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {auditLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 3, color: '#94a3b8' }}>
                    {loadingAudit ? 'Cargando bitácora...' : 'Aún no hay eventos registrados en la bitácora.'}
                  </TableCell>
                </TableRow>
              ) : (
                auditLogs.map((log) => (
                  <TableRow key={log.id} hover>
                    <TableCell sx={{ whiteSpace: 'nowrap', fontSize: '0.8rem' }}>{log.created_at}</TableCell>
                    <TableCell sx={{ fontWeight: 600, fontSize: '0.82rem' }}>
                      {log.actor_username}
                      {log.actor_name ? ` (${log.actor_name})` : ''}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={log.action}
                        size="small"
                        color={
                          log.action.includes('DELETE') || log.action.includes('FALLIDO') || log.action.includes('BLOQUEADO')
                            ? 'error'
                            : log.action.includes('CREAR') || log.action.includes('LOGIN_EXITOSO')
                            ? 'success'
                            : 'info'
                        }
                        variant="outlined"
                        sx={{ fontSize: '0.72rem', fontWeight: 700 }}
                      />
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', color: '#cbd5e1' }}>{log.details || '-'}</TableCell>
                    <TableCell sx={{ fontSize: '0.75rem', color: '#94a3b8' }}>{log.ip_address || '-'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Toast Notification */}
      <Snackbar
        open={toast.open}
        autoHideDuration={6000}
        onClose={() => setToast({ ...toast, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast.severity} sx={{ width: '100%' }}>
          {toast.message}
        </Alert>
      </Snackbar>
    </Container>
  );
}
