/**
 * Aqua Guardian - Main Application Coordinator & State Store
 * Integrated with SQLite REST API backend (with offline MockData fallback).
 */

const App = {
  data: {
    activeTab: 'dashboard', // 'dashboard' | 'detail' | 'alerts' | 'guide' | 'settings'
    selectedPondId: 'pond-1',
    selectedParamId: 'temperature',
    dashboardChartParam: 'temperature',
    dashboardTimeRange: '24h',
    detailTimeRange: '24h',
    liveSimulation: true,
    simulationSpeed: 3500, // ms
    lastSyncTime: new Date(),
    alertsFilter: 'all', // 'all' | 'warning' | 'unresolved'
    ponds: typeof MockData !== 'undefined' ? MockData.ponds : [],
    parameters: typeof MockData !== 'undefined' ? MockData.parameters : {},
    alerts: typeof MockData !== 'undefined' ? MockData.alerts : [],
    guidelines: typeof MockData !== 'undefined' ? MockData.guidelines : [],
    hardwareComponents: typeof MockData !== 'undefined' ? MockData.hardwareComponents : [],
    feederEvents: typeof MockData !== 'undefined' ? MockData.feederEvents : [],
    cameraSnapshots: typeof MockData !== 'undefined' ? MockData.cameraSnapshots : [],
    settings: {},
    historyDataCache: {},
    isSamplingModalOpen: false,
    backendConnected: false,
    isTicking: false
  },

  timerId: null,

  async onLoad() {
    this.initAquariumAtmosphere();
    this.bindEvents();
    await this.loadFromBackend();
    this.render();
    this.startSimulation();
  },

  initAquariumAtmosphere() {
    if (document.querySelector('.aqua-ambient-layer')) return;

    const layer = document.createElement('div');
    layer.className = 'aqua-ambient-layer';
    layer.setAttribute('aria-hidden', 'true');

    const bubblesHtml = Array.from({ length: 18 }, () => '<span class="aqua-bubble"></span>').join('');
    const fishSvg = (cls) => `
      <svg class="aqua-fish ${cls}" viewBox="0 0 96 48" fill="none">
        <path d="M24 24 C42 8 70 10 88 24 C70 38 42 40 24 24 Z" fill="currentColor"/>
        <polygon class="aqua-fish__tail" points="26,24 4,10 10,24 4,38" fill="currentColor"/>
        <path d="M50 11 C58 3 66 5 64 13 Z" fill="currentColor" fill-opacity="0.78"/>
        <circle cx="74" cy="21" r="2.8" fill="#ffffff"/>
      </svg>
    `;

    Utils.setHTML(layer, `
      <div class="aqua-caustics"></div>
      <div class="aqua-bubbles">${bubblesHtml}</div>
      <div class="aqua-fish-layer">
        ${fishSvg('aqua-fish--1')}
        ${fishSvg('aqua-fish--2')}
        ${fishSvg('aqua-fish--3')}
        ${fishSvg('aqua-fish--4')}
        ${fishSvg('aqua-fish--5')}
        ${fishSvg('aqua-fish--6')}
      </div>
    `);
    document.body.prepend(layer);

    // Populate glowing bioluminescent sparkles inside dark ocean sections
    document.querySelectorAll('.aqua-sparkles').forEach((container) => {
      if (container.childElementCount > 0) return;
      const dots = Array.from({ length: 18 }, (_, i) => {
        const left = (i * 19 + 7) % 96;
        const top = (i * 23 + 11) % 90;
        const dur = (5 + (i % 5) * 1.4).toFixed(1);
        const del = ((i % 6) * 0.8).toFixed(1);
        return `<span class="aqua-sparkle" style="left:${left}%;top:${top}%;--sdur:${dur}s;--sdel:${del}s;"></span>`;
      }).join('');
      Utils.setHTML(container, dots);
    });

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'aqua-motion-toggle';
    toggleBtn.id = 'aquaMotionToggleBtn';
    Utils.setHTML(toggleBtn, '<span class="aqua-motion-toggle__dot" aria-hidden="true"></span><span id="aquaMotionToggleText">Pause Tank Motion</span>');
    toggleBtn.addEventListener('click', () => {
      const paused = document.body.classList.toggle('aqua-motion-paused');
      const labelEl = document.getElementById('aquaMotionToggleText');
      if (labelEl) {
        labelEl.textContent = paused ? 'Play Tank Motion' : 'Pause Tank Motion';
      }
    });
    document.body.appendChild(toggleBtn);

    // Kinetic rotating telemetry text highlight in Hero
    const kineticEl = document.getElementById('heroKineticText');
    const prefersReduced = typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (kineticEl && !prefersReduced && !this._kineticTimer) {
      const phrases = [
        'DS18B20 Thermal Watch · Optimal 25.0–28.0 °C',
        'Optical Turbidity Clarity · Target < 5.0 NTU',
        'BH1750 Reef Photoperiod · 300–1200 lux',
        'Float Switch & Servo Feeder · Auto-Guard Ready'
      ];
      let idx = 0;
      this._kineticTimer = setInterval(() => {
        if (document.body.classList.contains('aqua-motion-paused')) return;
        idx = (idx + 1) % phrases.length;
        kineticEl.classList.add('is-switching');
        setTimeout(() => {
          kineticEl.textContent = phrases[idx];
          kineticEl.classList.remove('is-switching');
        }, 320);
      }, 3400);
    }
  },

  initScrollReveals() {
    const prefersReduced = typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof IntersectionObserver === 'undefined') return;

    const selectors = [
      '.ts-section-head',
      '.ts-pond-item',
      '.ts-sensor-row',
      '.ts-stat-col',
      '.incident-card',
      '.incident-metric-card',
      '.sop-article-card',
      '.settings-card',
      '.chart-card-container'
    ];
    const targets = document.querySelectorAll(selectors.join(','));
    if (!targets.length) return;

    if (!this._revealObserver) {
      this._revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-revealed');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.06, rootMargin: '0px 0px -24px 0px' });
    }

    targets.forEach((el, idx) => {
      if (el.dataset.aquaRevealBound) return;
      el.dataset.aquaRevealBound = '1';
      el.classList.add('aqua-reveal-ready');
      el.style.transitionDelay = `${Math.min((idx % 6) * 55, 275)}ms`;
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.96) {
        requestAnimationFrame(() => el.classList.add('is-revealed'));
      } else {
        this._revealObserver.observe(el);
      }
    });

    // Highlight active depth rail node as sections scroll into view
    const railSections = document.querySelectorAll('.aqua-rail-section');
    if (railSections.length && !this._railObserver) {
      this._railObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          entry.target.classList.toggle('is-rail-active', entry.isIntersecting);
        });
      }, { threshold: 0.22 });
      railSections.forEach(sec => this._railObserver.observe(sec));
    }
  },

  setData(partialState, callback) {
    Object.assign(this.data, partialState);
    this.render();
    if (typeof callback === 'function') {
      callback();
    }
  },

  async loadFromBackend() {
    if (typeof Api === 'undefined') {
      this.initHistoryCache();
      this.updateGatewayStatusBadge(false);
      return;
    }

    try {
      const bootstrap = await Api.getBootstrap();
      const ponds = bootstrap.ponds && bootstrap.ponds.length ? bootstrap.ponds : this.data.ponds;
      const settings = bootstrap.settings || {};

      let selectedPondId = settings.selectedPondId || this.data.selectedPondId;
      if (!ponds.some(p => p.id === selectedPondId) && ponds.length > 0) {
        selectedPondId = ponds[0].id;
      }

      const liveSimulation = typeof settings.liveSimulation === 'boolean'
        ? settings.liveSimulation
        : this.data.liveSimulation;
      const simulationSpeed = Number(settings.simulationSpeed) || this.data.simulationSpeed;

      Object.assign(this.data, {
        backendConnected: true,
        ponds,
        parameters: bootstrap.parameters || this.data.parameters,
        alerts: bootstrap.alerts || this.data.alerts,
        guidelines: bootstrap.guidelines || this.data.guidelines,
        hardwareComponents: bootstrap.hardwareComponents || this.data.hardwareComponents,
        feederEvents: bootstrap.feederEvents || this.data.feederEvents,
        cameraSnapshots: bootstrap.cameraSnapshots || this.data.cameraSnapshots,
        settings,
        selectedPondId,
        liveSimulation,
        simulationSpeed,
        lastSyncTime: bootstrap.serverTime ? new Date(bootstrap.serverTime) : new Date()
      });

      this.populatePondSelector();
      this.syncSettingsControls();
      this.updateGatewayStatusBadge(true);

      await Promise.all([
        this.loadPondHistory(selectedPondId, this.data.dashboardTimeRange),
        this.data.detailTimeRange !== this.data.dashboardTimeRange
          ? this.loadPondHistory(selectedPondId, this.data.detailTimeRange)
          : Promise.resolve()
      ]);
    } catch (err) {
      console.warn('[Aqua Guardian] Backend unavailable, using offline MockData fallback:', err);
      this.data.backendConnected = false;
      this.initHistoryCache();
      this.populatePondSelector();
      this.updateGatewayStatusBadge(false);
      this.showToast('SQLite backend offline — using local simulation');
    }
  },

  updateGatewayStatusBadge(isConnected) {
    const statusEl = document.getElementById('gatewayStatusText');
    if (statusEl) {
      statusEl.textContent = isConnected
        ? 'ESP32 Wi-Fi / MQTT Online'
        : 'Offline Fallback Mode';
    }
  },

  populatePondSelector() {
    const pondSelect = document.getElementById('farmSelectInput');
    if (!pondSelect || !this.data.ponds || !this.data.ponds.length) return;

    const fragment = document.createDocumentFragment();
    this.data.ponds.forEach(pond => {
      const opt = document.createElement('option');
      opt.value = pond.id;
      const capMatch = pond.capacity ? pond.capacity.match(/\(([^)]+)\)/) : null;
      const capShort = capMatch ? capMatch[1] : pond.capacity;
      const speciesShort = pond.type ? pond.type.split('(')[0].trim() : '';
      opt.textContent = `${pond.name} (${speciesShort}${capShort ? ' • ' + capShort : ''})`;
      fragment.appendChild(opt);
    });
    pondSelect.replaceChildren(fragment);
    pondSelect.value = this.data.selectedPondId;
  },

  syncSettingsControls() {
    const s = this.data.settings || {};
    const toggleMap = {
      simulationToggle: this.data.liveSimulation,
      mqttTelemetryToggle: s.mqttTelemetryEnabled,
      httpImageUploadToggle: s.httpImageUploadEnabled,
      tjcHmiSyncToggle: s.tjcHmiSyncEnabled,
      autoFeederToggle: s.autoFeederEnabled,
      lowLevelAlertToggle: s.lowLevelAlertEnabled
    };

    Object.entries(toggleMap).forEach(([id, val]) => {
      const el = document.getElementById(id);
      if (el && typeof val === 'boolean') {
        el.checked = val;
      }
    });

    const speed = Number(this.data.simulationSpeed) || 3500;
    document.querySelectorAll('.cadence-btn').forEach(btn => {
      const labelMatch = speed === 1500 ? '1.5s' : speed === 3500 ? '3.5s' : '8.0s';
      btn.classList.toggle('active', btn.textContent.includes(labelMatch));
    });
  },

  async loadPondHistory(pondId, range = '24h') {
    if (!pondId) return null;
    if (!this.data.historyDataCache[pondId]) {
      this.data.historyDataCache[pondId] = {};
    }

    if (this.data.backendConnected && typeof Api !== 'undefined') {
      try {
        const hist = await Api.getHistory(pondId, range);
        this.data.historyDataCache[pondId][range] = hist;
        return hist;
      } catch (err) {
        console.warn(`[Aqua Guardian] Failed to fetch history (${pondId}, ${range}):`, err);
      }
    }

    if (typeof MockData !== 'undefined') {
      const fallback = MockData.getHistoricalData(pondId, range);
      this.data.historyDataCache[pondId][range] = fallback;
      return fallback;
    }
    return null;
  },

  initHistoryCache() {
    if (typeof MockData === 'undefined') return;
    this.data.ponds.forEach(pond => {
      this.data.historyDataCache[pond.id] = {
        '1h': MockData.getHistoricalData(pond.id, '1h'),
        '24h': MockData.getHistoricalData(pond.id, '24h'),
        '7d': MockData.getHistoricalData(pond.id, '7d'),
        '30d': MockData.getHistoricalData(pond.id, '30d')
      };
    });
  },

  getCurrentPond() {
    return this.data.ponds.find(p => p.id === this.data.selectedPondId) || this.data.ponds[0];
  },

  replacePondInState(updatedPond) {
    if (!updatedPond) return;
    const idx = this.data.ponds.findIndex(p => p.id === updatedPond.id);
    if (idx >= 0) {
      this.data.ponds[idx] = updatedPond;
    }
  },

  bindEvents() {
    // Floating Tsukuru Header Scroll State
    const tsHeader = document.getElementById('tsHeader');
    if (tsHeader) {
      const updateHeaderScroll = () => {
        tsHeader.classList.toggle('is-scrolled', window.scrollY > 48);
      };
      window.addEventListener('scroll', updateHeaderScroll, { passive: true });
      updateHeaderScroll();
    }

    // Mobile Drawer Menu Toggle
    const mobileMenuBtn = document.getElementById('mobileMenuToggleBtn');
    const mobileDrawer = document.getElementById('mobileNavDrawer');
    if (mobileMenuBtn && mobileDrawer) {
      mobileMenuBtn.addEventListener('click', () => {
        const isOpen = mobileDrawer.classList.toggle('is-open');
        mobileMenuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        mobileMenuBtn.textContent = isOpen ? 'Close' : 'Menu';
      });
      mobileDrawer.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
          mobileDrawer.classList.remove('is-open');
          mobileMenuBtn.setAttribute('aria-expanded', 'false');
          mobileMenuBtn.textContent = 'Menu';
        });
      });
    }

    // Tab Navigation
    document.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const tab = e.currentTarget.getAttribute('data-tab');
        this.switchTab(tab);
      });
    });

    // Operations Hub Tabs (Incidents / Standards / Node & SQLite)
    document.querySelectorAll('[data-ops-tab]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const opsTab = e.currentTarget.getAttribute('data-ops-tab');
        this.switchOpsTab(opsTab);
      });
    });

    // Header / Drawer Jump Links to Operations Sub-Panels
    document.querySelectorAll('[data-jump-ops]').forEach(link => {
      link.addEventListener('click', () => {
        const opsTab = link.getAttribute('data-jump-ops');
        this.switchOpsTab(opsTab);
      });
    });

    // Pond Dropdown Selector
    const pondSelect = document.getElementById('farmSelectInput');
    if (pondSelect) {
      pondSelect.addEventListener('change', async (e) => {
        await this.selectPond(e.target.value);
      });
    }

    // IoT Telemetry Stream Toggle
    const simToggle = document.getElementById('simulationToggle');
    if (simToggle) {
      simToggle.addEventListener('change', async (e) => {
        const isEnabled = e.target.checked;
        await this.persistSetting('liveSimulation', isEnabled);
        this.setData({ liveSimulation: isEnabled });
        if (isEnabled) {
          this.startSimulation();
          this.showToast('Telemetry data stream resumed');
        } else {
          this.stopSimulation();
          this.showToast('Telemetry stream paused');
        }
      });
    }

    // Node Settings Checkboxes
    const settingToggleIds = [
      ['mqttTelemetryToggle', 'mqttTelemetryEnabled', 'MQTT communication interface'],
      ['httpImageUploadToggle', 'httpImageUploadEnabled', 'ESP32-S3 HTTP image upload'],
      ['tjcHmiSyncToggle', 'tjcHmiSyncEnabled', 'TJC Serial Touch Screen sync'],
      ['autoFeederToggle', 'autoFeederEnabled', 'Servo automatic fish feeder'],
      ['lowLevelAlertToggle', 'lowLevelAlertEnabled', 'Float switch low-level alarm']
    ];
    settingToggleIds.forEach(([elId, settingKey, label]) => {
      const el = document.getElementById(elId);
      if (el) {
        el.addEventListener('change', async (e) => {
          const checked = e.target.checked;
          await this.persistSetting(settingKey, checked);
          this.showToast(`${label} ${checked ? 'enabled' : 'disabled'}`);
        });
      }
    });

    // Timeframe selector for Dashboard Chart
    document.querySelectorAll('.dashboard-time-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const range = e.currentTarget.getAttribute('data-range');
        document.querySelectorAll('.dashboard-time-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
        this.data.dashboardTimeRange = range;
        this.data.detailTimeRange = range;
        const pond = this.getCurrentPond();
        if (pond) {
          await this.loadPondHistory(pond.id, range);
        }
        if (typeof DashboardView !== 'undefined') {
          DashboardView.renderChart(this.data);
        }
        if (typeof DetailView !== 'undefined') {
          DetailView.renderTable(this.data);
        }
      });
    });

    // Timeframe selector for Detail Chart
    document.querySelectorAll('.detail-time-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const range = e.currentTarget.getAttribute('data-range');
        document.querySelectorAll('.detail-time-btn').forEach(b => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
        this.data.detailTimeRange = range;
        const pond = this.getCurrentPond();
        if (pond) {
          await this.loadPondHistory(pond.id, range);
        }
        if (typeof DetailView !== 'undefined') {
          DetailView.renderChart(this.data);
          DetailView.renderTable(this.data);
        }
      });
    });

    // Parameter Chip selector on Dashboard
    document.querySelectorAll('.chart-param-chip').forEach(chip => {
      chip.addEventListener('click', (e) => {
        const param = e.currentTarget.getAttribute('data-param');
        document.querySelectorAll('.chart-param-chip').forEach(c => c.classList.remove('active'));
        e.currentTarget.classList.add('active');
        this.setData({ dashboardChartParam: param, selectedParamId: param }, () => {
          if (typeof DashboardView !== 'undefined') {
            DashboardView.renderChart(this.data);
          }
          if (typeof DetailView !== 'undefined') {
            DetailView.renderTable(this.data);
          }
        });
      });
    });

    // Manual Refresh Button
    const refreshBtn = document.getElementById('manualSyncBtn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        refreshBtn.classList.add('refresh-spin');
        await this.triggerSingleSimulationTick();
        this.showToast('Telemetry data synchronized to SQLite');
        setTimeout(() => refreshBtn.classList.remove('refresh-spin'), 600);
      });
    }

    // Export CSV Button
    const exportBtn = document.getElementById('exportCsvBtn');
    if (exportBtn) {
      exportBtn.addEventListener('click', () => {
        this.exportCurrentPondHistory();
      });
    }

    // Open Manual Sampling Modal
    const openSamplingBtn = document.getElementById('openSamplingModalBtn');
    if (openSamplingBtn) {
      openSamplingBtn.addEventListener('click', () => {
        this.openSamplingModal();
      });
    }

    // Close Manual Sampling Modal (button, backdrop, or Escape key)
    const closeSamplingBtn = document.getElementById('closeSamplingModalBtn');
    if (closeSamplingBtn) {
      closeSamplingBtn.addEventListener('click', () => {
        this.closeSamplingModal();
      });
    }
    const samplingModalEl = document.getElementById('samplingModal');
    if (samplingModalEl) {
      samplingModalEl.addEventListener('click', (e) => {
        if (e.target === samplingModalEl) {
          this.closeSamplingModal();
        }
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.data.isSamplingModalOpen) {
        this.closeSamplingModal();
      }
    });

    // Submit Manual Sampling Form
    const submitSamplingForm = document.getElementById('manualSamplingForm');
    if (submitSamplingForm) {
      submitSamplingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        await this.submitManualSampling();
      });
    }

    // Servo Motor Fish Feeder trigger button
    const triggerFeederBtn = document.getElementById('triggerFeederBtn');
    if (triggerFeederBtn) {
      triggerFeederBtn.addEventListener('click', () => {
        this.triggerFeederNow();
      });
    }

    // OV2640 Camera HTTP Snapshot Capture button
    const captureCamBtn = document.getElementById('captureSnapshotBtn');
    if (captureCamBtn) {
      captureCamBtn.addEventListener('click', () => {
        this.captureCameraSnapshot();
      });
    }

    // Accessible Telemetry Ticker Pause / Play Toggle (WCAG 2.2.2)
    const tickerPauseBtn = document.getElementById('tickerPauseBtn');
    const flowSection = document.getElementById('flow-light');
    if (tickerPauseBtn && flowSection) {
      tickerPauseBtn.addEventListener('click', () => {
        const isPaused = flowSection.classList.toggle('is-paused');
        tickerPauseBtn.textContent = isPaused ? 'Play' : 'Pause';
        tickerPauseBtn.setAttribute(
          'aria-label',
          isPaused ? 'Play live telemetry ticker' : 'Pause live telemetry ticker'
        );
      });
    }
  },

  async persistSetting(key, value) {
    this.data.settings = { ...this.data.settings, [key]: value };
    if (this.data.backendConnected && typeof Api !== 'undefined') {
      try {
        const res = await Api.updateSettings({ [key]: value });
        if (res && res.settings) {
          this.data.settings = res.settings;
        }
      } catch (err) {
        console.warn(`[Aqua Guardian] Failed to persist setting ${key}:`, err);
      }
    }
  },

  switchTab(tabName) {
    if (this.data.activeTab === tabName) return;
    this.setData({ activeTab: tabName }, () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      this.refreshActiveCharts();
    });
  },

  switchOpsTab(opsTab) {
    const panels = ['incidents', 'standards', 'settings'];
    if (!panels.includes(opsTab)) return;

    document.querySelectorAll('[data-ops-tab]').forEach(btn => {
      const isMatch = btn.getAttribute('data-ops-tab') === opsTab;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    panels.forEach(name => {
      const panel = document.getElementById(`ops-panel-${name}`);
      if (panel) {
        panel.classList.toggle('hidden', name !== opsTab);
      }
    });
  },

  selectDetailParameter(paramId) {
    this.setData({
      selectedParamId: paramId,
      activeTab: 'detail'
    }, () => {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (typeof DetailView !== 'undefined') {
        DetailView.render(this.data);
      }
    });
  },

  async selectPond(pondId) {
    if (!pondId || this.data.selectedPondId === pondId) return;
    this.data.selectedPondId = pondId;

    const pondSelect = document.getElementById('farmSelectInput');
    if (pondSelect) pondSelect.value = pondId;

    if (this.data.backendConnected && typeof Api !== 'undefined') {
      Api.updateSettings({ selectedPondId: pondId }).catch(err => {
        console.warn('[Aqua Guardian] Could not persist selectedPondId:', err);
      });
    }
    await this.loadPondHistory(pondId, this.data.dashboardTimeRange);
    this.render();
    this.refreshActiveCharts();
    this.showToast(`Switched to ${this.getCurrentPond().name}`);
  },

    onSensorCardClick(paramKey) {
    this.setData({
      dashboardChartParam: paramKey,
      selectedParamId: paramKey
    }, () => {
      document.querySelectorAll('.sensor-card, .ts-sensor-row, .ts-sensor-card').forEach(c => c.classList.remove('active-selected'));
      document.querySelectorAll('.chart-param-chip').forEach(chip => {
        if (chip.getAttribute('data-param') === paramKey) {
          chip.classList.add('active');
        } else {
          chip.classList.remove('active');
        }
      });
      if (typeof DashboardView !== 'undefined') {
        DashboardView.renderChart(this.data);
      }
      if (typeof DetailView !== 'undefined') {
        DetailView.renderTable(this.data);
      }
      const analyticsEl = document.getElementById('analytics');
      if (analyticsEl) {
        analyticsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  },

  startSimulation() {
    this.stopSimulation();
    const hasLiveView = typeof DashboardView !== 'undefined' || typeof DetailView !== 'undefined';
    if (!hasLiveView) return;

    if (!this.data.liveSimulation) {
      if (this.data.backendConnected && typeof Api !== 'undefined') {
        const pollMs = Math.max(3000, Number(this.data.simulationSpeed) || 3500);
        this.hwTimerId = setInterval(() => {
          this.pollHardwareUpdates();
        }, pollMs);
      }
      return;
    }

    this.timerId = setInterval(() => {
      this.triggerSingleSimulationTick();
    }, this.data.simulationSpeed);
  },

  stopSimulation() {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.hwTimerId) {
      clearInterval(this.hwTimerId);
      this.hwTimerId = null;
    }
  },

  async pollHardwareUpdates() {
    if (this.data.isTicking || !this.data.backendConnected || typeof Api === 'undefined') return;
    this.data.isTicking = true;
    try {
      const boot = await Api.getBootstrap();
      if (!boot || !boot.ponds) return;
      this.data.ponds = boot.ponds;
      if (boot.cameraSnapshots) this.data.cameraSnapshots = boot.cameraSnapshots;
      if (boot.alerts) this.data.alerts = boot.alerts;
      if (boot.feederEvents) this.data.feederEvents = boot.feederEvents;
      this.data.lastSyncTime = new Date(boot.serverTime || Date.now());

      this.renderHeaderAndNavigation();
      if (typeof DashboardView !== 'undefined') {
        DashboardView.renderKPIs(this.data);
        DashboardView.updateLiveValuesOnly(this.data);
        DashboardView.renderHardwarePanel(this.data);
      }
      if (typeof DetailView !== 'undefined') {
        DetailView.renderHero(this.data);
        DetailView.renderTable(this.data);
      }
      const syncElem = document.getElementById('lastSyncText');
      if (syncElem) {
        syncElem.textContent = `Hardware Synced: ${Utils.formatTime(this.data.lastSyncTime)}`;
      }
    } catch (_err) {
      // Ignore transient poll errors in hardware mode
    } finally {
      this.data.isTicking = false;
    }
  },

  async triggerSingleSimulationTick() {
    if (this.data.isTicking) return;
    const pond = this.getCurrentPond();
    if (!pond) return;

    this.data.isTicking = true;
    try {
      if (this.data.backendConnected && typeof Api !== 'undefined') {
        const res = await Api.triggerTelemetryTick(pond.id);
        if (res && res.pond) {
          this.replacePondInState(res.pond);
          this.data.lastSyncTime = new Date(res.pond.currentData.lastUpdated || Date.now());
        }

        if (res && res.triggeredAlerts && res.triggeredAlerts.length > 0) {
          const alertsRes = await Api.getAlerts();
          if (alertsRes && alertsRes.alerts) {
            this.data.alerts = alertsRes.alerts;
          }
          this.renderHeaderAndNavigation();
          if (typeof DashboardView !== 'undefined') {
            DashboardView.renderKPIs(this.data);
          }
          if (typeof AlertsView !== 'undefined') {
            AlertsView.render(this.data);
          }
          this.showToast(`Alert triggered: ${res.triggeredAlerts[0].title}`);
        }

        const activeRange = this.data.activeTab === 'detail'
          ? this.data.detailTimeRange
          : this.data.dashboardTimeRange;
        if (activeRange === '1h' || activeRange === '24h') {
          await this.loadPondHistory(pond.id, activeRange);
        }
      } else {
        const cur = pond.currentData;
        cur.temperature = Utils.jitter(cur.temperature, 0.1, 20.0, 33.0);
        cur.turbidity = Utils.jitter(cur.turbidity, 0.4, 0.5, 45.0);
        cur.light = Math.round(Utils.jitter(cur.light, 18, 20, 2200));
        cur.waterLevel = Number(cur.waterLevel) >= 0.5 ? 1 : 0;
        cur.lastUpdated = new Date();
        this.data.lastSyncTime = cur.lastUpdated;
      }

      if (typeof DashboardView !== 'undefined') {
        DashboardView.updateLiveValuesOnly(this.data);
        DashboardView.renderFarmBanner(this.data);
        if (this.data.activeTab === 'dashboard') {
          DashboardView.renderChart(this.data);
        }
      }

      if (typeof DetailView !== 'undefined') {
        DetailView.renderHero(this.data);
        if (this.data.activeTab === 'detail') {
          DetailView.renderChart(this.data);
        }
        DetailView.renderTable(this.data);
      }

      const syncElem = document.getElementById('lastSyncText');
      if (syncElem) {
        syncElem.textContent = `Telemetry Synced: ${Utils.formatTime(this.data.lastSyncTime)}`;
      }
    } catch (err) {
      console.warn('[Aqua Guardian] Telemetry tick failed:', err);
    } finally {
      this.data.isTicking = false;
    }
  },

  exportCurrentPondHistory() {
    const pond = this.getCurrentPond();
    if (!pond) return;
    const range = this.data.activeTab === 'detail'
      ? (this.data.detailTimeRange || '24h')
      : (this.data.dashboardTimeRange || '24h');

    if (this.data.backendConnected && typeof Api !== 'undefined') {
      const url = Api.getExportCsvUrl(pond.id, range);
      const link = document.createElement('a');
      link.href = url;
      link.download = `AquaGuardian_${pond.id}_${range}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      this.showToast('Historical data exported from SQLite (CSV)');
      return;
    }

    const history = this.data.historyDataCache[pond.id]?.[range] || this.data.historyDataCache[pond.id]?.['24h'];
    if (!history) return;

    const rows = history.labels.map((time, idx) => ({
      Timestamp: time,
      Aquarium_Unit: pond.name,
      Temperature_C_DS18B20: history.series.temperature[idx],
      Turbidity_NTU_Analog: history.series.turbidity[idx],
      Ambient_Light_lux_BH1750: history.series.light[idx],
      Water_Level_Float_Switch: history.series.waterLevel[idx]
    }));

    Utils.exportToCSV(`AquaGuardian_${pond.id}_${Date.now()}.csv`, rows);
    this.showToast('Historical data exported (CSV)');
  },

  filterAlerts(filterType) {
    this.setData({ alertsFilter: filterType });
    document.querySelectorAll('.alert-filter-chip').forEach(btn => {
      if (btn.getAttribute('data-filter') === filterType) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  },

  openSamplingModal() {
    const modal = document.getElementById('samplingModal');
    if (modal) {
      this._prevFocusEl = document.activeElement;
      this.data.isSamplingModalOpen = true;
      modal.classList.add('open');
      const firstInput = document.getElementById('sampleTempInput');
      if (firstInput) setTimeout(() => firstInput.focus(), 50);
    }
  },

  closeSamplingModal() {
    const modal = document.getElementById('samplingModal');
    if (modal) {
      this.data.isSamplingModalOpen = false;
      modal.classList.remove('open');
      if (this._prevFocusEl && typeof this._prevFocusEl.focus === 'function') {
        this._prevFocusEl.focus();
      }
    }
  },

  async submitManualSampling() {
    const tempInput = document.getElementById('sampleTempInput');
    const turbInput = document.getElementById('sampleTurbidityInput');
    const lightInput = document.getElementById('sampleLightInput');
    const levelInput = document.getElementById('sampleLevelInput');
    const pond = this.getCurrentPond();
    if (!pond) return;

    const payload = {};
    if (tempInput && tempInput.value !== '') payload.temperature = parseFloat(tempInput.value);
    if (turbInput && turbInput.value !== '') payload.turbidity = parseFloat(turbInput.value);
    if (lightInput && lightInput.value !== '') payload.light = parseFloat(lightInput.value);
    if (levelInput && levelInput.value !== '') payload.waterLevel = parseInt(levelInput.value, 10);

    if (this.data.backendConnected && typeof Api !== 'undefined') {
      try {
        const res = await Api.submitManualSampling(pond.id, payload);
        if (res && res.pond) {
          this.replacePondInState(res.pond);
        }
        const alertsRes = await Api.getAlerts();
        if (alertsRes && alertsRes.alerts) {
          this.data.alerts = alertsRes.alerts;
        }
        await this.loadPondHistory(pond.id, this.data.dashboardTimeRange);
        if (this.data.detailTimeRange !== this.data.dashboardTimeRange) {
          await this.loadPondHistory(pond.id, this.data.detailTimeRange);
        }
        if (tempInput) tempInput.value = '';
        if (turbInput) turbInput.value = '';
        if (lightInput) lightInput.value = '';
        this.closeSamplingModal();
        this.setData({ lastSyncTime: new Date() }, () => {
          this.showToast('Sensor calibration check saved to SQLite');
          this.refreshActiveCharts();
        });
        return;
      } catch (err) {
        this.showToast(`Failed to save check: ${err.message}`);
        return;
      }
    }

    if (payload.temperature !== undefined) pond.currentData.temperature = payload.temperature;
    if (payload.turbidity !== undefined) pond.currentData.turbidity = payload.turbidity;
    if (payload.light !== undefined) pond.currentData.light = payload.light;
    if (payload.waterLevel !== undefined) pond.currentData.waterLevel = payload.waterLevel;
    if (tempInput) tempInput.value = '';
    if (turbInput) turbInput.value = '';
    if (lightInput) lightInput.value = '';
    this.closeSamplingModal();
    this.setData({ lastSyncTime: new Date() }, () => {
      this.showToast('Sensor check recorded');
      this.refreshActiveCharts();
    });
  },

  async triggerFeederNow() {
    const pond = this.getCurrentPond();
    if (!pond) return;
    const portionInput = document.getElementById('feederPortionInput');
    const portionGrams = portionInput ? Number(portionInput.value) || 5 : 5;
    const servoAngle = Number(this.data.settings?.feederServoAngle) || 90;

    if (typeof TankFeed !== 'undefined') {
      TankFeed.dropFood(portionGrams);
    }

    if (this.data.backendConnected && typeof Api !== 'undefined') {
      try {
        const res = await Api.triggerFeeder(pond.id, {
          portionGrams,
          servoAngle,
          triggerSource: 'dashboard'
        });
        if (res && res.event) {
          this.data.feederEvents = [res.event, ...(this.data.feederEvents || [])];
          if (typeof DashboardView !== 'undefined') {
            DashboardView.renderHardwarePanel(this.data);
          }
          this.showToast(`Servo Feeder dispensed ${res.event.portionGrams}g (${res.event.servoAngle}°)`);
        }
        return;
      } catch (err) {
        this.showToast(`Feeder command failed: ${err.message}`);
        return;
      }
    }

    const fallbackEvent = {
      id: Date.now(),
      pondId: pond.id,
      pondName: pond.name,
      portionGrams,
      servoAngle,
      triggerSource: 'dashboard',
      status: 'completed',
      triggeredAt: new Date().toISOString()
    };
    this.data.feederEvents = [fallbackEvent, ...(this.data.feederEvents || [])];
    if (typeof DashboardView !== 'undefined') {
      DashboardView.renderHardwarePanel(this.data);
    }
    this.showToast(`Servo Feeder dispensed ${portionGrams}g`);
  },

  async captureCameraSnapshot() {
    const pond = this.getCurrentPond();
    if (!pond) return;
    const nowTime = Utils.formatTime(new Date());
    let imageDataUrl = (typeof TankFeed !== 'undefined') ? TankFeed.captureFrameDataUrl() : null;

    if (!imageDataUrl) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0e4a82"/><stop offset="100%" stop-color="#072238"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#bg)"/>
        <path d="M0 365 Q200 342 400 368 T800 356 L800 450 L0 450 Z" fill="#133854"/>
        <path d="M310 215 C350 185 405 190 435 215 C405 240 350 245 310 215 Z" fill="#fb923c"/>
        <polygon points="310,215 284,197 284,233" fill="#ea580c"/>
        <rect x="20" y="20" width="360" height="58" rx="8" fill="rgba(15,23,42,0.75)"/>
        <text x="36" y="44" fill="#f8fafc" font-family="monospace" font-size="15" font-weight="bold">ESP32-S3 · OV2640 HTTP UPLOAD</text>
        <text x="36" y="65" fill="#93c5fd" font-family="monospace" font-size="13">${pond.name} · Synced ${nowTime}</text>
      </svg>`;
      imageDataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    }

    if (this.data.backendConnected && typeof Api !== 'undefined') {
      try {
        const res = await Api.uploadCameraSnapshot(pond.id, {
          imageDataUrl,
          resolution: 'SVGA (800x600)',
          controller: 'ESP32-S3',
          cameraModule: 'OV2640'
        });
        if (res && res.snapshot) {
          this.data.cameraSnapshots = [
            res.snapshot,
            ...(this.data.cameraSnapshots || []).filter(s => s.pondId !== pond.id)
          ];
          if (res.pond) {
            this.replacePondInState(res.pond);
          }
          if (typeof DashboardView !== 'undefined') {
            DashboardView.renderKPIs(this.data);
            DashboardView.renderHardwarePanel(this.data);
          }
          if (typeof TankFeed !== 'undefined') {
            TankFeed.setMode('snapshot');
          }
          const cvMsg = res.snapshot.fishCount !== null && res.snapshot.fishCount !== undefined
            ? ` · ${res.snapshot.fishCount} Fish Detected`
            : '';
          this.showToast(`OV2640 snapshot uploaded via ESP32-S3 HTTP${cvMsg}`);
        }
        return;
      } catch (err) {
        this.showToast(`Camera upload failed: ${err.message}`);
        return;
      }
    }

    const offlineSnapshot = {
      id: Date.now(),
      pondId: pond.id,
      pondName: pond.name,
      controller: 'ESP32-S3',
      cameraModule: 'OV2640',
      imageDataUrl,
      resolution: 'SVGA (800x600)',
      capturedAt: new Date().toISOString()
    };
    this.data.cameraSnapshots = [
      offlineSnapshot,
      ...(this.data.cameraSnapshots || []).filter(s => s.pondId !== pond.id)
    ];
    if (typeof DashboardView !== 'undefined') {
      DashboardView.renderHardwarePanel(this.data);
    }
    if (typeof TankFeed !== 'undefined') {
      TankFeed.setMode('snapshot');
    }
    this.showToast('OV2640 snapshot captured locally');
  },

  async syncDetectedFishCount(pondId, fishCount) {
    if (!this.data.backendConnected || typeof Api === 'undefined' || !pondId) return;
    if (!Number.isFinite(Number(fishCount))) return;
    try {
      const res = await Api.updatePond(pondId, { detectedFishCount: Math.round(Number(fishCount)) });
      if (res && res.pond) {
        this.replacePondInState(res.pond);
        if (typeof DashboardView !== 'undefined') {
          DashboardView.renderKPIs(this.data);
        }
      }
    } catch (_err) {
      // Ignore background stream sync errors
    }
  },

  async setCadence(ms) {
    await this.persistSetting('simulationSpeed', ms);
    this.setData({ simulationSpeed: ms }, () => {
      this.startSimulation();
      document.querySelectorAll('.cadence-btn').forEach(btn => {
        btn.classList.toggle('active', btn.textContent.includes(ms === 1500 ? '1.5s' : ms === 3500 ? '3.5s' : '8.0s'));
      });
      this.showToast(`Simulation transmission rate set to ${ms / 1000}s`);
    });
  },

  showToast(message) {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'toast';
    const checkIcon = typeof Icons !== 'undefined' ? Icons.check : '✓';
    Utils.setHTML(toast, `${checkIcon} <span>${message}</span>`);
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(8px)';
      setTimeout(() => toast.remove(), 250);
    }, 2600);
  },

  render() {
    this.renderHeaderAndNavigation();
    this.renderTabSectionsVisibility();

    if (typeof DashboardView !== 'undefined') DashboardView.render(this.data);
    if (typeof DetailView !== 'undefined') DetailView.render(this.data);
    if (typeof AlertsView !== 'undefined') AlertsView.render(this.data);
    if (typeof GuideView !== 'undefined') GuideView.render(this.data);
    this.initScrollReveals();
  },

  renderHeaderAndNavigation() {
    const syncElem = document.getElementById('lastSyncText');
    if (syncElem) {
      syncElem.textContent = `Telemetry Synced: ${Utils.formatTime(this.data.lastSyncTime)}`;
    }

    document.querySelectorAll('.nav-tier-tab[data-tab]').forEach(link => {
      const tab = link.getAttribute('data-tab');
      if (tab === this.data.activeTab) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });

    document.querySelectorAll('.tab-item[data-tab]').forEach(el => {
      const tab = el.getAttribute('data-tab');
      if (tab === this.data.activeTab) {
        el.classList.add('active');
      } else {
        el.classList.remove('active');
      }
    });

    const unreadCount = (this.data.alerts || []).filter(a => !a.isResolved).length;
    const badgeEl = document.getElementById('tabAlertBadge');
    const navBadgeEl = document.getElementById('desktopNavAlertBadge');

    if (badgeEl) {
      badgeEl.textContent = unreadCount;
      badgeEl.style.display = unreadCount > 0 ? 'inline-flex' : 'none';
    }
    if (navBadgeEl) {
      navBadgeEl.textContent = unreadCount;
      navBadgeEl.style.display = unreadCount > 0 ? 'inline-flex' : 'none';
    }
  },

  renderTabSectionsVisibility() {
    const tabs = ['dashboard', 'detail', 'alerts', 'guide', 'settings'];
    tabs.forEach(tab => {
      const sec = document.getElementById(`tab-section-${tab}`);
      if (sec) {
        if (tab === this.data.activeTab) {
          sec.classList.remove('hidden');
        } else {
          sec.classList.add('hidden');
        }
      }
    });
  },

  refreshActiveCharts() {
    if (this.data.activeTab === 'dashboard' && typeof DashboardView !== 'undefined') {
      DashboardView.renderChart(this.data);
    } else if (this.data.activeTab === 'detail' && typeof DetailView !== 'undefined') {
      DetailView.renderChart(this.data);
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  App.onLoad();
});

if (typeof module !== 'undefined' && module.exports) {
  module.exports = App;
}
