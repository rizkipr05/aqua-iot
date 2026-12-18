'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const sqlite3 = require('sqlite3');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_DB_PATH = path.join(PROJECT_ROOT, 'data', 'aqua_guardian.db');

const SENSOR_FIELDS = {
  temperature: { column: 'temperature', decimals: 1, min: 20.0, max: 33.0, step: 0.1 },
  turbidity: { column: 'turbidity', decimals: 1, min: 0.0, max: 45.0, step: 0.4 },
  light: { column: 'light', decimals: 0, min: 0.0, max: 2500.0, step: 18.0 },
  waterLevel: { column: 'water_level', decimals: 0, min: 0.0, max: 1.0, step: 0.0 }
};

const DEFAULT_SETTINGS = {
  liveSimulation: 'true',
  simulationSpeed: '3500',
  mqttTelemetryEnabled: 'true',
  httpImageUploadEnabled: 'true',
  tjcHmiSyncEnabled: 'true',
  autoFeederEnabled: 'true',
  lowLevelAlertEnabled: 'true',
  feederServoAngle: '90',
  feederPortionGrams: '5',
  selectedPondId: 'pond-1'
};

const BOOL_SETTING_KEYS = new Set([
  'liveSimulation',
  'mqttTelemetryEnabled',
  'httpImageUploadEnabled',
  'tjcHmiSyncEnabled',
  'autoFeederEnabled',
  'lowLevelAlertEnabled'
]);
const INT_SETTING_KEYS = new Set(['simulationSpeed', 'feederServoAngle', 'feederPortionGrams']);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

class SqliteClient {
  constructor(rawDb) {
    this.rawDb = rawDb;
    this._txChain = Promise.resolve();
  }

