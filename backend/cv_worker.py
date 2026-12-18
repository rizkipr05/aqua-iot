#!/usr/bin/env python3
"""
Aqua Guardian - Automatic Fish Detection & Counting CV Worker
Supports:
  1. Single-frame detection via stdin (--stdin) for automatic server-side
     analysis on every ESP32-S3 OV2640 HTTP upload.
  2. Continuous ESP32-S3 MJPEG stream monitoring (--stream URL) with
     temporal percentile smoothing to estimate the real tank fish count.
"""

import argparse
import base64
import collections
import io
import json
import math
import sys
import time
import urllib.request

try:
    from PIL import Image
except ImportError:
    Image = None


ANALYSIS_W = 240
ANALYSIS_H = 135


def decode_image_bytes(raw_bytes):
    """Decode raw JPEG/PNG bytes or a data URL into an RGB PIL Image."""
    if Image is None:
        return None
    text_prefix = raw_bytes[:64].lstrip()
    if text_prefix.startswith(b"data:image/") and b"," in raw_bytes[:256]:
        _, b64_part = raw_bytes.split(b",", 1)
        raw_bytes = base64.b64decode(b64_part)
    if len(raw_bytes) < 100:
        return None
    try:
        img = Image.open(io.BytesIO(raw_bytes))
        return img.convert("RGB")
    except Exception:
        return None


def detect_fish_in_image(img, bg_gray=None):
    """
    Detect fish bounding boxes from an RGB PIL Image using scanline water-baseline
    subtraction, optional frame-motion differencing, and 2x2 grid clustering.
    Returns (boxes, updated_bg_gray).
    """
    resized = img.resize((ANALYSIS_W, ANALYSIS_H), Image.Resampling.BILINEAR)
    pixels = list(resized.getdata())
    w, h = ANALYSIS_W, ANALYSIS_H
    total = w * h

    gray = [0.0] * total
    row_r = [0.0] * h
    row_g = [0.0] * h
    row_b = [0.0] * h

    for y in range(h):
        rs = gs = bs = 0.0
        base = y * w
        for x in range(w):
            r, g, b = pixels[base + x]
            gray[base + x] = 0.299 * r + 0.587 * g + 0.114 * b
            rs += r
            gs += g
            bs += b
        row_r[y] = rs / w
        row_g[y] = gs / w
        row_b[y] = bs / w

    use_motion = bg_gray is not None and len(bg_gray) == total
    if bg_gray is None or len(bg_gray) != total:
        bg_gray = list(gray)

    gw = w // 2
    gh = h // 2
    mask = bytearray(gw * gh)
    y_start = max(4, round(gh * 0.11))
    y_end = min(gh - 4, round(gh * 0.87))

    for gy in range(y_start, y_end):
        y = gy * 2
        rr = row_r[y]
        rg = row_g[y]
        rb = row_b[y]
        row_offset = gy * gw
        for gx in range(2, gw - 2):
            idx = y * w + gx * 2
            r, g, b = pixels[idx]
            motion_diff = abs(gray[idx] - bg_gray[idx]) if use_motion else 0.0
            color_dist = math.sqrt((r - rr) ** 2 + (g - rg) ** 2 + (b - rb) ** 2)
            warm_boost = 24.0 if r > b + 15 else 0.0
            bright_boost = 26.0 if (not use_motion and gray[idx] > 145 and color_dist > 42) else 0.0
            is_plant_tint = (not use_motion) and (g > r + 40 and g > b - 10 and r < 40)

            if use_motion:
                fg = motion_diff > 15.0 or (color_dist + warm_boost > 72.0 and motion_diff > 6.0)
            else:
                fg = (not is_plant_tint) and (color_dist + warm_boost + bright_boost > 64.0)

            if fg:
                mask[row_offset + gx] = 1

    if use_motion:
        for i in range(total):
            diff = abs(gray[i] - bg_gray[i])
            rate = 0.03 if diff > 15.0 else 0.10
            bg_gray[i] = bg_gray[i] * (1.0 - rate) + gray[i] * rate

    visited = bytearray(gw * gh)
    blobs = []
    queue = collections.deque()

    for gy in range(y_start, y_end):
        for gx in range(2, gw - 2):
            start_idx = gy * gw + gx
            if not mask[start_idx] or visited[start_idx]:
                continue

            visited[start_idx] = 1
            queue.append(start_idx)
            min_x = max_x = gx
            min_y = max_y = gy
            cells = 0

            while queue:
                cur = queue.popleft()
                cx = cur % gw
                cy = cur // gw
                cells += 1
                if cx < min_x:
                    min_x = cx
                if cx > max_x:
                    max_x = cx
                if cy < min_y:
                    min_y = cy
                if cy > max_y:
                    max_y = cy

                for dy in (-1, 0, 1):
                    ny = cy + dy
                    if ny < y_start or ny >= y_end:
                        continue
                    ny_off = ny * gw
                    for dx in (-1, 0, 1):
                        if dx == 0 and dy == 0:
                            continue
                        nx = cx + dx
                        if nx < 2 or nx >= gw - 2:
                            continue
                        n_idx = ny_off + nx
                        if mask[n_idx] and not visited[n_idx]:
                            visited[n_idx] = 1
                            queue.append(n_idx)

            bw = (max_x - min_x + 1) / gw
            bh = (max_y - min_y + 1) / gh
            area_frac = bw * bh
            if cells >= 3 and bw >= 0.018 and bh >= 0.016 and area_frac <= 0.24 and (use_motion or bh <= bw * 1.45):
                pad_x = 0.012
                pad_y = 0.015
                x = max(0.0, min_x / gw - pad_x)
                y = max(0.0, min_y / gh - pad_y)
                box_w = min(1.0 - x, bw + pad_x * 2)
                box_h = min(1.0 - y, bh + pad_y * 2)
                fill_ratio = min(1.0, cells / ((max_x - min_x + 1) * (max_y - min_y + 1)))
                conf = min(0.96, max(0.71, 0.72 + fill_ratio * 0.24))
                blobs.append({
                    "x": round(x, 4),
                    "y": round(y, 4),
                    "w": round(box_w, 4),
                    "h": round(box_h, 4),
                    "label": "fish",
                    "confidence": round(conf, 3),
                })

    blobs.sort(key=lambda b: b["w"] * b["h"], reverse=True)
    detections = [{"id": idx + 1, **b} for idx, b in enumerate(blobs[:24])]
    return detections, bg_gray


