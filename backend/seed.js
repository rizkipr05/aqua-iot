'use strict';

const { DEFAULT_SETTINGS, formatIso, initDb, utcNow } = require('./database');

const HARDWARE_COMPONENTS = [
  {
    category: '1. Main Controller',
    items: [
      { id: 1, name: 'ESP32', role: 'Primary Telemetry, Sensor Polling, Servo Feeder, TJC HMI & MQTT Node' },
      { id: 2, name: 'ESP32-S3', role: 'Dedicated Imaging Controller for OV2640 Camera & HTTP Image Upload' }
    ]
  },
  {
    category: '2. Sensors (Environmental Monitoring)',
    items: [
      { id: 3, name: 'DS18B20 – Water Temperature Sensor', role: '1-Wire waterproof thermal probe (°C)' },
      { id: 4, name: 'Turbidity Sensor (Analog/Industrial-grade)', role: 'Optical suspended solids / water clarity probe (NTU)' },
      { id: 5, name: 'BH1750 – Ambient Light Sensor', role: 'I2C digital ambient illumination intensity sensor (lux)' },
      { id: 6, name: 'Float Switch – Water Level Sensor', role: 'Digital waterline switch (1 = Normal, 0 = Low Level)' }
    ]
  },
  {
    category: '3. Actuator',
    items: [
      { id: 7, name: 'Servo Motor – Automatic Fish Feeder', role: 'PWM-controlled rotary dispenser for scheduled & manual feeding' }
    ]
  },
  {
    category: '4. Human–Machine Interface (HMI)',
    items: [
      { id: 8, name: 'TJC Serial Touch Screen (Tao Jing Chi)', role: 'Local UART serial touch display for live tank readout & feeder control' }
    ]
  },
  {
    category: '5. Camera & Imaging Module',
    items: [
      { id: 9, name: 'OV2640 Camera Module', role: 'Live aquarium snapshot capture paired with ESP32-S3' }
    ]
  },
  {
    category: '6. Communication & Networking Components',
    items: [
      { id: 10, name: 'Wi-Fi Module (built into ESP32)', role: '2.4 GHz wireless LAN uplink for both ESP32 & ESP32-S3' },
      { id: 11, name: 'MQTT Communication Interface', role: 'Pub/Sub broker channel for sensor telemetry & feeder commands' },
      { id: 12, name: 'HTTP Image Upload Interface', role: 'REST POST endpoint receiving OV2640 JPEG frames from ESP32-S3' }
    ]
  },
  {
    category: '7. Other Supporting Components',
    items: [
      { id: 13, name: 'Power Supply Module', role: 'Regulated 5V/3.3V DC rail for controllers, servo, and sensors' },
      { id: 14, name: 'Connecting Wires / Jumper Wires', role: 'Signal, I2C, 1-Wire, UART, and power harness interconnections' },
      { id: 15, name: 'PCB / Circuit Board', role: 'Custom distribution board & pull-up/voltage divider circuitry' },
      { id: 16, name: 'Aquarium Device Enclosure (Casing)', role: 'Splash-resistant protective housing mounted on the aquarium frame' }
    ]
  }
];

