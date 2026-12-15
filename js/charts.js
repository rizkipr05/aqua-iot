/**
 * Aqua Guardian - Industrial Chart Controller
 * English telemetry curves with reference threshold boundaries.
 */

const Charts = {
  instances: {},

  colorPalette: {
    temperature: { border: '#ea580c', bg: 'rgba(234, 88, 12, 0.08)', name: 'Water Temp (°C)' },
    turbidity: { border: '#0d9488', bg: 'rgba(13, 148, 136, 0.08)', name: 'Turbidity (NTU)' },
    light: { border: '#004cd6', bg: 'rgba(0, 76, 214, 0.12)', name: 'Ambient Light (lux)' },
    waterLevel: { border: '#0284c7', bg: 'rgba(2, 132, 199, 0.08)', name: 'Float Switch (state)' }
  },

  renderChart(canvasId, labels, seriesData, currentParam = 'temperature') {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    const ctx = canvas.getContext('2d');
    const paramsSource = (typeof App !== 'undefined' && App.data && App.data.parameters && App.data.parameters[currentParam])
      ? App.data.parameters
      : (typeof MockData !== 'undefined' ? MockData.parameters : {});
    const paramMeta = paramsSource[currentParam] || paramsSource.temperature || { name: currentParam, unit: '', threshold: null };
    const colorInfo = this.colorPalette[currentParam] || this.colorPalette.temperature;
    const dataPoints = seriesData[currentParam] || [];

    if (typeof Chart !== 'undefined') {
      if (this.instances[canvasId]) {
        this.instances[canvasId].destroy();
      }

      const gradient = ctx.createLinearGradient(0, 0, 0, 300);
      gradient.addColorStop(0, colorInfo.bg);
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0.0)');

      const datasets = [
        {
          label: `${paramMeta.name} (${paramMeta.unit})`,
          data: dataPoints,
          borderColor: colorInfo.border,
          borderWidth: 2,
          pointBackgroundColor: colorInfo.border,
          pointBorderColor: '#ffffff',
          pointBorderWidth: 1.5,
          pointRadius: dataPoints.length > 20 ? 2.5 : 4,
          pointHoverRadius: 6,
          stepped: currentParam === 'waterLevel',
          tension: currentParam === 'waterLevel' ? 0 : 0.3,
          fill: true,
          backgroundColor: gradient,
          order: 1
        }
      ];

      // Add target safe boundary lines
      if (paramMeta.threshold && dataPoints.length > 0) {
        const minTarget = paramMeta.threshold.targetMin || paramMeta.threshold.minWarning;
        const maxTarget = paramMeta.threshold.targetMax || paramMeta.threshold.maxWarning;

        datasets.push({
          label: `Lower Target Boundary (${minTarget} ${paramMeta.unit})`,
          data: new Array(dataPoints.length).fill(minTarget),
          borderColor: 'rgba(217, 119, 6, 0.7)',
          borderWidth: 1.5,
          borderDash: [5, 4],
          pointRadius: 0,
          fill: false,
          order: 2
        });

        datasets.push({
          label: `Upper Target Boundary (${maxTarget} ${paramMeta.unit})`,
          data: new Array(dataPoints.length).fill(maxTarget),
          borderColor: 'rgba(220, 38, 38, 0.7)',
          borderWidth: 1.5,
          borderDash: [5, 4],
          pointRadius: 0,
          fill: false,
          order: 3
        });
      }

      const config = {
        type: 'line',
        data: {
          labels: labels,
          datasets: datasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: {
            mode: 'index',
            intersect: false
          },
          plugins: {
            legend: {
              display: false
            },
            tooltip: {
              backgroundColor: '#09203f',
              titleColor: '#ffffff',
              titleFont: { weight: '600', size: 12, family: "'Inter', sans-serif" },
              bodyColor: '#dbeafe',
              bodyFont: { size: 12, family: "'Inter', sans-serif" },
              padding: 12,
              boxPadding: 4,
              borderColor: '#163761',
              borderWidth: 1,
              cornerRadius: 10,
              callbacks: {
                label: function (context) {
                  return ` ${context.dataset.label}: ${context.parsed.y} ${paramMeta.unit}`;
                }
              }
            }
          },
          animation: {
            duration: 300
          },
          scales: {
            x: {
              grid: {
                color: 'rgba(9, 32, 63, 0.10)',
                drawBorder: false
              },
              ticks: {
                color: '#133a6b',
                font: { size: 11, family: "'Inter', sans-serif" },
                maxRotation: 0,
                autoSkip: true,
                maxTicksLimit: 8
              }
            },
            y: {
              suggestedMin: currentParam === 'waterLevel'
                ? 0
                : (paramMeta.threshold ? Math.max(0, Number((paramMeta.threshold.minCritical * 0.95).toFixed(1))) : undefined),
              suggestedMax: currentParam === 'waterLevel'
                ? 1.2
                : (paramMeta.threshold ? Number((paramMeta.threshold.maxCritical * 1.05).toFixed(1)) : undefined),
              grid: {
                color: 'rgba(9, 32, 63, 0.10)',
                drawBorder: false
              },
              ticks: {
                color: '#133a6b',
                font: { size: 11, family: "'Inter', sans-serif" }
              }
            }
          }
        }
      };

      this.instances[canvasId] = new Chart(ctx, config);
      return this.instances[canvasId];
    } else {
      this.renderSvgFallback(canvas, labels, dataPoints, colorInfo, paramMeta);
    }
  },

  getStatistics(dataPoints, decimals = 1) {
    if (!dataPoints || !dataPoints.length) {
      return { min: 0, max: 0, avg: 0, current: 0 };
    }
    const min = Math.min(...dataPoints);
    const max = Math.max(...dataPoints);
    const sum = dataPoints.reduce((acc, curr) => acc + curr, 0);
    const avg = sum / dataPoints.length;
    const current = dataPoints[dataPoints.length - 1];

    return {
      min: Utils.formatNumber(min, decimals),
      max: Utils.formatNumber(max, decimals),
      avg: Utils.formatNumber(avg, decimals),
      current: Utils.formatNumber(current, decimals)
    };
  },

  renderSvgFallback(canvas, labels, dataPoints, colorInfo, paramMeta) {
    const parent = canvas.parentElement;
    if (!parent || !dataPoints.length) return;

    const minVal = Math.min(...dataPoints) * 0.95;
    const maxVal = Math.max(...dataPoints) * 1.05;
    const range = maxVal - minVal || 1;
    const width = 600;
    const height = 260;
    const padding = 30;

    const points = dataPoints.map((val, idx) => {
      const ratio = dataPoints.length > 1 ? idx / (dataPoints.length - 1) : 0.5;
      const x = padding + ratio * (width - padding * 2);
      const y = height - padding - ((val - minVal) / range) * (height - padding * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');

    const svgHtml = `
      <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:100%;">
        <line x1="${padding}" y1="${height - padding}" x2="${width - padding}" y2="${height - padding}" stroke="#8fc1f2" stroke-width="1"/>
        <polyline fill="none" stroke="${colorInfo.border}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${points}" />
      </svg>
    `;

    canvas.style.display = 'none';
    let fallback = parent.querySelector('.svg-chart-container');
    if (!fallback) {
      fallback = document.createElement('div');
      fallback.className = 'svg-chart-container';
      fallback.style.width = '100%';
      fallback.style.height = '100%';
      parent.appendChild(fallback);
    }
    Utils.setHTML(fallback, svgHtml);
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Charts;
}
