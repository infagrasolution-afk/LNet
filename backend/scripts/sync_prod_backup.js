const fs = require('fs');
const path = require('path');

const BACKUP_URL = process.env.LNET_BACKUP_URL || 'https://lnet-4w8a.onrender.com/api/system/backup/download';
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const TARGET_FILE = path.join(DATA_DIR, 'backup_produccion.json');
const TEMP_FILE = path.join(DATA_DIR, 'backup_produccion.json.tmp');
const LOG_FILE = path.join(DATA_DIR, 'backup_sync.log');

function formatLocalNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function logLine(msg) {
  const line = `[${formatLocalNow()}] ${msg}`;
  console.log(line);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch (_) {}
}

async function fetchWithRetry(url, retries = 2) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const text = await res.text();
      return text;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 10000));
      }
    }
  }
  throw lastErr;
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const raw = await fetchWithRetry(BACKUP_URL, 2);
    const parsed = JSON.parse(raw);

    if (!parsed || !Array.isArray(parsed.records)) {
      throw new Error('Respuesta JSON inválida: no contiene la lista de records.');
    }

    // Escritura atómica: primero a .tmp y luego reemplaza al archivo anterior
    fs.writeFileSync(TEMP_FILE, raw, 'utf8');
    fs.renameSync(TEMP_FILE, TARGET_FILE);

    const sizeKB = (Buffer.byteLength(raw, 'utf8') / 1024).toFixed(1);
    logLine(
      `OK - Respaldo reemplazado en ${TARGET_FILE} (${parsed.records.length} planillas, ${
        Array.isArray(parsed.users) ? parsed.users.length : 0
      } usuarios, ${sizeKB} KB)`
    );
  } catch (err) {
    try {
      if (fs.existsSync(TEMP_FILE)) fs.unlinkSync(TEMP_FILE);
    } catch (_) {}
    logLine(`ERROR - No se pudo actualizar el respaldo (se conserva el anterior): ${err.message}`);
    process.exit(1);
  }
}

main();