  exec(sql) {
    return new Promise((resolve, reject) => {
      this.rawDb.exec(sql, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.rawDb.run(sql, params, function onRun(err) {
        if (err) reject(err);
        else resolve({ lastID: this.lastID, changes: this.changes });
      });
    });
  }

  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.rawDb.get(sql, params, (err, row) => {
        if (err) reject(err);
        else resolve(row);
      });
    });
  }

  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.rawDb.all(sql, params, (err, rows) => {
        if (err) reject(err);
        else resolve(rows);
      });
    });
  }

  transaction(fn) {
    const runTx = async () => {
      await this.run('BEGIN IMMEDIATE');
      try {
        const result = await fn();
        await this.run('COMMIT');
        return result;
      } catch (err) {
        try {
          await this.run('ROLLBACK');
        } catch (_rollbackErr) {
          // ignore rollback error
        }
        throw err;
      }
    };
    const next = this._txChain.then(runTx, runTx);
    this._txChain = next.catch(() => {});
    return next;
  }

  close() {
    return new Promise((resolve, reject) => {
      this.rawDb.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}

function resolveDbPath(dbPath = null) {
  if (dbPath) return path.resolve(String(dbPath));
  if (process.env.AQUA_DB_PATH) return path.resolve(process.env.AQUA_DB_PATH);
  return DEFAULT_DB_PATH;
}

function utcNow() {
  const now = new Date();
  now.setUTCMilliseconds(0);
  return now;
}

function formatIso(date) {
  const d = date instanceof Date ? new Date(date.getTime()) : new Date(date);
  if (Number.isNaN(d.getTime())) {
    throw new HttpError(400, 'Invalid timestamp format');
  }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function parseIso(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) {
    throw new HttpError(400, `Invalid ISO timestamp: ${ts}`);
  }
  return d;
}

async function openDatabase(dbPath = null) {
  const resolved = resolveDbPath(dbPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const rawDb = await new Promise((resolve, reject) => {
    const instance = new sqlite3.Database(resolved, (err) => {
      if (err) reject(err);
      else resolve(instance);
    });
  });
  const client = new SqliteClient(rawDb);
  await client.exec('PRAGMA foreign_keys = ON;');
  await client.exec('PRAGMA journal_mode = WAL;');
  await client.exec('PRAGMA busy_timeout = 5000;');
  return client;
}

async function initDb(db) {
  // Detect legacy 6-sensor schema (ph/do/tds) and reset cleanly to the 4-sensor aquarium schema
  const existingCols = await db.all('PRAGMA table_info(telemetry_readings)');
  if (existingCols.length > 0) {
    const colNames = new Set(existingCols.map((c) => c.name));
    if (colNames.has('ph') || !colNames.has('light')) {
      await db.exec(`
        PRAGMA foreign_keys = OFF;
        DROP TABLE IF EXISTS camera_snapshots;
        DROP TABLE IF EXISTS feeder_events;
        DROP TABLE IF EXISTS alerts;
        DROP TABLE IF EXISTS guidelines;
        DROP TABLE IF EXISTS manual_samplings;
        DROP TABLE IF EXISTS telemetry_readings;
        DROP TABLE IF EXISTS ponds;
        DROP TABLE IF EXISTS parameters;
        DROP TABLE IF EXISTS settings;
        PRAGMA foreign_keys = ON;
      `);
    }
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS parameters (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      english_name TEXT NOT NULL,
      unit TEXT NOT NULL,
      decimals INTEGER NOT NULL,
      icon_key TEXT NOT NULL,
      hardware_code TEXT NOT NULL,
      description TEXT NOT NULL,
      min_critical REAL NOT NULL,
      min_warning REAL NOT NULL,
      target_min REAL NOT NULL,
      target_max REAL NOT NULL,
      max_warning REAL NOT NULL,
      max_critical REAL NOT NULL,
      optimal_text TEXT NOT NULL,
      danger_advice_low TEXT NOT NULL,
      danger_advice_high TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ponds (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      doc TEXT NOT NULL,
      capacity TEXT NOT NULL,
      population TEXT NOT NULL,
      biomass TEXT NOT NULL,
      aerator_status TEXT NOT NULL,
      location TEXT NOT NULL,
      sensor_hardware TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS telemetry_readings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pond_id TEXT NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
      temperature REAL NOT NULL,
      turbidity REAL NOT NULL,
      light REAL NOT NULL,
      water_level REAL NOT NULL,
      source TEXT NOT NULL DEFAULT 'sensor',
      recorded_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_telemetry_pond_time
      ON telemetry_readings(pond_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS manual_samplings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pond_id TEXT NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
      temperature REAL,
      turbidity REAL,
      light REAL,
      water_level REAL,
      notes TEXT,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      pond_id TEXT NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
      parameter_id TEXT NOT NULL REFERENCES parameters(id),
      value_text TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      action_taken TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      is_resolved INTEGER NOT NULL DEFAULT 0,
      resolved_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_alerts_timestamp
      ON alerts(timestamp DESC);

    CREATE TABLE IF NOT EXISTS guidelines (
      id TEXT PRIMARY KEY,
      param_key TEXT NOT NULL REFERENCES parameters(id),
      title TEXT NOT NULL,
      badge TEXT NOT NULL,
      summary TEXT NOT NULL,
      details_json TEXT NOT NULL,
      sop TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS feeder_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pond_id TEXT NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
      portion_grams INTEGER NOT NULL DEFAULT 5,
      servo_angle INTEGER NOT NULL DEFAULT 90,
      trigger_source TEXT NOT NULL DEFAULT 'dashboard',
      status TEXT NOT NULL DEFAULT 'completed',
      triggered_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_feeder_pond_time
      ON feeder_events(pond_id, triggered_at DESC);

    CREATE TABLE IF NOT EXISTS camera_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pond_id TEXT NOT NULL REFERENCES ponds(id) ON DELETE CASCADE,
      controller TEXT NOT NULL DEFAULT 'ESP32-S3',
      camera_module TEXT NOT NULL DEFAULT 'OV2640',
      image_data_url TEXT NOT NULL,
      resolution TEXT NOT NULL DEFAULT 'SVGA (800x600)',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      captured_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_camera_pond_time
      ON camera_snapshots(pond_id, captured_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  await ensureColumn(db, 'ponds', 'detected_fish_count', 'INTEGER');
  await ensureColumn(db, 'ponds', 'detected_fish_updated_at', 'TEXT');
  await ensureColumn(db, 'camera_snapshots', 'fish_count', 'INTEGER');
  await ensureColumn(db, 'camera_snapshots', 'detections_json', 'TEXT');
}

async function ensureColumn(db, table, column, ddlType) {
  const cols = await db.all(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddlType};`);
  }
}

function normalizeOptionalFishCount(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 10000) {
    throw new HttpError(400, `Invalid fishCount value: ${raw}`);
  }
  return Math.round(num);
}

function normalizeDetectionsPayload(raw) {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw)) {
    throw new HttpError(400, 'detections must be an array');
  }
  return raw.slice(0, 100).map((d, idx) => ({
    id: d && d.id !== undefined ? Number(d.id) : idx + 1,
    x: Number(d?.x ?? 0),
    y: Number(d?.y ?? 0),
    w: Number(d?.w ?? 0),
    h: Number(d?.h ?? 0),
    label: d?.label ? String(d.label) : 'fish',
    confidence: Number.isFinite(Number(d?.confidence)) ? Number(d.confidence) : 0.9
  }));
}

function formatValue(value, decimals) {
  if (decimals === 0) return Math.round(Number(value));
  return Number(Number(value).toFixed(decimals));
}

function formatDelta(diff, decimals) {
  const rounded = Number(Number(diff).toFixed(decimals));
  if (decimals === 0) {
    const intVal = Math.round(rounded);
    return intVal >= 0 ? `+${intVal}` : String(intVal);
  }
  const sign = rounded >= 0 ? '+' : '-';
  return `${sign}${Math.abs(rounded).toFixed(decimals)}`;
}

function formatDayLabel(dateStr) {
  const [, month, day] = dateStr.split('-').map(Number);
  return `${MONTH_NAMES[month - 1]} ${day}`;
}

function formatHHMM(isoStr) {
  const d = parseIso(isoStr);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

async function getParameters(db) {
  const rows = await db.all('SELECT * FROM parameters ORDER BY sort_order ASC, id ASC');
  const result = {};
  for (const row of rows) {
    result[row.id] = {
      id: row.id,
      name: row.name,
      englishName: row.english_name,
      unit: row.unit,
      decimals: row.decimals,
      iconKey: row.icon_key,
      hardwareCode: row.hardware_code,
      description: row.description,
      threshold: {
        minCritical: row.min_critical,
        minWarning: row.min_warning,
        targetMin: row.target_min,
        targetMax: row.target_max,
        maxWarning: row.max_warning,
        maxCritical: row.max_critical
      },
      optimalText: row.optimal_text,
      dangerAdviceLow: row.danger_advice_low,
      dangerAdviceHigh: row.danger_advice_high
    };
  }
  return result;
}

function readingRowToCurrentData(row) {
  if (!row) {
    return {
      temperature: 26.4,
      turbidity: 6.8,
      light: 420,
      waterLevel: 1,
      lastUpdated: formatIso(utcNow())
    };
  }
  return {
    temperature: formatValue(row.temperature, 1),
    turbidity: formatValue(row.turbidity, 1),
    light: formatValue(row.light, 0),
    waterLevel: formatValue(row.water_level, 0),
    lastUpdated: row.recorded_at
  };
}

async function computePondDeltas(db, pondId, latest) {
  if (!latest) {
    return {
      temperature: '+0.0',
      turbidity: '+0.0',
      light: '+0',
      waterLevel: '+0'
    };
  }

  const latestDt = parseIso(latest.recorded_at);
  const oneHourAgoIso = formatIso(new Date(latestDt.getTime() - 3600 * 1000));

  let baseline = await db.get(
    `
      SELECT * FROM telemetry_readings
      WHERE pond_id = ? AND id != ? AND recorded_at <= ?
      ORDER BY recorded_at DESC, id DESC
      LIMIT 1
    `,
    [pondId, latest.id, oneHourAgoIso]
  );

  if (!baseline) {
    baseline = await db.get(
      `
        SELECT * FROM telemetry_readings
        WHERE pond_id = ? AND id != ?
        ORDER BY recorded_at ASC, id ASC
        LIMIT 1
      `,
      [pondId, latest.id]
    );
  }

  const deltas = {};
  for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
    const col = meta.column;
    const diff = baseline ? Number(latest[col]) - Number(baseline[col]) : 0;
    deltas[key] = formatDelta(diff, meta.decimals);
  }
  return deltas;
}

async function pondRowToDict(db, row) {
  const latest = await db.get(
    `
      SELECT * FROM telemetry_readings
      WHERE pond_id = ?
      ORDER BY recorded_at DESC, id DESC
      LIMIT 1
    `,
    [row.id]
  );

  return {
    id: row.id,
    name: row.name,
    type: row.type,
    doc: row.doc,
    capacity: row.capacity,
    population: row.population,
    biomass: row.biomass,
    aeratorStatus: row.aerator_status,
    location: row.location,
    sensorHardware: row.sensor_hardware,
    detectedFishCount: row.detected_fish_count !== undefined && row.detected_fish_count !== null ? Number(row.detected_fish_count) : null,
    detectedFishUpdatedAt: row.detected_fish_updated_at || null,
    currentData: readingRowToCurrentData(latest),
    deltas: await computePondDeltas(db, row.id, latest)
  };
}

async function getPonds(db) {
  const rows = await db.all('SELECT * FROM ponds ORDER BY id ASC');
  return Promise.all(rows.map((row) => pondRowToDict(db, row)));
}

async function getPond(db, pondId) {
  const row = await db.get('SELECT * FROM ponds WHERE id = ?', [pondId]);
  return row ? pondRowToDict(db, row) : null;
}

async function getPondHistory(db, pondId, timeRange = '24h') {
  const exists = await db.get('SELECT 1 FROM ponds WHERE id = ?', [pondId]);
  if (!exists) return null;

  const validRanges = new Set(['1h', '24h', '7d', '30d']);
  const range = validRanges.has(timeRange) ? timeRange : '24h';
  const nowMs = utcNow().getTime();

  const labels = [];
  const timestamps = [];
  const series = {
    temperature: [],
    turbidity: [],
    light: [],
    waterLevel: []
  };

  if (range === '1h') {
    const cutoff = formatIso(new Date(nowMs - 3600 * 1000));
    let rows = await db.all(
      `
        SELECT * FROM (
          SELECT temperature, turbidity, light, water_level, recorded_at
          FROM telemetry_readings
          WHERE pond_id = ? AND recorded_at >= ?
          ORDER BY recorded_at DESC, id DESC
          LIMIT 24
        ) sub
        ORDER BY recorded_at ASC
      `,
      [pondId, cutoff]
    );

    if (rows.length === 0) {
      rows = await db.all(
        `
          SELECT * FROM (
            SELECT temperature, turbidity, light, water_level, recorded_at
            FROM telemetry_readings
            WHERE pond_id = ?
            ORDER BY recorded_at DESC, id DESC
            LIMIT 12
          ) sub
          ORDER BY recorded_at ASC
        `,
        [pondId]
      );
    }

    for (const row of rows) {
      labels.push(formatHHMM(row.recorded_at));
      timestamps.push(row.recorded_at);
      for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
        series[key].push(formatValue(row[meta.column], meta.decimals));
      }
    }
  } else if (range === '24h') {
    const cutoff = formatIso(new Date(nowMs - 24 * 3600 * 1000));
    const rows = await db.all(
      `
        SELECT
          strftime('%Y-%m-%dT%H:00:00Z', recorded_at) AS bucket,
          AVG(temperature) AS temperature,
          AVG(turbidity) AS turbidity,
          AVG(light) AS light,
          MIN(water_level) AS water_level
        FROM telemetry_readings
        WHERE pond_id = ? AND recorded_at >= ?
        GROUP BY bucket
        ORDER BY bucket ASC
      `,
      [pondId, cutoff]
    );

    if (rows.length > 0) {
      for (const row of rows.slice(-24)) {
        const dt = parseIso(row.bucket);
        labels.push(`${String(dt.getUTCHours()).padStart(2, '0')}:00`);
        timestamps.push(row.bucket);
        for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
          series[key].push(formatValue(row[meta.column], meta.decimals));
        }
      }
    } else {
      const fallbackRows = await db.all(
        `
          SELECT * FROM (
            SELECT temperature, turbidity, light, water_level, recorded_at
            FROM telemetry_readings
            WHERE pond_id = ?
            ORDER BY recorded_at DESC, id DESC
            LIMIT 24
          ) sub
          ORDER BY recorded_at ASC
        `,
        [pondId]
      );
      for (const row of fallbackRows) {
        labels.push(formatHHMM(row.recorded_at));
        timestamps.push(row.recorded_at);
        for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
          series[key].push(formatValue(row[meta.column], meta.decimals));
        }
      }
    }
  } else {
    const days = range === '7d' ? 7 : 30;
    const cutoff = formatIso(new Date(nowMs - days * 86400 * 1000));
    const rows = await db.all(
      `
        SELECT
          strftime('%Y-%m-%d', recorded_at) AS bucket,
          AVG(temperature) AS temperature,
          AVG(turbidity) AS turbidity,
          AVG(light) AS light,
          MIN(water_level) AS water_level
        FROM telemetry_readings
        WHERE pond_id = ? AND recorded_at >= ?
        GROUP BY bucket
        ORDER BY bucket ASC
      `,
      [pondId, cutoff]
    );

    for (const row of rows.slice(-days)) {
      labels.push(formatDayLabel(row.bucket));
      timestamps.push(`${row.bucket}T00:00:00Z`);
      for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
        series[key].push(formatValue(row[meta.column], meta.decimals));
      }
    }
  }

  return { pondId, range, labels, timestamps, series };
}

async function getPondReadings(db, pondId, limit = 50) {
  const exists = await db.get('SELECT 1 FROM ponds WHERE id = ?', [pondId]);
  if (!exists) return null;
  const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 500));

  const rows = await db.all(
    `
      SELECT id, pond_id, temperature, turbidity, light, water_level, source, recorded_at
      FROM telemetry_readings
      WHERE pond_id = ?
      ORDER BY recorded_at DESC, id DESC
      LIMIT ?
    `,
    [pondId, safeLimit]
  );

  return rows.map((row) => ({
    id: row.id,
    pondId: row.pond_id,
    temperature: formatValue(row.temperature, 1),
    turbidity: formatValue(row.turbidity, 1),
    light: formatValue(row.light, 0),
    waterLevel: formatValue(row.water_level, 0),
    source: row.source,
    recordedAt: row.recorded_at
  }));
}

function alertRowToDict(row) {
  return {
    id: row.id,
    pondId: row.pond_id,
    pondName: row.pond_name,
    parameter: row.parameter_id,
    paramName: row.param_name,
    value: row.value_text,
    type: row.type,
    title: row.title,
    message: row.message,
    actionTaken: row.action_taken,
    timestamp: row.timestamp,
    isResolved: Boolean(row.is_resolved),
    resolvedAt: row.resolved_at
  };
}

async function getAlertById(db, alertId) {
  const row = await db.get(
    `
      SELECT
        a.id, a.pond_id, p.name AS pond_name, a.parameter_id, pm.name AS param_name,
        a.value_text, a.type, a.title, a.message, a.action_taken, a.timestamp,
        a.is_resolved, a.resolved_at
      FROM alerts a
      JOIN ponds p ON p.id = a.pond_id
      JOIN parameters pm ON pm.id = a.parameter_id
      WHERE a.id = ?
    `,
    [alertId]
  );
  return row ? alertRowToDict(row) : null;
}

async function getAlerts(db, filterType = 'all', pondId = null) {
  let query = `
    SELECT
      a.id, a.pond_id, p.name AS pond_name, a.parameter_id, pm.name AS param_name,
      a.value_text, a.type, a.title, a.message, a.action_taken, a.timestamp,
      a.is_resolved, a.resolved_at
    FROM alerts a
    JOIN ponds p ON p.id = a.pond_id
    JOIN parameters pm ON pm.id = a.parameter_id
    WHERE 1=1
  `;
  const params = [];

  if (pondId) {
    query += ' AND a.pond_id = ?';
    params.push(pondId);
  }
  if (filterType === 'warning') {
    query += " AND a.type IN ('warning', 'critical')";
  } else if (filterType === 'unresolved') {
    query += ' AND a.is_resolved = 0';
  }

  query += ' ORDER BY a.timestamp DESC, a.rowid DESC';
  const rows = await db.all(query, params);
  return rows.map(alertRowToDict);
}

async function evaluateAndCreateAlerts(db, pondId, reading, paramsMap, timestampIso) {
  const pondRow = await db.get('SELECT name FROM ponds WHERE id = ?', [pondId]);
  if (!pondRow) return [];

  const pondName = pondRow.name;
  const created = [];

  for (const [paramId, param] of Object.entries(paramsMap)) {
    if (reading[paramId] === undefined) continue;
    const val = Number(reading[paramId]);
    const t = param.threshold;

    const isCritical = val < t.minCritical || val > t.maxCritical;
    const isWarning = val < t.minWarning || val > t.maxWarning;
    if (!isWarning && !isCritical) continue;

    const existing = await db.get(
      `
        SELECT id FROM alerts
        WHERE pond_id = ? AND parameter_id = ? AND is_resolved = 0
        LIMIT 1
      `,
      [pondId, paramId]
    );
    if (existing) continue;

    const isLow = val < t.minWarning;
    const severity = isCritical ? 'critical' : 'warning';
    const alertType = 'warning';
    const direction = isLow ? 'Low' : 'High';
    const levelLabel = isCritical ? 'Critical' : 'Warning';
    const formattedVal = formatValue(val, param.decimals);
    const valueText = paramId === 'waterLevel'
      ? (formattedVal >= 1 ? '1 (Normal)' : '0 (Low)')
      : `${formattedVal} ${param.unit}`;
    const advice = isLow ? param.dangerAdviceLow : param.dangerAdviceHigh;
    const alertId = `alt-${crypto.randomBytes(4).toString('hex')}`;
    const title = `${levelLabel} ${direction} ${param.name} in ${pondName}`;
    const message = paramId === 'waterLevel'
      ? `Float switch in ${pondName} reported ${valueText} (nominal state: 1 Normal).`
      : `${param.name} reading in ${pondName} reached ${valueText} (safe band: ${t.minWarning} - ${t.maxWarning} ${param.unit}).`;

    await db.run(
      `
        INSERT INTO alerts (
          id, pond_id, parameter_id, value_text, type, title, message,
          action_taken, timestamp, is_resolved, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)
      `,
      [alertId, pondId, paramId, valueText, alertType, title, message, advice, timestampIso]
    );

    const inserted = await getAlertById(db, alertId);
    if (inserted) {
      inserted.severity = severity;
      created.push(inserted);
    }
  }

  return created;
}

async function insertTelemetryCore(db, pondId, payload = {}, source = 'sensor') {
  const exists = await db.get('SELECT 1 FROM ponds WHERE id = ?', [pondId]);
  if (!exists) {
    throw new HttpError(404, `Unknown pondId: ${pondId}`);
  }

  const latest = await db.get(
    `
      SELECT * FROM telemetry_readings
      WHERE pond_id = ?
      ORDER BY recorded_at DESC, id DESC
      LIMIT 1
    `,
    [pondId]
  );

  const values = {};
  for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
    if (payload[key] !== undefined && payload[key] !== null && payload[key] !== '') {
      const num = Number(payload[key]);
      if (!Number.isFinite(num)) {
        throw new HttpError(400, `Invalid numeric value for ${key}`);
      }
      if (num < 0 || num > 100000) {
        throw new HttpError(400, `Out-of-range value for ${key}: ${num}`);
      }
      values[key] = key === 'waterLevel' ? (num >= 0.5 ? 1 : 0) : formatValue(num, meta.decimals);
    } else if (latest) {
      values[key] = Number(latest[meta.column]);
    } else {
      throw new HttpError(400, `Missing required sensor field: ${key}`);
    }
  }

  const recordedAt =
    typeof payload.recordedAt === 'string' && payload.recordedAt.trim()
      ? formatIso(parseIso(payload.recordedAt.trim()))
      : formatIso(utcNow());

  const info = await db.run(
    `
      INSERT INTO telemetry_readings (
        pond_id, temperature, turbidity, light, water_level, source, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [
      pondId,
      values.temperature,
      values.turbidity,
      values.light,
      values.waterLevel,
      source,
      recordedAt
    ]
  );

  const fishCount = normalizeOptionalFishCount(payload.fishCount);
  if (fishCount !== null) {
    await db.run(
      'UPDATE ponds SET detected_fish_count = ?, detected_fish_updated_at = ? WHERE id = ?',
      [fishCount, recordedAt, pondId]
    );
  }

  const paramsMap = await getParameters(db);
  const triggered = await evaluateAndCreateAlerts(db, pondId, values, paramsMap, recordedAt);

  return {
    reading: {
      id: Number(info.lastID),
      pondId,
      ...values,
      ...(fishCount !== null ? { fishCount } : {}),
      source,
      recordedAt
    },
    pond: await getPond(db, pondId),
    triggeredAlerts: triggered
  };
}

function insertTelemetry(db, pondId, payload = {}, source = 'sensor') {
  return db.transaction(() => insertTelemetryCore(db, pondId, payload, source));
}

async function generateSimulationTick(db, pondId) {
  const pond = await getPond(db, pondId);
  if (!pond) {
    throw new HttpError(404, `Unknown pondId: ${pondId}`);
  }

  const cur = pond.currentData;
  const nextPayload = {};
  for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
    if (key === 'waterLevel') {
      nextPayload.waterLevel = Number(cur.waterLevel) >= 0.5 ? 1 : 0;
      continue;
    }
    const base = Number(cur[key]);
    const delta = (Math.random() * 2 - 1) * meta.step;
    const bounded = Math.max(meta.min, Math.min(meta.max, base + delta));
    nextPayload[key] = formatValue(bounded, meta.decimals);
  }

  return insertTelemetry(db, pondId, nextPayload, 'simulation');
}

async function recordManualSampling(db, pondId, payload = {}) {
  const exists = await db.get('SELECT 1 FROM ponds WHERE id = ?', [pondId]);
  if (!exists) {
    throw new HttpError(404, `Unknown pondId: ${pondId}`);
  }

  const hasAny = Object.keys(SENSOR_FIELDS).some(
    (k) => payload[k] !== undefined && payload[k] !== null && payload[k] !== ''
  );
  if (!hasAny) {
    throw new HttpError(
      400,
      'At least one sensor measurement (temperature, turbidity, light, or waterLevel) is required'
    );
  }

  const parsed = {};
  for (const [key, meta] of Object.entries(SENSOR_FIELDS)) {
    const raw = payload[key];
    if (raw !== undefined && raw !== null && raw !== '') {
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        throw new HttpError(400, `Invalid numeric value for ${key}`);
      }
      if (num < 0 || num > 100000) {
        throw new HttpError(400, `Out-of-range value for ${key}: ${num}`);
      }
      parsed[key] = key === 'waterLevel' ? (num >= 0.5 ? 1 : 0) : formatValue(num, meta.decimals);
    } else {
      parsed[key] = null;
    }
  }

  const recordedAt = formatIso(utcNow());
  const notes = payload.notes ? String(payload.notes).trim() || null : null;

  return db.transaction(async () => {
    const info = await db.run(
      `
        INSERT INTO manual_samplings (
          pond_id, temperature, turbidity, light, water_level, notes, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        pondId,
        parsed.temperature,
        parsed.turbidity,
        parsed.light,
        parsed.waterLevel,
        notes,
        recordedAt
      ]
    );

    const telemetryPayload = { recordedAt };
    for (const [key, val] of Object.entries(parsed)) {
      if (val !== null) telemetryPayload[key] = val;
    }
    const telemetryRes = await insertTelemetryCore(db, pondId, telemetryPayload, 'manual_sampling');

    return {
      sampling: {
        id: Number(info.lastID),
        pondId,
        ...parsed,
        notes,
        recordedAt
      },
      pond: telemetryRes.pond,
      triggeredAlerts: telemetryRes.triggeredAlerts
    };
  });
}

async function getFeederEvents(db, pondId = null, limit = 10) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 10, 100));
  const query = pondId
    ? `
        SELECT f.*, p.name AS pond_name
        FROM feeder_events f
        JOIN ponds p ON p.id = f.pond_id
        WHERE f.pond_id = ?
        ORDER BY f.triggered_at DESC, f.id DESC
        LIMIT ?
      `
    : `
        SELECT f.*, p.name AS pond_name
        FROM feeder_events f
        JOIN ponds p ON p.id = f.pond_id
        ORDER BY f.triggered_at DESC, f.id DESC
        LIMIT ?
      `;
  const params = pondId ? [pondId, safeLimit] : [safeLimit];
  const rows = await db.all(query, params);
  return rows.map((row) => ({
    id: row.id,
    pondId: row.pond_id,
    pondName: row.pond_name,
    portionGrams: row.portion_grams,
    servoAngle: row.servo_angle,
    triggerSource: row.trigger_source,
    status: row.status,
    triggeredAt: row.triggered_at
  }));
}

async function triggerFishFeeder(db, pondId, payload = {}) {
  const pondRow = await db.get('SELECT id, name FROM ponds WHERE id = ?', [pondId]);
  if (!pondRow) {
    throw new HttpError(404, `Unknown pondId: ${pondId}`);
  }
  const portionGrams = payload.portionGrams !== undefined ? Number(payload.portionGrams) : 5;
  const servoAngle = payload.servoAngle !== undefined ? Number(payload.servoAngle) : 90;
  if (!Number.isFinite(portionGrams) || portionGrams < 1 || portionGrams > 100) {
    throw new HttpError(400, 'portionGrams must be between 1 and 100');
  }
  if (!Number.isFinite(servoAngle) || servoAngle < 15 || servoAngle > 180) {
    throw new HttpError(400, 'servoAngle must be between 15 and 180');
  }
  const triggerSource = payload.triggerSource ? String(payload.triggerSource) : 'dashboard';
  const triggeredAt = formatIso(utcNow());

  const info = await db.run(
    `
      INSERT INTO feeder_events (
        pond_id, portion_grams, servo_angle, trigger_source, status, triggered_at
      ) VALUES (?, ?, ?, ?, 'completed', ?)
    `,
    [pondId, Math.round(portionGrams), Math.round(servoAngle), triggerSource, triggeredAt]
  );

  return {
    event: {
      id: Number(info.lastID),
      pondId,
      pondName: pondRow.name,
      portionGrams: Math.round(portionGrams),
      servoAngle: Math.round(servoAngle),
      triggerSource,
      status: 'completed',
      triggeredAt
    }
  };
}

function cameraRowToDict(row) {
  let detections = null;
  if (row.detections_json) {
    try {
      detections = JSON.parse(row.detections_json);
    } catch (_err) {
      detections = null;
    }
  }
  return {
    id: row.id,
    pondId: row.pond_id,
    pondName: row.pond_name,
    controller: row.controller,
    cameraModule: row.camera_module,
    imageDataUrl: row.image_data_url,
    resolution: row.resolution,
    sizeBytes: row.size_bytes,
    fishCount: row.fish_count !== undefined && row.fish_count !== null ? Number(row.fish_count) : null,
    detections,
    capturedAt: row.captured_at
  };
}

async function getLatestCameraSnapshots(db) {
  const rows = await db.all(`
    SELECT c.*, p.name AS pond_name
    FROM camera_snapshots c
    JOIN ponds p ON p.id = c.pond_id
    WHERE c.id IN (
      SELECT MAX(id) FROM camera_snapshots GROUP BY pond_id
    )
    ORDER BY c.pond_id ASC
  `);
  return rows.map(cameraRowToDict);
}

async function getLatestCameraSnapshot(db, pondId) {
  const exists = await db.get('SELECT 1 FROM ponds WHERE id = ?', [pondId]);
  if (!exists) return null;
  const row = await db.get(
    `
      SELECT c.*, p.name AS pond_name
      FROM camera_snapshots c
      JOIN ponds p ON p.id = c.pond_id
      WHERE c.pond_id = ?
      ORDER BY c.captured_at DESC, c.id DESC
      LIMIT 1
    `,
    [pondId]
  );
  return row ? cameraRowToDict(row) : null;
}

async function saveCameraSnapshot(db, pondId, payload = {}) {
  const pondRow = await db.get('SELECT id, name FROM ponds WHERE id = ?', [pondId]);
  if (!pondRow) {
    throw new HttpError(404, `Unknown pondId: ${pondId}`);
  }

  let imageDataUrl = payload.imageDataUrl || payload.imageBase64 || '';
  if (!imageDataUrl || typeof imageDataUrl !== 'string') {
    throw new HttpError(400, 'imageDataUrl or imageBase64 is required');
  }
  if (!imageDataUrl.startsWith('data:image/')) {
    imageDataUrl = `data:image/jpeg;base64,${imageDataUrl}`;
  }
  const resolution = payload.resolution ? String(payload.resolution) : 'SVGA (800x600)';
  const controller = payload.controller ? String(payload.controller) : 'ESP32-S3';
  const cameraModule = payload.cameraModule ? String(payload.cameraModule) : 'OV2640';
  const sizeBytes = Number.isFinite(Number(payload.sizeBytes))
    ? Number(payload.sizeBytes)
    : Buffer.byteLength(imageDataUrl, 'utf8');
  const detections = normalizeDetectionsPayload(payload.detections);
  let fishCount = normalizeOptionalFishCount(payload.fishCount);
  if (fishCount === null && detections !== null) {
    fishCount = detections.length;
  }
  const detectionsJson = detections !== null ? JSON.stringify(detections) : null;
  const capturedAt = formatIso(utcNow());

  const info = await db.run(
    `
      INSERT INTO camera_snapshots (
        pond_id, controller, camera_module, image_data_url, resolution, size_bytes, fish_count, detections_json, captured_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [pondId, controller, cameraModule, imageDataUrl, resolution, sizeBytes, fishCount, detectionsJson, capturedAt]
  );

  if (fishCount !== null) {
    await db.run(
      'UPDATE ponds SET detected_fish_count = ?, detected_fish_updated_at = ? WHERE id = ?',
      [fishCount, capturedAt, pondId]
    );
  }

  return {
    snapshot: {
      id: Number(info.lastID),
      pondId,
      pondName: pondRow.name,
      controller,
      cameraModule,
      imageDataUrl,
      resolution,
      sizeBytes,
      fishCount,
      detections,
      capturedAt
    },
    pond: await getPond(db, pondId)
  };
}

async function updatePondFishCount(db, pondId, payload = {}) {
  const existing = await db.get('SELECT id FROM ponds WHERE id = ?', [pondId]);
  if (!existing) {
    throw new HttpError(404, `Unknown pondId: ${pondId}`);
  }
  const hasDetected = Object.prototype.hasOwnProperty.call(payload, 'detectedFishCount') ||
    Object.prototype.hasOwnProperty.call(payload, 'fishCount');
  const hasPopulation = Object.prototype.hasOwnProperty.call(payload, 'population');
  if (!hasDetected && !hasPopulation) {
    throw new HttpError(400, 'detectedFishCount, fishCount, or population is required');
  }

  if (hasDetected) {
    const rawCount = payload.detectedFishCount !== undefined ? payload.detectedFishCount : payload.fishCount;
    const count = rawCount === null ? null : normalizeOptionalFishCount(rawCount);
    const updatedAt = count === null ? null : formatIso(utcNow());
    await db.run(
      'UPDATE ponds SET detected_fish_count = ?, detected_fish_updated_at = ? WHERE id = ?',
      [count, updatedAt, pondId]
    );
  }

  if (hasPopulation && payload.population !== undefined && payload.population !== null) {
    const popText = String(payload.population).trim();
    if (!popText) {
      throw new HttpError(400, 'population cannot be empty');
    }
    await db.run('UPDATE ponds SET population = ? WHERE id = ?', [popText, pondId]);
  }

  return getPond(db, pondId);
}

async function createAlert(db, payload = {}) {
  const pondId = payload.pondId;
  const parameterId = payload.parameter || payload.parameterId;
  if (!pondId || !parameterId) {
    throw new HttpError(400, 'pondId and parameter are required');
  }
  if (!(await db.get('SELECT 1 FROM ponds WHERE id = ?', [pondId]))) {
    throw new HttpError(404, `Unknown pondId: ${pondId}`);
  }
  if (!(await db.get('SELECT 1 FROM parameters WHERE id = ?', [parameterId]))) {
    throw new HttpError(400, `Unknown parameter: ${parameterId}`);
  }

  const alertId = payload.id || `alt-${crypto.randomBytes(4).toString('hex')}`;
  const timestampIso = formatIso(utcNow());
  const isResolved = payload.isResolved ? 1 : 0;
  const resolvedAt = isResolved ? timestampIso : null;

  await db.run(
    `
      INSERT INTO alerts (
        id, pond_id, parameter_id, value_text, type, title, message,
        action_taken, timestamp, is_resolved, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      alertId,
      pondId,
      parameterId,
      String(payload.value || '--'),
      String(payload.type || 'warning'),
      String(payload.title || 'Threshold Alert'),
      String(payload.message || ''),
      String(payload.actionTaken || 'Action: Logged by operator.'),
      timestampIso,
      isResolved,
      resolvedAt
    ]
  );

  return getAlertById(db, alertId);
}

async function updateAlert(db, alertId, payload = {}) {
  const existing = await db.get('SELECT * FROM alerts WHERE id = ?', [alertId]);
  if (!existing) return null;

  let isResolved = existing.is_resolved;
  let resolvedAt = existing.resolved_at;
  if (Object.prototype.hasOwnProperty.call(payload, 'isResolved')) {
    isResolved = payload.isResolved ? 1 : 0;
    resolvedAt = isResolved ? formatIso(utcNow()) : null;
  }

  let actionTaken = existing.action_taken;
  if (payload.actionTaken !== undefined && payload.actionTaken !== null) {
    actionTaken = String(payload.actionTaken);
  }

  await db.run(
    `
      UPDATE alerts
      SET is_resolved = ?, resolved_at = ?, action_taken = ?
      WHERE id = ?
    `,
    [isResolved, resolvedAt, actionTaken, alertId]
  );

  return getAlertById(db, alertId);
}

async function getGuidelines(db) {
  const rows = await db.all('SELECT * FROM guidelines ORDER BY sort_order ASC, id ASC');
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    paramKey: row.param_key,
    badge: row.badge,
    summary: row.summary,
    details: JSON.parse(row.details_json),
    sop: row.sop
  }));
}

function parseSettingValue(key, raw) {
  if (BOOL_SETTING_KEYS.has(key)) return String(raw).toLowerCase() === 'true';
  if (INT_SETTING_KEYS.has(key)) {
    const parsed = Number.parseInt(raw, 10);
    return Number.isNaN(parsed) ? Number.parseInt(DEFAULT_SETTINGS[key] || '0', 10) : parsed;
  }
  return raw;
}

function serializeSettingValue(key, value) {
  if (BOOL_SETTING_KEYS.has(key)) return value ? 'true' : 'false';
  if (INT_SETTING_KEYS.has(key)) {
    const parsed = Number.parseInt(value, 10);
    if (Number.isNaN(parsed)) {
      throw new HttpError(400, `Invalid integer for setting ${key}`);
    }
    return String(parsed);
  }
  return String(value);
}

async function getSettings(db) {
  const rows = await db.all('SELECT key, value FROM settings');
  const rawMap = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    rawMap[row.key] = row.value;
  }
  const result = {};
  for (const [key, val] of Object.entries(rawMap)) {
    result[key] = parseSettingValue(key, val);
  }
  return result;
}

async function updateSettings(db, partial = {}) {
  const nowIso = formatIso(utcNow());
  await db.transaction(async () => {
    for (const [key, value] of Object.entries(partial)) {
      if (key === 'selectedPondId') {
        const exists = await db.get('SELECT 1 FROM ponds WHERE id = ?', [String(value)]);
        if (!exists) {
          throw new HttpError(400, `Unknown pondId: ${value}`);
        }
      }
      const serialized = serializeSettingValue(key, value);
      await db.run(
        `
          INSERT INTO settings (key, value, updated_at)
          VALUES (?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET
            value = excluded.value,
            updated_at = excluded.updated_at
        `,
        [key, serialized, nowIso]
      );
    }
  });

  return getSettings(db);
}

async function getHealth(db, dbPath = null) {
  const tables = [
    'parameters',
    'ponds',
    'telemetry_readings',
    'manual_samplings',
    'alerts',
    'guidelines',
    'feeder_events',
    'camera_snapshots',
    'settings'
  ];
  const counts = {};
  for (const table of tables) {
    const row = await db.get(`SELECT COUNT(*) AS cnt FROM ${table}`);
    counts[table] = row.cnt;
  }
  return {
    status: 'ok',
    database: resolveDbPath(dbPath),
    tables: counts,
    serverTime: formatIso(utcNow())
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  HttpError,
  PROJECT_ROOT,
  SENSOR_FIELDS,
  SqliteClient,
  createAlert,
  evaluateAndCreateAlerts,
  formatIso,
  generateSimulationTick,
  getAlerts,
  getFeederEvents,
  getGuidelines,
  getHealth,
  getLatestCameraSnapshot,
  getLatestCameraSnapshots,
  getParameters,
  getPond,
  getPondHistory,
  getPondReadings,
  getPonds,
  getSettings,
  initDb,
  insertTelemetry,
  openDatabase,
  recordManualSampling,
  resolveDbPath,
  saveCameraSnapshot,
  triggerFishFeeder,
  updateAlert,
  updatePondFishCount,
  updateSettings,
  utcNow
};
