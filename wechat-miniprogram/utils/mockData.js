/**
 * Aqua Guardian - Realistic Aquaculture & Field IoT Telemetry Data
 * Standardized in English based on global aquaculture water quality standards (FAO / Global Aquaculture Alliance).
 */

const MockData = {
  // Master Sensor Instrument Definitions
  parameters: {
    ph: {
      id: 'ph',
      name: 'Water pH',
      englishName: 'Acidity / Alkalinity Scale',
      unit: 'pH',
      decimals: 2,
      iconKey: 'ph',
      hardwareCode: 'PROBE-PH-IND-RS485',
      description: 'Logarithmic scale of water acidity and alkalinity. Determines nutrient bioavailability and toxic un-ionized ammonia (NH3) equilibrium.',
      threshold: {
        minCritical: 5.5,
        minWarning: 6.5,
        targetMin: 7.0,
        targetMax: 8.2,
        maxWarning: 8.8,
        maxCritical: 9.5
      },
      optimalText: '7.0 - 8.2 pH',
      dangerAdviceLow: 'Acidic pH drop detected (<6.5). Dose agricultural limestone/dolomite (15-20 g/m³) gradually near paddlewheel aerators.',
      dangerAdviceHigh: 'High alkaline pH (>8.8). Exchange 20% water volume and apply organic acid / agricultural molasses (5 mL/m³) to stabilize microflora.'
    },
    temperature: {
      id: 'temperature',
      name: 'Water Temp',
      englishName: 'Water Temperature',
      unit: '°C',
      decimals: 1,
      iconKey: 'temperature',
      hardwareCode: 'PT100-TEMP-PRO-IP68',
      description: 'Aquaculture media temperature. Governs metabolic rate, respiratory frequency, and dissolved gas saturation limits.',
      threshold: {
        minCritical: 22.0,
        minWarning: 26.0,
        targetMin: 27.5,
        targetMax: 30.5,
        maxWarning: 32.0,
        maxCritical: 34.5
      },
      optimalText: '27.5 - 30.5 °C',
      dangerAdviceLow: 'Cold water drop (<26.0°C). Reduce daily feeding ration by 30-40% to prevent unconsumed feed decomposition.',
      dangerAdviceHigh: 'Heat stress hazard (>32.0°C). Engage all supplemental aeration blowers and initiate cool water circulation.'
    },
    do: {
      id: 'do',
      name: 'Dissolved Oxygen',
      englishName: 'Dissolved Oxygen (DO)',
      unit: 'mg/L',
      decimals: 2,
      iconKey: 'do',
      hardwareCode: 'OPTICAL-DO-LUM-MODBUS',
      description: 'Concentration of free, non-compound oxygen dissolved in water for aquatic biomass respiration and biofloc nitrifying bacteria.',
      threshold: {
        minCritical: 3.0,
        minWarning: 4.5,
        targetMin: 5.5,
        targetMax: 8.5,
        maxWarning: 9.5,
        maxCritical: 12.0
      },
      optimalText: '5.5 - 8.5 mg/L',
      dangerAdviceLow: 'Critical Hypoxia Alert (<4.5 mg/L)! High risk of mass biomass mortality. Engage auxiliary paddlewheels and emergency oxygen injection.',
      dangerAdviceHigh: 'Oxygen supersaturation (>9.5 mg/L). Monitor for Gas Bubble Disease risk, especially among post-larvae and fry.'
    },
    turbidity: {
      id: 'turbidity',
      name: 'Turbidity',
      englishName: 'Water Clarity & Suspended Solids',
      unit: 'NTU',
      decimals: 1,
      iconKey: 'turbidity',
      hardwareCode: 'TURB-OPT-90DEG-NTU',
      description: 'Cloudiness of water caused by suspended sediment, floc particles, and microscopic phytoplankton density.',
      threshold: {
        minCritical: 0,
        minWarning: 15,
        targetMin: 25,
        targetMax: 60,
        maxWarning: 80,
        maxCritical: 100
      },
      optimalText: '25 - 60 NTU',
      dangerAdviceLow: 'Overly clear water (<15 NTU). Natural food is depleted; apply controlled organic fertilizer to stimulate microalgae blooms.',
      dangerAdviceHigh: 'High turbidity sludge (>80 NTU). Siphon benthic fecal waste and organic sediment via the central bottom drain.'
    },
    tds: {
      id: 'tds',
      name: 'TDS (Solids)',
      englishName: 'Total Dissolved Solids',
      unit: 'ppm',
      decimals: 0,
      iconKey: 'tds',
      hardwareCode: 'EC-TDS-TITANIUM-PRO',
      description: 'Combined content of inorganic mineral salts and organic substances dissolved in water, stabilizing osmotic regulation.',
      threshold: {
        minCritical: 100,
        minWarning: 250,
        targetMin: 350,
        targetMax: 700,
        maxWarning: 900,
        maxCritical: 1200
      },
      optimalText: '350 - 700 ppm',
      dangerAdviceLow: 'Low mineral concentration. Add uniodized aquaculture rock salt to support internal osmotic pressure.',
      dangerAdviceHigh: 'Excessive dissolved solids (>900 ppm). Heavy metabolic waste accumulation detected; execute a gradual 15% water exchange.'
    },
    waterLevel: {
      id: 'waterLevel',
      name: 'Water Level',
      englishName: 'Pond Water Depth',
      unit: 'cm',
      decimals: 1,
      iconKey: 'waterLevel',
      hardwareCode: 'RADAR-LEVEL-ULTRASONIC',
      description: 'Vertical water depth measured from ultrasonic radar transceivers to the center benthic drainage surface.',
      threshold: {
        minCritical: 55.0,
        minWarning: 75.0,
        targetMin: 85.0,
        targetMax: 105.0,
        maxWarning: 115.0,
        maxCritical: 130.0
      },
      optimalText: '85.0 - 105.0 cm',
      dangerAdviceLow: 'Rapid depth drawdown (<75 cm). Inspect pond liner boundaries for seepage or inlet piping blockages.',
      dangerAdviceHigh: 'High overflow hazard (>115 cm). Open emergency surface spillways equipped with mesh screens to prevent stock escape.'
    }
  },

  // Field Pond / Tank Units
  ponds: [
    {
      id: 'pond-1',
      name: 'Biofloc Tank A-1',
      type: 'Saline Tilapia (O. niloticus)',
      doc: 'Day 48 (DOC)',
      capacity: '15,000 Liters (15 m³)',
      population: '2,400 Heads',
      biomass: '480 kg (Est. FCR: 1.15)',
      aeratorStatus: '4/4 Paddlewheels Active (Auto)',
      location: 'Aquaculture Facility - West Wing',
      sensorHardware: 'ESP32 Gateway Modbus Node #1 (Firmware v2.4)',
      currentData: {
        ph: 7.42,
        temperature: 28.6,
        do: 6.45,
        turbidity: 36.2,
        tds: 524,
        waterLevel: 94.2,
        lastUpdated: new Date()
      },
      deltas: {
        ph: '+0.08',
        temperature: '+0.3',
        do: '-0.15',
        turbidity: '+1.2',
        tds: '-6',
        waterLevel: '+0.4'
      }
    },
    {
      id: 'pond-2',
      name: 'Intensive Pond B-2',
      type: 'Vannamei Shrimp (L. vannamei)',
      doc: 'Day 62 (DOC)',
      capacity: '40,000 Liters (40 m³)',
      population: '12,000 Heads',
      biomass: '1,240 kg (Est. FCR: 1.22)',
      aeratorStatus: '6/6 Paddlewheels Active (Auto)',
      location: 'Aquaculture Facility - East Wing',
      sensorHardware: 'Industrial Multi-Probe Gateway Node #2',
      currentData: {
        ph: 7.95,
        temperature: 29.4,
        do: 5.65,
        turbidity: 44.8,
        tds: 810,
        waterLevel: 102.5,
        lastUpdated: new Date()
      },
      deltas: {
        ph: '-0.05',
        temperature: '+0.5',
        do: '-0.30',
        turbidity: '+2.4',
        tds: '+12',
        waterLevel: '-0.2'
      }
    },
    {
      id: 'pond-3',
      name: 'Nursery Tank C-3',
      type: 'Juveniles & Fingerlings',
      doc: 'Day 18 (DOC)',
      capacity: '8,000 Liters (8 m³)',
      population: '5,000 Fingerlings',
      biomass: '95 kg (Pre-Growout Phase)',
      aeratorStatus: '2/2 Precision Blowers Active',
      location: 'Indoor Quarantine & Hatchery',
      sensorHardware: 'Precision Low-Flow Node #3',
      currentData: {
        ph: 7.15,
        temperature: 27.4,
        do: 7.20,
        turbidity: 22.0,
        tds: 360,
        waterLevel: 80.0,
        lastUpdated: new Date()
      },
      deltas: {
        ph: '+0.02',
        temperature: '-0.1',
        do: '+0.10',
        turbidity: '-0.5',
        tds: '+4',
        waterLevel: '+0.1'
      }
    }
  ],

  // Time-Series Generator for Interactive Historical Charts
  getHistoricalData(pondId, timeRange = '24h') {
    const pointsCount = timeRange === '1h' ? 12 : timeRange === '24h' ? 24 : timeRange === '7d' ? 7 : 30;
    const labels = [];
    const series = {
      ph: [],
      temperature: [],
      do: [],
      turbidity: [],
      tds: [],
      waterLevel: []
    };

    const now = new Date();

    for (let i = pointsCount - 1; i >= 0; i--) {
      const pointTime = new Date(now.getTime());
      if (timeRange === '1h') {
        pointTime.setMinutes(now.getMinutes() - i * 5);
        labels.push(`${String(pointTime.getHours()).padStart(2, '0')}:${String(pointTime.getMinutes()).padStart(2, '0')}`);
      } else if (timeRange === '24h') {
        pointTime.setHours(now.getHours() - i);
        labels.push(`${String(pointTime.getHours()).padStart(2, '0')}:00`);
      } else {
        pointTime.setDate(now.getDate() - i);
        labels.push(`${pointTime.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`);
      }

      const phase = (i % 24) / 24 * Math.PI * 2;
      const noise = () => (Math.random() - 0.5) * 0.12;

      let basePh = 7.45 + Math.sin(phase) * 0.35 + noise();
      let baseTemp = 28.4 + Math.sin(phase - 1.2) * 1.8 + noise();
      let baseDo = 6.2 + Math.sin(phase + 0.8) * 1.4 + noise();
      let baseTurbidity = 36 + Math.cos(phase) * 5 + noise() * 3;
      let baseTds = 525 + Math.sin(phase * 0.5) * 25 + noise() * 10;
      let baseLevel = 94 + Math.cos(phase * 0.3) * 2 + noise() * 1.5;

      series.ph.push(Number(basePh.toFixed(2)));
      series.temperature.push(Number(baseTemp.toFixed(1)));
      series.do.push(Number(Math.max(3.2, baseDo).toFixed(2)));
      series.turbidity.push(Number(Math.max(10, baseTurbidity).toFixed(1)));
      series.tds.push(Math.round(baseTds));
      series.waterLevel.push(Number(baseLevel.toFixed(1)));
    }

    return { labels, series };
  },

  // Operational Incident Logs
  alerts: [
    {
      id: 'alt-101',
      pondId: 'pond-2',
      pondName: 'Intensive Pond B-2',
      parameter: 'temperature',
      paramName: 'Water Temperature',
      value: '31.8 °C',
      type: 'warning',
      title: 'Elevated Daytime Water Temperature',
      message: 'Water temperature in Pond B-2 reached 31.8 °C (upper safe limit: 30.5 °C). High heat indexes risk suppressing shrimp appetite.',
      actionTaken: 'Action: Supplemental paddlewheels automatically engaged.',
      timestamp: new Date(Date.now() - 35 * 60 * 1000),
      isResolved: false
    },
    {
      id: 'alt-102',
      pondId: 'pond-1',
      pondName: 'Biofloc Tank A-1',
      parameter: 'do',
      paramName: 'Dissolved Oxygen (DO)',
      value: '4.4 mg/L',
      type: 'warning',
      title: 'Predawn DO Approaching Warning Boundary',
      message: 'Dissolved oxygen dipped to 4.4 mg/L at 04:30 AM due to dense nocturnal biofloc microbial respiration.',
      actionTaken: 'Action: Backup aeration blower automatically engaged.',
      timestamp: new Date(Date.now() - 2.8 * 3600 * 1000),
      isResolved: true
    },
    {
      id: 'alt-103',
      pondId: 'pond-1',
      pondName: 'Biofloc Tank A-1',
      parameter: 'waterLevel',
      paramName: 'Water Level',
      value: '94.2 cm',
      type: 'info',
      title: 'Bottom Siphoning & Refill Sequence Complete',
      message: 'Water level restored to nominal depth of 94.2 cm following routine fecal sediment siphoning.',
      actionTaken: 'Action: Inlet solenoid shutoff valve successfully closed.',
      timestamp: new Date(Date.now() - 6.5 * 3600 * 1000),
      isResolved: true
    }
  ],

  // Aquaculture Best Practice Standards (FAO & Global Standards)
  guidelines: [
    {
      id: 'guide-ph',
      title: 'Water pH Management (FAO Aquaculture Spec)',
      paramKey: 'ph',
      badge: 'Target: 7.0 - 8.2 pH',
      summary: 'Acid-base equilibrium in pond water regulates chemical toxicity and toxic un-ionized ammonia (NH3) ratio.',
      details: [
        'Optimal range for intensive fish and shrimp culture: 7.0 - 8.2 pH.',
        'Maximum diurnal fluctuation should not exceed 0.5 units within a 24-hour cycle.',
        'pH < 6.5 compromises gill mucus layers and drastically impairs oxygen uptake.',
        'pH > 8.8 accelerates ammonium conversion into toxic free ammonia gas.'
      ],
      sop: 'Action: Broadcast agricultural dolomite (15-20 g/m³) when pH dips. Introduce fresh water circulation if pH spikes.'
    },
    {
      id: 'guide-do',
      title: 'Dissolved Oxygen Protocol (Critical Limiting Factor)',
      paramKey: 'do',
      badge: 'Target: > 5.5 mg/L',
      summary: 'The single most critical parameter governing aquatic survival, biofloc health, and growth rates.',
      details: [
        'Safe minimum threshold for commercial finfish and shrimp is 5.0 mg/L.',
        'Below 3.5 mg/L, feeding stops and animals surface to gasp for atmospheric oxygen (piping).',
        'Biofloc nitrifying bacteria demand continuous, high oxygen saturation around the clock.',
        'Peak oxygen depletion occurs during predawn hours (03:00 - 05:30 AM).'
      ],
      sop: 'Action: Paddlewheel aerators and blowers must operate continuously at full capacity overnight.'
    },
    {
      id: 'guide-temp',
      title: 'Water Temperature Control',
      paramKey: 'temperature',
      badge: 'Target: 27.5 - 30.5 °C',
      summary: 'Directly dictates metabolic rate, feed assimilation efficiency, and oxygen solubility.',
      details: [
        'Ideal tropical aquaculture temperature spans between 27.5°C and 30.5°C.',
        'Each 1°C increase raises cellular metabolism and elevates animal oxygen consumption by ~10%.',
        'Temperatures < 25°C reduce digestion speed by up to 50%, risking dangerous uneaten feed decay.'
      ],
      sop: 'Action: Install shade netting to mitigate peak solar radiation and adjust feeding schedules during cold snaps.'
    },
    {
      id: 'guide-turbidity',
      title: 'Turbidity & Biofloc Density',
      paramKey: 'turbidity',
      badge: 'Target: 25 - 60 NTU',
      summary: 'Measures equilibrium between beneficial biofloc aggregates, natural phytoplankton, and sediment.',
      details: [
        'Ideal biofloc turbidity: 25 - 60 NTU (Secchi disk visibility of 25-35 cm).',
        'Inorganic silt turbidity is harmful because particles adhere to gill filaments.',
        'Green-brown biological turbidity provides nutritious natural live feed and stabilizes water temperatures.'
      ],
      sop: 'Action: Siphon benthic pond sludge every 2 days to purge accumulated organic detritus.'
    },
    {
      id: 'guide-tds',
      title: 'Total Dissolved Solids (TDS & Osmoregulation)',
      paramKey: 'tds',
      badge: 'Target: 350 - 700 ppm',
      summary: 'Concentration of dissolved mineral ions necessary to preserve internal osmotic balance.',
      details: [
        'Optimal freshwater biofloc concentration: 350 - 700 ppm.',
        'Sudden TDS spikes signal overfeeding or failure of microbial biofloc waste digestion.',
        'Deficient TDS causes osmotic stress, depleting internal metabolic energy reserves.'
      ],
      sop: 'Action: Monitor Feed Conversion Ratio (FCR) strictly and execute a 15% water exchange if TDS exceeds 850 ppm.'
    },
    {
      id: 'guide-waterlevel',
      title: 'Pond Water Depth & Freeboard Stability',
      paramKey: 'waterLevel',
      badge: 'Target: 85 - 105 cm',
      summary: 'Sustains optimal water volume to buffer diurnal temperature swings and prevent overcrowding.',
      details: [
        'Standard pond water depth for circular high-density tanks: 85 - 105 cm.',
        'Rapid water loss increases stocking density and induces rapid temperature fluctuations.',
        'Overflow spillways must be fitted with stainless steel wire mesh to prevent stock escape.'
      ],
      sop: 'Action: Ensure automatic refill valves are active and inspect radar depth sensors during each technician shift change.'
    }
  ]
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = MockData;
}
