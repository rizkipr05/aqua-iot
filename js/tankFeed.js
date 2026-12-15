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
    } else {
      if (streamVideo) streamVideo.classList.add('is-hidden');
      if (streamImg) streamImg.classList.add('is-hidden');
      if (streamPlaceholder) streamPlaceholder.classList.add('is-hidden');
      if (sourceLabel) {
        sourceLabel.textContent = this.state.mode === 'snapshot'
          ? 'ESP32-S3 · OV2640 SNAPSHOT'
          : 'LIVE TELEMETRY TANK FEED';
      }
    }
  },

  attachStreamUrl(url) {
    if (this.state.localVideoUrl) {
      URL.revokeObjectURL(this.state.localVideoUrl);
      this.state.localVideoUrl = null;
    }
    this.state.streamUrl = url;
    const streamImg = document.getElementById('tankFeedStreamImg');
    if (streamImg) {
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
    const videoEl = document.getElementById('tankFeedVideo');
    if (videoEl) {
      videoEl.src = objUrl;
      videoEl.loop = true;
      videoEl.muted = true;
      videoEl.play().catch(() => {});
    }
    this.setMode('stream');
    if (typeof App !== 'undefined' && App.showToast) {
      App.showToast(`Loaded tank video: ${file.name}`);
    }
  },

  clearCustomFeed() {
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
    if (pond.currentData) {
      this.state.telemetry = {
        temperature: Number(pond.currentData.temperature ?? 26.4),
        turbidity: Number(pond.currentData.turbidity ?? 6.8),
        light: Number(pond.currentData.light ?? 420),
        waterLevel: Number(pond.currentData.waterLevel ?? 1)
      };
    }

    if (pondChanged) {
      this.seedScene(pond.id);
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
    if (sideMeta) sideMeta.textContent = `${pond.capacity} · ${pond.population} · ${pond.location}`;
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
    const snap = (state.cameraSnapshots || []).find((s) => s.pondId === pond.id);

    if (snapImg && snap && snap.imageDataUrl) {
      snapImg.src = snap.imageDataUrl;
      snapImg.alt = `OV2640 snapshot of ${pond.name}`;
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

  seedScene(pondId) {
    const W = 960;
    const H = 540;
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

    const fishTypes = palettes[pondId] || palettes['pond-1'];
    const fishCount = pondId === 'pond-3' ? 11 : 9;
    this.state.fish = Array.from({ length: fishCount }, (_, i) => {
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
    });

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
