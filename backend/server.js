'use strict';

const path = require('node:path');
const cors = require('cors');
const express = require('express');
const dbMod = require('./database');
const fishDetector = require('./fishDetector');
const { HARDWARE_COMPONENTS, seedDatabase } = require('./seed');

const ALLOWED_HTML_PAGES = new Set(['index.html', 'detail.html', 'alerts.html', 'guide.html']);
const FORBIDDEN_PREFIXES = ['/backend', '/data', '/node_modules', '/wechat-miniprogram', '/.'];
const FORBIDDEN_EXACT = new Set(['/server.js', '/package.json', '/package-lock.json', '/.gitignore']);

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

function buildCsvString(pond, history) {
  const header = [
    'Timestamp',
    'Aquarium_Unit',
    'Temperature_C_DS18B20',
    'Turbidity_NTU_Analog',
    'Ambient_Light_lux_BH1750',
    'Water_Level_Float_Switch'
  ].join(',');

  const escapeCsv = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };

  const labels = history.timestamps || history.labels || [];
  const s = history.series || {};
  const lines = [header];

  for (let i = 0; i < labels.length; i++) {
    lines.push(
      [
        labels[i],
        pond.name,
        s.temperature?.[i],
        s.turbidity?.[i],
        s.light?.[i],
        s.waterLevel?.[i]
      ]
        .map(escapeCsv)
        .join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

async function createApp(options = {}) {
  const resolvedDbPath = dbMod.resolveDbPath(options.dbPath);
  const staticRoot = path.resolve(options.staticRoot || dbMod.PROJECT_ROOT);
  const db = await dbMod.openDatabase(resolvedDbPath);
  await seedDatabase(db);

  const app = express();
  app.disable('x-powered-by');
  app.locals.db = db;
  app.locals.dbPath = resolvedDbPath;

  app.use('/api', cors());
  app.use('/api', express.json({ limit: '4mb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get(
    '/api/health',
    asyncHandler(async (req, res) => {
      res.json(await dbMod.getHealth(db, resolvedDbPath));
    })
  );

  app.get(
    '/api/bootstrap',
    asyncHandler(async (req, res) => {
      const [ponds, parameters, alerts, guidelines, settings, feederEvents, cameraSnapshots] = await Promise.all([
        dbMod.getPonds(db),
        dbMod.getParameters(db),
        dbMod.getAlerts(db),
        dbMod.getGuidelines(db),
        dbMod.getSettings(db),
        dbMod.getFeederEvents(db, null, 12),
        dbMod.getLatestCameraSnapshots(db)
      ]);
      res.json({
        ponds,
        parameters,
        alerts,
        guidelines,
        settings,
        feederEvents,
        cameraSnapshots,
        hardwareComponents: HARDWARE_COMPONENTS,
        serverTime: dbMod.formatIso(dbMod.utcNow())
      });
    })
  );

  app.get('/api/hardware', (req, res) => {
    res.json({ hardwareComponents: HARDWARE_COMPONENTS });
  });

  app.get(
    '/api/ponds',
    asyncHandler(async (req, res) => {
      res.json({ ponds: await dbMod.getPonds(db) });
    })
  );

  app.get(
    '/api/ponds/:pondId',
    asyncHandler(async (req, res) => {
      const pond = await dbMod.getPond(db, req.params.pondId);
      if (!pond) {
        throw new dbMod.HttpError(404, 'Pond not found');
      }
      res.json({ pond });
    })
  );

  app.patch(
    '/api/ponds/:pondId',
    asyncHandler(async (req, res) => {
      const pond = await dbMod.updatePondFishCount(db, req.params.pondId, req.body || {});
      res.json({ pond });
    })
  );

  app.get(
    '/api/ponds/:pondId/history',
    asyncHandler(async (req, res) => {
      const range = typeof req.query.range === 'string' ? req.query.range : '24h';
      const history = await dbMod.getPondHistory(db, req.params.pondId, range);
      if (!history) {
        throw new dbMod.HttpError(404, 'Pond not found');
      }
      res.json(history);
    })
  );

  app.get(
    '/api/ponds/:pondId/readings',
    asyncHandler(async (req, res) => {
      const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : 50;
      if (!Number.isFinite(rawLimit)) {
        throw new dbMod.HttpError(400, 'Invalid limit parameter');
      }
      const readings = await dbMod.getPondReadings(db, req.params.pondId, rawLimit);
      if (!readings) {
        throw new dbMod.HttpError(404, 'Pond not found');
      }
      res.json({ readings });
    })
  );

  app.get(
    '/api/ponds/:pondId/export.csv',
    asyncHandler(async (req, res) => {
      const pondId = req.params.pondId;
      const range = typeof req.query.range === 'string' ? req.query.range : '24h';
      const pond = await dbMod.getPond(db, pondId);
      if (!pond) {
        throw new dbMod.HttpError(404, 'Pond not found');
      }
      const history = (await dbMod.getPondHistory(db, pondId, range)) || {};
      const csv = buildCsvString(pond, history);
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', `attachment; filename="AquaGuardian_${pondId}_${range}.csv"`);
      res.send(csv);
    })
  );

  app.post(
    '/api/telemetry',
    asyncHandler(async (req, res) => {
      const payload = req.body || {};
      const pondId = payload.pondId;
      if (!pondId) {
        throw new dbMod.HttpError(400, 'pondId is required');
      }
      const source = payload.source ? String(payload.source) : 'sensor';
      const result = await dbMod.insertTelemetry(db, String(pondId), payload, source);
      res.status(201).json(result);
    })
  );

  app.post(
    '/api/ponds/:pondId/telemetry/tick',
    asyncHandler(async (req, res) => {
      const result = await dbMod.generateSimulationTick(db, req.params.pondId);
      res.status(201).json(result);
    })
  );

  app.post(
    '/api/ponds/:pondId/sampling',
    asyncHandler(async (req, res) => {
      const result = await dbMod.recordManualSampling(db, req.params.pondId, req.body || {});
      res.status(201).json(result);
    })
  );

  app.get(
    '/api/ponds/:pondId/feeder',
    asyncHandler(async (req, res) => {
      const events = await dbMod.getFeederEvents(db, req.params.pondId, 10);
      res.json({ events });
    })
  );

  app.post(
    '/api/ponds/:pondId/feed',
    asyncHandler(async (req, res) => {
      const result = await dbMod.triggerFishFeeder(db, req.params.pondId, req.body || {});
      res.status(201).json(result);
    })
  );

  app.get(
    '/api/ponds/:pondId/camera/latest',
    asyncHandler(async (req, res) => {
      const snapshot = await dbMod.getLatestCameraSnapshot(db, req.params.pondId);
      if (!snapshot) {
        throw new dbMod.HttpError(404, 'Camera snapshot not found');
      }
      res.json({ snapshot });
    })
  );

  app.post(
    '/api/ponds/:pondId/camera/upload',
    asyncHandler(async (req, res) => {
      const payload = { ...(req.body || {}) };
      const hasExplicitCv = payload.detections !== undefined || payload.fishCount !== undefined;
      if (!hasExplicitCv) {
        const imageInput = payload.imageDataUrl || payload.imageBase64;
        const cvResult = await fishDetector.detectFishFromImage(imageInput);
        if (cvResult) {
          payload.fishCount = cvResult.fishCount;
          payload.detections = cvResult.detections;
        }
      }
      const result = await dbMod.saveCameraSnapshot(db, req.params.pondId, payload);
      res.status(201).json(result);
    })
  );

  app.get(
    '/api/parameters',
    asyncHandler(async (req, res) => {
      res.json({ parameters: await dbMod.getParameters(db) });
    })
  );

  app.get(
    '/api/alerts',
    asyncHandler(async (req, res) => {
      const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
      const pondId = typeof req.query.pondId === 'string' && req.query.pondId ? req.query.pondId : null;
      res.json({ alerts: await dbMod.getAlerts(db, filter, pondId) });
    })
  );

  app.post(
    '/api/alerts',
    asyncHandler(async (req, res) => {
      const alert = await dbMod.createAlert(db, req.body || {});
      res.status(201).json({ alert });
    })
  );

  app.patch(
    '/api/alerts/:alertId',
    asyncHandler(async (req, res) => {
      const updated = await dbMod.updateAlert(db, req.params.alertId, req.body || {});
      if (!updated) {
        throw new dbMod.HttpError(404, 'Alert not found');
      }
      res.json({ alert: updated });
    })
  );

  app.get(
    '/api/guidelines',
    asyncHandler(async (req, res) => {
      res.json({ guidelines: await dbMod.getGuidelines(db) });
    })
  );

  app.get(
    '/api/settings',
    asyncHandler(async (req, res) => {
      res.json({ settings: await dbMod.getSettings(db) });
    })
  );

  app.patch(
    '/api/settings',
    asyncHandler(async (req, res) => {
      const settings = await dbMod.updateSettings(db, req.body || {});
      res.json({ settings });
    })
  );

  app.use('/api', (req, res) => {
    res.status(404).json({ error: `Unknown API endpoint: ${req.originalUrl}`, status: 404 });
  });

  // Safe static frontend serving (explicitly scoped to HTML pages, /css, /js)
  app.get('/', (req, res) => {
    res.sendFile(path.join(staticRoot, 'index.html'));
  });

  app.get('/:page', (req, res, next) => {
    const page = req.params.page;
    if (ALLOWED_HTML_PAGES.has(page)) {
      res.sendFile(path.join(staticRoot, page));
      return;
    }
    next();
  });

  app.use('/css', express.static(path.join(staticRoot, 'css')));
  app.use('/js', express.static(path.join(staticRoot, 'js')));

  app.use((req, res) => {
    const reqPath = req.path || '';
    const isForbidden =
      reqPath.includes('..') ||
      FORBIDDEN_EXACT.has(reqPath) ||
      FORBIDDEN_PREFIXES.some((prefix) => reqPath.startsWith(prefix));
    const status = isForbidden ? 403 : 404;
    res.status(status).json({ error: isForbidden ? 'Access denied' : 'Not found', status });
  });

  // Error handler for malformed JSON, HttpError, and unexpected failures
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body', status: 400 });
      return;
    }
    const status = err.status || 500;
    const message = err.message || 'Internal server error';
    res.status(status).json({ error: message, status });
  });

  return { app, db, dbPath: resolvedDbPath };
}

async function startServer(options = {}) {
  const host = options.host || process.env.HOST || '127.0.0.1';
  const port = options.port !== undefined ? Number(options.port) : Number(process.env.PORT || 3000);
  const { app, db, dbPath } = await createApp(options);

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      resolve({ app, db, dbPath, server });
    });
    server.on('error', async (err) => {
      await db.close();
      reject(err);
    });
  });
}

module.exports = {
  createApp,
  startServer
};
