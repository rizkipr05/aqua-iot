'use strict';

const { execFile } = require('node:child_process');
const path = require('node:path');

const CV_WORKER_PATH = path.join(__dirname, 'cv_worker.py');
const PYTHON_CMD = process.env.AQUA_PYTHON_BIN || 'python3';

/**
 * Run automatic server-side fish detection on an uploaded image (data URL or base64).
 * Returns { fishCount, detections } or null if Python/Pillow is unavailable or the
 * payload is not a valid raster image (e.g. tiny unit-test placeholder).
 */
function detectFishFromImage(imageInput, timeoutMs = 4500) {
  return new Promise((resolve) => {
    if (!imageInput || typeof imageInput !== 'string' || imageInput.length < 160) {
      resolve(null);
      return;
    }

    const child = execFile(
      PYTHON_CMD,
      [CV_WORKER_PATH, '--stdin'],
      { timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        try {
          const parsed = JSON.parse(stdout.trim());
          if (!parsed || parsed.fishCount === null || !Array.isArray(parsed.detections)) {
            resolve(null);
            return;
          }
          resolve({
            fishCount: Number(parsed.fishCount),
            detections: parsed.detections
          });
        } catch {
          resolve(null);
        }
      }
    );

    child.on('error', () => resolve(null));
    if (child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(imageInput, 'utf8');
    }
  });
}

module.exports = {
  detectFishFromImage
};
