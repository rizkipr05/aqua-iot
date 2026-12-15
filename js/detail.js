/**
 * Aqua Guardian - Parameter Detail View Controller
 */

const DetailView = {
  render(state) {
    this.renderTabs(state);
    this.renderHero(state);
    this.renderChart(state);
    this.renderTable(state);
  },

  renderTabs(state) {
    const container = document.getElementById('detailNavScroll');
    if (!container || !state.parameters) return;

    let html = '';
    Object.keys(state.parameters).forEach(key => {
      const p = state.parameters[key];
      const active = key === state.selectedParamId ? 'active' : '';
      const icon = Icons[p.iconKey] || Icons.temperature;

      html += `
        <button class="detail-pill-btn ${active}" onclick="App.selectDetailParameter('${key}')">
          ${icon} <span>${p.name}</span>
        </button>
      `;
    });

    Utils.setHTML(container, html);
  },

  renderHero(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    const paramKey = state.selectedParamId || 'temperature';
    const param = (state.parameters && state.parameters[paramKey]) || (state.parameters && state.parameters.temperature);
    if (!pond || !param) return;

    const val = pond.currentData[param.id];
    const evalStatus = Utils.evaluateStatus(val, param.threshold);
    const icon = Icons[param.iconKey] || Icons.temperature;

    const titleEl = document.getElementById('detailHeroTitle');
    const unitEl = document.getElementById('detailHeroUnit');
    const descEl = document.getElementById('detailHeroDesc');
    const iconEl = document.getElementById('detailHeroIcon');
    const badgeEl = document.getElementById('detailHeroBadge');
    const bigValEl = document.getElementById('detailHugeValue');
    const heroUnitTagEl = document.querySelector('.hero-unit-tag');
    const rangeEl = document.getElementById('detailHeroOptimalRange');
    const sopEl = document.getElementById('detailSopCallout');

    if (titleEl) titleEl.textContent = `${param.name} (${param.englishName})`;
    if (unitEl) unitEl.textContent = `Sensor Hardware: ${param.hardwareCode} • ESP32 Wi-Fi / MQTT`;
    if (descEl) descEl.textContent = param.description;
    if (iconEl) Utils.setHTML(iconEl, icon);
    if (badgeEl) {
      badgeEl.className = `status-badge ${evalStatus.badgeClass}`;
      badgeEl.textContent = evalStatus.label;
    }
    if (bigValEl) {
      bigValEl.textContent = param.id === 'waterLevel'
        ? (Number(val) >= 1 ? '1 (Normal)' : '0 (Low)')
        : Utils.formatNumber(val, param.decimals);
    }
    if (heroUnitTagEl) heroUnitTagEl.textContent = param.id === 'waterLevel' ? 'float' : param.unit;
    if (rangeEl) rangeEl.textContent = param.optimalText;

    if (sopEl) {
      if (evalStatus.status === 'normal') {
        sopEl.className = 'hero-sop-box normal-mode';
        Utils.setHTML(sopEl, `
          ${Icons.check}
          <div><strong>Standard Compliance Verified:</strong> Aquarium parameters are within optimal target boundaries. ESP32 MQTT stream and TJC HMI display are synchronized.</div>
        `);
      } else if (val < param.threshold.minWarning) {
        sopEl.className = 'hero-sop-box';
        Utils.setHTML(sopEl, `
          ${Icons.danger}
          <div><strong>Immediate Corrective Action Required:</strong> ${param.dangerAdviceLow}</div>
        `);
      } else {
        sopEl.className = 'hero-sop-box';
        Utils.setHTML(sopEl, `
          ${Icons.danger}
          <div><strong>Immediate Corrective Action Required:</strong> ${param.dangerAdviceHigh}</div>
        `);
      }
    }
  },

  renderChart(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    if (!pond) return;

    const paramKey = state.selectedParamId || 'temperature';
    const range = state.detailTimeRange || '24h';
    const cached = state.historyDataCache && state.historyDataCache[pond.id]?.[range];
    if (!cached) return;

    Charts.renderChart(
      'detailParamChart',
      cached.labels,
      cached.series,
      paramKey
    );
  },

  renderTable(state) {
    const pond = App.getCurrentPond ? App.getCurrentPond() : (state.ponds && state.ponds[0]);
    if (!pond || !state.parameters) return;

    const paramKey = state.selectedParamId || state.dashboardChartParam || 'temperature';
    const tableBody = document.getElementById('detailTableBody');
    if (!tableBody) return;

    const range = state.detailTimeRange || state.dashboardTimeRange || '24h';
    const cached = state.historyDataCache && (state.historyDataCache[pond.id]?.[range] || state.historyDataCache[pond.id]?.['24h']);
    if (!cached) return;

    const param = state.parameters[paramKey] || state.parameters.temperature;
    if (!param) return;
    const activeKey = param.id;
    let rowsHtml = '';
    const total = cached.labels.length;
    const start = Math.max(0, total - 8);

    for (let i = total - 1; i >= start; i--) {
      const time = cached.labels[i];
      const val = cached.series[activeKey][i];
      const st = Utils.evaluateStatus(val, param.threshold);
      const isDeviation = val < param.threshold.targetMin || val > param.threshold.targetMax;
      const valText = activeKey === 'waterLevel'
        ? (Number(val) >= 1 ? '1 (Normal)' : '0 (Low)')
        : `${Utils.formatNumber(val, param.decimals)} ${param.unit}`;

      rowsHtml += `
        <tr>
          <td><span style="font-family: var(--font-mono); color: var(--text-secondary);">${time}</span></td>
          <td><strong style="font-family: var(--font-mono);">${valText}</strong></td>
          <td><span class="status-badge ${st.badgeClass}">${st.label}</span></td>
          <td>
            <span style="color: ${isDeviation ? 'var(--status-warning)' : 'var(--status-normal)'}; font-weight: 600; font-size: 0.8rem;">
              ${isDeviation ? 'Target Deviation' : 'Optimal Compliance'}
            </span>
          </td>
        </tr>
      `;
    }

    Utils.setHTML(tableBody, rowsHtml);
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DetailView;
}
