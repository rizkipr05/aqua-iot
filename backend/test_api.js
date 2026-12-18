'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { afterEach, beforeEach, describe, it } = require('node:test');

function createTestAquariumPngDataUrl(spots = []) {
  const w = 240;
  const h = 135;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const rowStart = y * (w * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < w; x++) {
      const idx = rowStart + 1 + x * 3;
      const isSpot = spots.some((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
      if (isSpot) {
        raw[idx] = 250;
        raw[idx + 1] = 140;
        raw[idx + 2] = 35;
      } else {
        raw[idx] = 14;
        raw[idx + 1] = 74;
        raw[idx + 2] = 130;
      }
    }
  }
  const crcTable = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    return c >>> 0;
  });
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

const { seedDatabase } = require('./seed');
const { startServer } = require('./server');

function httpRequest(port, reqPath, method = 'GET', payload = null) {
  return new Promise((resolve, reject) => {
    const bodyStr = payload !== null ? JSON.stringify(payload) : null;
    const headers = {};
    if (bodyStr !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(bodyStr);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: reqPath,
        method,
        headers
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );

    req.on('error', reject);
    if (bodyStr !== null) req.write(bodyStr);
    req.end();
  });
}

describe('Aqua Guardian Aquarium IoT Node.js + SQLite API', () => {
  let tmpDir;
  let dbPath;
  let server;
  let db;
  let port;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqua-node-test-'));
    dbPath = path.join(tmpDir, 'test_aqua.db');
    const started = await startServer({ host: '127.0.0.1', port: 0, dbPath });
    server = started.server;
    db = started.db;
    port = server.address().port;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds database idempotently with 4 sensors, feeder logs, camera snapshots, and WAL mode', async () => {
    await seedDatabase(db);
    const fkRow = await db.get('PRAGMA foreign_keys');
    const journalRow = await db.get('PRAGMA journal_mode');
    assert.equal(fkRow.foreign_keys, 1);
    assert.equal(String(journalRow.journal_mode).toLowerCase(), 'wal');

    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM ponds')).cnt, 3);
    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM parameters')).cnt, 4);
    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM guidelines')).cnt, 4);
    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM alerts')).cnt, 3);
    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM telemetry_readings')).cnt, 189);
    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM feeder_events')).cnt, 2);
    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM camera_snapshots')).cnt, 3);
    assert.equal((await db.get('SELECT COUNT(*) AS cnt FROM settings')).cnt, 10);
  });

  it('serves health, bootstrap, hardware, and ponds endpoints', async () => {
    const healthRes = await httpRequest(port, '/api/health');
    assert.equal(healthRes.status, 200);
    const health = JSON.parse(healthRes.body);
    assert.equal(health.status, 'ok');
    assert.equal(health.tables.ponds, 3);
    assert.equal(health.tables.parameters, 4);

    const bootRes = await httpRequest(port, '/api/bootstrap');
    assert.equal(bootRes.status, 200);
    const boot = JSON.parse(bootRes.body);
    assert.equal(boot.ponds.length, 3);
    assert.deepEqual(Object.keys(boot.parameters).sort(), ['light', 'temperature', 'turbidity', 'waterLevel']);
    assert.equal(boot.alerts.length, 3);
    assert.equal(boot.guidelines.length, 4);
    assert.equal(boot.hardwareComponents.length, 7);
    assert.equal(boot.settings.selectedPondId, 'pond-1');
    assert.match(boot.ponds[0].deltas.temperature, /^[+-]/);

    const hwRes = await httpRequest(port, '/api/hardware');
    assert.equal(hwRes.status, 200);
    const hw = JSON.parse(hwRes.body).hardwareComponents;
    const totalItems = hw.reduce((sum, cat) => sum + cat.items.length, 0);
    assert.equal(totalItems, 16);

    const pondsRes = await httpRequest(port, '/api/ponds');
    assert.equal(pondsRes.status, 200);
    const ponds = JSON.parse(pondsRes.body).ponds;
    assert.deepEqual(
      ponds.map((p) => p.id),
      ['pond-1', 'pond-2', 'pond-3']
    );
    assert.equal(ponds[0].name, 'Main Display Aquarium');
  });

  it('returns aggregated history for 1h, 24h, 7d, and 30d', async () => {
    for (const range of ['1h', '24h', '7d', '30d']) {
      const res = await httpRequest(port, `/api/ponds/pond-1/history?range=${range}`);
      assert.equal(res.status, 200);
      const hist = JSON.parse(res.body);
      assert.equal(hist.pondId, 'pond-1');
      assert.equal(hist.range, range);
      assert.ok(hist.labels.length > 0);
      assert.equal(hist.labels.length, hist.series.temperature.length);
      assert.equal(hist.labels.length, hist.series.light.length);
      assert.equal(hist.labels.length, hist.series.waterLevel.length);
    }
  });

  it('persists simulated telemetry ticks in SQLite', async () => {
    const before = (
      await db.get("SELECT COUNT(*) AS cnt FROM telemetry_readings WHERE pond_id = 'pond-1'")
    ).cnt;

    const res = await httpRequest(port, '/api/ponds/pond-1/telemetry/tick', 'POST', {});
    assert.equal(res.status, 201);
    const body = JSON.parse(res.body);
    assert.equal(body.reading.source, 'simulation');
    assert.equal(body.pond.id, 'pond-1');

    const after = (
      await db.get("SELECT COUNT(*) AS cnt FROM telemetry_readings WHERE pond_id = 'pond-1'")
    ).cnt;
    assert.equal(after, before + 1);
  });

  it('ingests ESP32 telemetry and triggers float switch alert without duplicates', async () => {
    const payload = {
      pondId: 'pond-3',
      temperature: 27.0,
      turbidity: 8.5,
      light: 350,
      waterLevel: 0
    };

    const res1 = await httpRequest(port, '/api/telemetry', 'POST', payload);
    assert.equal(res1.status, 201);
    const body1 = JSON.parse(res1.body);
    assert.equal(body1.triggeredAlerts.length, 1);
    assert.equal(body1.triggeredAlerts[0].parameter, 'waterLevel');
    assert.equal(body1.triggeredAlerts[0].isResolved, false);

    const res2 = await httpRequest(port, '/api/telemetry', 'POST', payload);
    assert.equal(res2.status, 201);
    const body2 = JSON.parse(res2.body);
    assert.equal(body2.triggeredAlerts.length, 0);
  });

  it('records manual sampling and triggers alert on critical temperature', async () => {
    const res = await httpRequest(port, '/api/ponds/pond-1/sampling', 'POST', {
      temperature: 34.0,
      turbidity: 7.2,
      light: 500,
      waterLevel: 1,
      notes: 'DS18B20 calibration check'
    });
    assert.equal(res.status, 201);
    const body = JSON.parse(res.body);
    assert.equal(body.sampling.temperature, 34.0);
    assert.equal(body.pond.currentData.temperature, 34.0);
    assert.ok(body.triggeredAlerts.length >= 1);

    const samplingCount = (await db.get('SELECT COUNT(*) AS cnt FROM manual_samplings')).cnt;
    assert.equal(samplingCount, 1);
  });

  it('triggers Servo Motor fish feeder and accepts OV2640 HTTP image upload', async () => {
    const feedRes = await httpRequest(port, '/api/ponds/pond-1/feed', 'POST', {
      portionGrams: 8,
      servoAngle: 110,
      triggerSource: 'dashboard'
    });
    assert.equal(feedRes.status, 201);
    const feedBody = JSON.parse(feedRes.body);
    assert.equal(feedBody.event.portionGrams, 8);
    assert.equal(feedBody.event.servoAngle, 110);

    const uploadRes = await httpRequest(port, '/api/ponds/pond-1/camera/upload', 'POST', {
      imageBase64: 'AAAA',
      resolution: 'UXGA (1600x1200)',
      controller: 'ESP32-S3',
      cameraModule: 'OV2640'
    });
    assert.equal(uploadRes.status, 201);
    const uploadBody = JSON.parse(uploadRes.body);
    assert.equal(uploadBody.snapshot.controller, 'ESP32-S3');
    assert.equal(uploadBody.snapshot.cameraModule, 'OV2640');
    assert.match(uploadBody.snapshot.imageDataUrl, /^data:image\/jpeg;base64,/);

    const latestRes = await httpRequest(port, '/api/ponds/pond-1/camera/latest');
    assert.equal(latestRes.status, 200);
    assert.equal(JSON.parse(latestRes.body).snapshot.resolution, 'UXGA (1600x1200)');
  });

  it('updates alert resolution and settings persistently', async () => {
    const alertRes = await httpRequest(port, '/api/alerts/alt-101', 'PATCH', { isResolved: true });
    assert.equal(alertRes.status, 200);
    assert.equal(JSON.parse(alertRes.body).alert.isResolved, true);

    const unresRes = await httpRequest(port, '/api/alerts?filter=unresolved');
    assert.equal(unresRes.status, 200);
    const ids = JSON.parse(unresRes.body).alerts.map((a) => a.id);
    assert.ok(!ids.includes('alt-101'));

    const setRes = await httpRequest(port, '/api/settings', 'PATCH', {
      selectedPondId: 'pond-2',
      simulationSpeed: 1500,
      liveSimulation: false,
      mqttTelemetryEnabled: true,
      tjcHmiSyncEnabled: false
    });
    assert.equal(setRes.status, 200);
    const updated = JSON.parse(setRes.body).settings;
    assert.equal(updated.selectedPondId, 'pond-2');
    assert.equal(updated.simulationSpeed, 1500);
    assert.equal(updated.liveSimulation, false);
    assert.equal(updated.tjcHmiSyncEnabled, false);
  });

  it('exports CSV and blocks non-frontend sensitive paths', async () => {
    const csvRes = await httpRequest(port, '/api/ponds/pond-1/export.csv?range=24h');
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers['content-type'], /text\/csv/);
    assert.match(
      csvRes.body,
      /Timestamp,Aquarium_Unit,Temperature_C_DS18B20,Turbidity_NTU_Analog,Ambient_Light_lux_BH1750,Water_Level_Float_Switch/
    );
    assert.match(csvRes.body, /Main Display Aquarium/);

    for (const route of ['/', '/detail.html', '/alerts.html', '/guide.html', '/js/api.js']) {
      const r = await httpRequest(port, route);
      assert.equal(r.status, 200, `Expected 200 for ${route}`);
    }

    for (const forbidden of [
      '/data/aqua_guardian.db',
      '/backend/server.js',
      '/server.js',
      '/package.json',
      '/../etc/passwd'
    ]) {
      const r = await httpRequest(port, forbidden);
      assert.ok(r.status === 403 || r.status === 404, `Expected 403/404 for ${forbidden}, got ${r.status}`);
    }
  });

  it('persists optional CV fishCount and detection boxes from camera uploads and telemetry', async () => {
    const uploadRes = await httpRequest(port, '/api/ponds/pond-2/camera/upload', 'POST', {
      imageBase64: 'AAAA',
      resolution: 'SVGA (800x600)',
      detections: [
        { x: 0.15, y: 0.3, w: 0.1, h: 0.08, label: 'fish', confidence: 0.94 },
        { x: 0.55, y: 0.48, w: 0.12, h: 0.09, label: 'fish', confidence: 0.91 }
      ]
    });
    assert.equal(uploadRes.status, 201);
    const uploadBody = JSON.parse(uploadRes.body);
    assert.equal(uploadBody.snapshot.fishCount, 2);
    assert.equal(uploadBody.snapshot.detections.length, 2);

    const pondRes1 = await httpRequest(port, '/api/ponds/pond-2');
    assert.equal(pondRes1.status, 200);
    assert.equal(JSON.parse(pondRes1.body).pond.detectedFishCount, 2);

    const telRes = await httpRequest(port, '/api/telemetry', 'POST', {
      pondId: 'pond-2',
      temperature: 25.9,
      turbidity: 4.8,
      light: 670,
      waterLevel: 1,
      fishCount: 18
    });
    assert.equal(telRes.status, 201);
    const telBody = JSON.parse(telRes.body);
    assert.equal(telBody.reading.fishCount, 18);
    assert.equal(telBody.pond.detectedFishCount, 18);
  });

  it('auto-detects fish count from raw OV2640 image upload and supports PATCH /api/ponds/:pondId', async () => {
    const imageDataUrl = createTestAquariumPngDataUrl([
      { x: 30, y: 36, w: 22, h: 12 },
      { x: 95, y: 58, w: 24, h: 12 },
      { x: 165, y: 44, w: 20, h: 11 },
      { x: 120, y: 92, w: 22, h: 12 }
    ]);

    const uploadRes = await httpRequest(port, '/api/ponds/pond-1/camera/upload', 'POST', {
      imageDataUrl,
      resolution: 'SVGA (800x600)',
      controller: 'ESP32-S3',
      cameraModule: 'OV2640'
    });
    assert.equal(uploadRes.status, 201);
    const uploadBody = JSON.parse(uploadRes.body);
    assert.equal(uploadBody.snapshot.fishCount, 4);
    assert.equal(uploadBody.snapshot.detections.length, 4);
    assert.equal(uploadBody.pond.detectedFishCount, 4);

    const patchRes = await httpRequest(port, '/api/ponds/pond-1', 'PATCH', {
      detectedFishCount: 12
    });
    assert.equal(patchRes.status, 200);
    assert.equal(JSON.parse(patchRes.body).pond.detectedFishCount, 12);
  });
});
