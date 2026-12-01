import os
import uuid
import csv
import io
import json
import mimetypes
import logging
from datetime import datetime
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, HTTPException, Depends, Body, Response, Request, UploadFile, File, Form, Header
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import store
import mailer
import auth
import reports
import database



# Configure structured logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("lnet")

app = FastAPI(title="LNet Backend API")

# Enable CORS for React frontend (Vite dev server)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Models
class LoginRequest(BaseModel):
    username: str
    password: str

class UserCreateRequest(BaseModel):
    name: str
    cedula: str
    username: Optional[str] = None
    password: Optional[str] = None
    role: str = "user"

class UserStatusRequest(BaseModel):
    status: str  # "activo" or "bloqueado"

class UserRoleRequest(BaseModel):
    role: str  # "admin" or "user"

class SettingsRequest(BaseModel):
    gmail_user: str
    gmail_app_password: str
    default_recipients: Optional[str] = ""

class TestEmailRequest(BaseModel):
    recipient: str

class ActivityItem(BaseModel):
    id: str
    name: str
    description: Optional[str] = ""
    detail: Optional[str] = ""
    checked: bool = False
    unid_mts: Optional[str] = ""

class RecordCreateRequest(BaseModel):
    solicitud_num: str
    client_name: str
    activities: List[ActivityItem]
    observations: Optional[str] = ""
    created_by: str
    send_email: bool = False
    recipient_email: Optional[str] = None
    gps_lat: Optional[float] = None
    gps_lng: Optional[float] = None
    gps_accuracy: Optional[float] = None
    signature_data: Optional[str] = None

class InventoryItemCreateRequest(BaseModel):
    code: str
    name: str
    category: Optional[str] = "General"
    unit: Optional[str] = "UNID"
    stock: Optional[float] = 0.0
    min_stock: Optional[float] = 5.0

class InventoryItemUpdateRequest(BaseModel):
    name: str
    category: Optional[str] = "General"
    unit: Optional[str] = "UNID"
    min_stock: Optional[float] = 5.0

class InventoryAdjustRequest(BaseModel):
    item_id: str
    quantity_delta: float
    movement_type: Optional[str] = "ajuste"  # 'ingreso_manual', 'ajuste', 'salida'
    reference: Optional[str] = "Ajuste manual"
    created_by: Optional[str] = "Admin"
    notes: Optional[str] = ""

class MarkReadRequest(BaseModel):
    notification_id: Optional[str] = None
    username: str
    mark_all: bool = False

@app.on_event("startup")
def startup_event():
    store.ensure_data_dir()


def _extract_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else ""


@app.middleware("http")
async def audit_log_middleware(request: Request, call_next):
    """Registra automáticamente todas las operaciones de escritura y exportaciones en audit_logs."""
    response = await call_next(request)
    try:
        path = request.url.path
        method = request.method.upper()
        is_write = method in ("POST", "PUT", "DELETE") and path.startswith("/api/")
        is_export = method == "GET" and (
            "/export/" in path or "/backup/download" in path or path.endswith("/pdf")
        )
        # Login y creación de planilla se registran explícitamente con mayor detalle
        skip_explicit = (method == "POST" and path in ("/api/auth/login", "/api/records"))
        if (is_write or is_export) and not skip_explicit:
            actor_username = "anonimo"
            actor_name = ""
            auth_header = request.headers.get("authorization", "")
            if auth_header.lower().startswith("bearer "):
                token = auth_header.split(" ", 1)[1].strip()
                payload = auth.decode_access_token(token)
                if payload:
                    actor_username = payload.get("username") or "anonimo"
                    actor_name = payload.get("name") or ""

            qs = f"?{request.url.query}" if request.url.query else ""
            store.log_audit_event(
                actor_username=actor_username,
                actor_name=actor_name,
                action=f"{method} {path}",
                entity_type="api",
                entity_id="",
                details=f"HTTP {response.status_code} | {path}{qs}",
                ip_address=_extract_client_ip(request),
            )
    except Exception as audit_err:
        logger.error(f"Error en middleware de auditoría: {audit_err}")
    return response


# ==========================================
# AUTH ENDPOINTS
# ==========================================

@app.post("/api/auth/login")
def login(req: LoginRequest, request: Request):
    client_ip = _extract_client_ip(request)
    username_clean = req.username.strip().lower()
    user = store.get_user_by_username(username_clean)
    if not user:
        store.log_audit_event(username_clean or "desconocido", "LOGIN_FALLIDO", "auth", username_clean, "Usuario no encontrado", ip_address=client_ip)
        raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos.")
        
    is_valid, needs_migration = auth.verify_and_check_migration(req.password, user["password"])
    if not is_valid:
        store.log_audit_event(username_clean, "LOGIN_FALLIDO", "auth", username_clean, "Contraseña incorrecta", actor_name=user.get("name", ""), ip_address=client_ip)
        raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos.")
        
    # Auto-migración transparente y no disruptiva de contraseñas de texto plano a bcrypt
    if needs_migration:
        try:
            hashed_pw = auth.hash_password(req.password)
            store.update_user_password(user["username"], hashed_pw)
            logger.info(f"Contraseña de '{user['username']}' migrada automáticamente a hash bcrypt.")
        except Exception as e:
            logger.error(f"Error al migrar contraseña para {user['username']}: {e}")

    if user.get("status") == "bloqueado":
        store.log_audit_event(username_clean, "LOGIN_BLOQUEADO", "auth", username_clean, "Intento de acceso con usuario bloqueado", actor_name=user.get("name", ""), ip_address=client_ip)
        raise HTTPException(
            status_code=403, 
            detail="Usuario bloqueado. Contacte al administrador del sistema."
        )

    # Generar token JWT con 24 horas de validez
    token_payload = {
        "sub": user["id"],
        "username": user["username"],
        "name": user["name"],
        "role": user["role"]
    }
    access_token = auth.create_access_token(token_payload)

    store.log_audit_event(
        actor_username=user["username"],
        actor_name=user.get("name", ""),
        action="LOGIN_EXITOSO",
        entity_type="auth",
        entity_id=user["id"],
        details=f"Inicio de sesión exitoso (rol: {user.get('role')})",
        ip_address=client_ip,
    )

    return {
        "message": "Inicio de sesión exitoso",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": user["id"],
            "name": user["name"],
            "username": user["username"],
            "cedula": user["cedula"],
            "role": user["role"],
            "status": user["status"]
        }
    }

