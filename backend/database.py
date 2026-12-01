import os
import json
import sqlite3
import uuid
from datetime import datetime, timezone, timedelta

try:
    import psycopg2
    from psycopg2.extras import RealDictCursor
except ImportError:
    psycopg2 = None
    RealDictCursor = None

VE_TZ = timezone(timedelta(hours=-4))

def now_ve() -> datetime:
    """Retorna la fecha y hora actual en zona horaria de Venezuela (UTC-4)."""
    return datetime.now(VE_TZ)

def _get_database_url() -> str:
    url = os.getenv("DATABASE_URL", "").strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    return url

def is_postgres() -> bool:
    url = _get_database_url()
    return url.startswith("postgresql://")

DEFAULT_DATA_DIR = os.path.join(os.path.dirname(__file__), "data")
# Priorizar y auto-detectar disco persistente /var/data de Render
if os.path.exists("/var/data") and os.path.isdir("/var/data"):
    DATA_DIR = os.getenv("DATA_DIR", "/var/data")
else:
    DATA_DIR = os.getenv("DATA_DIR", DEFAULT_DATA_DIR)
DB_FILE = os.path.join(DATA_DIR, "lnet.db")


class _PGCursorWrapper:
    """Adaptador ligero para ejecutar consultas con placeholders '?' en PostgreSQL."""
    def __init__(self, cur):
        self._cur = cur

    def execute(self, sql: str, params=None):
        pg_sql = sql.replace("?", "%s")
        if params is None:
            self._cur.execute(pg_sql)
        else:
            self._cur.execute(pg_sql, params)
        return self

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()

    @property
    def rowcount(self):
        return self._cur.rowcount

    def close(self):
        self._cur.close()


class _PGConnectionWrapper:
    """Adaptador de conexión PostgreSQL (Neon) compatible con el patrón usado en store.py."""
    def __init__(self, conn):
        self._conn = conn

    def cursor(self):
        return _PGCursorWrapper(self._conn.cursor(cursor_factory=RealDictCursor))

    def execute(self, sql: str, params=None):
        cur = self.cursor()
        cur.execute(sql, params)
        return cur

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()

    def close(self):
        self._conn.close()