const PARAMETERS_SEED = [
  {
    id: 'temperature',
    name: 'Water Temp',
    english_name: 'DS18B20 Water Temperature',
    unit: '°C',
    decimals: 1,
    icon_key: 'temperature',
    hardware_code: 'DS18B20-1WIRE-IP68',
    description:
      'Waterproof DS18B20 1-Wire digital temperature sensor measuring aquarium thermal stability via ESP32 GPIO.',
    min_critical: 20.0,
    min_warning: 24.0,
    target_min: 25.0,
    target_max: 28.0,
    max_warning: 30.0,
    max_critical: 33.0,
    optimal_text: '25.0 - 28.0 °C',
    danger_advice_low:
      'Cold water alert (<24.0°C). Inspect aquarium heater thermostat and reduce automatic feeder portion.',
    danger_advice_high:
      'High water temperature (>30.0°C). Increase surface agitation, verify ambient room cooling, and reduce tank lighting.',
    sort_order: 1
  },
  {
    id: 'turbidity',
    name: 'Turbidity',
    english_name: 'Analog / Industrial Turbidity',
    unit: 'NTU',
    decimals: 1,
    icon_key: 'turbidity',
    hardware_code: 'TURB-ANALOG-IND-ADC',
    description:
      'Analog/Industrial-grade optical turbidity probe reading suspended particulates and aquarium water clarity on ESP32 ADC.',
    min_critical: 0.0,
    min_warning: 0.0,
    target_min: 0.0,
    target_max: 15.0,
    max_warning: 25.0,
    max_critical: 45.0,
    optimal_text: '0 - 15 NTU',
    danger_advice_low:
      'Water clarity is within optimal aquarium range.',
    danger_advice_high:
      'Elevated turbidity (>25 NTU). Rinse mechanical filter sponge, trim servo feeder portion, and schedule a 20% water change.',
    sort_order: 2
  },
  {
    id: 'light',
    name: 'Ambient Light',
    english_name: 'BH1750 Ambient Light',
    unit: 'lux',
    decimals: 0,
    icon_key: 'light',
    hardware_code: 'BH1750-I2C-LUX',
    description:
      'BH1750 digital I2C ambient light sensor tracking photoperiod illumination around the aquarium enclosure.',
    min_critical: 0.0,
    min_warning: 50.0,
    target_min: 150.0,
    target_max: 800.0,
    max_warning: 1500.0,
    max_critical: 2500.0,
    optimal_text: '150 - 800 lux',
    danger_advice_low:
      'Low ambient light (<50 lux). Check aquarium overhead light timer or daytime photoperiod schedule.',
    danger_advice_high:
      'Excessive ambient illumination (>1500 lux). High light exposure risks rapid algae growth; adjust shading or LED intensity.',
    sort_order: 3
  },
  {
    id: 'waterLevel',
    name: 'Water Level',
    english_name: 'Float Switch Level',
    unit: 'state',
    decimals: 0,
    icon_key: 'waterLevel',
    hardware_code: 'FLOAT-SW-DIGITAL-GPIO',
    description:
      'Float switch water level sensor connected to ESP32 digital input (1 = Normal operating waterline, 0 = Low water alert).',
    min_critical: 0.5,
    min_warning: 0.5,
    target_min: 0.8,
    target_max: 1.0,
    max_warning: 1.0,
    max_critical: 1.0,
    optimal_text: '1 (Normal)',
    danger_advice_low:
      'Float switch triggered (0 / Low Water)! Check aquarium evaporation loss or filter tubing leaks and top up dechlorinated water.',
    danger_advice_high:
      'Water level switch reading out of nominal range.',
    sort_order: 4
  }
];

const PONDS_SEED = [
  {
    id: 'pond-1',
    name: 'Main Display Aquarium',
    type: 'Community Freshwater (Neon & Rasbora)',
    doc: 'Day 48 (Active Cycle)',
    capacity: '180 Liters (0.18 m³)',
    population: '28 Fish',
    biomass: 'Servo Feeder: 2x/day (90°)',
    aerator_status: 'Servo Feeder Ready · TJC HMI Synced',
    location: 'Living Room — Enclosure #1',
    sensor_hardware: 'ESP32 (MQTT) + ESP32-S3 (OV2640 HTTP)',
    baseline: {
      temperature: 26.4,
      turbidity: 6.8,
      light: 420,
      water_level: 1
    }
  },
  {
    id: 'pond-2',
    name: 'Planted Aquascape Tank',
    type: 'Planted Freshwater (Flora & Shrimp)',
    doc: 'Day 62 (Active Cycle)',
    capacity: '120 Liters (0.12 m³)',
    population: '18 Fish + Flora',
    biomass: 'Servo Feeder: 1x/day (60°)',
    aerator_status: 'Servo Feeder Ready · TJC HMI Synced',
    location: 'Studio Corner — Enclosure #2',
    sensor_hardware: 'ESP32 (Wi-Fi/MQTT) + ESP32-S3 (OV2640)',
    baseline: {
      temperature: 25.8,
      turbidity: 4.5,
      light: 680,
      water_level: 1
    }
  },
  {
    id: 'pond-3',
    name: 'Quarantine & Fry Tank',
    type: 'Juveniles & Observation Tank',
    doc: 'Day 18 (Monitoring)',
    capacity: '60 Liters (0.06 m³)',
    population: '15 Fry / Juveniles',
    biomass: 'Servo Feeder: 3x/day (Micro)',
    aerator_status: 'Servo Feeder Standby · TJC HMI Synced',
    location: 'Indoor Rack — Enclosure #3',
    sensor_hardware: 'ESP32 + ESP32-S3 OV2640 Node #3',
    baseline: {
      temperature: 27.2,
      turbidity: 9.2,
      light: 260,
      water_level: 1
    }
  }
];

