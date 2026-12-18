/**
 * Aqua Guardian - Dedicated Live Fish Tank Feed & OV2640 Viewport Controller
 * Combines a telemetry-reactive 60fps HTML5 aquarium canvas, ESP32-S3 OV2640
 * HTTP snapshots, and custom MJPEG stream / local video footage playback.
 */

const TankFeed = {
  state: {
    mode: 'live', // 'live' | 'snapshot' | 'stream'
    isPaused: false,
    showHud: true,
    showDetections: true,
    streamUrl: '',
    localVideoUrl: null,
    activePondId: 'pond-1',
    telemetry: {
      temperature: 26.4,
      turbidity: 6.8,
      light: 420,
      waterLevel: 1
    },
    pondName: 'Main Display Aquarium',
    pondType: 'Community Freshwater',
    pondPopulation: '28 Fish',
    backendFishCount: null,
    latestSnapshot: null,
    detectedBoxes: [],
    detectionSource: 'Live Canvas CV',
    analysisTimer: null,
    analysisCanvas: null,
    bgGrayFrame: null,
    trackedBoxes: [],
    streamCountWindow: [],
    lastStreamSyncAt: 0,
    streamCorsFallbackUsed: false,
    rafId: null,
    lastFrameTime: 0,
    initialized: false,
    fish: [],
    bubbles: [],
    pellets: [],
    particles: [],
    plants: []
  },

  init() {
    if (this.state.initialized) return;
    const canvas = document.getElementById('tankFeedCanvas');
    if (!canvas) return;

    this.state.initialized = true;
    const prefersReduced = typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      this.state.isPaused = true;
    }

    this.bindControls();
    this.seedScene(this.state.activePondId);
    this.updateMotionButton();
    this.updateModeUI();
    this.drawFrame(performance.now());
    if (!this.state.isPaused) {
      this.startLoop();
    }
  },

  bindControls() {
    document.querySelectorAll('[data-feed-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-feed-mode');
        this.setMode(mode);
      });
    });

    const motionBtn = document.getElementById('tankFeedMotionBtn');
    if (motionBtn) {
      motionBtn.addEventListener('click', () => {
        this.toggleMotion();
      });
    }

    const hudBtn = document.getElementById('tankFeedHudBtn');
    if (hudBtn) {
      hudBtn.addEventListener('click', () => {
        this.state.showHud = !this.state.showHud;
        const hudEl = document.getElementById('tankFeedHudOverlay');
        if (hudEl) {
          hudEl.classList.toggle('is-hidden', !this.state.showHud);
        }
        hudBtn.textContent = this.state.showHud ? 'Hide HUD' : 'Show HUD';
      });
    }

    const detectBtn = document.getElementById('tankFeedDetectBtn');
    if (detectBtn) {
      detectBtn.addEventListener('click', () => {
        this.toggleDetections();
      });
    }

    const fsBtn = document.getElementById('tankFeedFullscreenBtn');
    const stageEl = document.getElementById('tankFeedStage');
    if (fsBtn && stageEl) {
      fsBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
          if (stageEl.requestFullscreen) {
            stageEl.requestFullscreen().catch(() => {});
          }
        } else if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      });
    }

    const streamForm = document.getElementById('tankStreamForm');
    if (streamForm) {
      streamForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('tankStreamUrlInput');
        const url = input ? input.value.trim() : '';
        if (!url) return;
        this.attachStreamUrl(url);
      });
    }

    const videoFileInput = document.getElementById('tankVideoFileInput');
    if (videoFileInput) {
      videoFileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          this.attachLocalVideo(file);
        }
      });
    }

    const clearStreamBtn = document.getElementById('tankClearStreamBtn');
    if (clearStreamBtn) {
      clearStreamBtn.addEventListener('click', () => {
        this.clearCustomFeed();
      });
    }

    const feedCaptureBtn = document.getElementById('tankFeedCaptureBtn');
    if (feedCaptureBtn && typeof App !== 'undefined') {
      feedCaptureBtn.addEventListener('click', () => {
        App.captureCameraSnapshot();
      });
    }

    const feedDropBtn = document.getElementById('tankFeedDropBtn');
    if (feedDropBtn && typeof App !== 'undefined') {
      feedDropBtn.addEventListener('click', () => {
        App.triggerFeederNow();
      });
    }
  },

  setMode(mode) {
    if (!['live', 'snapshot', 'stream'].includes(mode)) return;
    this.state.mode = mode;
    this.updateModeUI();
  },

  updateModeUI() {
    document.querySelectorAll('[data-feed-mode]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-feed-mode') === this.state.mode;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    const canvas = document.getElementById('tankFeedCanvas');
    const snapImg = document.getElementById('tankFeedSnapshotImg');
    const streamImg = document.getElementById('tankFeedStreamImg');
    const streamVideo = document.getElementById('tankFeedVideo');
    const streamPlaceholder = document.getElementById('tankFeedStreamEmpty');
    const streamToolbar = document.getElementById('tankStreamToolbar');
    const sourceLabel = document.getElementById('tankFeedSourceBadge');

    if (canvas) canvas.classList.toggle('is-hidden', this.state.mode !== 'live');
    if (snapImg) snapImg.classList.toggle('is-hidden', this.state.mode !== 'snapshot');
    if (streamToolbar) streamToolbar.classList.toggle('is-hidden', this.state.mode !== 'stream');

    if (this.state.mode === 'stream') {
      const hasVideo = Boolean(this.state.localVideoUrl);
      const hasStream = Boolean(this.state.streamUrl);
      if (streamVideo) streamVideo.classList.toggle('is-hidden', !hasVideo);
      if (streamImg) streamImg.classList.toggle('is-hidden', !hasStream || hasVideo);
      if (streamPlaceholder) streamPlaceholder.classList.toggle('is-hidden', hasVideo || hasStream);
      if (sourceLabel) {
        sourceLabel.textContent = hasVideo
          ? 'LOCAL VIDEO FOOTAGE'
          : (hasStream ? 'ESP32-S3 MJPEG STREAM' : 'STREAM SETUP');
      }
      this.resetStreamTracker();
      if (hasVideo || hasStream) {
        this.startStreamAnalysis();
      } else {
        this.stopStreamAnalysis();
        this.state.detectedBoxes = [];
        this.state.detectionSource = 'Awaiting Stream';
        this.renderDetectionOverlay();
        this.updateDetectionStatusUI();
      }
    } else {
      this.stopStreamAnalysis();
      if (streamVideo) streamVideo.classList.add('is-hidden');
      if (streamImg) streamImg.classList.add('is-hidden');
      if (streamPlaceholder) streamPlaceholder.classList.add('is-hidden');
      if (sourceLabel) {
        sourceLabel.textContent = this.state.mode === 'snapshot'
          ? 'ESP32-S3 · OV2640 SNAPSHOT'
          : 'LIVE TELEMETRY TANK FEED';
      }
      if (this.state.mode === 'snapshot') {
        this.runSnapshotDetection(this.state.latestSnapshot);
      } else {
        this.drawFrame(performance.now());
      }
    }
    this.updateDetectionButton();
  },

  attachStreamUrl(url) {
    if (this.state.localVideoUrl) {
      URL.revokeObjectURL(this.state.localVideoUrl);
      this.state.localVideoUrl = null;
    }
    this.state.streamUrl = url;
    this.state.streamCorsFallbackUsed = false;
    this.resetStreamTracker();
    const streamImg = document.getElementById('tankFeedStreamImg');
    if (streamImg) {
      streamImg.crossOrigin = 'anonymous';
      streamImg.onerror = () => {
        if (!this.state.streamCorsFallbackUsed && streamImg.crossOrigin) {
          this.state.streamCorsFallbackUsed = true;
          streamImg.removeAttribute('crossorigin');
          streamImg.src = url;
        }
      };
      streamImg.src = url;
      streamImg.alt = `Live ESP32-S3 stream for ${this.state.pondName}`;
    }
    this.setMode('stream');
    if (typeof App !== 'undefined' && App.showToast) {
      App.showToast('Connected live camera stream URL');
    }
  },

  attachLocalVideo(file) {
    if (this.state.localVideoUrl) {
      URL.revokeObjectURL(this.state.localVideoUrl);
    }
    const objUrl = URL.createObjectURL(file);
    this.state.localVideoUrl = objUrl;
    this.state.streamUrl = '';
    this.resetStreamTracker();
    const videoEl = document.getElementById('tankFeedVideo');
    if (videoEl) {
      videoEl.src = objUrl;
      videoEl.loop = true;
      videoEl.muted = true;
      videoEl.onloadeddata = () => {
        if (this.state.mode === 'stream' && this.state.showDetections) {
          this.analyzeStreamMedia();
        }
      };
      videoEl.play().catch(() => {});
    }
    this.setMode('stream');
    if (typeof App !== 'undefined' && App.showToast) {
      App.showToast(`Loaded tank video: ${file.name}`);
    }
  },

  clearCustomFeed() {
    this.stopStreamAnalysis();
    this.resetStreamTracker();
    if (this.state.localVideoUrl) {
      URL.revokeObjectURL(this.state.localVideoUrl);
      this.state.localVideoUrl = null;
    }
    this.state.streamUrl = '';
    const videoEl = document.getElementById('tankFeedVideo');
    if (videoEl) {
      videoEl.pause();
      videoEl.removeAttribute('src');
      videoEl.load();
    }
    const streamImg = document.getElementById('tankFeedStreamImg');
    if (streamImg) {
      streamImg.removeAttribute('src');
    }
    const urlInput = document.getElementById('tankStreamUrlInput');
    if (urlInput) urlInput.value = '';
    const fileInput = document.getElementById('tankVideoFileInput');
    if (fileInput) fileInput.value = '';
    this.updateModeUI();
  },

  toggleDetections() {
    this.state.showDetections = !this.state.showDetections;
    this.updateDetectionButton();
    if (this.state.mode === 'live') {
      this.drawFrame(performance.now());
    } else if (this.state.mode === 'snapshot') {
      this.runSnapshotDetection(this.state.latestSnapshot);
    } else if (this.state.mode === 'stream') {
      if (this.state.showDetections && (this.state.localVideoUrl || this.state.streamUrl)) {
        this.startStreamAnalysis();
        this.analyzeStreamMedia();
      } else {
        this.stopStreamAnalysis();
        this.renderDetectionOverlay();
        this.updateDetectionStatusUI();
      }
    }
  },

  updateDetectionButton() {
    const btn = document.getElementById('tankFeedDetectBtn');
    if (btn) {
      btn.textContent = this.state.showDetections ? 'Detection Box: ON' : 'Detection Box: OFF';
      btn.classList.toggle('is-active', this.state.showDetections);
      btn.setAttribute('aria-pressed', this.state.showDetections ? 'true' : 'false');
    }
    const overlay = document.getElementById('tankFeedOverlayCanvas');
    if (overlay) {
      overlay.classList.toggle('is-hidden', !this.state.showDetections);
    }
  },

  toggleMotion() {
    this.state.isPaused = !this.state.isPaused;
    this.updateMotionButton();
    if (this.state.isPaused) {
      if (this.state.rafId) {
        cancelAnimationFrame(this.state.rafId);
        this.state.rafId = null;
      }
      this.drawFrame(performance.now());
    } else {
      this.startLoop();
    }
  },

  updateMotionButton() {
    const btn = document.getElementById('tankFeedMotionBtn');
    if (btn) {
      btn.textContent = this.state.isPaused ? 'Play Feed' : 'Pause Feed';
    }
  },

  syncFromAppState(state) {
    if (!state || !state.ponds || !state.ponds.length) return;
    const pond = state.ponds.find((p) => p.id === state.selectedPondId) || state.ponds[0];
    if (!pond) return;

    const pondChanged = this.state.activePondId !== pond.id;
    this.state.activePondId = pond.id;
    this.state.pondName = pond.name;
    this.state.pondType = pond.type;
    this.state.pondPopulation = pond.population || 'N/A';
    this.state.backendFishCount = (pond.detectedFishCount !== undefined && pond.detectedFishCount !== null)
      ? Number(pond.detectedFishCount)
      : null;
    if (pond.currentData) {
      this.state.telemetry = {
        temperature: Number(pond.currentData.temperature ?? 26.4),
        turbidity: Number(pond.currentData.turbidity ?? 6.8),
        light: Number(pond.currentData.light ?? 420),
        waterLevel: Number(pond.currentData.waterLevel ?? 1)
      };
    }

    if (pondChanged) {
      this.seedScene(pond.id, this.state.backendFishCount);
    } else if (this.state.backendFishCount !== null) {
      this.syncSceneFishCount(pond.id, this.state.backendFishCount);
    }

    this.updateHudAndSidebar(state, pond);
    this.renderCameraStrip(state, pond);
    this.updateSnapshotImage(state, pond);

    if (this.state.isPaused) {
      this.drawFrame(performance.now());
    }
  },

  updateHudAndSidebar(state, pond) {
    const hudPond = document.getElementById('tankHudPondName');
    const hudTemp = document.getElementById('tankHudTemp');
    const hudTurb = document.getElementById('tankHudTurb');
    const hudLight = document.getElementById('tankHudLight');
    const hudLevel = document.getElementById('tankHudLevel');
    const hudTime = document.getElementById('tankHudTime');

    const t = this.state.telemetry;
    if (hudPond) hudPond.textContent = pond.name;
    if (hudTemp) hudTemp.textContent = `${Utils.formatNumber(t.temperature, 1)} °C`;
    if (hudTurb) hudTurb.textContent = `${Utils.formatNumber(t.turbidity, 1)} NTU`;
    if (hudLight) hudLight.textContent = `${Utils.formatNumber(t.light, 0)} lux`;
    if (hudLevel) {
      hudLevel.textContent = t.waterLevel >= 1 ? 'Level OK' : 'Low Water!';
      hudLevel.classList.toggle('is-alert', t.waterLevel < 1);
    }
    if (hudTime) {
      hudTime.textContent = Utils.formatTime(state.lastSyncTime || new Date());
    }

    const sideTitle = document.getElementById('feedSidePondTitle');
    const sideMeta = document.getElementById('feedSidePondMeta');
    const sideWqi = document.getElementById('feedSideWqi');
    const sideTemp = document.getElementById('feedSideTemp');
    const sideTurb = document.getElementById('feedSideTurb');
    const sideLight = document.getElementById('feedSideLight');
    const sideLevel = document.getElementById('feedSideLevel');

    const thresholds = {};
    Object.keys(state.parameters || {}).forEach((k) => {
      thresholds[k] = state.parameters[k].threshold;
    });
    const wqi = Utils.calculateWQI(pond.currentData, thresholds);

    if (sideTitle) sideTitle.textContent = pond.name;
    const popLabel = (pond.detectedFishCount !== null && pond.detectedFishCount !== undefined)
      ? `${pond.detectedFishCount} Fish (OV2640 CV)`
      : pond.population;
    if (sideMeta) sideMeta.textContent = `${pond.capacity} · ${popLabel} · ${pond.location}`;
    if (sideWqi) {
      sideWqi.textContent = `${wqi.score}/100 · ${wqi.label}`;
      sideWqi.style.color = wqi.color;
    }
    if (sideTemp) sideTemp.textContent = `${Utils.formatNumber(t.temperature, 1)} °C`;
    if (sideTurb) sideTurb.textContent = `${Utils.formatNumber(t.turbidity, 1)} NTU`;
    if (sideLight) sideLight.textContent = `${Utils.formatNumber(t.light, 0)} lux`;
    if (sideLevel) sideLevel.textContent = t.waterLevel >= 1 ? '1 (Normal)' : '0 (Low Alert)';
  },

  updateSnapshotImage(state, pond) {
    const snapImg = document.getElementById('tankFeedSnapshotImg');
    const snapMeta = document.getElementById('tankFeedSnapshotCaption');
    const snap = (state.cameraSnapshots || []).find((s) => s.pondId === pond.id) || null;
    this.state.latestSnapshot = snap;

    if (snapImg && snap && snap.imageDataUrl) {
      snapImg.onload = () => {
        if (this.state.mode === 'snapshot') {
          this.runSnapshotDetection(snap);
        }
      };
      if (snapImg.src !== snap.imageDataUrl) {
        snapImg.src = snap.imageDataUrl;
      } else if (this.state.mode === 'snapshot') {
        this.runSnapshotDetection(snap);
      }
      snapImg.alt = `OV2640 snapshot of ${pond.name}`;
    } else if (this.state.mode === 'snapshot') {
      this.runSnapshotDetection(snap);
    }
    if (snapMeta) {
      snapMeta.textContent = snap
        ? `${snap.controller} · ${snap.cameraModule} · ${snap.resolution} · Captured ${Utils.formatTime(snap.capturedAt)}`
        : 'Awaiting ESP32-S3 OV2640 HTTP upload — click "Capture Frame" to save one';
    }
  },

  renderCameraStrip(state, activePond) {
    const strip = document.getElementById('tankCameraStrip');
    if (!strip || !state.ponds) return;

    const html = state.ponds.map((pond, idx) => {
      const isSelected = pond.id === activePond.id;
      const snap = (state.cameraSnapshots || []).find((s) => s.pondId === pond.id);
      const t = pond.currentData || {};
      const num = String(idx + 1).padStart(2, '0');
      const thumbImg = snap && snap.imageDataUrl
        ? `<img src="${snap.imageDataUrl}" alt="Camera ${num} preview for ${pond.name}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"><div class="feed-strip-card__placeholder" style="display:none;">OV2640 Ready</div>`
        : `<div class="feed-strip-card__placeholder">OV2640 Ready</div>`;

      return `
        <button
          type="button"
          class="feed-strip-card ${isSelected ? 'is-active' : ''}"
          onclick="App.selectPond('${pond.id}')"
        >
          <div class="feed-strip-card__thumb">
            ${thumbImg}
            <span class="feed-strip-card__cam">CAM ${num}</span>
          </div>
          <div class="feed-strip-card__body">
            <div class="feed-strip-card__title">${pond.name}</div>
            <div class="feed-strip-card__stats">
              <span>${Utils.formatNumber(t.temperature, 1)}°C</span>
              <span>${Utils.formatNumber(t.turbidity, 1)} NTU</span>
              <span>${Utils.formatNumber(t.light, 0)} lx</span>
            </div>
          </div>
        </button>
      `;
    }).join('');

    Utils.setHTML(strip, html);
  },

  getFishPalette(pondId) {
    const palettes = {
      'pond-1': [
        { body: '#00d2ff', fin: '#0284c7', stripe: '#f43f5e', size: 1.0 },
        { body: '#fb923c', fin: '#ea580c', stripe: '#fff7ed', size: 1.15 },
        { body: '#38bdf8', fin: '#0369a1', stripe: '#e0f2fe', size: 0.92 },
        { body: '#facc15', fin: '#ca8a04', stripe: '#fef08a', size: 0.88 }
      ],
      'pond-2': [
        { body: '#f97316', fin: '#c2410c', stripe: '#ffedd5', size: 0.95 },
        { body: '#2dd4bf', fin: '#0f766e', stripe: '#ccfbf1', size: 1.05 },
        { body: '#ef4444', fin: '#b91c1c', stripe: '#fecaca', size: 0.85 },
        { body: '#a3e635', fin: '#4d7c0f', stripe: '#ecfccb', size: 0.9 }
      ],
      'pond-3': [
        { body: '#93c5fd', fin: '#3b82f6', stripe: '#eff6ff', size: 0.68 },
        { body: '#fdba74', fin: '#f97316', stripe: '#fff7ed', size: 0.64 },
        { body: '#67e8f9', fin: '#06b6d4', stripe: '#ecfeff', size: 0.62 }
      ]
    };
    return palettes[pondId] || palettes['pond-1'];
  },

  createFishItem(pondId, i, W = 960, H = 540) {
    const fishTypes = this.getFishPalette(pondId);
    const style = fishTypes[i % fishTypes.length];
    const dir = i % 2 === 0 ? 1 : -1;
    return {
      x: 110 + ((i * 89) % (W - 220)),
      y: 120 + ((i * 57) % (H - 225)),
      vx: dir * (0.65 + (i % 4) * 0.22),
      vy: ((i % 3) - 1) * 0.14,
      dir,
      phase: i * 0.9,
      scale: style.size,
      body: style.body,
      fin: style.fin,
      stripe: style.stripe
    };
  },

  syncSceneFishCount(pondId, detectedCount) {
    if (detectedCount === null || detectedCount === undefined) return;
    const target = Math.max(1, Math.min(35, Math.round(Number(detectedCount))));
    if (!Number.isFinite(target) || this.state.fish.length === target) return;
    if (this.state.fish.length < target) {
      for (let i = this.state.fish.length; i < target; i++) {
        this.state.fish.push(this.createFishItem(pondId, i));
      }
    } else {
      this.state.fish = this.state.fish.slice(0, target);
    }
  },

  seedScene(pondId, detectedCount = null) {
    const W = 960;
    const H = 540;
    const defaultCount = pondId === 'pond-3' ? 11 : 9;
    const fishCount = (detectedCount !== null && detectedCount !== undefined)
      ? Math.max(1, Math.min(35, Math.round(Number(detectedCount))))
      : defaultCount;
    this.state.fish = Array.from({ length: fishCount }, (_, i) => this.createFishItem(pondId, i, W, H));

    this.state.bubbles = Array.from({ length: 28 }, (_, i) => ({
      x: i < 16 ? 135 + (i % 5) * 8 + (Math.random() - 0.5) * 14 : 680 + (i % 4) * 12,
      y: 110 + ((i * 31) % (H - 150)),
      r: 2 + (i % 4) * 1.4,
      speed: 0.55 + (i % 5) * 0.22,
      wobble: i * 0.7
    }));

    this.state.particles = Array.from({ length: 48 }, (_, i) => ({
      x: (i * 73) % W,
      y: 80 + ((i * 47) % (H - 130)),
      r: 1 + (i % 3) * 0.8,
      drift: 0.12 + (i % 4) * 0.06,
      phase: i * 0.5
    }));

    const plantBase = pondId === 'pond-2' ? 14 : 9;
    this.state.plants = Array.from({ length: plantBase }, (_, i) => ({
      x: 55 + i * ((W - 110) / plantBase) + (i % 2 === 0 ? 8 : -10),
      height: 110 + (i % 4) * 34,
      width: 14 + (i % 3) * 5,
      hue: pondId === 'pond-2' ? (i % 2 === 0 ? '#10b981' : '#059669') : (i % 2 === 0 ? '#0d9488' : '#14b8a6'),
      phase: i * 0.65
    }));

    this.state.pellets = [];
  },

  dropFood(portionGrams = 5) {
    const count = Math.min(24, Math.max(6, Math.round(portionGrams * 2.5)));
    const startY = this.state.telemetry.waterLevel >= 1 ? 58 : 118;
    for (let i = 0; i < count; i++) {
      this.state.pellets.push({
        x: 430 + (Math.random() - 0.5) * 150,
        y: startY + Math.random() * 14,
        vy: 0.45 + Math.random() * 0.45,
        vx: (Math.random() - 0.5) * 0.35,
        r: 2.6 + Math.random() * 1.2,
        eaten: false
      });
    }
    if (this.state.isPaused) {
      this.drawFrame(performance.now());
    }
  },

  captureFrameDataUrl() {
    const canvas = document.getElementById('tankFeedCanvas');
    if (!canvas) return null;
    this.drawFrame(performance.now());
    try {
      return canvas.toDataURL('image/png');
    } catch (_err) {
      return null;
    }
  },

  startLoop() {
    if (this.state.rafId) return;
    const tick = (now) => {
      if (this.state.isPaused) {
        this.state.rafId = null;
        return;
      }
      this.updatePhysics(now);
      this.drawFrame(now);
      this.state.rafId = requestAnimationFrame(tick);
    };
    this.state.rafId = requestAnimationFrame(tick);
  },

  updatePhysics(now) {
    const dt = this.state.lastFrameTime ? Math.min(2.2, (now - this.state.lastFrameTime) / 16.67) : 1;
    this.state.lastFrameTime = now;

    const W = 960;
    const H = 540;
    const waterlineY = this.state.telemetry.waterLevel >= 1 ? 52 : 114;
    const floorY = H - 46;

    // Update pellets
    this.state.pellets = this.state.pellets.filter((p) => !p.eaten && p.y < floorY);
    this.state.pellets.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.99;
    });

    // Update fish (seek food pellets if available, otherwise serene patrol)
    this.state.fish.forEach((f) => {
      f.phase += 0.08 * dt;

      let targetPellet = null;
      let nearestDist = 260;
      for (const p of this.state.pellets) {
        if (p.eaten) continue;
        const dx = p.x - f.x;
        const dy = p.y - f.y;
        const dist = Math.hypot(dx, dy);
        if (dist < nearestDist) {
          nearestDist = dist;
          targetPellet = p;
        }
      }

      if (targetPellet) {
        const dx = targetPellet.x - f.x;
        const dy = targetPellet.y - f.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        f.vx += (dx / dist) * 0.14 * dt;
        f.vy += (dy / dist) * 0.12 * dt;
        const speed = Math.hypot(f.vx, f.vy);
        if (speed > 2.4) {
          f.vx = (f.vx / speed) * 2.4;
          f.vy = (f.vy / speed) * 2.4;
        }
        if (dist < 18) {
          targetPellet.eaten = true;
        }
      } else {
        // Gentle cruise back toward nominal speed
        const targetSpeed = 0.72 + (f.scale * 0.25);
        f.vx += ((f.dir * targetSpeed) - f.vx) * 0.015 * dt;
        f.vy += (Math.sin(f.phase * 0.4) * 0.15 - f.vy) * 0.03 * dt;
      }

      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (Math.abs(f.vx) > 0.1) {
        f.dir = f.vx >= 0 ? 1 : -1;
      }

      if (f.x < 68) {
        f.x = 68;
        f.vx = Math.abs(f.vx);
        f.dir = 1;
      } else if (f.x > W - 68) {
        f.x = W - 68;
        f.vx = -Math.abs(f.vx);
        f.dir = -1;
      }

      const minFishY = waterlineY + 36;
      const maxFishY = floorY - 34;
      if (f.y < minFishY) {
        f.y = minFishY;
        f.vy = Math.abs(f.vy);
      } else if (f.y > maxFishY) {
        f.y = maxFishY;
        f.vy = -Math.abs(f.vy);
      }
    });

    // Update rising air stone bubbles
    this.state.bubbles.forEach((b, idx) => {
      b.y -= b.speed * dt;
      b.wobble += 0.05 * dt;
      b.x += Math.sin(b.wobble) * 0.28 * dt;
      if (b.y <= waterlineY + 4) {
        b.y = floorY - 8;
        b.x = idx < 16 ? 136 + (idx % 5) * 7 : 682 + (idx % 4) * 10;
      }
    });

    // Update suspended micro-particles
    this.state.particles.forEach((pt) => {
      pt.phase += 0.02 * dt;
      pt.x += Math.cos(pt.phase) * pt.drift * dt;
      pt.y += Math.sin(pt.phase * 0.7) * pt.drift * 0.6 * dt;
      if (pt.x < 0) pt.x = W;
      if (pt.x > W) pt.x = 0;
      if (pt.y < waterlineY) pt.y = floorY - 10;
      if (pt.y > floorY) pt.y = waterlineY + 10;
    });
  },

  drawFrame(now) {
    const canvas = document.getElementById('tankFeedCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const tSec = now * 0.001;
    const { temperature, turbidity, light, waterLevel } = this.state.telemetry;

    const lightFactor = Math.max(0.22, Math.min(1.0, light / 900));
    const turbFactor = Math.max(0, Math.min(1.0, (turbidity - 3) / 30));
    const waterlineY = waterLevel >= 1 ? 52 : 114;

    ctx.clearRect(0, 0, W, H);

    // 1. Above-water tank canopy backdrop
    const airGrad = ctx.createLinearGradient(0, 0, 0, waterlineY + 20);
    airGrad.addColorStop(0, '#04101f');
    airGrad.addColorStop(1, '#08203c');
    ctx.fillStyle = airGrad;
    ctx.fillRect(0, 0, W, waterlineY + 16);

    // Overhead aquarium LED light bar glow
    const ledGlow = ctx.createRadialGradient(W * 0.5, 8, 20, W * 0.5, 10, 440);
    ledGlow.addColorStop(0, `rgba(186, 230, 253, ${0.42 * lightFactor})`);
    ledGlow.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = ledGlow;
    ctx.fillRect(0, 0, W, 160);

    // 2. Main water column gradient (modulated by BH1750 light & Turbidity clarity)
    const waterGrad = ctx.createLinearGradient(0, waterlineY, 0, H);
    const topBlue = this.state.activePondId === 'pond-2'
      ? `rgba(${Math.round(14 + 26 * lightFactor)}, ${Math.round(115 + 55 * lightFactor)}, ${Math.round(150 + 55 * lightFactor)}, 1)`
      : `rgba(${Math.round(12 + 32 * lightFactor)}, ${Math.round(98 + 62 * lightFactor)}, ${Math.round(172 + 52 * lightFactor)}, 1)`;
    const deepBlue = `rgba(6, ${Math.round(34 + 24 * lightFactor)}, ${Math.round(68 + 38 * lightFactor)}, 1)`;
    waterGrad.addColorStop(0, topBlue);
    waterGrad.addColorStop(0.55, '#094373');
    waterGrad.addColorStop(1, deepBlue);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, waterlineY);
    for (let x = 0; x <= W; x += 24) {
      const wave = Math.sin(x * 0.018 + tSec * 2.1) * 4.5 + Math.cos(x * 0.011 - tSec * 1.4) * 2.5;
      ctx.lineTo(x, waterlineY + wave);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fillStyle = waterGrad;
    ctx.fill();
    ctx.clip();

    // 3. Volumetric sunbeams / aquarium LED rays
    for (let r = 0; r < 5; r++) {
      const rayX = 140 + r * 175 + Math.sin(tSec * 0.5 + r) * 18;
      const rayGrad = ctx.createLinearGradient(rayX, waterlineY, rayX + 60, H * 0.85);
      rayGrad.addColorStop(0, `rgba(224, 242, 254, ${0.18 * lightFactor})`);
      rayGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(rayX - 24, waterlineY);
      ctx.lineTo(rayX + 34, waterlineY);
      ctx.lineTo(rayX + 125, H);
      ctx.lineTo(rayX - 65, H);
      ctx.closePath();
      ctx.fill();
    }

    // 4. Aquascape plants swaying in gentle current
    this.state.plants.forEach((pl) => {
      const sway = Math.sin(tSec * 1.3 + pl.phase) * 14;
      ctx.fillStyle = pl.hue;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(pl.x - pl.width * 0.5, H - 36);
      ctx.quadraticCurveTo(
        pl.x - pl.width * 0.9 + sway * 0.5,
        H - 36 - pl.height * 0.55,
        pl.x + sway,
        H - 36 - pl.height
      );
      ctx.quadraticCurveTo(
        pl.x + pl.width * 0.9 + sway * 0.5,
        H - 36 - pl.height * 0.55,
        pl.x + pl.width * 0.5,
        H - 36
      );
      ctx.closePath();
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // 5. Substrate gravel bed & aquascape rocks
    const sandGrad = ctx.createLinearGradient(0, H - 56, 0, H);
    sandGrad.addColorStop(0, '#1c3b57');
    sandGrad.addColorStop(1, '#0e2236');
    ctx.fillStyle = sandGrad;
    ctx.beginPath();
    ctx.moveTo(0, H - 44);
    for (let x = 0; x <= W; x += 40) {
      ctx.lineTo(x, H - 44 + Math.sin(x * 0.025) * 6);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    // Decorative aquascape stones & airstone
    ctx.fillStyle = '#294966';
    ctx.beginPath();
    ctx.ellipse(245, H - 42, 46, 20, -0.08, 0, Math.PI * 2);
    ctx.ellipse(735, H - 40, 56, 24, 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#475569';
    ctx.fillRect(132, H - 50, 32, 10);

    // 6. Turbidity haze & suspended particles
    if (turbFactor > 0.08) {
      ctx.fillStyle = `rgba(180, 172, 130, ${turbFactor * 0.24})`;
      ctx.fillRect(0, waterlineY, W, H - waterlineY);
    }
    const visibleParticles = Math.round(10 + turbFactor * 38);
    for (let i = 0; i < visibleParticles; i++) {
      const pt = this.state.particles[i];
      if (!pt) break;
      ctx.fillStyle = turbFactor > 0.35 ? 'rgba(253, 230, 138, 0.36)' : 'rgba(224, 242, 254, 0.28)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Sinking Fish Food Pellets (triggered by Servo Motor Feeder)
    this.state.pellets.forEach((p) => {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });

    // 8. Swimming Aquarium Fish
    this.state.fish.forEach((f) => {
      this.drawFish(ctx, f);
    });

    // 9. Rising Oxygen Bubbles
    this.state.bubbles.forEach((b) => {
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // 10. Crisp Water Surface Specular Line
    ctx.strokeStyle = waterLevel >= 1 ? 'rgba(186, 230, 253, 0.72)' : 'rgba(248, 113, 113, 0.9)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 18) {
      const wave = Math.sin(x * 0.018 + tSec * 2.1) * 4.5 + Math.cos(x * 0.011 - tSec * 1.4) * 2.5;
      if (x === 0) ctx.moveTo(x, waterlineY + wave);
      else ctx.lineTo(x, waterlineY + wave);
    }
    ctx.stroke();

    ctx.restore();

    // Subtle temperature tint vignette if out of optimal range
    if (temperature > 29.5) {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.08)';
      ctx.fillRect(0, 0, W, H);
    } else if (temperature < 24.0) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fillRect(0, 0, W, H);
    }

    if (this.state.mode === 'live') {
      this.state.detectedBoxes = this.computeLiveFishBoxes(W, H, turbFactor);
      this.state.detectionSource = this.state.backendFishCount !== null
        ? 'Backend CV Sync'
        : 'Live Canvas CV';
      this.renderDetectionOverlay(W, H);
      this.updateDetectionStatusUI();
    }
  },

  computeLiveFishBoxes(W, H, turbFactor) {
    const baseConf = Math.max(0.76, 0.97 - turbFactor * 0.14);
    return this.state.fish.map((f, idx) => {
      const s = f.scale;
      const pad = 5 * s;
      const left = (f.dir >= 0 ? f.x - 31 * s : f.x - 23 * s) - pad;
      const right = (f.dir >= 0 ? f.x + 23 * s : f.x + 31 * s) + pad;
      const top = f.y - 17 * s - pad;
      const bottom = f.y + 13 * s + pad;
      const x = Math.max(0, left / W);
      const y = Math.max(0, top / H);
      const w = Math.min(1 - x, (right - left) / W);
      const h = Math.min(1 - y, (bottom - top) / H);
      const confOffset = ((idx % 4) - 1.5) * 0.012;
      return {
        id: idx + 1,
        x,
        y,
        w,
        h,
        label: 'fish',
        confidence: Math.min(0.99, Math.max(0.72, baseConf + confOffset))
      };
    });
  },

  getAnalysisContext() {
    if (!this.state.analysisCanvas) {
      const c = document.createElement('canvas');
      c.width = 240;
      c.height = 135;
      this.state.analysisCanvas = c;
    }
    return {
      canvas: this.state.analysisCanvas,
      ctx: this.state.analysisCanvas.getContext('2d', { willReadFrequently: true })
    };
  },

  resetStreamTracker() {
    this.state.bgGrayFrame = null;
    this.state.trackedBoxes = [];
    this.state.streamCountWindow = [];
    this.state.lastStreamSyncAt = 0;
  },

  startStreamAnalysis() {
    if (this.state.analysisTimer || !this.state.showDetections) return;
    this.state.analysisTimer = setInterval(() => {
      if (this.state.mode === 'stream' && this.state.showDetections) {
        this.analyzeStreamMedia();
      }
    }, 130);
  },

  stopStreamAnalysis() {
    if (this.state.analysisTimer) {
      clearInterval(this.state.analysisTimer);
      this.state.analysisTimer = null;
    }
  },

  runSnapshotDetection(snap) {
    if (!this.state.showDetections) {
      this.state.detectedBoxes = [];
      this.renderDetectionOverlay();
      this.updateDetectionStatusUI();
      return;
    }

    if (snap && Array.isArray(snap.detections) && snap.detections.length > 0) {
      this.state.detectedBoxes = snap.detections.map((d, idx) => ({
        id: d.id || idx + 1,
        x: Math.max(0, Math.min(1, Number(d.x || 0))),
        y: Math.max(0, Math.min(1, Number(d.y || 0))),
        w: Math.max(0.02, Math.min(1, Number(d.w || 0.08))),
        h: Math.max(0.02, Math.min(1, Number(d.h || 0.08))),
        label: d.label || 'fish',
        confidence: Number.isFinite(Number(d.confidence)) ? Number(d.confidence) : 0.92
      }));
      this.state.detectionSource = 'Backend CV';
      const snapImg = document.getElementById('tankFeedSnapshotImg');
      this.renderDetectionOverlay(snapImg?.naturalWidth || 960, snapImg?.naturalHeight || 540);
      this.updateDetectionStatusUI();
      return;
    }

    const snapImg = document.getElementById('tankFeedSnapshotImg');
    if (!snapImg || !snapImg.complete || !snapImg.naturalWidth) {
      this.state.detectedBoxes = [];
      this.state.detectionSource = 'Awaiting Snapshot';
      this.renderDetectionOverlay();
      this.updateDetectionStatusUI();
      return;
    }

    const boxes = this.detectBlobsFromElement(snapImg, false);
    if (boxes === null) {
      this.state.detectedBoxes = [];
      this.state.detectionSource = 'CORS Protected';
    } else {
      this.state.detectedBoxes = boxes;
      this.state.detectionSource = 'Snapshot CV';
    }
    this.renderDetectionOverlay(snapImg.naturalWidth, snapImg.naturalHeight);
    this.updateDetectionStatusUI();
  },

  analyzeStreamMedia() {
    const videoEl = document.getElementById('tankFeedVideo');
    const streamImg = document.getElementById('tankFeedStreamImg');
    const hasVideo = Boolean(this.state.localVideoUrl) && videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0;
    const hasStream = Boolean(this.state.streamUrl) && streamImg && streamImg.complete && streamImg.naturalWidth > 0;

    if (!hasVideo && !hasStream) return;

    const mediaEl = hasVideo ? videoEl : streamImg;
    const srcW = hasVideo ? videoEl.videoWidth : streamImg.naturalWidth;
    const srcH = hasVideo ? videoEl.videoHeight : streamImg.naturalHeight;
    const useMotion = hasVideo ? !videoEl.paused : true;

    const rawBoxes = this.detectBlobsFromElement(mediaEl, useMotion);
    if (rawBoxes === null) {
      this.state.detectedBoxes = [];
      this.state.detectionSource = 'Stream CORS Blocked';
      this.renderDetectionOverlay(srcW, srcH);
      this.updateDetectionStatusUI();
      return;
    }

    this.state.detectedBoxes = this.smoothTrackedBoxes(rawBoxes);
    this.state.detectionSource = hasVideo ? 'Video Motion CV' : 'MJPEG Motion CV';
    this.renderDetectionOverlay(srcW, srcH);
    this.updateDetectionStatusUI();

    // Auto-sync live hardware MJPEG stream count to backend every 4s
    if (hasStream && typeof App !== 'undefined' && App.syncDetectedFishCount) {
      const win = this.state.streamCountWindow;
      win.push(this.state.detectedBoxes.length);
      if (win.length > 15) win.shift();
      const now = Date.now();
      if (now - this.state.lastStreamSyncAt >= 4000) {
        this.state.lastStreamSyncAt = now;
        const sorted = [...win].sort((a, b) => a - b);
        const pIdx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.85));
        const stableCount = Math.max(this.state.detectedBoxes.length, sorted[pIdx] || 0);
        App.syncDetectedFishCount(this.state.activePondId, stableCount);
      }
    }
  },

  detectBlobsFromElement(mediaEl, useMotion) {
    const { canvas, ctx } = this.getAnalysisContext();
    if (!ctx) return [];
    const W = canvas.width;
    const H = canvas.height;

    let imgData;
    try {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(mediaEl, 0, 0, W, H);
      imgData = ctx.getImageData(0, 0, W, H).data;
    } catch (_err) {
      return null;
    }

    const totalPixels = W * H;
    const gray = new Float32Array(totalPixels);
    const rowR = new Float32Array(H);
    const rowG = new Float32Array(H);
    const rowB = new Float32Array(H);

    for (let y = 0; y < H; y++) {
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const p = i * 4;
        const r = imgData[p];
        const g = imgData[p + 1];
        const b = imgData[p + 2];
        gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
        rSum += r;
        gSum += g;
        bSum += b;
      }
      rowR[y] = rSum / W;
      rowG[y] = gSum / W;
      rowB[y] = bSum / W;
    }

    if (!this.state.bgGrayFrame || this.state.bgGrayFrame.length !== totalPixels) {
      this.state.bgGrayFrame = new Float32Array(gray);
    }
    const bg = this.state.bgGrayFrame;

    // Coarse 2x2 grid for fast connected-component clustering
    const gW = W >> 1;
    const gH = H >> 1;
    const mask = new Uint8Array(gW * gH);
    const yStart = Math.max(4, Math.round(gH * 0.11));
    const yEnd = Math.min(gH - 4, Math.round(gH * 0.87));

    for (let gy = yStart; gy < yEnd; gy++) {
      for (let gx = 2; gx < gW - 2; gx++) {
        const x = gx << 1;
        const y = gy << 1;
        const i = y * W + x;
        const p = i * 4;
        const r = imgData[p];
        const g = imgData[p + 1];
        const b = imgData[p + 2];

        const motionDiff = useMotion ? Math.abs(gray[i] - bg[i]) : 0;
        const colorDist = Math.hypot(r - rowR[y], g - rowG[y], b - rowB[y]);
        const warmBoost = r > b + 15 ? 24 : 0;
        const brightFishBoost = (!useMotion && gray[i] > 145 && colorDist > 42) ? 26 : 0;
        const isGreenPlantTint = !useMotion && g > r + 40 && g > b - 10 && r < 40;

        const isForeground = useMotion
          ? (motionDiff > 15 || (colorDist + warmBoost > 72 && motionDiff > 6))
          : (!isGreenPlantTint && (colorDist + warmBoost + brightFishBoost > 64));

        if (isForeground) {
          mask[gy * gW + gx] = 1;
        }
      }
    }

    if (useMotion) {
      for (let i = 0; i < totalPixels; i++) {
        const diff = Math.abs(gray[i] - bg[i]);
        const rate = diff > 15 ? 0.03 : 0.1;
        bg[i] = bg[i] * (1 - rate) + gray[i] * rate;
      }
    }

    const visited = new Uint8Array(gW * gH);
    const blobs = [];
    const queue = new Int32Array(gW * gH);

    for (let gy = yStart; gy < yEnd; gy++) {
      for (let gx = 2; gx < gW - 2; gx++) {
        const startIdx = gy * gW + gx;
        if (!mask[startIdx] || visited[startIdx]) continue;

        let head = 0;
        let tail = 0;
        queue[tail++] = startIdx;
        visited[startIdx] = 1;

        let minX = gx;
        let maxX = gx;
        let minY = gy;
        let maxY = gy;
        let cells = 0;

        while (head < tail) {
          const cur = queue[head++];
          const cx = cur % gW;
          const cy = (cur / gW) | 0;
          cells++;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 2 || nx >= gW - 2 || ny < yStart || ny >= yEnd) continue;
              const nIdx = ny * gW + nx;
              if (mask[nIdx] && !visited[nIdx]) {
                visited[nIdx] = 1;
                queue[tail++] = nIdx;
              }
            }
          }
        }

        const bw = (maxX - minX + 1) / gW;
        const bh = (maxY - minY + 1) / gH;
        const areaFrac = bw * bh;
        if (cells >= 3 && bw >= 0.018 && bh >= 0.016 && areaFrac <= 0.24 && (useMotion || bh <= bw * 1.4)) {
          const padX = 0.012;
          const padY = 0.015;
          const x = Math.max(0, minX / gW - padX);
          const y = Math.max(0, minY / gH - padY);
          const w = Math.min(1 - x, bw + padX * 2);
          const h = Math.min(1 - y, bh + padY * 2);
          const fillRatio = Math.min(1, cells / ((maxX - minX + 1) * (maxY - minY + 1)));
          const confidence = Math.min(0.96, Math.max(0.71, 0.72 + fillRatio * 0.24));
          blobs.push({ x, y, w, h, label: 'fish', confidence });
        }
      }
    }

    blobs.sort((a, b) => (b.w * b.h) - (a.w * a.h));
    return blobs.slice(0, 14).map((b, idx) => ({ ...b, id: idx + 1 }));
  },

  smoothTrackedBoxes(rawBoxes) {
    const prev = this.state.trackedBoxes || [];
    const next = rawBoxes.map((box, idx) => {
      const cx = box.x + box.w * 0.5;
      const cy = box.y + box.h * 0.5;
      let match = null;
      let bestDist = 0.09;
      for (const p of prev) {
        const px = p.x + p.w * 0.5;
        const py = p.y + p.h * 0.5;
        const dist = Math.hypot(cx - px, cy - py);
        if (dist < bestDist) {
          bestDist = dist;
          match = p;
        }
      }
      if (!match) return { ...box, id: idx + 1 };
      const alpha = 0.45;
      return {
        id: match.id,
        x: match.x * (1 - alpha) + box.x * alpha,
        y: match.y * (1 - alpha) + box.y * alpha,
        w: match.w * (1 - alpha) + box.w * alpha,
        h: match.h * (1 - alpha) + box.h * alpha,
        label: 'fish',
        confidence: match.confidence * 0.5 + box.confidence * 0.5
      };
    });
    this.state.trackedBoxes = next;
    return next;
  },

  getCoverTransform(srcW, srcH, dstW, dstH) {
    if (!srcW || !srcH) return { x: 0, y: 0, w: dstW, h: dstH };
    const scale = Math.max(dstW / srcW, dstH / srcH);
    const w = srcW * scale;
    const h = srcH * scale;
    return {
      x: (dstW - w) * 0.5,
      y: (dstH - h) * 0.5,
      w,
      h
    };
  },

  renderDetectionOverlay(srcW = 960, srcH = 540) {
    const overlay = document.getElementById('tankFeedOverlayCanvas');
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;

    const W = overlay.width;
    const H = overlay.height;
    ctx.clearRect(0, 0, W, H);

    if (!this.state.showDetections) return;
    const boxes = this.state.detectedBoxes || [];
    if (!boxes.length) return;

    const cover = this.getCoverTransform(srcW, srcH, W, H);
    ctx.save();
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.textBaseline = 'middle';

    boxes.forEach((box, idx) => {
      const bx = cover.x + box.x * cover.w;
      const by = cover.y + box.y * cover.h;
      const bw = Math.max(18, box.w * cover.w);
      const bh = Math.max(14, box.h * cover.h);

      if (bx + bw < 0 || by + bh < 0 || bx > W || by > H) return;

      // Translucent fill & crisp green bounding box
      ctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
      ctx.fillRect(bx, by, bw, bh);

      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 1.75;
      ctx.strokeRect(bx, by, bw, bh);

      // Corner accent ticks
      const cLen = Math.min(10, bw * 0.28, bh * 0.28);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(bx, by + cLen);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + cLen, by);
      // Top-right
      ctx.moveTo(bx + bw - cLen, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + cLen);
      // Bottom-left
      ctx.moveTo(bx, by + bh - cLen);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx + cLen, by + bh);
      // Bottom-right
      ctx.moveTo(bx + bw - cLen, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw, by + bh - cLen);
      ctx.stroke();

      // Label tag
      const pct = Math.round((box.confidence || 0.9) * 100);
      const labelText = `${box.label || 'fish'} #${box.id || idx + 1} · ${pct}%`;
      const textW = ctx.measureText(labelText).width;
      const tagW = textW + 10;
      const tagH = 17;
      const tagX = Math.max(2, Math.min(W - tagW - 2, bx));
      const tagY = by >= tagH + 4 ? by - tagH - 2 : by + 2;

      ctx.fillStyle = 'rgba(21, 128, 61, 0.92)';
      ctx.fillRect(tagX, tagY, tagW, tagH);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(labelText, tagX + 5, tagY + tagH * 0.5 + 0.5);
    });

    ctx.restore();
  },

  updateDetectionStatusUI() {
    const hudDetected = document.getElementById('tankHudDetected');
    const sideDetected = document.getElementById('feedSideDetected');
    const sideSource = document.getElementById('feedSideDetectSource');

    const activeCount = this.state.showDetections ? (this.state.detectedBoxes || []).length : null;

    if (hudDetected) {
      hudDetected.textContent = !this.state.showDetections
        ? 'Detection: OFF'
        : `Detected: ${activeCount ?? 0} Fish`;
    }
    if (sideDetected) {
      sideDetected.textContent = !this.state.showDetections
        ? 'Paused (OFF)'
        : `${activeCount ?? 0} Fish`;
    }
    if (sideSource) {
      const sourceText = !this.state.showDetections ? 'Overlay Hidden' : this.state.detectionSource;
      const backendNote = this.state.backendFishCount !== null
        ? ` · API CV: ${this.state.backendFishCount}`
        : '';
      sideSource.textContent = `${this.state.pondPopulation} · ${sourceText}${backendNote}`;
    }
  },

  drawFish(ctx, f) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(f.dir * f.scale, f.scale);

    const tailWag = Math.sin(f.phase * 2.1) * 5;

    // Tail fin
    ctx.fillStyle = f.fin;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-30, -10 + tailWag * 0.5);
    ctx.lineTo(-26, 0);
    ctx.lineTo(-30, 10 + tailWag * 0.5);
    ctx.closePath();
    ctx.fill();

    // Dorsal fin
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.quadraticCurveTo(4, -18, 10, -8);
    ctx.closePath();
    ctx.fill();

    // Body
    ctx.fillStyle = f.body;
    ctx.beginPath();
    ctx.ellipse(2, 0, 20, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Accent lateral stripe
    ctx.fillStyle = f.stripe;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(2, -1.5, 14, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(14, -2.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#091e3a';
    ctx.beginPath();
    ctx.arc(14.8, -2.5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = TankFeed;
}