def get_db_connection():
    """Retorna una conexión a PostgreSQL (Neon) si DATABASE_URL está configurada, o a SQLite local."""
    if is_postgres():
        if psycopg2 is None:
            raise RuntimeError("psycopg2-binary no está instalado pero DATABASE_URL está configurada.")
        conn = psycopg2.connect(_get_database_url(), connect_timeout=15)
        return _PGConnectionWrapper(conn)

    if not os.path.exists(DATA_DIR):
        os.makedirs(DATA_DIR, exist_ok=True)
    
    conn = sqlite3.connect(DB_FILE, timeout=30.0)
    conn.row_factory = sqlite3.Row
    # Habilitar WAL (Write-Ahead Logging) para alta concurrencia y atomicidad
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def init_db():
    """Inicializa el esquema de tablas en SQLite y ejecuta migración si es necesario."""
    if not os.path.exists(DATA_DIR):
        os.makedirs(DATA_DIR, exist_ok=True)

    conn = get_db_connection()
    cursor = conn.cursor()

    # 1. Tabla de Usuarios
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            cedula TEXT NOT NULL,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user',
            status TEXT NOT NULL DEFAULT 'activo',
            created_at TEXT NOT NULL
        );
    """)

    # 2. Tabla de Registros / Planillas
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS records (
            id TEXT PRIMARY KEY,
            solicitud_num TEXT NOT NULL,
            client_name TEXT NOT NULL,
            activities_json TEXT NOT NULL DEFAULT '[]',
            observations TEXT NOT NULL DEFAULT '',
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL,
            email_status TEXT NOT NULL DEFAULT 'No enviado',
            attachments_json TEXT NOT NULL DEFAULT '[]',
            gps_lat REAL,
            gps_lng REAL,
            gps_accuracy REAL,
            signature_data TEXT
        );
    """)

    # 3. Tabla de Inventario Centralizado (Catálogo y Stock Global)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS inventory (
            id TEXT PRIMARY KEY,
            code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'General',
            unit TEXT NOT NULL DEFAULT 'UNID',
            stock REAL NOT NULL DEFAULT 0,
            min_stock REAL NOT NULL DEFAULT 5,
            updated_at TEXT NOT NULL
        );
    """)

    # 4. Tabla de Movimientos y Auditoría de Inventario
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS inventory_movements (
            id TEXT PRIMARY KEY,
            item_id TEXT NOT NULL,
            item_code TEXT NOT NULL,
            item_name TEXT NOT NULL,
            movement_type TEXT NOT NULL, -- 'ingreso_manual', 'consumo_planilla', 'ajuste', 'inicial'
            quantity REAL NOT NULL,
            previous_stock REAL NOT NULL,
            new_stock REAL NOT NULL,
            reference TEXT, -- e.g. 'Solicitud #2421299' o 'Lote de compra'
            created_by TEXT NOT NULL,
            created_at TEXT NOT NULL,
            notes TEXT,
            FOREIGN KEY (item_id) REFERENCES inventory(id) ON DELETE CASCADE
        );
    """)

    # 5. Tabla de Notificaciones
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            type TEXT NOT NULL DEFAULT 'new_record',
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            record_id TEXT,
            solicitud_num TEXT,
            client_name TEXT,
            created_by TEXT NOT NULL,
            created_by_name TEXT,
            attachments_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            read_by_json TEXT NOT NULL DEFAULT '[]'
        );
    """)

    # 6. Tabla de Configuraciones del Sistema (Key-Value)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
    """)

    # 7. Tabla de Archivos Adjuntos (Persistencia en BD para entornos sin disco persistente)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS attachments (
            id TEXT PRIMARY KEY,
            record_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            original_name TEXT,
            content_type TEXT,
            size INTEGER DEFAULT 0,
            data_base64 TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
    """)

    # 8. Tabla de Auditoría (Bitácora de cada acción y quién la realizó)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY,
            actor_username TEXT NOT NULL,
            actor_name TEXT,
            action TEXT NOT NULL,
            entity_type TEXT,
            entity_id TEXT,
            details TEXT,
            ip_address TEXT,
            created_at TEXT NOT NULL
        );
    """)

    conn.commit()
    conn.close()

    # Ejecutar migración desde archivos JSON existentes si la base de datos es nueva
    _migrate_from_json_and_seed_defaults()