const GUIDELINES_SEED = [
  {
    id: 'guide-temp',
    title: 'DS18B20 Water Temperature Control',
    param_key: 'temperature',
    badge: 'Target: 25.0 - 28.0 °C',
    summary:
      'Maintains stable tropical aquarium metabolism, immune resilience, and oxygen solubility using the waterproof DS18B20 probe.',
    details: [
      'Optimal tropical aquarium range: 25.0°C – 28.0°C.',
      'Avoid sudden temperature swings exceeding ±1.5°C within a 24-hour cycle.',
      'Temperatures above 30.0°C lower dissolved oxygen capacity and stress ornamental fish.'
    ],
    sop: 'Action: Verify inline heater thermostat and check DS18B20 probe placement away from direct heater exhaust.',
    sort_order: 1
  },
  {
    id: 'guide-turbidity',
    title: 'Turbidity & Water Clarity (Analog/Industrial Sensor)',
    param_key: 'turbidity',
    badge: 'Target: 0 - 15 NTU',
    summary:
      'Monitors suspended particulates, uneaten fish feed, and filter efficiency via the analog/industrial-grade turbidity sensor.',
    details: [
      'Clear display aquarium water typically measures between 0 – 15 NTU.',
      'Values above 25 NTU indicate overfeeding, mechanical filter clogging, or bacterial bloom.',
      'Calibrate baseline clear-water voltage on the ESP32 ADC channel monthly.'
    ],
    sop: 'Action: Rinse filter media in old tank water, reduce Servo Fish Feeder portions, and perform a 20% water change if >25 NTU.',
    sort_order: 2
  },
  {
    id: 'guide-light',
    title: 'BH1750 Ambient Light & Photoperiod',
    param_key: 'light',
    badge: 'Target: 150 - 800 lux',
    summary:
      'Tracks surrounding ambient illumination with the I2C BH1750 sensor to balance fish circadian rhythms and algae prevention.',
    details: [
      'Healthy ambient light window during active photoperiod: 150 – 800 lux.',
      'Consistent 8–10 hour daily photoperiod keeps aquatic flora healthy without triggering algae blooms.',
      'Prolonged exposure >1500 lux (direct sunlight) accelerates green water algae growth.'
    ],
    sop: 'Action: Keep aquarium enclosure out of direct window glare and align Servo Feeder cycles with active lighting hours.',
    sort_order: 3
  },
  {
    id: 'guide-waterlevel',
    title: 'Float Switch Water Level Monitoring',
    param_key: 'waterLevel',
    badge: 'Target: 1 (Normal)',
    summary:
      'Prevents pump dry-run and sudden water parameter shifts using the digital Float Switch mounted inside the aquarium rim.',
    details: [
      'State 1 (Normal): Float switch submerged at nominal operating waterline.',
      'State 0 (Low): Waterline dropped below float threshold due to evaporation or siphon leak.',
      'Keep float switch stem clean of calcium buildup and snail obstruction.'
    ],
    sop: 'Action: Top up evaporated volume with dechlorinated, temperature-matched water immediately whenever Float Switch reads 0.',
    sort_order: 4
  }
];