@app.get("/api/auth/me")
def get_current_user_profile(current_user: dict = Depends(auth.get_current_user)):
    """Valida el token de sesión y retorna el perfil actual del usuario autenticado."""
    user = store.get_user_by_username(current_user.get("username", ""))
    if not user or user.get("status") == "bloqueado":
        raise HTTPException(status_code=401, detail="Sesión no válida o usuario bloqueado.")
    return {
        "id": user["id"],
        "name": user["name"],
        "username": user["username"],
        "cedula": user["cedula"],
        "role": user["role"],
        "status": user["status"]
    }

# ==========================================
# ADMIN USER MANAGEMENT
# ==========================================

@app.get("/api/users")
def get_users(_admin: dict = Depends(auth.require_admin)):
    users = store.load_users()
    clean_users = [
        {
            "id": u["id"],
            "name": u["name"],
            "username": u["username"],
            "cedula": u["cedula"],
            "role": u["role"],
            "status": u.get("status", "activo"),
            "created_at": u.get("created_at", "")
        }
        for u in users
    ]
    return clean_users

@app.post("/api/users")
def create_user(req: UserCreateRequest, _admin: dict = Depends(auth.require_admin)):
    users = store.load_users()
    
    # Format username if not provided: initial + surname
    if not req.username:
        name_parts = req.name.strip().split()
        if len(name_parts) >= 2:
            initial = name_parts[0][0].lower()
            lastname = name_parts[-1].lower()
            gen_username = f"{initial}{lastname}"
        else:
            gen_username = req.name.strip().lower()
    else:
        gen_username = req.username.strip().lower()

    if any(u["username"].lower() == gen_username for u in users):
        raise HTTPException(status_code=400, detail=f"El nombre de usuario '{gen_username}' ya existe.")

    # Contraseña por defecto es la cédula si no se especifica, hasheada con bcrypt
    gen_password = req.password if req.password else req.cedula.strip()
    hashed_password = auth.hash_password(gen_password)

    new_user = {
        "id": str(uuid.uuid4()),
        "name": req.name.strip(),
        "cedula": req.cedula.strip(),
        "username": gen_username,
        "password": hashed_password,
        "role": req.role,
        "status": "activo",
        "created_at": database.now_ve().isoformat()
    }
    
    store.create_user_direct(new_user)
    # No exponer el hash de la contraseña en la respuesta
    safe_user = {k: v for k, v in new_user.items() if k != "password"}
    return {"message": "Usuario creado exitosamente", "user": safe_user}

@app.put("/api/users/{username}/status")
def update_user_status(username: str, req: UserStatusRequest, _admin: dict = Depends(auth.require_admin)):
    user = store.get_user_by_username(username)
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
        
    if user["role"] == "admin" and req.status == "bloqueado":
        raise HTTPException(status_code=400, detail="No se puede bloquear al usuario administrador principal.")

    store.update_user_status_direct(username, req.status)
    return {"message": f"Estado de usuario actualizado a {req.status}", "status": req.status}

@app.put("/api/users/{username}/role")
def update_user_role(username: str, req: UserRoleRequest, _admin: dict = Depends(auth.require_admin)):
    user = store.get_user_by_username(username)
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")

    if req.role not in ["admin", "user"]:
        raise HTTPException(status_code=400, detail="Rol inválido. Debe ser 'admin' o 'user'.")

    # Prevent demoting the primary admin
    if username.lower() == "linfante" and req.role != "admin":
        raise HTTPException(status_code=400, detail="No se puede cambiar el rol del administrador principal.")

    store.update_user_role_direct(username, req.role)
    return {"message": f"Rol de {username} actualizado a {req.role}", "role": req.role}

@app.post("/api/users/{username}/reset-password")
def reset_password(username: str, _admin: dict = Depends(auth.require_admin)):
    user = store.get_user_by_username(username)
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")

    hashed_pw = auth.hash_password(user["cedula"])
    store.update_user_password(username, hashed_pw)
    return {"message": f"Contraseña de {username} restablecida a su número de cédula ({user['cedula']})."}

@app.delete("/api/users/{username}")
def delete_user(username: str, _admin: dict = Depends(auth.require_admin)):
    user = store.get_user_by_username(username)
    if not user:
        raise HTTPException(status_code=404, detail="Usuario no encontrado.")
        
    if user["role"] == "admin":
        raise HTTPException(status_code=400, detail="No se puede eliminar al usuario administrador principal.")

    store.delete_user_direct(username)
    return {"message": f"Usuario {username} eliminado exitosamente."}

# ==========================================
# SETTINGS & EMAIL ENDPOINTS
# ==========================================

@app.get("/api/settings")
def get_settings(_admin: dict = Depends(auth.require_admin)):
    raw = store.load_settings()
    has_pw = bool(raw.get("gmail_app_password"))
    # Enmascarar contraseña para no exponer secretos en texto plano al frontend
    return {
        "gmail_user": raw.get("gmail_user", ""),
        "gmail_app_password": "●●●●●●●●" if has_pw else "",
        "is_configured": bool(raw.get("gmail_user") and has_pw),
        "default_recipients": raw.get("default_recipients", "")
    }

@app.post("/api/settings")
def save_settings(req: SettingsRequest, _admin: dict = Depends(auth.require_admin)):
    curr_settings = store.load_settings()
    new_pw = req.gmail_app_password.strip()
    # Si viene enmascarada o vacía pero ya existía una, mantener la contraseña actual
    if not new_pw or new_pw == "●●●●●●●●":
        final_pw = curr_settings.get("gmail_app_password", "")
    else:
        final_pw = new_pw

    settings = {
        "gmail_user": req.gmail_user.strip(),
        "gmail_app_password": final_pw,
        "default_recipients": req.default_recipients.strip() if req.default_recipients else ""
    }
    store.save_settings(settings)
    return {
        "message": "Configuración guardada exitosamente",
        "settings": {
            "gmail_user": settings["gmail_user"],
            "gmail_app_password": "●●●●●●●●" if settings["gmail_app_password"] else "",
            "is_configured": bool(settings["gmail_user"] and settings["gmail_app_password"]),
            "default_recipients": settings["default_recipients"]
        }
    }

