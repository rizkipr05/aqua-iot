/**
 * Aqua Guardian - Aquarium IoT Telemetry Fallback Data
 * Aligned with ESP32 + ESP32-S3, DS18B20, Turbidity, BH1750, Float Switch,
 * Servo Motor Fish Feeder, TJC Serial Touch Screen, and OV2640 Camera Module.
 */

const MockData = {
  hardwareComponents: [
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
  ],

  // Master Sensor Instrument Definitions (4 Environmental Monitoring Sensors)
  parameters: {
    temperature: {
      id: 'temperature',
      name: 'Water Temp',
      englishName: 'DS18B20 Water Temperature',
      unit: '°C',
      decimals: 1,
      iconKey: 'temperature',
      hardwareCode: 'DS18B20-1WIRE-IP68',
      description:
        'Waterproof DS18B20 1-Wire digital temperature sensor measuring aquarium thermal stability via ESP32 GPIO.',
      threshold: {
        minCritical: 20.0,
        minWarning: 24.0,
        targetMin: 25.0,
        targetMax: 28.0,
        maxWarning: 30.0,
        maxCritical: 33.0
      },
      optimalText: '25.0 - 28.0 °C',
      dangerAdviceLow:
        'Cold water alert (<24.0°C). Inspect aquarium heater thermostat and reduce automatic feeder portion.',
      dangerAdviceHigh:
        'High water temperature (>30.0°C). Increase surface agitation, verify ambient room cooling, and reduce tank lighting.'
    },
    turbidity: {
      id: 'turbidity',
      name: 'Turbidity',
      englishName: 'Analog / Industrial Turbidity',
      unit: 'NTU',
      decimals: 1,
      iconKey: 'turbidity',
      hardwareCode: 'TURB-ANALOG-IND-ADC',
      description:
        'Analog/Industrial-grade optical turbidity probe reading suspended particulates and aquarium water clarity on ESP32 ADC.',
      threshold: {
        minCritical: 0.0,
        minWarning: 0.0,
        targetMin: 0.0,
        targetMax: 15.0,
        maxWarning: 25.0,
        maxCritical: 45.0
      },
      optimalText: '0 - 15 NTU',
      dangerAdviceLow: 'Water clarity is within optimal aquarium range.',
      dangerAdviceHigh:
        'Elevated turbidity (>25 NTU). Rinse mechanical filter sponge, trim servo feeder portion, and schedule a 20% water change.'
    },
    light: {
      id: 'light',
      name: 'Ambient Light',
      englishName: 'BH1750 Ambient Light',
      unit: 'lux',
      decimals: 0,
      iconKey: 'light',
      hardwareCode: 'BH1750-I2C-LUX',
      description:
        'BH1750 digital I2C ambient light sensor tracking photoperiod illumination around the aquarium enclosure.',
      threshold: {
        minCritical: 0.0,
        minWarning: 50.0,
        targetMin: 150.0,
        targetMax: 800.0,
        maxWarning: 1500.0,
        maxCritical: 2500.0
      },
      optimalText: '150 - 800 lux',
      dangerAdviceLow:
        'Low ambient light (<50 lux). Check aquarium overhead light timer or daytime photoperiod schedule.',
      dangerAdviceHigh:
        'Excessive ambient illumination (>1500 lux). High light exposure risks rapid algae growth; adjust shading or LED intensity.'
    },
    waterLevel: {
      id: 'waterLevel',
      name: 'Water Level',
      englishName: 'Float Switch Level',
      unit: 'state',
      decimals: 0,
      iconKey: 'waterLevel',
      hardwareCode: 'FLOAT-SW-DIGITAL-GPIO',
      description:
        'Float switch water level sensor connected to ESP32 digital input (1 = Normal operating waterline, 0 = Low water alert).',
      threshold: {
        minCritical: 0.5,
        minWarning: 0.5,
        targetMin: 0.8,
        targetMax: 1.0,
        maxWarning: 1.0,
        maxCritical: 1.0
      },
      optimalText: '1 (Normal)',
      dangerAdviceLow:
        'Float switch triggered (0 / Low Water)! Check aquarium evaporation loss or filter tubing leaks and top up dechlorinated water.',
      dangerAdviceHigh: 'Water level switch reading out of nominal range.'
    }
  },

  // Aquarium Units
  ponds: [
    {
      id: 'pond-1',
      name: 'Main Display Aquarium',
      type: 'Community Freshwater (Neon & Rasbora)',
      doc: 'Day 48 (Active Cycle)',
      capacity: '180 Liters (0.18 m³)',
      population: '28 Fish',
      biomass: 'Servo Feeder: 2x/day (90°)',
      aeratorStatus: 'Servo Feeder Ready · TJC HMI Synced',
      location: 'Living Room — Enclosure #1',
      sensorHardware: 'ESP32 (MQTT) + ESP32-S3 (OV2640 HTTP)',
      currentData: {
        temperature: 26.4,
        turbidity: 6.8,
        light: 420,
        waterLevel: 1,
        lastUpdated: new Date()
      },
      deltas: {
        temperature: '+0.2',
        turbidity: '-0.4',
        light: '+18',
        waterLevel: '+0'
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
      aeratorStatus: 'Servo Feeder Ready · TJC HMI Synced',
      location: 'Studio Corner — Enclosure #2',
      sensorHardware: 'ESP32 (Wi-Fi/MQTT) + ESP32-S3 (OV2640)',
      currentData: {
        temperature: 25.8,
        turbidity: 4.5,
        light: 680,
        waterLevel: 1,
        lastUpdated: new Date()
      },
      deltas: {
        temperature: '+0.1',
        turbidity: '+0.3',
        light: '+42',
        waterLevel: '+0'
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
      aeratorStatus: 'Servo Feeder Standby · TJC HMI Synced',
      location: 'Indoor Rack — Enclosure #3',
      sensorHardware: 'ESP32 + ESP32-S3 OV2640 Node #3',
      currentData: {
        temperature: 27.2,
        turbidity: 9.2,
        light: 260,
        waterLevel: 1,
        lastUpdated: new Date()
      },
      deltas: {
        temperature: '-0.1',
        turbidity: '+0.5',
        light: '-12',
        waterLevel: '+0'
      }
    }
  ],

  feederEvents: [
    {
      id: 1,
      pondId: 'pond-1',
      pondName: 'Main Display Aquarium',
      portionGrams: 5,
      servoAngle: 90,
      triggerSource: 'schedule',
      status: 'completed',
      triggeredAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString()
    }
  ],

  cameraSnapshots: [],

  // Time-Series Generator for Interactive Historical Charts
  getHistoricalData(pondId, timeRange = '24h') {
    const pointsCount = timeRange === '1h' ? 12 : timeRange === '24h' ? 24 : timeRange === '7d' ? 7 : 30;
    const labels = [];
    const series = {
      temperature: [],
      turbidity: [],
      light: [],
      waterLevel: []
    };

    const now = new Date();
    const basePond = this.ponds.find(p => p.id === pondId) || this.ponds[0];
    const baseTemp = basePond ? basePond.currentData.temperature : 26.4;
    const baseTurb = basePond ? basePond.currentData.turbidity : 6.8;
    const baseLight = basePond ? basePond.currentData.light : 420;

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
      const noise = () => (Math.random() - 0.5) * 0.2;

      const tempVal = baseTemp + Math.sin(phase - 1.2) * 0.9 + noise();
      const turbVal = Math.max(1.0, baseTurb + Math.cos(phase) * 2.1 + noise() * 2);
      const lightVal = Math.max(20, Math.round(baseLight + Math.sin(phase) * 140 + noise() * 50));

      series.temperature.push(Number(tempVal.toFixed(1)));
      series.turbidity.push(Number(turbVal.toFixed(1)));
      series.light.push(lightVal);
      series.waterLevel.push(1);
    }

    return { labels, series };
  },

  // Operational Incident Logs
  alerts: [
    {
      id: 'alt-101',
      pondId: 'pond-2',
      pondName: 'Planted Aquascape Tank',
      parameter: 'light',
      paramName: 'Ambient Light',
      value: '1620 lux',
      type: 'warning',
      title: 'High Ambient Light Exposure (BH1750)',
      message:
        'BH1750 ambient light sensor on Planted Aquascape Tank measured 1620 lux (warning limit: 1500 lux). Direct afternoon glare increases algae risk.',
      actionTaken: 'Action: Notification pushed via MQTT to TJC Serial Touch Screen.',
      timestamp: new Date(Date.now() - 35 * 60 * 1000),
      isResolved: false
    },
    {
      id: 'alt-102',
      pondId: 'pond-1',
      pondName: 'Main Display Aquarium',
      parameter: 'turbidity',
      paramName: 'Turbidity',
      value: '27.4 NTU',
      type: 'warning',
      title: 'Post-Feeding Turbidity Spike',
      message:
        'Analog turbidity probe detected 27.4 NTU briefly after afternoon Servo Motor fish feeder cycle.',
      actionTaken: 'Action: Mechanical sponge filtration cleared water back to 6.8 NTU.',
      timestamp: new Date(Date.now() - 2.8 * 3600 * 1000),
      isResolved: true
    },
    {
      id: 'alt-103',
      pondId: 'pond-1',
      pondName: 'Main Display Aquarium',
      parameter: 'waterLevel',
      paramName: 'Water Level',
      value: '1 (Normal)',
      type: 'info',
      title: 'Float Switch Waterline Verified & Servo Feeder Cycle Complete',
      message:
        'Float switch confirmed normal waterline (1) and Servo Motor automatic fish feeder completed scheduled 5g dispense.',
      actionTaken: 'Action: Telemetry published via ESP32 Wi-Fi MQTT & synced to TJC HMI.',
      timestamp: new Date(Date.now() - 6.5 * 3600 * 1000),
      isResolved: true
    }
  ],

  // Aquarium Sensor & Hardware Standards
  guidelines: [
    {
      id: 'guide-temp',
      title: 'DS18B20 Water Temperature Control',
      paramKey: 'temperature',
      badge: 'Target: 25.0 - 28.0 °C',
      summary:
        'Maintains stable tropical aquarium metabolism, immune resilience, and oxygen solubility using the waterproof DS18B20 probe.',
      details: [
        'Optimal tropical aquarium range: 25.0°C – 28.0°C.',
        'Avoid sudden temperature swings exceeding ±1.5°C within a 24-hour cycle.',
        'Temperatures above 30.0°C lower dissolved oxygen capacity and stress ornamental fish.'
      ],
      sop: 'Action: Verify inline heater thermostat and check DS18B20 probe placement away from direct heater exhaust.'
    },
    {
      id: 'guide-turbidity',
      title: 'Turbidity & Water Clarity (Analog/Industrial Sensor)',
      paramKey: 'turbidity',
      badge: 'Target: 0 - 15 NTU',
      summary:
        'Monitors suspended particulates, uneaten fish feed, and filter efficiency via the analog/industrial-grade turbidity sensor.',
      details: [
        'Clear display aquarium water typically measures between 0 – 15 NTU.',
        'Values above 25 NTU indicate overfeeding, mechanical filter clogging, or bacterial bloom.',
        'Calibrate baseline clear-water voltage on the ESP32 ADC channel monthly.'
      ],
      sop: 'Action: Rinse filter media in old tank water, trim Servo Fish Feeder portions, and perform a 20% water change if >25 NTU.'
    },
    {
      id: 'guide-light',
      title: 'BH1750 Ambient Light & Photoperiod',
      paramKey: 'light',
      badge: 'Target: 150 - 800 lux',
      summary:
        'Tracks surrounding ambient illumination with the I2C BH1750 sensor to balance fish circadian rhythms and algae prevention.',
      details: [
        'Healthy ambient light window during active photoperiod: 150 – 800 lux.',
        'Consistent 8–10 hour daily photoperiod keeps aquatic flora healthy without triggering algae blooms.',
        'Prolonged exposure >1500 lux (direct sunlight) accelerates green water algae growth.'
      ],
      sop: 'Action: Keep aquarium enclosure out of direct window glare and align Servo Feeder cycles with active lighting hours.'
    },
    {
      id: 'guide-waterlevel',
      title: 'Float Switch Water Level Monitoring',
      paramKey: 'waterLevel',
      badge: 'Target: 1 (Normal)',
      summary:
        'Prevents pump dry-run and sudden water parameter shifts using the digital Float Switch mounted inside the aquarium rim.',
      details: [
        'State 1 (Normal): Float switch submerged at nominal operating waterline.',
        'State 0 (Low): Waterline dropped below float threshold due to evaporation or siphon leak.',
        'Keep float switch stem clean of calcium buildup and snail obstruction.'
      ],
      sop: 'Action: Top up evaporated volume with dechlorinated, temperature-matched water immediately whenever Float Switch reads 0.'
    }
  ]
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = MockData;
}
