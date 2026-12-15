/**
 * Aqua Guardian - Telemetry & Aquaculture Calculation Utilities
 * Full English localization for global enterprise IoT monitoring.
 */

const Utils = {
  formatNumber(value, decimals = 1) {
    if (value === null || value === undefined || isNaN(value)) return '--';
    return Number(value).toFixed(decimals);
  },

  formatTime(date = new Date()) {
    const d = new Date(date);
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
  },

  formatDate(date = new Date()) {
    const d = new Date(date);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  },

  formatDateTime(date = new Date()) {
    return `${this.formatDate(date)}, ${this.formatTime(date)}`;
  },

  // Evaluate sensor thresholds against international aquaculture standards
  evaluateStatus(value, threshold) {
    if (value === null || value === undefined || isNaN(value)) {
      return {
        status: 'unknown',
        label: 'Sensor Offline',
        badgeClass: 'badge-neutral',
        color: '#64748b',
        icon: Icons ? Icons.warning : '●'
      };
    }

    const { minCritical, minWarning, maxWarning, maxCritical } = threshold;

    if (value < minCritical || value > maxCritical) {
      return {
        status: 'critical',
        label: 'Critical',
        badgeClass: 'badge-critical',
        color: '#dc2626',
        icon: Icons ? Icons.danger : '▲'
      };
    }

    if (value < minWarning || value > maxWarning) {
      return {
        status: 'warning',
        label: 'Warning',
        badgeClass: 'badge-warning',
        color: '#d97706',
        icon: Icons ? Icons.warning : '▲'
      };
    }

    return {
      status: 'normal',
      label: 'Optimal',
      badgeClass: 'badge-normal',
      color: '#059669',
      icon: Icons ? Icons.check : '✔'
    };
  },

  // Calculate composite Water Quality Index (WQI)
  calculateWQI(parameters, thresholds) {
    let scoreTotal = 0;
    let count = 0;

    for (const key in parameters) {
      if (thresholds[key]) {
        const val = parameters[key];
        const t = thresholds[key];
        count++;

        if (val >= t.minWarning && val <= t.maxWarning) {
          scoreTotal += 100;
        } else if (val >= t.minCritical && val <= t.maxCritical) {
          scoreTotal += 68;
        } else {
          scoreTotal += 30;
        }
      }
    }

    if (count === 0) return { score: 0, status: 'unknown', label: 'N/A', color: '#64748b' };
    const score = Math.round(scoreTotal / count);

    let status = 'normal';
    let label = 'Optimal Quality';
    let color = '#059669';

    if (score < 50) {
      status = 'critical';
      label = 'Critical Hazard';
      color = '#dc2626';
    } else if (score < 80) {
      status = 'warning';
      label = 'Attention Required';
      color = '#d97706';
    }

    return { score, status, label, color };
  },

  // Natural fluctuation jitter for real-time telemetry simulation
  jitter(currentValue, maxDelta, minBound, maxBound) {
    const delta = (Math.random() * 2 - 1) * maxDelta;
    let nextValue = currentValue + delta;
    if (minBound !== undefined && nextValue < minBound) nextValue = minBound;
    if (maxBound !== undefined && nextValue > maxBound) nextValue = maxBound;
    return Number(nextValue.toFixed(2));
  },

  // Export records as CSV
  exportToCSV(filename, rows) {
    if (!rows || !rows.length) return;
    const separator = ',';
    const keys = Object.keys(rows[0]);
    const csvContent =
      keys.join(separator) +
      '\n' +
      rows.map(row => {
        return keys.map(k => {
          let cell = row[k] === null || row[k] === undefined ? '' : row[k];
          cell = cell instanceof Date ? cell.toLocaleString() : cell.toString().replace(/"/g, '""');
          if (cell.search(/("|,|\n)/g) >= 0) cell = `"${cell}"`;
          return cell;
        }).join(separator);
      }).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    if (link.download !== undefined) {
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', filename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  },

  // Safe DOM content replacer
  setHTML(element, htmlString) {
    if (!element) return;
    if (typeof document !== 'undefined' && document.createRange) {
      const range = document.createRange();
      const fragment = range.createContextualFragment(htmlString);
      element.replaceChildren(fragment);
    } else {
      element.textContent = htmlString;
    }
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Utils;
}
