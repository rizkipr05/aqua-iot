/**
 * Aqua Guardian - Farm Incidents & Alerts Controller
 */

const AlertsView = {
  render(state) {
    this.renderMetrics(state);
    this.renderList(state);
  },

  renderMetrics(state) {
    const alerts = state.alerts || [];
    const warnings = alerts.filter(a => a.type === 'warning').length;
    const unresolved = alerts.filter(a => !a.isResolved).length;
    const resolved = alerts.filter(a => a.isResolved).length;

    const mWarn = document.getElementById('metricActiveWarnings');
    const mUnres = document.getElementById('metricUnresolved');
    const mTotal = document.getElementById('metricTotalRecords');
    const mResolved = document.getElementById('metricResolvedToday');

    if (mWarn) mWarn.textContent = warnings;
    if (mUnres) mUnres.textContent = unresolved;
    if (mTotal) mTotal.textContent = alerts.length;
    if (mResolved) mResolved.textContent = resolved;

    // Update count pills on filter chips
    const pillAll = document.getElementById('filterCountAll');
    const pillUnres = document.getElementById('filterCountUnresolved');
    const pillWarn = document.getElementById('filterCountWarning');

    if (pillAll) pillAll.textContent = alerts.length;
    if (pillUnres) pillUnres.textContent = unresolved;
    if (pillWarn) pillWarn.textContent = warnings;
  },

  renderList(state) {
    const container = document.getElementById('farmAlertsStack');
    if (!container) return;

    let filtered = state.alerts || [];
    if (state.alertsFilter === 'warning') {
      filtered = filtered.filter(a => a.type === 'warning');
    } else if (state.alertsFilter === 'unresolved') {
      filtered = filtered.filter(a => !a.isResolved);
    }

    if (filtered.length === 0) {
      Utils.setHTML(container, `
        <div style="text-align: center; padding: 48px 20px; background: var(--bg-surface); border: 1px dashed var(--border-strong); border-radius: var(--radius-md);">
          <div style="color: var(--status-normal); margin-bottom: 10px;">${Icons.check}</div>
          <h4 style="font-size: 0.95rem; color: var(--text-main); margin-bottom: 4px;">No Incidents Match Selected Filter</h4>
          <p style="font-size: 0.8rem; color: var(--text-muted);">All parameters within this category are operating within standard parameters.</p>
        </div>
      `);
      return;
    }

    let html = '';
    filtered.forEach(alert => {
      const isWarn = alert.type === 'warning';
      const tagClass = isWarn ? 'tag-warning' : 'tag-info';

      html += `
        <div class="incident-card ${alert.type} ${alert.isResolved ? 'resolved' : ''}">
          <div class="incident-header">
            <div class="incident-title-block">
              <div class="incident-tag-row">
                <span class="incident-tag ${tagClass}">
                  ${isWarn ? Icons.warning : Icons.alerts} ${isWarn ? 'Parameter Warning' : 'Operational Log'}
                </span>
                <span class="incident-pond-badge">${alert.pondName}</span>
              </div>
              <h4 class="incident-name">${alert.title}</h4>
            </div>
            <span class="incident-timestamp">${Utils.formatDateTime(alert.timestamp)}</span>
          </div>

          <p class="incident-desc">${alert.message}</p>

          <div class="incident-meta-strip">
            <span>Parameter: <strong>${alert.paramName}</strong></span>
            <span>Recorded Value: <strong>${alert.value}</strong></span>
            <span>Trigger Level: <strong>${isWarn ? 'Warning Threshold Exceeded' : 'Informational Sequence'}</strong></span>
          </div>

          <div class="incident-footer">
            <div class="incident-action-log">
              ${Icons.check} <span>${alert.actionTaken}</span>
            </div>
            <button class="btn btn-outline btn-sm" onclick="AlertsView.toggleResolve('${alert.id}')">
              ${alert.isResolved ? 'Reopen Incident' : 'Mark Resolved'}
            </button>
          </div>
        </div>
      `;
    });

    Utils.setHTML(container, html);
  },

  async toggleResolve(alertId) {
    const alert = (App.data.alerts || []).find(a => a.id === alertId);
    if (!alert) return;

    const nextVal = !alert.isResolved;
    if (App.data.backendConnected && typeof Api !== 'undefined') {
      try {
        const res = await Api.updateAlert(alertId, { isResolved: nextVal });
        if (res && res.alert) {
          const idx = App.data.alerts.findIndex(a => a.id === alertId);
          if (idx >= 0) App.data.alerts[idx] = res.alert;
        } else {
          alert.isResolved = nextVal;
        }
        App.setData({ alerts: App.data.alerts }, () => {
          App.showToast(nextVal ? 'Incident resolved in SQLite' : 'Incident reopened in SQLite');
        });
        return;
      } catch (err) {
        App.showToast(`Failed to update incident: ${err.message}`);
        return;
      }
    }

    alert.isResolved = nextVal;
    App.setData({ alerts: App.data.alerts }, () => {
      App.showToast(alert.isResolved ? 'Incident marked as resolved' : 'Incident reopened');
    });
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = AlertsView;
}