@app.post("/api/test-email")
def test_email(req: TestEmailRequest, _admin: dict = Depends(auth.require_admin)):
    settings = store.load_settings()
    sender = settings.get("gmail_user")
    app_pw = settings.get("gmail_app_password")

    if not sender or not app_pw:
        raise HTTPException(
            status_code=400, 
            detail="Debe configurar primero el correo y la contraseña de aplicación de Gmail en el panel admin."
        )

    dummy_record = {
        "solicitud_num": "999999",
        "client_name": "PRUEBA DE CONEXIÓN GMAIL",
        "created_by": "Sistema Admin",
        "created_at": database.now_ve().strftime("%Y-%m-%d %H:%M:%S"),
        "activities": [
            {"description": "Prueba de conexión con Gmail SMTP", "checked": True, "unid_mts": "1 OK"}
        ],
        "observations": "Correo de prueba enviado desde el Panel Administrativo de LNet."
    }

    try:
        mailer.send_gmail_email(
            sender_email=sender,
            app_password=app_pw,
            recipient_emails=req.recipient,
            subject="[LNet] Prueba de Conexión de Correo Gmail Exitosa",
            record_data=dummy_record
        )
        return {"message": "Correo de prueba enviado exitosamente a " + req.recipient}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al enviar correo por Gmail: {str(e)}")

# ==========================================
# INVENTARIO CENTRALIZADO ENDPOINTS
# ==========================================

@app.get("/api/inventory")
def get_inventory():
    """Retorna el catálogo y stock actual de todos los materiales."""
    return store.get_inventory()

@app.post("/api/inventory/items")
def create_inventory_item(req: InventoryItemCreateRequest, _admin: dict = Depends(auth.require_admin)):
    """Agrega un nuevo producto al inventario."""
    try:
        item = store.add_inventory_item(req.dict())
        return {"message": "Producto agregado al inventario exitosamente.", "item": item}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error al crear producto: {str(e)}")

@app.put("/api/inventory/items/{item_id}")
def update_inventory_item(item_id: str, req: InventoryItemUpdateRequest, _admin: dict = Depends(auth.require_admin)):
    """Actualiza la información descriptiva de un producto."""
    try:
        res = store.update_inventory_item(item_id, req.dict())
        return res
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error al actualizar producto: {str(e)}")

@app.delete("/api/inventory/items/{item_id}")
def delete_inventory_item(item_id: str, _admin: dict = Depends(auth.require_admin)):
    """Elimina un producto del catálogo de inventario."""
    try:
        store.delete_inventory_item(item_id)
        return {"message": "Producto eliminado del inventario exitosamente."}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error al eliminar producto: {str(e)}")

@app.post("/api/inventory/adjust")
def adjust_inventory_stock(req: InventoryAdjustRequest, current_user: dict = Depends(auth.get_current_user)):
    """Ajusta o repone stock de un material y registra la auditoría."""
    try:
        res = store.adjust_inventory_stock(
            item_id=req.item_id,
            quantity_delta=req.quantity_delta,
            movement_type=req.movement_type or "ajuste",
            reference=req.reference or "Ajuste manual",
            created_by=current_user.get("name") or req.created_by or "Admin",
            notes=req.notes or ""
        )
        return {"message": "Stock actualizado con éxito.", "data": res}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error al ajustar stock: {str(e)}")

@app.get("/api/inventory/movements")
def get_inventory_movements(limit: int = 150):
    """Retorna los últimos movimientos del historial de auditoría de inventario."""
    return store.get_inventory_movements(limit=limit)

@app.get("/api/system/diagnostic")
def get_system_diagnostic(full_data: bool = False):
    """Diagnóstico seguro de rutas, discos persistentes (/var/data) y bases de datos en Render y local."""
    import sqlite3
    import traceback
    result = {}
    try:
        data_dir = getattr(database, "DATA_DIR", "")
        default_data_dir = getattr(database, "DEFAULT_DATA_DIR", "")
        result["DATA_DIR"] = data_dir
        result["DEFAULT_DATA_DIR"] = default_data_dir
        result["env_DATA_DIR"] = os.getenv("DATA_DIR")
        
        try:
            result["var_data_exists"] = os.path.exists("/var/data")
            result["files_in_var_data"] = os.listdir("/var/data") if os.path.exists("/var/data") else []
        except Exception as e:
            result["var_data_error"] = str(e)
            
        try:
            result["files_in_data_dir"] = os.listdir(data_dir) if os.path.exists(data_dir) else []
        except Exception as e:
            result["data_dir_error"] = str(e)
            
        try:
            recs = store.load_records()
            result["records_count"] = len(recs)
            if full_data:
                result["current_records_full"] = recs
            else:
                result["current_records_sample"] = [
                    {"id": r.get("id"), "solicitud": r.get("solicitud_num"), "cliente": r.get("client_name"), "fecha": r.get("created_at")}
                    for r in recs
                ]
        except Exception as e:
            result["load_records_error"] = str(e)

        # Buscar todos los archivos .db y .json relevantes en /var y /app
        found_databases = []
        for search_root in ["/var/data", "/app"]:
            if os.path.exists(search_root):
                try:
                    for root, dirs, files in os.walk(search_root):
                        for f in files:
                            if f.endswith(".db") or (f.endswith(".json") and "record" in f.lower()):
                                p = os.path.join(root, f)
                                sz = os.path.getsize(p)
                                found_databases.append({"path": p, "size": sz})
                except Exception as e:
                    pass
        result["found_storage_files"] = found_databases

        var_db = "/var/data/lnet.db"
        if os.path.exists(var_db):
            try:
                conn = sqlite3.connect(var_db, timeout=5.0)
                conn.row_factory = sqlite3.Row
                c = conn.cursor()
                c.execute("SELECT name FROM sqlite_master WHERE type='table'")
                result["var_db_tables"] = [row[0] for row in c.fetchall()]
                c.execute("SELECT count(*) FROM records")
                result["var_db_records_count"] = c.fetchone()[0]
                c.execute("SELECT * FROM records")
                rows = c.fetchall()
                if full_data:
                    result["var_db_records_full"] = [dict(r) for r in rows]
                else:
                    result["var_db_records"] = [
                        {"id": r["id"], "solicitud_num": r["solicitud_num"], "client_name": r["client_name"], "created_by": r["created_by"], "created_at": r["created_at"]}
                        for r in rows
                    ]
                conn.close()
            except Exception as e:
                result["var_db_inspect_error"] = str(e)
    except Exception as general_err:
        result["fatal_error"] = str(general_err)
        result["traceback"] = traceback.format_exc()

    return result