def run_stdin_mode():
    raw = sys.stdin.buffer.read()
    img = decode_image_bytes(raw)
    if img is None:
        print(json.dumps({"fishCount": None, "detections": None}))
        return 0
    detections, _ = detect_fish_in_image(img, bg_gray=None)
    print(json.dumps({
        "fishCount": len(detections),
        "detections": detections,
    }))
    return 0


def iter_mjpeg_frames(stream_url, timeout=10):
    """Yield raw JPEG bytes from an HTTP multipart/x-mixed-replace MJPEG stream."""
    req = urllib.request.Request(stream_url, headers={"User-Agent": "AquaGuardian-CV/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        buf = bytearray()
        while True:
            chunk = resp.read(8192)
            if not chunk:
                break
            buf.extend(chunk)
            start = buf.find(b"\xff\xd8")
            end = buf.find(b"\xff\xd9", start + 2) if start != -1 else -1
            while start != -1 and end != -1:
                yield bytes(buf[start:end + 2])
                del buf[:end + 2]
                start = buf.find(b"\xff\xd8")
                end = buf.find(b"\xff\xd9", start + 2) if start != -1 else -1
            if len(buf) > 2_000_000:
                del buf[:-65536]


def post_json(url, payload):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        return resp.status


def run_stream_mode(stream_url, api_base, pond_id, interval_sec):
    if Image is None:
        print("[CV Worker] Pillow (PIL) is required for stream mode.", file=sys.stderr)
        return 1

    api_base = api_base.rstrip("/")
    upload_url = f"{api_base}/api/ponds/{pond_id}/camera/upload"
    bg_gray = None
    recent_counts = collections.deque(maxlen=15)
    last_post = 0.0

    print(f"[CV Worker] Watching {stream_url} -> {upload_url} (interval {interval_sec}s)")
    while True:
        try:
            for jpeg_bytes in iter_mjpeg_frames(stream_url):
                img = decode_image_bytes(jpeg_bytes)
                if img is None:
                    continue
                detections, bg_gray = detect_fish_in_image(img, bg_gray=bg_gray)
                recent_counts.append(len(detections))

                now = time.monotonic()
                if now - last_post >= interval_sec:
                    last_post = now
                    sorted_counts = sorted(recent_counts)
                    # Use 85th percentile across recent frames to counter temporary occlusion
                    p_idx = min(len(sorted_counts) - 1, int(len(sorted_counts) * 0.85))
                    stable_count = max(len(detections), sorted_counts[p_idx]) if sorted_counts else len(detections)

                    b64_str = base64.b64encode(jpeg_bytes).decode("ascii")
                    payload = {
                        "controller": "ESP32-S3",
                        "cameraModule": "OV2640",
                        "resolution": f"{img.width}x{img.height}",
                        "sizeBytes": len(jpeg_bytes),
                        "imageBase64": b64_str,
                        "fishCount": stable_count,
                        "detections": detections,
                    }
                    try:
                        status = post_json(upload_url, payload)
                        print(f"[CV Worker] Synced HTTP {status}: frame={len(detections)} stable={stable_count}")
                    except Exception as exc:
                        print(f"[CV Worker] Upload error: {exc}", file=sys.stderr)
        except KeyboardInterrupt:
            print("\n[CV Worker] Stopped.")
            return 0
        except Exception as exc:
            print(f"[CV Worker] Stream reconnect in 3s ({exc})", file=sys.stderr)
            bg_gray = None
            time.sleep(3)


def main():
    parser = argparse.ArgumentParser(description="Aqua Guardian CV Fish Counter")
    parser.add_argument("--stdin", action="store_true", help="Analyze single image from stdin and print JSON")
    parser.add_argument("--stream", help="ESP32-S3 MJPEG stream URL (e.g. http://192.168.1.50:81/stream)")
    parser.add_argument("--api", default="http://127.0.0.1:3000", help="Aqua Guardian API base URL")
    parser.add_argument("--pond", default="pond-1", help="Target pondId (default: pond-1)")
    parser.add_argument("--interval", type=float, default=2.5, help="Upload/sync interval in seconds")
    args = parser.parse_args()

    if args.stdin:
        return run_stdin_mode()
    if args.stream:
        return run_stream_mode(args.stream, args.api, args.pond, max(0.5, args.interval))

    parser.print_help()
    return 1


if __name__ == "__main__":
    sys.exit(main())