def _migrate_from_json_and_seed_defaults():
    """Migra datos existentes desde JSON a SQLite e inicializa catálogo de materiales por defecto."""
    conn = get_db_connection()
    cursor = conn.cursor()

    # Migrar Usuarios si la tabla está vacía
    cursor.execute("SELECT COUNT(*) as count FROM users;")
    if cursor.fetchone()["count"] == 0:
        json_users_path = os.path.join(DATA_DIR, "users.json")
        default_users_path = os.path.join(DEFAULT_DATA_DIR, "users.json")
        users_to_import = []
        if os.path.exists(json_users_path):
            try:
                with open(json_users_path, "r", encoding="utf-8") as f:
                    users_to_import = json.load(f)
            except Exception:
                pass
        elif os.path.exists(default_users_path):
            try:
                with open(default_users_path, "r", encoding="utf-8") as f:
                    users_to_import = json.load(f)
            except Exception:
                pass

        if not users_to_import:
            users_to_import = [
                {
                    "id": str(uuid.uuid4()),
                    "name": "Luis Infante",
                    "cedula": "18829227",
                    "username": "linfante",
                    "password": "18829227",
                    "role": "admin",
                    "status": "activo",
                    "created_at": datetime.now().isoformat()
                },
                {
                    "id": str(uuid.uuid4()),
                    "name": "Julio Durán",
                    "cedula": "23950926",
                    "username": "jduran",
                    "password": "23950926",
                    "role": "user",
                    "status": "activo",
                    "created_at": datetime.now().isoformat()
                },
                {
                    "id": str(uuid.uuid4()),
                    "name": "Anthony Vivas",
                    "cedula": "19452382",
                    "username": "avivas",
                    "password": "19452382",
                    "role": "user",
                    "status": "activo",
                    "created_at": datetime.now().isoformat()
                },
                {
                    "id": str(uuid.uuid4()),
                    "name": "Daniel Castro",
                    "cedula": "16544357",
                    "username": "dcastro",
                    "password": "16544357",
                    "role": "user",
                    "status": "activo",
                    "created_at": datetime.now().isoformat()
                },
                {
                    "id": str(uuid.uuid4()),
                    "name": "Jefferson Rivas",
                    "cedula": "11691433",
                    "username": "jrivas",
                    "password": "11691433",
                    "role": "user",
                    "status": "activo",
                    "created_at": datetime.now().isoformat()
                },
                {
                    "id": str(uuid.uuid4()),
                    "name": "Luis Betancourt",
                    "cedula": "18816670",
                    "username": "lbetancourt",
                    "password": "18816670",
                    "role": "admin",
                    "status": "activo",
                    "created_at": datetime.now().isoformat()
                }
            ]

        for u in users_to_import:
            cursor.execute("""
                INSERT INTO users (id, name, cedula, username, password, role, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING;
            """, (
                u.get("id") or str(uuid.uuid4()),
                u.get("name"),
                u.get("cedula"),
                u.get("username").lower().strip(),
                u.get("password"),
                u.get("role", "user"),
                u.get("status", "activo"),
                u.get("created_at", now_ve().isoformat())
            ))
        conn.commit()

    # Sincronizar Registros base desde records.json (ON CONFLICT DO NOTHING: preserva 100% de datos existentes)
    json_records_path = os.path.join(DATA_DIR, "records.json")
    default_records_path = os.path.join(DEFAULT_DATA_DIR, "records.json")
    recs_to_import = []
    if os.path.exists(json_records_path):
        try:
            with open(json_records_path, "r", encoding="utf-8") as f:
                recs_to_import = json.load(f)
        except Exception:
            pass
    if not recs_to_import and os.path.exists(default_records_path):
        try:
            with open(default_records_path, "r", encoding="utf-8") as f:
                recs_to_import = json.load(f)
        except Exception:
            pass

    # Solo insertar si existen registros válidos en records.json
    if recs_to_import:
        for r in recs_to_import:
            cursor.execute("""
                INSERT INTO records (
                    id, solicitud_num, client_name, activities_json, observations,
                    created_by, created_at, email_status, attachments_json,
                    gps_lat, gps_lng, gps_accuracy, signature_data
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT DO NOTHING;
            """, (
                r.get("id") or str(uuid.uuid4())[:8].upper(),
                str(r.get("solicitud_num", "")),
                r.get("client_name", ""),
                json.dumps(r.get("activities", []), ensure_ascii=False) if isinstance(r.get("activities"), list) else str(r.get("activities", "[]")),
                r.get("observations", ""),
                r.get("created_by", ""),
                r.get("created_at", now_ve().strftime("%Y-%m-%d %H:%M:%S")),
                r.get("email_status", "No enviado"),
                json.dumps(r.get("attachments", []), ensure_ascii=False) if isinstance(r.get("attachments"), list) else str(r.get("attachments", "[]")),
                r.get("gps_lat"),
                r.get("gps_lng"),
                r.get("gps_accuracy"),
                r.get("signature_data")
            ))
        conn.commit()

    # Migrar Notificaciones
    cursor.execute("SELECT COUNT(*) as count FROM notifications;")
    if cursor.fetchone()["count"] == 0:
        json_notifs_path = os.path.join(DATA_DIR, "notifications.json")
        if os.path.exists(json_notifs_path):
            try:
                with open(json_notifs_path, "r", encoding="utf-8") as f:
                    notifs = json.load(f)
                    for n in notifs:
                        cursor.execute("""
                            INSERT INTO notifications (
                                id, type, title, message, record_id, solicitud_num,
                                client_name, created_by, created_by_name, attachments_count,
                                created_at, read_by_json
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON CONFLICT DO NOTHING;
                        """, (
                            n.get("id") or str(uuid.uuid4())[:8],
                            n.get("type", "new_record"),
                            n.get("title", "Notificación"),
                            n.get("message", ""),
                            n.get("record_id"),
                            n.get("solicitud_num"),
                            n.get("client_name"),
                            n.get("created_by", ""),
                            n.get("created_by_name", ""),
                            n.get("attachments_count", 0),
                            n.get("created_at", now_ve().strftime("%Y-%m-%d %H:%M:%S")),
                            json.dumps(n.get("read_by", []), ensure_ascii=False)
                        ))
                    conn.commit()
            except Exception:
                pass

    # Migrar Settings
    cursor.execute("SELECT COUNT(*) as count FROM settings;")
    if cursor.fetchone()["count"] == 0:
        json_settings_path = os.path.join(DATA_DIR, "settings.json")
        default_settings = {"gmail_user": "", "gmail_app_password": "", "default_recipients": ""}
        if os.path.exists(json_settings_path):
            try:
                with open(json_settings_path, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                    default_settings.update(loaded)
            except Exception:
                pass
        
        for k, v in default_settings.items():
            cursor.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;",
                (k, str(v))
            )
        conn.commit()

    # Inicializar Catálogo de Inventario por Defecto si está vacío
    cursor.execute("SELECT COUNT(*) as count FROM inventory;")
    if cursor.fetchone()["count"] == 0:
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        default_inventory_items = [
            ("act-1", "INV-FIBRA-01", "Fibra Óptica (1H / 4H Drop)", "Fibra Óptica", "MTS", 0.0, 300.0),
            ("act-2", "INV-200-0069", "ROSETA OPTICA FTTX 2-PTU", "Rosetas", "UNID", 0.0, 20.0),
            ("act-3", "INV-200-0030", "CONECTOR MECANICO SC-APC", "Conectores", "UNID", 0.0, 40.0),
            ("act-4", "INV-400-0135", "PATCH CORD FIBRA SM SIMPLEX SC-APC / SC-UPC 1.5MT", "Patch Cords", "UNID", 0.0, 15.0),
            ("act-5", "INV-300-0059", "TENSOR FIBRA DROP S/GANCHO TIPO-S", "Herrajes", "UNID", 0.0, 30.0),
            ("act-6", "INV-300-0031", "GANCHO DE FIJACION TIPO-S", "Herrajes", "UNID", 0.0, 30.0),
            ("act-7", "INV-400-0157", "PATCH CORD UTP RJ-45 CAT5E 1MT", "Patch Cords", "UNID", 0.0, 15.0),
            ("act-8", "INV-300-0028", "ETIQUETA SERIALIZADA", "Identificación", "UNID", 0.0, 100.0),
            ("act-9", "INV-100-0047", "Equipo ONT", "Equipos Activos", "UNID", 0.0, 10.0),
            ("act-10", "INV-TUB-CORR-M", "TUBERIA METALICA CORRUGADA", "Tuberías", "MTS", 0.0, 40.0),
            ("act-11", "INV-TUB-CORR-P", "TUBERIA PLASTICA CORRUGADA", "Tuberías", "MTS", 0.0, 40.0),
        ]

        for item_id, code, name, cat, unit, initial_stock, min_s in default_inventory_items:
            cursor.execute("""
                INSERT INTO inventory (id, code, name, category, unit, stock, min_stock, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?);
            """, (item_id, code, name, cat, unit, initial_stock, min_s, now_str))

            # Registro de movimiento inicial (stock 0)
            cursor.execute("""
                INSERT INTO inventory_movements (
                    id, item_id, item_code, item_name, movement_type, quantity,
                    previous_stock, new_stock, reference, created_by, created_at, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """, (
                str(uuid.uuid4())[:8],
                item_id,
                code,
                name,
                "inicial",
                0.0,
                0.0,
                0.0,
                "Inventario Inicial",
                "Sistema",
                now_str,
                "Catálogo inicial listo para carga de stock por Administrador"
            ))

        conn.commit()

    conn.close()