# ==========================================
# RESPALDOS Y PROTECCIÓN PERMANENTE DE DATOS
# ==========================================

@app.get("/api/system/backup/download")
def download_full_system_backup():
    """Genera y descarga un respaldo completo JSON de toda la base de datos (planillas, usuarios, inventario)."""
    payload = store.create_full_backup_payload()
    content_bytes = json.dumps(payload, indent=2, ensure_ascii=False).encode("utf-8")
    filename = f"LNet_Backup_Completo_{database.now_ve().strftime('%Y%m%d_%H%M%S')}.json"
    return Response(
        content=content_bytes,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )

@app.get("/api/system/backup/download-db")
def download_sqlite_database():
    """Descarga directamente el archivo SQLite físico lnet.db para resguardo local en la PC del administrador."""
    db_path = getattr(database, "DB_FILE", "")
    if not os.path.exists(db_path):
        raise HTTPException(status_code=404, detail="Archivo de base de datos no encontrado.")
    filename = f"lnet_{database.now_ve().strftime('%Y%m%d_%H%M%S')}.db"
    return FileResponse(
        path=db_path,
        media_type="application/x-sqlite3",
        filename=filename
    )

@app.post("/api/system/backup/restore")
def restore_system_backup(payload: Dict[str, Any] = Body(...)):
    """Restaura o incorpora planillas desde un archivo de respaldo JSON sin sobreescribir datos existentes."""
    try:
        res = store.restore_full_backup_payload(payload)
        return {"message": "Respaldo procesado con éxito.", "result": res}
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error al restaurar respaldo: {str(e)}")

# ==========================================
# RECORDS / PLANILLAS ENDPOINTS
# ==========================================

FINANCIAL_ALLOWED_USERS = {"linfante", "lbetancourt"}

def _is_privileged_viewer(user: dict) -> bool:
    return (user.get("username") or "").strip().lower() in FINANCIAL_ALLOWED_USERS

@app.get("/api/records")
def get_records(
    username: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    current_user: Optional[dict] = Depends(auth.get_current_user_optional)
):
    """Retorna las planillas registradas. Los técnicos solo pueden ver sus propios registros."""
    if current_user and not _is_privileged_viewer(current_user):
        username = current_user.get("username")
    return store.load_records(username=username, start_date=start_date, end_date=end_date)

@app.get("/api/records/{record_id}/export/netuno-individual")
def export_netuno_individual_excel(
    record_id: str,
    current_user: dict = Depends(auth.get_current_user)
):
    """Genera y descarga el formato individual de presupuesto NetUno (con montos). Solo linfante y lbetancourt."""
    if not _is_privileged_viewer(current_user):
        raise HTTPException(
            status_code=403,
            detail="Acceso denegado. Solo linfante y lbetancourt pueden descargar presupuestos con montos."
        )
    records = store.load_records()
    record = next((r for r in records if r["id"] == record_id or str(r.get("solicitud_num")) == str(record_id)), None)
    if not record:
        raise HTTPException(status_code=404, detail="Planilla o ticket no encontrado.")

    excel_output = reports.generate_netuno_individual_excel(record)
    solicitud = record.get("solicitud_num", record_id)
    filename = f"Presupuesto_NetUno_Ticket_{solicitud}_{database.now_ve().strftime('%Y%m%d')}.xlsx"
    return Response(
        content=excel_output.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )

