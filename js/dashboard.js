/**
 * Aqua Guardian - Precision Editorial Dashboard View Controller
 */

const DashboardView = {
  render(state) {
    this.renderHeroDiagram(state);
    if (typeof TankFeed !== 'undefined') {
      TankFeed.init();
      TankFeed.syncFromAppState(state);
    }
    this.renderPondShowcase(state);
    this.renderPondTabs(state);
    this.renderKPIs(state);
    this.renderFarmBanner(state);
    this.renderSensorGrid(state);
    this.renderChart(state);
    this.renderHardwarePanel(state);
  },

  renderHeroDiagram(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    if (!pond || !state.parameters) return;

    const thresholds = {};
    Object.keys(state.parameters).forEach(k => {
      thresholds[k] = state.parameters[k].threshold;
    });
    const wqi = Utils.calculateWQI(pond.currentData, thresholds);

    const pondEl = document.getElementById('heroReelPond');
    const wqiEl = document.getElementById('heroReelWqi');
    const statusEl = document.getElementById('heroReelStatus');
    const nodesEl = document.getElementById('heroDiagramNodes');
    const quickLinksEl = document.getElementById('pondHeroQuickLinks');

    if (pondEl) pondEl.textContent = pond.name;
    // Assign pure score only (never duplicate "/100") with gentle pop animation
    if (wqiEl) {
      const prevScore = Number(wqiEl.textContent);
      wqiEl.textContent = wqi.score;
      if (prevScore !== wqi.score) {
        wqiEl.classList.remove('aqua-number-pop');
        void wqiEl.offsetWidth;
        wqiEl.classList.add('aqua-number-pop');
      }
    }
    if (statusEl) {
      statusEl.textContent = wqi.label;
      statusEl.style.color = wqi.color;
    }

    if (nodesEl) {
      const nodePositions = [
        { key: 'temperature', short: 'Temp', left: '50%', top: '7%' },
        { key: 'turbidity', short: 'Turb', left: '92%', top: '50%' },
        { key: 'light', short: 'Light', left: '50%', top: '93%' },
        { key: 'waterLevel', short: 'Level', left: '8%', top: '50%' }
      ];

      let nodesHtml = '';
      nodePositions.forEach((pos) => {
        const param = state.parameters[pos.key];
        if (!param) return;
        const val = pond.currentData[pos.key];
        const st = Utils.evaluateStatus(val, param.threshold);
        const formattedVal = pos.key === 'waterLevel'
          ? (Number(val) >= 1 ? 'Normal' : 'Low')
          : `${Utils.formatNumber(val, param.decimals)}${param.unit === '°C' ? '°' : (param.unit === 'lux' ? ' lx' : '')}`;
        nodesHtml += `
          <button
            type="button"
            class="ts-diagram-node"
            style="left: ${pos.left}; top: ${pos.top};"
            onclick="App.onSensorCardClick('${pos.key}')"
          >
            <span class="ts-diagram-node__dot" style="background-color: ${st.color};"></span>
            <span class="ts-diagram-node__name">${pos.short}</span>
            <span class="ts-diagram-node__val">${formattedVal}</span>
          </button>
        `;
      });
      Utils.setHTML(nodesEl, nodesHtml);
    }

    if (quickLinksEl && state.ponds) {
      let linksHtml = '';
      state.ponds.forEach((p, idx) => {
        const active = p.id === state.selectedPondId;
        linksHtml += `
          <button
            type="button"
            class="ts-hero__quick-link ${active ? 'is-active' : ''}"
            onclick="App.selectPond('${p.id}')"
          >0${idx + 1} ${p.name}</button>
        `;
      });
      Utils.setHTML(quickLinksEl, linksHtml);
    }
  },

  getPondArtworkSvg(index) {
    if (index === 0) {
      return `
        <svg viewBox="0 0 640 400" fill="none" preserveAspectRatio="xMidYMid slice">
          <path class="aqua-wave-path-1" d="M-40 120 Q120 96 280 120 T680 116 L680 400 L-40 400 Z" fill="rgba(255,255,255,0.08)"/>
          <circle cx="480" cy="180" r="170" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>
          <circle cx="480" cy="180" r="110" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
          <g class="aqua-plant-sway" fill="rgba(167,243,208,0.24)">
            <path d="M90 400 C80 330 105 280 86 220 C112 275 114 335 104 400 Z"/>
            <path d="M120 400 C130 340 116 295 134 245 C144 295 138 345 132 400 Z"/>
          </g>
          <g class="tank-svg-fish" fill="rgba(255,255,255,0.52)">
            <path d="M220 200 C252 174 298 178 320 200 C298 222 252 226 220 200 Z"/>
            <polygon points="222,200 198,183 198,217"/>
            <circle cx="298" cy="196" r="3" fill="#09203f"/>
          </g>
          <g class="tank-svg-fish--reverse" fill="rgba(147,210,255,0.48)">
            <path d="M490 250 C464 230 428 234 410 250 C428 266 464 270 490 250 Z"/>
            <polygon points="488,250 508,236 508,264"/>
          </g>
          <g fill="rgba(255,255,255,0.48)">
            <circle class="tank-svg-bubble" cx="156" cy="230" r="6"/>
            <circle class="tank-svg-bubble--2" cx="174" cy="190" r="4"/>
            <circle class="tank-svg-bubble" cx="448" cy="160" r="5"/>
          </g>
        </svg>
      `;
    }
    if (index === 1) {
      return `
        <svg viewBox="0 0 520 325" fill="none" preserveAspectRatio="xMidYMid slice">
          <path class="aqua-wave-path-2" d="M-20 96 Q120 74 260 98 T540 94 L540 325 L-20 325 Z" fill="rgba(56,189,248,0.12)"/>
          <g class="aqua-plant-sway" fill="rgba(110,231,183,0.28)">
            <path d="M64 325 C56 265 76 220 60 172 C84 218 86 268 78 325 Z"/>
            <path d="M92 325 C102 275 88 232 106 188 C116 234 110 278 104 325 Z"/>
            <path d="M416 325 C408 268 426 222 412 178 C434 220 436 270 428 325 Z"/>
          </g>
          <g class="tank-svg-fish" fill="rgba(110,231,183,0.72)">
            <path d="M180 165 C202 150 232 152 248 165 C232 178 202 180 180 165 Z"/>
            <polygon points="182,165 166,154 166,176"/>
          </g>
          <g class="tank-svg-fish--reverse" fill="rgba(125,211,252,0.72)">
            <path d="M360 132 C340 120 314 122 300 132 C314 142 340 144 360 132 Z"/>
            <polygon points="358,132 372,123 372,141"/>
          </g>
          <g fill="rgba(186,230,253,0.55)">
            <circle class="tank-svg-bubble" cx="270" cy="210" r="5"/>
            <circle class="tank-svg-bubble--2" cx="284" cy="180" r="3.5"/>
          </g>
        </svg>
      `;
    }
    return `
      <svg viewBox="0 0 640 400" fill="none" preserveAspectRatio="xMidYMid slice">
        <path class="aqua-wave-path-1" d="M-40 125 Q140 98 320 126 T680 122 L680 400 L-40 400 Z" fill="rgba(0,76,214,0.08)"/>
        <circle cx="190" cy="200" r="140" stroke="rgba(0,76,214,0.22)" stroke-width="1.5"/>
        <circle cx="190" cy="200" r="95" stroke="rgba(0,76,214,0.30)" stroke-width="1.5"/>
        <g class="tank-svg-fish" fill="rgba(0,76,214,0.34)">
          <path d="M350 185 C376 166 414 169 432 185 C414 201 376 204 350 185 Z"/>
          <polygon points="352,185 332,172 332,198"/>
        </g>
        <g fill="rgba(255,255,255,0.68)" stroke="rgba(0,76,214,0.35)" stroke-width="1.2">
          <circle class="tank-svg-bubble" cx="190" cy="260" r="7"/>
          <circle class="tank-svg-bubble--2" cx="206" cy="220" r="5"/>
          <circle class="tank-svg-bubble" cx="176" cy="180" r="4"/>
        </g>
      </svg>
    `;
  },

  renderPondShowcase(state) {
    const container = document.getElementById('pondShowcaseGrid');
    if (!container || !state.ponds || !state.parameters) return;

    const thresholds = {};
    Object.keys(state.parameters).forEach(k => {
      thresholds[k] = state.parameters[k].threshold;
    });

    const themes = [
      'ts-pond-item__thumb--cobalt',
      'ts-pond-item__thumb--charcoal',
      'ts-pond-item__thumb--mist'
    ];

    let html = '';
    state.ponds.forEach((pond, idx) => {
      const isActive = pond.id === state.selectedPondId;
      const num = String(idx + 1).padStart(2, '0');
      const themeClass = themes[idx % themes.length];
      const wqi = Utils.calculateWQI(pond.currentData, thresholds);
      const capShort = pond.capacity ? (pond.capacity.match(/\(([^)]+)\)/)?.[1] || pond.capacity) : '';
      const tempVal = Utils.formatNumber(pond.currentData.temperature, 1);
      const turbVal = Utils.formatNumber(pond.currentData.turbidity, 1);
      const lightVal = Utils.formatNumber(pond.currentData.light, 0);
      const lvlLabel = Number(pond.currentData.waterLevel) >= 1 ? 'OK' : 'LOW';

      html += `
        <button type="button" class="ts-pond-item ${isActive ? 'is-active' : ''}" onclick="App.selectPond('${pond.id}')">
          <div class="ts-pond-item__thumb ${themeClass}">
            <div class="ts-pond-item__art" aria-hidden="true">
              ${this.getPondArtworkSvg(idx)}
            </div>
            <div class="ts-pond-item__thumb-top">
              <span class="ts-pond-item__index">${num} / ${pond.location}</span>
              <span class="ts-pond-item__active-pill">ACTIVE</span>
            </div>
            <div class="ts-pond-item__thumb-bottom">
              <div class="ts-pond-item__wqi">${wqi.score}<small>/100 WQI</small></div>
              <div class="ts-pond-item__mini-stats">
                <span>${tempVal}°C</span>
                <span>${turbVal} NTU</span>
                <span>${lightVal} lx</span>
                <span>Lvl ${lvlLabel}</span>
              </div>
            </div>
          </div>
          <div class="ts-pond-item__info">
            <div>
              <div class="ts-pond-item__meta">${pond.doc} · ${capShort} · ${pond.biomass}</div>
              <h3 class="ts-pond-item__name">${pond.name}</h3>
              <p class="ts-pond-item__sub">${pond.type}</p>
            </div>
            <span class="arrow-capsule" aria-hidden="true">
              <svg class="arrow-capsule__mark" width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <line x1="1" y1="5" x2="14" y2="5"></line>
                <polyline points="10 1 14 5 10 9"></polyline>
              </svg>
            </span>
          </div>
        </button>
      `;
    });

    Utils.setHTML(container, html);
  },

  renderPondTabs(state) {
    const container = document.getElementById('pondEditorialTabs');
    if (!container || !state.ponds) return;

    let html = '';
    state.ponds.forEach((pond) => {
      const isActive = pond.id === state.selectedPondId;
      html += `
        <button
          type="button"
          class="ts-pond-pill ${isActive ? 'is-active' : ''}"
          role="tab"
          aria-selected="${isActive ? 'true' : 'false'}"
          onclick="App.selectPond('${pond.id}')"
        >${pond.name}</button>
      `;
    });
    Utils.setHTML(container, html);
  },

  renderKPIs(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    if (!pond) return;

    const container = document.getElementById('operationalKpiGrid');
    if (!container) return;

    const unreadAlerts = (state.alerts || []).filter(a => !a.isResolved).length;
    const aeratorShort = String(pond.aeratorStatus || '').split('(')[0].trim();
    const biomassParts = String(pond.biomass || '').split('(');
    const biomassMain = biomassParts[0].trim();
    const hasCvCount = pond.detectedFishCount !== null && pond.detectedFishCount !== undefined;
    const baseSub = biomassParts[1] ? biomassParts[1].replace(')', '').trim() : pond.population;
    const biomassSub = hasCvCount
      ? `${pond.detectedFishCount} Fish (OV2640 CV)`
      : baseSub;

    const kpiHtml = `
      <div class="ts-kpi-card">
        <span class="ts-kpi-card__label">Culture Day</span>
        <span class="ts-kpi-card__value">${pond.doc}</span>
        <span class="ts-kpi-card__sub">${pond.capacity}</span>
      </div>

      <div class="ts-kpi-card">
        <span class="ts-kpi-card__label">Aeration</span>
        <span class="ts-kpi-card__value" style="color: var(--status-normal);">${aeratorShort}</span>
        <span class="ts-kpi-card__sub">Auto Control</span>
      </div>

      <div class="ts-kpi-card">
        <span class="ts-kpi-card__label">Biomass</span>
        <span class="ts-kpi-card__value">${biomassMain}</span>
        <span class="ts-kpi-card__sub">${biomassSub}</span>
      </div>

      <div class="ts-kpi-card">
        <span class="ts-kpi-card__label">Alarms</span>
        <span class="ts-kpi-card__value" style="color: ${unreadAlerts > 0 ? 'var(--status-warning)' : 'var(--status-normal)'};">
          ${unreadAlerts > 0 ? unreadAlerts + ' Unresolved' : 'All Clear'}
        </span>
        <span class="ts-kpi-card__sub">${(state.alerts || []).length} Logged Events</span>
      </div>
    `;

    Utils.setHTML(container, kpiHtml);
  },

  renderFarmBanner(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    if (!pond) return;

    const thresholds = {};
    Object.keys(state.parameters || {}).forEach(k => {
      thresholds[k] = state.parameters[k].threshold;
    });
    const wqi = Utils.calculateWQI(pond.currentData, thresholds);

    const activeLabel = document.getElementById('activePondLabel');
    const locEl = document.getElementById('bannerPondLocation');
    const typeEl = document.getElementById('bannerPondType');
    const devEl = document.getElementById('bannerPondDevice');

    if (activeLabel) activeLabel.textContent = pond.name;
    if (locEl) Utils.setHTML(locEl, `<span>${pond.location}</span>`);
    if (typeEl) Utils.setHTML(typeEl, `<span>Species: <strong>${pond.type}</strong></span>`);
    if (devEl) Utils.setHTML(devEl, `<span>${pond.sensorHardware}</span>`);

    const gradeEl = document.getElementById('wqiGradeTitle');
    const barEl = document.getElementById('wqiScaleBar');
    const numEl = document.getElementById('wqiNumValue');

    if (gradeEl) {
      gradeEl.textContent = wqi.label;
      gradeEl.style.color = wqi.color;
    }
    if (barEl) {
      barEl.style.width = `${wqi.score}%`;
      barEl.style.backgroundColor = wqi.color;
    }
    if (numEl) numEl.textContent = wqi.score;
  },

  renderSensorGrid(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    const container = document.getElementById('sensorInstrumentsGrid');
    if (!container || !pond || !state.parameters) return;

    let html = '';

    Object.keys(state.parameters).forEach((key, idx) => {
      const param = state.parameters[key];
      const val = pond.currentData[key];
      const evalStatus = Utils.evaluateStatus(val, param.threshold);
      const isSelected = state.dashboardChartParam === key;
      const delta = pond.deltas ? pond.deltas[key] : '+0.00';
      const isUp = delta.startsWith('+');
      const num = String(idx + 1).padStart(2, '0');

      const minBound = param.threshold.minCritical;
      const maxBound = param.threshold.maxCritical;
      const span = Math.max(0.001, maxBound - minBound);
      const safeMinPct = Math.max(0, Math.min(100, Math.round(((param.threshold.targetMin - minBound) / span) * 100)));
      const safeMaxPct = Math.max(safeMinPct, Math.min(100, Math.round(((param.threshold.targetMax - minBound) / span) * 100)));
      const currentPct = Math.max(0, Math.min(100, Math.round(((val - minBound) / span) * 100)));
      const displayVal = key === 'waterLevel'
        ? (Number(val) >= 1 ? '1 (Normal)' : '0 (Low)')
        : Utils.formatNumber(val, param.decimals);
      const displayUnit = key === 'waterLevel' ? 'float' : param.unit;

      html += `
        <div class="ts-sensor-row ${isSelected ? 'active-selected' : ''}" onclick="App.onSensorCardClick('${key}')">
          <span class="ts-sensor-row__idx">${num}</span>

          <div class="ts-sensor-row__ident">
            <span class="ts-sensor-row__name">${param.name}</span>
            <span class="ts-sensor-row__hw">${param.hardwareCode}</span>
          </div>

          <div class="ts-sensor-row__val-col">
            <span class="reading-number" id="val-${key}">${displayVal}</span>
            <span class="reading-unit-tag">${displayUnit}</span>
            <span class="ts-sensor-row__delta ${isUp ? 'is-up' : ''}">(${delta})</span>
          </div>

          <div class="ts-sensor-row__gauge">
            <div class="ts-sensor-row__gauge-top">
              <span class="ts-sensor-row__target">Target ${param.optimalText}</span>
              <span class="ts-sensor-row__status" style="color: ${evalStatus.color};">
                <span class="ts-sensor-row__status-dot" style="background-color: ${evalStatus.color};"></span>
                ${evalStatus.label}
              </span>
            </div>
            <div class="gauge-track">
              <div class="gauge-safe-band" style="left: ${safeMinPct}%; width: ${safeMaxPct - safeMinPct}%;"></div>
              <div class="gauge-pin-pointer" style="left: ${currentPct}%; background-color: ${evalStatus.color};"></div>
            </div>
          </div>

          <div class="ts-sensor-row__capsule">
            <span class="arrow-capsule" aria-hidden="true">
              <svg class="arrow-capsule__mark" width="16" height="10" viewBox="0 0 16 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <line x1="1" y1="5" x2="14" y2="5"></line>
                <polyline points="10 1 14 5 10 9"></polyline>
              </svg>
            </span>
          </div>
        </div>
      `;
    });

    Utils.setHTML(container, html);
  },

  updateLiveValuesOnly(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    if (!pond || !state.parameters) return;

    this.renderHeroDiagram(state);
    if (typeof TankFeed !== 'undefined') {
      TankFeed.syncFromAppState(state);
    }
    this.renderPondShowcase(state);
    this.renderFarmBanner(state);

    Object.keys(state.parameters).forEach(key => {
      const val = pond.currentData[key];
      const param = state.parameters[key];
      const el = document.getElementById(`val-${key}`);
      if (el) {
        el.textContent = key === 'waterLevel'
          ? (Number(val) >= 1 ? '1 (Normal)' : '0 (Low)')
          : Utils.formatNumber(val, param.decimals);
        el.classList.add('value-flash');
        setTimeout(() => el.classList.remove('value-flash'), 400);
      }
    });
  },

  renderChart(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    if (!pond) return;

    const range = state.dashboardTimeRange || '24h';
    const cached = state.historyDataCache && state.historyDataCache[pond.id]?.[range];
    if (!cached) return;

    Charts.renderChart(
      'dashboardMainChart',
      cached.labels,
      cached.series,
      state.dashboardChartParam
    );

    const activeParam = state.parameters[state.dashboardChartParam];
    const heading = document.getElementById('dashboardChartHeading');
    if (heading && activeParam) {
      Utils.setHTML(heading, `<span>Historical Telemetry: ${activeParam.name} vs Target Standards</span>`);
    }

    const stats = Charts.getStatistics(cached.series[state.dashboardChartParam], activeParam ? activeParam.decimals : 1);
    const minEl = document.getElementById('statMin');
    const maxEl = document.getElementById('statMax');
    const avgEl = document.getElementById('statAvg');
    const curEl = document.getElementById('statCur');

    if (minEl && activeParam) minEl.textContent = `${stats.min} ${activeParam.unit}`;
    if (maxEl && activeParam) maxEl.textContent = `${stats.max} ${activeParam.unit}`;
    if (avgEl && activeParam) avgEl.textContent = `${stats.avg} ${activeParam.unit}`;
    if (curEl && activeParam) curEl.textContent = `${stats.current} ${activeParam.unit}`;
  },

  renderHardwarePanel(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);

    // 1. Feeder Log List
    const feederListEl = document.getElementById('feederLogList');
    if (feederListEl) {
      const events = (state.feederEvents || []).filter(ev => !pond || ev.pondId === pond.id).slice(0, 4);
      if (events.length === 0) {
        Utils.setHTML(feederListEl, '<div class="control-help">No servo feeding events logged for this aquarium yet.</div>');
      } else {
        const html = events.map(ev => `
          <div class="control-toggle-row" style="padding: 8px 0;">
            <div class="control-text-col">
              <span class="control-name" style="font-size: 0.84rem;">${ev.portionGrams}g · Servo ${ev.servoAngle}°</span>
              <span class="control-help">Source: ${ev.triggerSource}</span>
            </div>
            <span class="control-help" style="font-family: var(--font-mono);">${Utils.formatTime(ev.triggeredAt)}</span>
          </div>
        `).join('');
        Utils.setHTML(feederListEl, html);
      }
    }

    // 2. OV2640 Camera Snapshot Preview
    const camImgEl = document.getElementById('cameraSnapshotPreview');
    const camMetaEl = document.getElementById('cameraSnapshotMeta');
    if (camImgEl && pond) {
      const snap = (state.cameraSnapshots || []).find(s => s.pondId === pond.id);
      if (snap && snap.imageDataUrl) {
        camImgEl.src = snap.imageDataUrl;
        camImgEl.alt = `OV2640 snapshot for ${pond.name}`;
        if (camMetaEl) {
          camMetaEl.textContent = `${snap.controller} · ${snap.cameraModule} · ${snap.resolution} · ${Utils.formatTime(snap.capturedAt)}`;
        }
      } else if (camMetaEl) {
        camMetaEl.textContent = 'ESP32-S3 · OV2640 · Awaiting HTTP image upload';
      }
    }
    if (typeof TankFeed !== 'undefined') {
      TankFeed.syncFromAppState(state);
    }

    // 3. 16-Component System Architecture Grid
    const hwGridEl = document.getElementById('hardwareComponentsGrid');
    if (hwGridEl && state.hardwareComponents) {
      const html = state.hardwareComponents.map(cat => `
        <div class="settings-card" style="padding: 18px;">
          <div class="settings-card-header" style="margin-bottom: 10px;">
            <h4 class="settings-card-title" style="font-size: 0.92rem;">${cat.category}</h4>
          </div>
          <ul style="list-style: none; padding: 0; margin: 0; display: grid; gap: 8px;">
            ${cat.items.map(item => `
              <li style="display: flex; flex-direction: column; gap: 2px; font-size: 0.82rem;">
                <strong>${item.id}. ${item.name}</strong>
                <span class="control-help">${item.role}</span>
              </li>
            `).join('')}
          </ul>
        </div>
      `).join('');
      Utils.setHTML(hwGridEl, html);
    }
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DashboardView;
}