function buildSeedSnapshotSvg(pondName, subtitle) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#0d2f52"/>
        <stop offset="55%" stop-color="#0b4d78"/>
        <stop offset="100%" stop-color="#072238"/>
      </linearGradient>
    </defs>
    <rect width="800" height="450" fill="url(#bg)"/>
    <path d="M0 365 Q200 340 400 368 T800 355 L800 450 L0 450 Z" fill="#133854"/>
    <circle cx="140" cy="210" r="6" fill="rgba(255,255,255,0.28)"/>
    <circle cx="156" cy="170" r="4" fill="rgba(255,255,255,0.22)"/>
    <circle cx="620" cy="145" r="5" fill="rgba(255,255,255,0.25)"/>
    <path d="M290 220 C330 190 385 195 415 220 C385 245 330 250 290 220 Z" fill="#fb923c"/>
    <polygon points="290,220 264,202 264,238" fill="#ea580c"/>
    <circle cx="388" cy="215" r="4" fill="#111827"/>
    <path d="M475 265 C508 242 548 246 572 265 C548 284 508 288 475 265 Z" fill="#38bdf8"/>
    <polygon points="475,265 454,251 454,279" fill="#0284c7"/>
    <circle cx="551" cy="261" r="3.5" fill="#111827"/>
    <rect x="20" y="20" width="330" height="58" rx="8" fill="rgba(15,23,42,0.72)"/>
    <text x="36" y="44" fill="#f8fafc" font-family="monospace" font-size="15" font-weight="bold">ESP32-S3 · OV2640 CAMERA</text>
    <text x="36" y="65" fill="#93c5fd" font-family="monospace" font-size="13">${pondName} · ${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function createPrng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function syntheticPoint(baseline, phase, nextRand) {
  const noise = (scale) => (nextRand() - 0.5) * scale;
  const clamp = (val, min, max, dec) => {
    const clamped = Math.max(min, Math.min(max, val));
    return dec === 0 ? Math.round(clamped) : Number(clamped.toFixed(dec));
  };
  return {
    temperature: clamp(baseline.temperature + Math.sin(phase - 1.2) * 0.9 + noise(0.25), 20.0, 33.0, 1),
    turbidity: clamp(baseline.turbidity + Math.cos(phase) * 2.2 + noise(0.8), 1.0, 40.0, 1),
    light: clamp(baseline.light + Math.sin(phase) * 140 + noise(24), 20, 2200, 0),
    water_level: baseline.water_level
  };
}

async function seedDatabase(db) {
  await initDb(db);
  const now = utcNow();
  const nowMs = now.getTime();
  const nowIso = formatIso(now);
  const nextRand = createPrng(20261214);

  await db.transaction(async () => {
    const insertParamSql = `
      INSERT OR IGNORE INTO parameters (
        id, name, english_name, unit, decimals, icon_key, hardware_code,
        description, min_critical, min_warning, target_min, target_max,
        max_warning, max_critical, optimal_text, danger_advice_low,
        danger_advice_high, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    for (const p of PARAMETERS_SEED) {
      await db.run(insertParamSql, [
        p.id,
        p.name,
        p.english_name,
        p.unit,
        p.decimals,
        p.icon_key,
        p.hardware_code,
        p.description,
        p.min_critical,
        p.min_warning,
        p.target_min,
        p.target_max,
        p.max_warning,
        p.max_critical,
        p.optimal_text,
        p.danger_advice_low,
        p.danger_advice_high,
        p.sort_order
      ]);
    }

    const insertPondSql = `
      INSERT OR IGNORE INTO ponds (
        id, name, type, doc, capacity, population, biomass,
        aerator_status, location, sensor_hardware, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    for (const pond of PONDS_SEED) {
      await db.run(insertPondSql, [
        pond.id,
        pond.name,
        pond.type,
        pond.doc,
        pond.capacity,
        pond.population,
        pond.biomass,
        pond.aerator_status,
        pond.location,
        pond.sensor_hardware,
        nowIso
      ]);
    }

    const telemetryRow = await db.get('SELECT COUNT(*) AS cnt FROM telemetry_readings');
    if (telemetryRow.cnt === 0) {
      const insertReadingSql = `
        INSERT INTO telemetry_readings (
          pond_id, temperature, turbidity, light, water_level, source, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `;
      for (const pond of PONDS_SEED) {
        const base = pond.baseline;
        for (let dayOffset = 29; dayOffset >= 2; dayOffset--) {
          const ts = new Date(nowMs - dayOffset * 86400 * 1000);
          const pt = syntheticPoint(base, ((dayOffset % 14) / 14) * Math.PI * 2, nextRand);
          await db.run(insertReadingSql, [
            pond.id,
            pt.temperature,
            pt.turbidity,
            pt.light,
            pt.water_level,
            'sensor',
            formatIso(ts)
          ]);
        }
        for (let hourOffset = 24; hourOffset >= 2; hourOffset--) {
          const ts = new Date(nowMs - hourOffset * 3600 * 1000);
          const pt = syntheticPoint(base, ((hourOffset % 24) / 24) * Math.PI * 2, nextRand);
          await db.run(insertReadingSql, [
            pond.id,
            pt.temperature,
            pt.turbidity,
            pt.light,
            pt.water_level,
            'sensor',
            formatIso(ts)
          ]);
        }
        for (let minOffset = 55; minOffset >= 5; minOffset -= 5) {
          const ts = new Date(nowMs - minOffset * 60 * 1000);
          const pt = syntheticPoint(base, ((minOffset % 60) / 60) * Math.PI * 2, nextRand);
          await db.run(insertReadingSql, [
            pond.id,
            pt.temperature,
            pt.turbidity,
            pt.light,
            pt.water_level,
            'sensor',
            formatIso(ts)
          ]);
        }
        await db.run(insertReadingSql, [
          pond.id,
          base.temperature,
          base.turbidity,
          base.light,
          base.water_level,
          'sensor',
          nowIso
        ]);
      }
    }

    const alertsRow = await db.get('SELECT COUNT(*) AS cnt FROM alerts');
    if (alertsRow.cnt === 0) {
      const insertAlertSql = `
        INSERT INTO alerts (
          id, pond_id, parameter_id, value_text, type, title, message,
          action_taken, timestamp, is_resolved, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;
      await db.run(insertAlertSql, [
        'alt-101',
        'pond-2',
        'light',
        '1620 lux',
        'warning',
        'High Ambient Light Exposure (BH1750)',
        'BH1750 ambient light sensor on Planted Aquascape Tank measured 1620 lux (warning limit: 1500 lux). Direct afternoon glare increases algae risk.',
        'Action: Notification pushed via MQTT to TJC Serial Touch Screen.',
        formatIso(new Date(nowMs - 35 * 60 * 1000)),
        0,
        null
      ]);
      await db.run(insertAlertSql, [
        'alt-102',
        'pond-1',
        'turbidity',
        '27.4 NTU',
        'warning',
        'Post-Feeding Turbidity Spike',
        'Analog turbidity probe detected 27.4 NTU briefly after afternoon Servo Motor fish feeder cycle.',
        'Action: Mechanical sponge filtration cleared water back to 6.8 NTU.',
        formatIso(new Date(nowMs - (2 * 3600 + 48 * 60) * 1000)),
        1,
        formatIso(new Date(nowMs - (2 * 3600 + 15 * 60) * 1000))
      ]);
      await db.run(insertAlertSql, [
        'alt-103',
        'pond-1',
        'waterLevel',
        '1 (Normal)',
        'info',
        'Float Switch Waterline Verified & Servo Feeder Cycle Complete',
        'Float switch confirmed normal waterline (1) and Servo Motor automatic fish feeder completed scheduled 5g dispense.',
        'Action: Telemetry published via ESP32 Wi-Fi MQTT & synced to TJC HMI.',
        formatIso(new Date(nowMs - (6 * 3600 + 30 * 60) * 1000)),
        1,
        formatIso(new Date(nowMs - (6 * 3600 + 20 * 60) * 1000))
      ]);
    }

    const insertGuideSql = `
      INSERT OR IGNORE INTO guidelines (
        id, param_key, title, badge, summary, details_json, sop, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;
    for (const g of GUIDELINES_SEED) {
      await db.run(insertGuideSql, [
        g.id,
        g.param_key,
        g.title,
        g.badge,
        g.summary,
        JSON.stringify(g.details),
        g.sop,
        g.sort_order
      ]);
    }

    const feederRow = await db.get('SELECT COUNT(*) AS cnt FROM feeder_events');
    if (feederRow.cnt === 0) {
      await db.run(
        `
          INSERT INTO feeder_events (
            pond_id, portion_grams, servo_angle, trigger_source, status, triggered_at
          ) VALUES (?, ?, ?, ?, ?, ?)
        `,
        ['pond-1', 5, 90, 'schedule', 'completed', formatIso(new Date(nowMs - 4 * 3600 * 1000))]
      );
      await db.run(
        `
          INSERT INTO feeder_events (
            pond_id, portion_grams, servo_angle, trigger_source, status, triggered_at
          ) VALUES (?, ?, ?, ?, ?, ?)
        `,
        ['pond-2', 4, 60, 'tjc_hmi', 'completed', formatIso(new Date(nowMs - 2 * 3600 * 1000))]
      );
    }

    const camRow = await db.get('SELECT COUNT(*) AS cnt FROM camera_snapshots');
    if (camRow.cnt === 0) {
      for (const pond of PONDS_SEED) {
        const svgUrl = buildSeedSnapshotSvg(pond.name, 'HTTP Image Upload Ready');
        await db.run(
          `
            INSERT INTO camera_snapshots (
              pond_id, controller, camera_module, image_data_url, resolution, size_bytes, captured_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
          `,
          [
            pond.id,
            'ESP32-S3',
            'OV2640',
            svgUrl,
            'SVGA (800x600)',
            Buffer.byteLength(svgUrl, 'utf8'),
            nowIso
          ]
        );
      }
    }

    const insertSettingSql = `
      INSERT OR IGNORE INTO settings (key, value, updated_at)
      VALUES (?, ?, ?)
    `;
    for (const [key, val] of Object.entries(DEFAULT_SETTINGS)) {
      await db.run(insertSettingSql, [key, val, nowIso]);
    }
  });
}

module.exports = {
  GUIDELINES_SEED,
  HARDWARE_COMPONENTS,
  PARAMETERS_SEED,
  PONDS_SEED,
  seedDatabase
};