@app.get("/api/records/export/netuno-relacion")
def export_netuno_relacion_excel(
    username: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    current_user: dict = Depends(auth.get_current_user)
):
    """Genera y descarga la sábana consolidada 'Relación de Presupuestos' NetUno (con montos). Solo linfante y lbetancourt."""
    if not _is_privileged_viewer(current_user):
        raise HTTPException(
            status_code=403,
            detail="Acceso denegado. Solo linfante y lbetancourt pueden descargar la Relación NetUno con montos."
        )
    records = store.load_records(username=username, start_date=start_date, end_date=end_date)
    excel_output = reports.generate_netuno_relacion_excel(records, start_date=start_date, end_date=end_date)
    
    date_suffix = f"_{start_date}_a_{end_date}" if start_date and end_date else f"_{database.now_ve().strftime('%Y%m%d')}"
    filename = f"Relacion_Presupuestos_NetUno{date_suffix}.xlsx"
    return Response(
        content=excel_output.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

@app.get("/api/records/export/excel")
def export_records_excel(
    username: Optional[str] = None,
    record_id: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    current_user: dict = Depends(auth.get_current_user)
):
    # Los técnicos solo pueden exportar sus propios servicios (sin montos)
    if not _is_privileged_viewer(current_user):
        username = current_user.get("username")
    records = store.load_records(username=username, start_date=start_date, end_date=end_date)
    if record_id:
        records = [r for r in records if r.get("id") == record_id or str(r.get("solicitud_num")) == str(record_id)]

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Reporte LNet"


    # Header style
    header_fill = PatternFill(start_color="01579B", end_color="01579B", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    center_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
    left_align = Alignment(horizontal="left", vertical="center", wrap_text=True)
    thin_border = Border(
        left=Side(style='thin', color='DDDDDD'),
        right=Side(style='thin', color='DDDDDD'),
        top=Side(style='thin', color='DDDDDD'),
        bottom=Side(style='thin', color='DDDDDD')
    )

    headers = [
        "Nro. Solicitud",
        "Cliente / Razón Social",
        "Registrado Por",
        "Fecha / Hora",
        "Materiales / Actividades Ejecutadas",
        "Ubicación GPS",
        "Observaciones"
    ]
    ws.append(headers)

    # Style header row
    for col_num in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_num)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = center_align

    ws.row_dimensions[1].height = 26

    # Append data rows
    for row_idx, r in enumerate(records, start=2):
        executed_acts = [
            f"• {a.get('description', a.get('name'))}" + (f" ({a.get('detail')})" if a.get('detail') else "") + f" [{a.get('unid_mts', '1')} unid/mts]"
            for a in r.get("activities", []) if a.get("checked")
        ]
        acts_str = "\n".join(executed_acts) if executed_acts else "Sin materiales marcados"
        
        gps_str = f"Lat: {r.get('gps_lat')}, Lng: {r.get('gps_lng')}" if r.get("gps_lat") else "No capturado"

        row_data = [
            r.get("solicitud_num", ""),
            r.get("client_name", ""),
            r.get("created_by", ""),
            r.get("created_at", ""),
            acts_str,
            gps_str,
            r.get("observations", "")
        ]
        ws.append(row_data)

        # Style cells
        ws.cell(row=row_idx, column=1).alignment = center_align
        ws.cell(row=row_idx, column=2).alignment = left_align
        ws.cell(row=row_idx, column=3).alignment = center_align
        ws.cell(row=row_idx, column=4).alignment = center_align
        ws.cell(row=row_idx, column=5).alignment = left_align
        ws.cell(row=row_idx, column=6).alignment = center_align
        ws.cell(row=row_idx, column=7).alignment = left_align

        for col_num in range(1, len(headers) + 1):
            ws.cell(row=row_idx, column=col_num).border = thin_border

        ws.row_dimensions[row_idx].height = max(30, len(executed_acts) * 18)

    # If no records found in the date range, display informative row
    if not records:
        empty_cell = ws.cell(row=2, column=1, value="No se encontraron planillas registradas en el período seleccionado.")
        empty_cell.alignment = Alignment(horizontal="center", vertical="center")
        empty_cell.font = Font(name="Calibri", size=11, italic=True, color="666666")
        ws.merge_cells("A2:G2")
        ws.row_dimensions[2].height = 25

    # Auto-adjust column widths
    column_widths = {1: 16, 2: 30, 3: 16, 4: 22, 5: 50, 6: 25, 7: 35}
    for col_num, width in column_widths.items():
        ws.column_dimensions[get_column_letter(col_num)].width = width

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    if record_id and records:
        user_suffix = f"_solicitud_{records[0].get('solicitud_num', record_id)}"
    elif username:
        user_suffix = f"_{username}"
    else:
        user_suffix = "_global"

    if start_date and end_date:
        date_suffix = f"_{start_date}_a_{end_date}"
    elif start_date:
        date_suffix = f"_desde_{start_date}"
    elif end_date:
        date_suffix = f"_hasta_{end_date}"
    else:
        date_suffix = ""

    filename = f"reporte_lnet{user_suffix}{date_suffix}_{database.now_ve().strftime('%Y%m%d_%H%M%S')}.xlsx"
    return Response(
        content=output.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'}
    )

@app.get("/api/records/{record_id}/pdf", response_class=HTMLResponse)
def get_record_pdf(record_id: str):
    records = store.load_records()
    record = next((r for r in records if r["id"] == record_id), None)
    if not record:
        raise HTTPException(status_code=404, detail="Registro no encontrado.")

    executed_items = [act for act in record.get("activities", []) if act.get("checked")]
    activities_rows = ""
    for item in executed_items:
        material_name = item.get("description", item.get("name", ""))
        if item.get("detail"):
            material_name += f" ({item.get('detail')})"
        qty = item.get("unid_mts", "N/A")
        activities_rows += f"""
        <tr>
            <td style="padding: 10px; border-bottom: 1px solid #e0e0e0;">{material_name}</td>
            <td style="padding: 10px; border-bottom: 1px solid #e0e0e0; text-align: center; color: #2e7d32; font-weight: bold;">✔ Ejecutado</td>
            <td style="padding: 10px; border-bottom: 1px solid #e0e0e0; text-align: center; font-weight: bold;">{qty}</td>
        </tr>
        """

    # GPS info section
    gps_html = ""
    if record.get("gps_lat") and record.get("gps_lng"):
        lat = record.get("gps_lat")
        lng = record.get("gps_lng")
        acc = round(record.get("gps_accuracy", 0), 1) if record.get("gps_accuracy") else ""
        acc_text = f" (Precisión: ±{acc}m)" if acc else ""
        maps_url = f"https://maps.google.com/?q={lat},{lng}"
        gps_html = f"""
        <div style="margin-top: 15px; padding: 10px 15px; background: #e8f5e9; border: 1px solid #c8e6c9; border-radius: 6px; font-size: 14px;">
            📍 <strong>Ubicación GPS en Terreno:</strong> {lat}, {lng}{acc_text}
            — <a href="{maps_url}" target="_blank" style="color: #2e7d32; font-weight: bold; text-decoration: underline;">Abrir en Google Maps ↗</a>
        </div>
        """

    # Digital signature section
    signature_html = ""
    if record.get("signature_data"):
        signature_html = f"""
        <h3 style="color: #01579b; border-bottom: 2px solid #0288d1; padding-bottom: 6px; margin-top: 30px;">Firma de Conformidad del Cliente / Técnico</h3>
        <div style="display: flex; align-items: center; gap: 20px; margin-top: 10px; padding: 15px; background: #fafafa; border: 1px dashed #bdbdbd; border-radius: 8px; width: fit-content;">
            <img src="{record.get('signature_data')}" alt="Firma Digital" style="max-height: 90px; max-width: 260px; object-fit: contain; border-bottom: 2px solid #333;" />
            <div style="font-size: 13px; color: #555;">
                <p style="margin: 0 0 4px 0;"><strong>Conformidad del Servicio Realizado</strong></p>
                <p style="margin: 0; color: #777;">Firma registrada digitalmente en dispositivo móvil.</p>
            </div>
        </div>
        """

    html = f"""
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="utf-8">
        <title>Reporte LNet - Solicitud #{record.get('solicitud_num')}</title>
        <style>
            body {{ font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; margin: 30px; color: #333; line-height: 1.5; }}
            .header {{ background: linear-gradient(90deg, #01579b 0%, #0288d1 100%); color: white; padding: 24px; border-radius: 8px; text-align: center; }}
            .card {{ background: #f4f6f9; padding: 18px; border-radius: 8px; margin: 20px 0; border-left: 5px solid #0288d1; font-size: 15px; }}
            table {{ width: 100%; border-collapse: collapse; margin-top: 15px; background: white; }}
            th {{ background: #0288d1; color: white; padding: 12px; text-align: left; font-size: 14px; }}
            .footer {{ text-align: center; margin-top: 40px; font-size: 12px; color: #777; border-top: 1px solid #eee; padding-top: 15px; }}
            @media print {{
                .no-print {{ display: none !important; }}
                body {{ margin: 0; }}
            }}
        </style>
    </head>
    <body>
        <div class="no-print" style="margin-bottom: 20px; display: flex; justify-content: space-between; align-items: center; background: #e3f2fd; padding: 12px 20px; border-radius: 8px;">
            <strong style="color: #01579b;">Vista Previa de Impresión / Guardado PDF</strong>
            <button onclick="window.print()" style="background: #0288d1; color: white; border: none; padding: 10px 22px; font-size: 15px; font-weight: bold; border-radius: 6px; cursor: pointer; display: flex; align-items: center; gap: 8px;">
                🖨️ Imprimir / Guardar como PDF
            </button>
        </div>

        <div class="header">
            <h2 style="margin: 0; font-size: 24px;">REPORTE DE EJECUCIÓN DE ACTIVIDADES</h2>
            <p style="margin: 5px 0 0 0; opacity: 0.9;">Sistema de Gestión LNet</p>
        </div>

        <div class="card">
            <p style="margin: 4px 0;"><strong>Nro. Solicitud:</strong> #{record.get('solicitud_num')}</p>
            <p style="margin: 4px 0;"><strong>Cliente / Razón Social:</strong> {record.get('client_name')}</p>
            <p style="margin: 4px 0;"><strong>Registrado Por:</strong> {record.get('created_by')} | <strong>Fecha:</strong> {record.get('created_at')}</p>
            {gps_html}
        </div>

        <h3 style="color: #01579b; border-bottom: 2px solid #0288d1; padding-bottom: 6px;">Materiales y Actividades Ejecutadas</h3>
        <table>
            <thead>
                <tr>
                    <th>CODIGO SAP / MATERIAL UTILIZADO</th>
                    <th style="text-align: center; width: 140px;">ESTADO</th>
                    <th style="text-align: center; width: 140px;">UNID / MTS</th>
                </tr>
            </thead>
            <tbody>
                {activities_rows if activities_rows else '<tr><td colspan="3" style="padding: 15px; text-align: center; color: #666;">No se marcaron actividades ni materiales en esta planilla.</td></tr>'}
            </tbody>
        </table>

        <h3 style="color: #01579b; border-bottom: 2px solid #0288d1; padding-bottom: 6px; margin-top: 30px;">Detalles y Observaciones</h3>
        <div style="background: #fafafa; border: 1px solid #e0e0e0; padding: 15px; border-radius: 6px; min-height: 60px;">
            {record.get('observations') or 'Sin observaciones registradas.'}
        </div>

        {signature_html}

        {'''
        <h3 style="color: #01579b; border-bottom: 2px solid #0288d1; padding-bottom: 6px; margin-top: 30px;">Archivos y Evidencias Adjuntas</h3>
        <ul style="padding-left: 20px; font-size: 14px; color: #444;">
        ''' + ''.join([f"<li style='margin-bottom: 4px;'>📎 <strong>{att.get('original_name', att.get('filename'))}</strong> ({round(att.get('size', 0) / 1024, 1)} KB)</li>" for att in record.get('attachments', [])]) + '''
        </ul>
        ''' if record.get('attachments') else ''}

        <div class="footer">
            Documento de control generado por el Sistema LNet — {database.now_ve().strftime('%Y-%m-%d %H:%M:%S')}
        </div>
        <script>
            window.onload = function() {{
                if (window.location.search.includes('print=true')) {{
                    window.print();
                }}
            }}
        </script>
    </body>
    </html>
    """
    return HTMLResponse(content=html)

@app.get("/api/attachments/{record_id}/{filename}")
def get_attachment(record_id: str, filename: str):
    # 1. Buscar primero en base de datos (Neon / PostgreSQL o SQLite)
    db_att = store.get_attachment_blob(record_id, filename)
    if db_att:
        return Response(
            content=db_att["content_bytes"],
            media_type=db_att["content_type"],
            headers={"Content-Disposition": f'inline; filename="{db_att["filename"]}"'}
        )

    # 2. Fallback a archivo en disco local
    file_path = store.get_attachment_path(record_id, filename)
    if not os.path.exists(file_path) or not os.path.isfile(file_path):
        raise HTTPException(status_code=404, detail="Archivo adjunto no encontrado.")

    guessed_type, _ = mimetypes.guess_type(file_path)
    return FileResponse(
        path=file_path,
        media_type=guessed_type or "application/octet-stream",
        filename=os.path.basename(file_path)
    )

@app.post("/api/records")
async def create_record(request: Request):
    content_type = request.headers.get("content-type", "")
    uploaded_files: List[UploadFile] = []
    
    if "multipart/form-data" in content_type:
        form = await request.form()
        data_str = form.get("data")
        if not data_str:
            raise HTTPException(status_code=400, detail="Faltan los datos del registro.")
        try:
            req_dict = json.loads(data_str)
        except Exception:
            raise HTTPException(status_code=400, detail="El campo 'data' no es un JSON válido.")
        
        # Extract files from form
        raw_files = form.getlist("files") or form.getlist("files[]")
        for f in raw_files:
            if hasattr(f, "filename") and f.filename:
                uploaded_files.append(f)
    else:
        req_dict = await request.json()

    solicitud_num = str(req_dict.get("solicitud_num", "")).strip()
    client_name = str(req_dict.get("client_name", "")).strip()
    activities = req_dict.get("activities", [])
    observations = req_dict.get("observations", "")
    created_by = req_dict.get("created_by", "")
    send_email = bool(req_dict.get("send_email", False))
    recipient_email = req_dict.get("recipient_email", None)
    gps_lat = req_dict.get("gps_lat", None)
    gps_lng = req_dict.get("gps_lng", None)
    gps_accuracy = req_dict.get("gps_accuracy", None)
    signature_data = req_dict.get("signature_data", None)

    # Validate numeric solicitud_num
    if not solicitud_num.isdigit():
        raise HTTPException(status_code=400, detail="El Nro. de Solicitud solo debe contener caracteres numéricos.")

    if not client_name:
        raise HTTPException(status_code=400, detail="El Nombre / Razón Social es obligatorio.")

    # Validate non-duplicate solicitud_num
    if store.check_solicitud_exists(solicitud_num):
        raise HTTPException(
            status_code=400,
            detail=f"La Solicitud #{solicitud_num} ya se encuentra registrada en el sistema. Verifique en el historial de planillas."
        )

    record_id = str(uuid.uuid4())[:8].upper()
    now_str = database.now_ve().strftime("%Y-%m-%d %H:%M:%S")


    # Save uploaded files if any
    saved_attachments = []
    if uploaded_files:
        rec_attach_dir = store.get_record_attachments_dir(record_id)
        for uf in uploaded_files:
            try:
                orig_name = os.path.basename(uf.filename)
                name_root, ext = os.path.splitext(orig_name)
                # Clean name root
                clean_root = "".join(c for c in name_root if c.isalnum() or c in ('_', '-'))[:40] or "archivo"
                file_uuid = str(uuid.uuid4())[:6]
                saved_filename = f"{clean_root}_{file_uuid}{ext.lower()}"
                dest_path = os.path.join(rec_attach_dir, saved_filename)

                content_bytes = await uf.read()
                guessed_content_type, _ = mimetypes.guess_type(orig_name)
                final_ct = uf.content_type or guessed_content_type or "application/octet-stream"

                # Guardar en BD (persistente en Neon) y además en disco local como respaldo
                try:
                    store.save_attachment_blob(
                        att_id=f"{record_id}_{file_uuid}",
                        record_id=record_id,
                        filename=saved_filename,
                        original_name=orig_name,
                        content_type=final_ct,
                        content_bytes=content_bytes,
                    )
                except Exception as db_att_err:
                    print(f"Error saving attachment blob to DB: {db_att_err}")

                try:
                    with open(dest_path, "wb") as f_out:
                        f_out.write(content_bytes)
                except Exception:
                    pass

                saved_attachments.append({
                    "id": file_uuid,
                    "original_name": orig_name,
                    "filename": saved_filename,
                    "size": len(content_bytes),
                    "content_type": final_ct,
                    "url": f"/api/attachments/{record_id}/{saved_filename}"
                })
            except Exception as e:
                print(f"Error saving attachment {uf.filename}: {e}")

    email_status = "No enviado"

    record_data = {
        "id": record_id,
        "solicitud_num": solicitud_num,
        "client_name": client_name,
        "activities": activities,
        "observations": observations,
        "created_by": created_by,
        "created_at": now_str,
        "email_status": email_status,
        "attachments": saved_attachments,
        "gps_lat": gps_lat,
        "gps_lng": gps_lng,
        "gps_accuracy": gps_accuracy,
        "signature_data": signature_data
    }

    if send_email:
        settings = store.load_settings()
        sender = settings.get("gmail_user")
        app_pw = settings.get("gmail_app_password")

        recipients = recipient_email if recipient_email else settings.get("default_recipients")

        if not sender or not app_pw:
            record_data["email_status"] = "Fallido (Sin credenciales Gmail configuradas)"
        elif not recipients:
            record_data["email_status"] = "Fallido (Sin destinatario de correo)"
        else:
            try:
                subject = f"[LNet] Ejecución Actividades Solicitud #{solicitud_num} - {client_name}"
                mailer.send_gmail_email(
                    sender_email=sender,
                    app_password=app_pw,
                    recipient_emails=recipients,
                    subject=subject,
                    record_data=record_data
                )
                record_data["email_status"] = f"Enviado a {recipients}"
            except Exception as e:
                record_data["email_status"] = f"Fallido ({str(e)})"

    # Save to SQLite database
    store.add_record(record_data)
    store.log_audit_event(
        actor_username=created_by or "sistema",
        action="CREAR_PLANILLA",
        entity_type="record",
        entity_id=record_id,
        details=f"Solicitud #{solicitud_num} | Cliente: {client_name} | Adjuntos: {len(saved_attachments)}",
        ip_address=_extract_client_ip(request),
    )

    # Automatically deduct materials from centralized inventory
    deducted = store.deduct_inventory_for_record(activities, solicitud_num, created_by)

    # Lookup technician full name and create in-app notification for administrators
    users = store.load_users()
    tech_user = next((u for u in users if u.get("username", "").lower() == created_by.lower()), None)
    tech_name = tech_user.get("name") if tech_user else created_by

    attach_count = len(saved_attachments)
    extra_info_list = []
    if attach_count > 0:
        extra_info_list.append(f"{attach_count} evidencia(s)/foto(s)")
    if gps_lat and gps_lng:
        extra_info_list.append("GPS")
    if signature_data:
        extra_info_list.append("Firma del cliente")
    if deducted:
        extra_info_list.append(f"{len(deducted)} materiales descontados de inventario")

    extra_text = f" ({', '.join(extra_info_list)})" if extra_info_list else ""

    notif = {
        "id": str(uuid.uuid4())[:8],
        "type": "new_record",
        "title": f"Nueva Solicitud #{solicitud_num}",
        "message": f"El técnico {tech_name} ({created_by}) cargó la solicitud #{solicitud_num} para '{client_name}'{extra_text}.",
        "record_id": record_id,
        "solicitud_num": solicitud_num,
        "client_name": client_name,
        "created_by": created_by,
        "created_by_name": tech_name,
        "attachments_count": attach_count,
        "created_at": now_str,
        "read_by": []
    }
    store.add_notification(notif)

    res_message = "Registro y planilla guardados exitosamente."
    if deducted:
        res_message += f" Se descontaron {len(deducted)} materiales del inventario central."
    if saved_attachments:
        res_message += f" Se adjuntaron {len(saved_attachments)} archivo(s)/foto(s)."
    if send_email:
        if "Enviado" in record_data["email_status"]:
            res_message += " Correo enviado por Gmail con éxito."
        else:
            res_message += f" Advertencia sobre el correo: {record_data['email_status']}"

    return {
        "message": res_message,
        "record": record_data,
        "inventory_deductions": deducted
    }

# ==========================================
# NOTIFICATIONS ENDPOINTS
# ==========================================

@app.get("/api/notifications")
def get_notifications():
    """Retorna la lista de notificaciones recientes para los administradores."""
    return store.load_notifications()

@app.post("/api/notifications/mark-read")
def mark_notifications_read(req: MarkReadRequest):
    """Marca una o todas las notificaciones como leídas por un usuario específico."""
    notifications = store.load_notifications()
    username_clean = req.username.strip().lower()
    for n in notifications:
        if req.mark_all or n.get("id") == req.notification_id:
            read_by = n.get("read_by", [])
            if username_clean not in [u.lower() for u in read_by]:
                read_by.append(req.username.strip())
                n["read_by"] = read_by
    store.save_notifications(notifications)
    return {"message": "Notificaciones actualizadas con éxito."}

@app.delete("/api/notifications")
def clear_notifications():
    """Limpia el historial de notificaciones."""
    store.save_notifications([])
    return {"message": "Historial de notificaciones limpiado con éxito."}

@app.post("/api/records/{record_id}/resend")
def resend_record_email(record_id: str, payload: dict = Body(...)):
    records = store.load_records()
    record = next((r for r in records if r["id"] == record_id), None)
    if not record:
        raise HTTPException(status_code=404, detail="Registro no encontrado.")

    settings = store.load_settings()
    sender = settings.get("gmail_user")
    app_pw = settings.get("gmail_app_password")

    recipient = payload.get("recipient_email") or settings.get("default_recipients")
    if not sender or not app_pw:
        raise HTTPException(status_code=400, detail="Faltan credenciales de Gmail en el panel admin.")

    if not recipient:
        raise HTTPException(status_code=400, detail="Debe indicar un destinatario de correo.")

    try:
        subject = f"[LNet] (Reenviado) Ejecución Actividades Solicitud #{record['solicitud_num']} - {record['client_name']}"
        mailer.send_gmail_email(
            sender_email=sender,
            app_password=app_pw,
            recipient_emails=recipient,
            subject=subject,
            record_data=record
        )
        record["email_status"] = f"Enviado a {recipient} ({database.now_ve().strftime('%H:%M:%S')})"
        store.save_records(records)
        return {"message": f"Correo reenviado exitosamente a {recipient}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error al enviar correo por Gmail: {str(e)}")

@app.delete("/api/records/{record_id}")
def delete_single_record(record_id: str):
    """Elimina una planilla específica por su ID o Solicitud."""
    success = store.delete_record(record_id)
    if not success:
        raise HTTPException(status_code=404, detail="Planilla no encontrada para eliminar.")
    return {"message": f"Planilla {record_id} eliminada con éxito."}

@app.post("/api/records/clear-all")
def clear_all_test_records():
    """Elimina todas las planillas de prueba de la base de datos y vacía records.json."""
    count = store.clear_all_records()
    return {"message": f"Se eliminaron {count} planillas con éxito. El sistema ha quedado listo para planillas reales.", "deleted_count": count}


# ==========================================
# AUDITORÍA / BITÁCORA ENDPOINT (SOLO LINFANTE Y LBETANCOURT)
# ==========================================

@app.get("/api/audit-logs")
def get_audit_logs(
    limit: int = 200,
    username: Optional[str] = None,
    action: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    current_user: dict = Depends(auth.get_current_user),
):
    """Retorna la bitácora de auditoría del sistema. Solo accesible para linfante y lbetancourt."""
    if not _is_privileged_viewer(current_user):
        raise HTTPException(
            status_code=403,
            detail="Acceso denegado. Solo linfante y lbetancourt pueden consultar la bitácora de auditoría."
        )
    return store.load_audit_logs(
        limit=limit,
        username=username,
        action=action,
        start_date=start_date,
        end_date=end_date,
    )

# ==========================================
# MOUNT REACT FRONTEND STATIC FILES
# ==========================================
from fastapi.staticfiles import StaticFiles

DIST_DIR = os.getenv(
    "FRONTEND_DIST_DIR",
    os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist"))
)

if os.path.exists(DIST_DIR):
    assets_dir = os.path.join(DIST_DIR, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_react_app(full_path: str):
        # Do not intercept API or docs routes
        if full_path.startswith(("api/", "docs", "redoc", "openapi.json")):
            raise HTTPException(status_code=404, detail="Route not found")
        
        # Check if the requested file exists directly in dist (e.g. favicon.svg, robots.txt)
        requested_file = os.path.join(DIST_DIR, full_path)
        if full_path and os.path.isfile(requested_file):
            return FileResponse(requested_file)
            
        # Fallback to index.html for Single Page Application routing
        index_file = os.path.join(DIST_DIR, "index.html")
        if os.path.exists(index_file):
            return FileResponse(index_file)
        raise HTTPException(status_code=404, detail="Index file not found")

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8050))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
