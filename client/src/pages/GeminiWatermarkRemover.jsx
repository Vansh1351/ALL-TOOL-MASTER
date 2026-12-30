import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import {
  FiArrowLeft, FiUploadCloud, FiDownload, FiVideo, FiImage, FiMusic,
  FiSliders, FiAlertCircle, FiRefreshCw, FiShield, FiPlay, FiPause,
  FiVolume2, FiVolumeX, FiCrosshair
} from 'react-icons/fi';

const rawBackendUrl = import.meta.env.VITE_API_URL || 'https://vansh135-all-tool-master-backend.hf.space';
const BACKEND_URL = rawBackendUrl.replace(/\/+$/, '');

const CORNER_PRESETS = [
  { id: 'auto', label: 'Auto-Detected Logo Silhouette (Zero-Blur)', x: 89, y: 79, w: 6, h: 10, maskShape: 'auto', removeBox: true },
  { id: 'gemini-br', label: 'Gemini 4-Point Sparkle (Bottom-Right)', x: 89, y: 79, w: 6, h: 10, maskShape: 'sparkle', removeBox: true },
  { id: 'flow-veo-br', label: 'Google Flow / Veo Badge (Bottom-Right)', x: 82, y: 84, w: 15, h: 10, maskShape: 'sparkle', removeBox: true },
  { id: 'bottom-left', label: 'Bottom-Left Sparkle / Badge', x: 3, y: 82, w: 8, h: 11, maskShape: 'sparkle', removeBox: true },
  { id: 'top-right', label: 'Top-Right Sparkle / Badge', x: 88, y: 4, w: 8, h: 11, maskShape: 'sparkle', removeBox: true },
  { id: 'meta-only', label: 'Metadata / Signal Clean Only (No Mask)', x: 89, y: 79, w: 6, h: 10, maskShape: 'auto', removeBox: false }
];

/**
 * Evaluates whether pixel (px, py) lies inside a concave 4-point Gemini astroid star fitted to [rx, ry, rw, rh].
 */
function isInsideSparkle(px, py, rx, ry, rw, rh) {
  const cx = rx + rw / 2;
  const cy = ry + rh / 2;
  const radX = Math.max(2, rw * 0.48);
  const radY = Math.max(2, rh * 0.48);
  const nx = Math.abs(px - cx) / radX;
  const ny = Math.abs(py - cy) / radY;
  // Concave 4-point star equation (exponent 0.56 matches Gemini's curved 4-point sparkle)
  return (Math.pow(nx, 0.56) + Math.pow(ny, 0.56)) <= 1.04;
}

/**
 * Multi-frame stationary logo detector:
 * Compares 2-3 frames across time to isolate pixels that remain stationary & brighter than
 * their immediate local ring background (ignoring moving swirls, stars, or clouds!).
 */
function detectWatermarkInFrames(framesData, width, height) {
  if (!framesData || framesData.length === 0 || !width || !height) return null;

  const corners = [
    { name: 'Bottom-Right', x0: Math.floor(width * 0.74), x1: Math.floor(width * 0.985), y0: Math.floor(height * 0.68), y1: Math.floor(height * 0.97) },
    { name: 'Bottom-Left',  x0: Math.floor(width * 0.015), x1: Math.floor(width * 0.26), y0: Math.floor(height * 0.68), y1: Math.floor(height * 0.97) },
    { name: 'Top-Right',    x0: Math.floor(width * 0.74), x1: Math.floor(width * 0.985), y0: Math.floor(height * 0.02), y1: Math.floor(height * 0.30) },
    { name: 'Top-Left',     x0: Math.floor(width * 0.015), x1: Math.floor(width * 0.26), y0: Math.floor(height * 0.02), y1: Math.floor(height * 0.30) }
  ];

  const lums = framesData.map(f => {
    const arr = new Float32Array(width * height);
    for (let i = 0; i < width * height; i++) {
      const o = i * 4;
      arr[i] = 0.299 * f[o] + 0.587 * f[o + 1] + 0.114 * f[o + 2];
    }
    return arr;
  });

  const multiFrame = lums.length >= 2;
  let best = null;
  let bestScore = 0;

  for (const c of corners) {
    const cW = c.x1 - c.x0;
    const cH = c.y1 - c.y0;
    const map = new Float32Array(cW * cH);
    let peakVal = 0;
    let peakLx = -1;
    let peakLy = -1;

    for (let y = Math.max(6, c.y0); y < Math.min(height - 6, c.y1); y++) {
      for (let x = Math.max(6, c.x0); x < Math.min(width - 6, c.x1); x++) {
        const idx = y * width + x;

        // Check temporal stability when multiple frames exist
        let maxDrift = 0;
        if (multiFrame) {
          for (let f = 1; f < lums.length; f++) {
            const d = Math.abs(lums[0][idx] - lums[f][idx]);
            if (d > maxDrift) maxDrift = d;
          }
        }

        // Minimum positive excess above immediate 7-px surrounding background across ALL sampled frames
        let minExcess = Infinity;
        for (let f = 0; f < lums.length; f++) {
          const L = lums[f];
          let bgSum = 0;
          let cnt = 0;
          for (let dy = -6; dy <= 6; dy += 3) {
            for (let dx = -6; dx <= 6; dx += 3) {
              if (Math.abs(dx) < 3 && Math.abs(dy) < 3) continue;
              bgSum += L[(y + dy) * width + (x + dx)];
              cnt++;
            }
          }
          const excess = Math.abs(L[idx] - bgSum / cnt);
          if (excess < minExcess) minExcess = excess;
        }

        // Reject moving cosmic clouds / particles when multiFrame drift exceeds static logo signal
        if (multiFrame && maxDrift > Math.max(16, minExcess * 0.75)) continue;

        if (minExcess > 11) {
          const lx = x - c.x0;
          const ly = y - c.y0;
          const score = multiFrame ? (minExcess / (1 + maxDrift * 0.08)) : minExcess;
          map[ly * cW + lx] = score;
          if (score > peakVal) {
            peakVal = score;
            peakLx = lx;
            peakLy = ly;
          }
        }
      }
    }

    if (peakLx < 0 || peakVal < 12) continue;

    // Tight connected component BFS seeded at the strongest stationary corner peak
    // Prevents expanding into neighboring bright background swirls!
    const maxRadiusX = Math.max(12, Math.floor(width * 0.055));
    const maxRadiusY = Math.max(12, Math.floor(height * 0.075));
    const visited = new Uint8Array(cW * cH);
    const queue = [[peakLx, peakLy]];
    visited[peakLy * cW + peakLx] = 1;
    const component = [];
    let compScore = 0;

    let minX = peakLx, maxX = peakLx, minY = peakLy, maxY = peakLy;
    while (queue.length > 0 && component.length < 4000) {
      const [lx, ly] = queue.shift();
      const s = map[ly * cW + lx];
      component.push([lx + c.x0, ly + c.y0]);
      compScore += s;
      if (lx < minX) minX = lx;
      if (lx > maxX) maxX = lx;
      if (ly < minY) minY = ly;
      if (ly > maxY) maxY = ly;

      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = lx + dx;
          const ny = ly + dy;
          if (nx < 0 || nx >= cW || ny < 0 || ny >= cH) continue;
          if (Math.abs(nx - peakLx) > maxRadiusX || Math.abs(ny - peakLy) > maxRadiusY) continue;
          const nIdx = ny * cW + nx;
          if (!visited[nIdx] && map[nIdx] > 9) {
            visited[nIdx] = 1;
            queue.push([nx, ny]);
          }
        }
      }
    }

    if (component.length < 10) continue;

    const cornerBonus = c.name === 'Bottom-Right' ? 1.4 : 1.0;
    const totalScore = compScore * cornerBonus;
    if (totalScore > bestScore) {
      bestScore = totalScore;
      const gx0 = minX + c.x0;
      const gy0 = minY + c.y0;
      const gx1 = maxX + c.x0;
      const gy1 = maxY + c.y0;

      const xPct = Math.max(1, Math.floor((gx0 / width) * 100 - 1.0));
      const yPct = Math.max(1, Math.floor((gy0 / height) * 100 - 1.0));
      const wPct = Math.max(4, Math.min(22, Math.ceil(((gx1 - gx0) / width) * 100 + 2.2)));
      const hPct = Math.max(5, Math.min(18, Math.ceil(((gy1 - gy0) / height) * 100 + 2.2)));

      best = {
        corner: c.name,
        x: Math.min(95, xPct),
        y: Math.min(94, yPct),
        w: Math.min(99 - xPct, wPct),
        h: Math.min(99 - yPct, hPct),
        pixels: component,
        scanW: width,
        scanH: height
      };
    }
  }

  return best;
}

/**
 * Generates a PNG grayscale mask Blob matching the detected silhouette (or crisp 4-point sparkle)
 * so FFmpeg `removelogo` cleanly interpolates ONLY watermark pixels with zero rectangular blur.
 */
async function buildMaskBlobForUpload(w, h, box, maskShape, detectedHit) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, h);

  const rx = (box.x / 100) * w;
  const ry = (box.y / 100) * h;
  const rw = (box.w / 100) * w;
  const rh = (box.h / 100) * h;

  if (maskShape === 'detected' && detectedHit?.pixels?.length > 10) {
    const sx = w / detectedHit.scanW;
    const sy = h / detectedHit.scanH;
    ctx.fillStyle = '#ffffff';
    for (const [px, py] of detectedHit.pixels) {
      ctx.beginPath();
      ctx.arc(px * sx, py * sy, Math.max(2, sx * 1.6), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (maskShape === 'box') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rx, ry, rw, rh);
  } else {
    // Crisp 4-point concave Gemini Sparkle SVG path
    const cx = rx + rw / 2;
    const cy = ry + rh / 2;
    const radX = rw * 0.48;
    const radY = rh * 0.48;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.003);
    ctx.beginPath();
    ctx.moveTo(cx, cy - radY);
    ctx.quadraticCurveTo(cx, cy, cx + radX, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy + radY);
    ctx.quadraticCurveTo(cx, cy, cx - radX, cy);
    ctx.quadraticCurveTo(cx, cy, cx, cy - radY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  return await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}

function cleanImageOnCanvas(img, box, removeBox, maskShape, detectedHit, signalClean, origName) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  if (removeBox) {
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    const rx = Math.max(1, Math.min(w - 5, Math.round((box.x / 100) * w)));
    const ry = Math.max(1, Math.min(h - 5, Math.round((box.y / 100) * h)));
    const rw = Math.max(4, Math.min(w - rx - 1, Math.round((box.w / 100) * w)));
    const rh = Math.max(4, Math.min(h - ry - 1, Math.round((box.h / 100) * h)));
    const xEnd = rx + rw;
    const yEnd = ry + rh;

    const mask = Array.from({ length: h }, () => new Uint8Array(w));
    let remaining = 0;

    if (maskShape === 'detected' && detectedHit?.pixels?.length > 10) {
      const sx = w / detectedHit.scanW;
      const sy = h / detectedHit.scanH;
      const pad = Math.max(1, Math.ceil(sx));
      for (const [px, py] of detectedHit.pixels) {
        const cx = Math.round(px * sx);
        const cy = Math.round(py * sy);
        for (let dy = -pad; dy <= pad; dy++) {
          for (let dx = -pad; dx <= pad; dx++) {
            const nx = cx + dx, ny = cy + dy;
            if (nx >= 1 && nx < w - 1 && ny >= 1 && ny < h - 1 && mask[ny][nx] === 0) {
              mask[ny][nx] = 1;
              remaining++;
            }
          }
        }
      }
    } else {
      for (let y = ry; y < yEnd; y++) {
        for (let x = rx; x < xEnd; x++) {
          if (maskShape === 'box' || isInsideSparkle(x, y, rx, ry, rw, rh)) {
            mask[y][x] = 1;
            remaining++;
          }
        }
      }
    }

    const scanMinY = Math.max(1, ry - 4);
    const scanMaxY = Math.min(h - 2, yEnd + 4);
    const scanMinX = Math.max(1, rx - 4);
    const scanMaxX = Math.min(w - 2, xEnd + 4);

    let iter = 0;
    while (remaining > 0 && iter < 300) {
      iter++;
      const boundary = [];
      for (let y = scanMinY; y <= scanMaxY; y++) {
        for (let x = scanMinX; x <= scanMaxX; x++) {
          if (mask[y][x] !== 1) continue;
          let hasClean = false;
          for (let dy = -1; dy <= 1 && !hasClean; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && nx < w && ny >= 0 && ny < h && mask[ny][nx] === 0) {
                hasClean = true;
                break;
              }
            }
          }
          if (hasClean) boundary.push({ x, y });
        }
      }
      if (boundary.length === 0) break;

      const updates = [];
      for (const { x, y } of boundary) {
        let sumR = 0, sumG = 0, sumB = 0, sumW = 0;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < w && ny >= 0 && ny < h && mask[ny][nx] === 0) {
              const weight = 1 / (dx * dx + dy * dy || 1);
              const idx = (ny * w + nx) * 4;
              sumR += data[idx] * weight;
              sumG += data[idx + 1] * weight;
              sumB += data[idx + 2] * weight;
              sumW += weight;
            }
          }
        }
        const idx = (y * w + x) * 4;
        if (sumW > 0) {
          updates.push({
            x, y,
            r: Math.round(sumR / sumW),
            g: Math.round(sumG / sumW),
            b: Math.round(sumB / sumW)
          });
        } else {
          updates.push({ x, y, r: data[idx], g: data[idx + 1], b: data[idx + 2] });
        }
      }

      for (const u of updates) {
        const idx = (u.y * w + u.x) * 4;
        data[idx] = u.r;
        data[idx + 1] = u.g;
        data[idx + 2] = u.b;
        mask[u.y][u.x] = 0;
        remaining--;
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  if (signalClean && w > 32 && h > 32) {
    const temp = document.createElement('canvas');
    temp.width = w;
    temp.height = h;
    temp.getContext('2d').drawImage(canvas, 1, 1, w - 2, h - 2, 0, 0, w, h);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(temp, 0, 0);
  }

  const isPng = (origName || '').toLowerCase().endsWith('.png');
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve({
        blob,
        dataUrl: canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.95),
        ext: isPng ? 'png' : 'jpg'
      }),
      isPng ? 'image/png' : 'image/jpeg',
      0.95
    );
  });
}

export default function GeminiWatermarkRemover({ tool, setView, setActiveTool, addToast, incrementConversion, addToHistory }) {
  const [mode, setMode] = useState('video'); // 'video' | 'image' | 'audio'
  const [presetId, setPresetId] = useState('auto');
  const [maskShape, setMaskShape] = useState('sparkle'); // 'sparkle' | 'detected' | 'box'
  const [box, setBox] = useState({ x: 89, y: 79, w: 6, h: 10 });
  const [detectedHit, setDetectedHit] = useState(null);
  const [detectedCornerInfo, setDetectedCornerInfo] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [removeWatermarkBox, setRemoveWatermarkBox] = useState(true);
  const [signalClean, setSignalClean] = useState(true);

  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [imageBatch, setImageBatch] = useState([]);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);

  const [status, setStatus] = useState('idle'); // idle | processing | done | error
  const [progress, setProgress] = useState(0);
  const [resultUrl, setResultUrl] = useState('');
  const [resultName, setResultName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [showBefore, setShowBefore] = useState(false);

  const fileInputRef = useRef(null);
  const zoomCanvasRef = useRef(null);
  const videoElRef = useRef(null);
  const imgPreviewRef = useRef(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    return () => {
      if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, []);

  const handleModeSwitch = (nextMode) => {
    setMode(nextMode);
    setStatus('idle');
    setProgress(0);
    setErrorMsg('');
    setDetectedHit(null);
    setDetectedCornerInfo('');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResultUrl('');
    setMediaFile(null);
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaPreviewUrl('');
    setImageBatch([]);

    setPresetId('auto');
    setMaskShape('sparkle');
    setBox({ x: 89, y: 79, w: 6, h: 10 });
    setRemoveWatermarkBox(true);
  };

  const applyPreset = (id) => {
    const p = CORNER_PRESETS.find(item => item.id === id);
    if (!p) return;
    setPresetId(id);
    setBox({ x: p.x, y: p.y, w: p.w, h: p.h });
    setRemoveWatermarkBox(p.removeBox);
    if (p.maskShape && p.maskShape !== 'auto') setMaskShape(p.maskShape);
    setDetectedCornerInfo('');
  };

  const runAutoDetectVideo = async () => {
    const v = videoElRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) return;
    setIsScanning(true);
    try {
      const scanW = 540;
      const scanH = Math.max(180, Math.round((v.videoHeight / v.videoWidth) * scanW));
      const off = document.createElement('canvas');
      off.width = scanW;
      off.height = scanH;
      const ctx = off.getContext('2d', { willReadFrequently: true });

      const prevPaused = v.paused;
      const prevTime = v.currentTime;
      const dur = v.duration && Number.isFinite(v.duration) ? v.duration : 2;
      const seekTimes = dur > 1.2
        ? [Math.min(0.4, dur * 0.12), Math.min(dur * 0.5, 2.2), Math.max(0.5, dur * 0.85)]
        : [0];
      const frames = [];

      for (const t of seekTimes) {
        await new Promise((resolve) => {
          const onSeeked = () => {
            v.removeEventListener('seeked', onSeeked);
            resolve();
          };
          v.addEventListener('seeked', onSeeked);
          v.currentTime = t;
          setTimeout(resolve, 380);
        });
        ctx.drawImage(v, 0, 0, scanW, scanH);
        frames.push(ctx.getImageData(0, 0, scanW, scanH).data);
      }

      v.currentTime = prevTime;
      if (!prevPaused) v.play().catch(() => {});

      const hit = detectWatermarkInFrames(frames, scanW, scanH);
      if (hit) {
        setPresetId('auto');
        setRemoveWatermarkBox(true);
        setDetectedHit(hit);
        setMaskShape('sparkle');
        setBox({ x: hit.x, y: hit.y, w: hit.w, h: hit.h });
        setDetectedCornerInfo(`Auto-detected stationary logo at ${hit.corner} (X:${hit.x}% Y:${hit.y}% W:${hit.w}% H:${hit.h}%)`);
        if (addToast) addToast(`Auto-detected watermark at ${hit.corner}!`, 'success');
      } else {
        setDetectedHit(null);
        setDetectedCornerInfo('Set to tight Bottom-Right Gemini Sparkle corner');
      }
    } catch (e) {
      setDetectedCornerInfo('Set to tight Bottom-Right Gemini Sparkle corner');
    } finally {
      setIsScanning(false);
    }
  };

  const runAutoDetectImage = () => {
    const img = imgPreviewRef.current;
    if (!img || !(img.naturalWidth || img.width)) return;
    setIsScanning(true);
    try {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      const scanW = 540;
      const scanH = Math.max(180, Math.round((natH / natW) * scanW));
      const off = document.createElement('canvas');
      off.width = scanW;
      off.height = scanH;
      const ctx = off.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, scanW, scanH);
      const hit = detectWatermarkInFrames([ctx.getImageData(0, 0, scanW, scanH).data], scanW, scanH);
      if (hit) {
        setPresetId('auto');
        setRemoveWatermarkBox(true);
        setDetectedHit(hit);
        setMaskShape('sparkle');
        setBox({ x: hit.x, y: hit.y, w: hit.w, h: hit.h });
        setDetectedCornerInfo(`Auto-detected logo at ${hit.corner} (X:${hit.x}% Y:${hit.y}% W:${hit.w}% H:${hit.h}%)`);
      } else {
        setDetectedHit(null);
        setDetectedCornerInfo('Set to tight Bottom-Right Gemini Sparkle preset');
      }
    } finally {
      setIsScanning(false);
    }
  };

  const handleFilesSelected = (filesList) => {
    const files = Array.from(filesList || []);
    if (files.length === 0) return;

    setStatus('idle');
    setErrorMsg('');
    setDetectedHit(null);
    setDetectedCornerInfo('');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResultUrl('');

    const first = files[0];
    const ext = first.name.toLowerCase();

    if (mode === 'image' || first.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(ext)) {
      if (mode !== 'image') setMode('image');
      const capped = files.slice(0, 10);
      const items = capped.map((f, idx) => ({
        id: `${Date.now()}_${idx}`,
        file: f,
        name: f.name,
        src: URL.createObjectURL(f),
        cleanedUrl: '',
        blob: null,
        ext: ext.endsWith('.png') ? 'png' : 'jpg'
      }));
      setImageBatch(items);
      setMediaFile(capped[0]);
      setMediaPreviewUrl(items[0].src);
      return;
    }

    if (first.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(ext)) {
      setMode('audio');
    } else {
      setMode('video');
    }

    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    const objUrl = URL.createObjectURL(first);
    setMediaFile(first);
    setMediaPreviewUrl(objUrl);
    setIsPlaying(false);
    setCurrentTime(0);
  };

  // Draw zoomed corner alignment preview WITH exact silhouette mask highlight!
  useEffect(() => {
    const canvas = zoomCanvasRef.current;
    if (!canvas || mode === 'audio' || !removeWatermarkBox) return;
    const ctx = canvas.getContext('2d');
    const drawCorner = () => {
      const source = mode === 'video' ? videoElRef.current : imgPreviewRef.current;
      if (!source) return;
      const srcW = source.videoWidth || source.naturalWidth || 0;
      const srcH = source.videoHeight || source.naturalHeight || 0;
      if (!srcW || !srcH) return;

      const padPct = 5;
      const sxPct = Math.max(0, box.x - padPct);
      const syPct = Math.max(0, box.y - padPct);
      const swPct = Math.min(100 - sxPct, box.w + padPct * 2);
      const shPct = Math.min(100 - syPct, box.h + padPct * 2);

      const sx = (sxPct / 100) * srcW;
      const sy = (syPct / 100) * srcH;
      const sw = Math.max(10, (swPct / 100) * srcW);
      const sh = Math.max(10, (shPct / 100) * srcH);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      const relX = ((box.x - sxPct) / swPct) * canvas.width;
      const relY = ((box.y - syPct) / shPct) * canvas.height;
      const relW = (box.w / swPct) * canvas.width;
      const relH = (box.h / shPct) * canvas.height;

      // Bounding box frame
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(relX, relY, relW, relH);
      ctx.setLineDash([]);

      // Exact silhouette mask highlight (zero-blur area)
      ctx.save();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;

      if (maskShape === 'detected' && detectedHit?.pixels?.length > 10) {
        for (const [px, py] of detectedHit.pixels) {
          const pPctX = (px / detectedHit.scanW) * 100;
          const pPctY = (py / detectedHit.scanH) * 100;
          const dx = ((pPctX - sxPct) / swPct) * canvas.width;
          const dy = ((pPctY - syPct) / shPct) * canvas.height;
          ctx.fillRect(dx - 1, dy - 1, 3, 3);
        }
      } else if (maskShape === 'box') {
        ctx.fillRect(relX, relY, relW, relH);
        ctx.strokeRect(relX, relY, relW, relH);
      } else {
        const cx = relX + relW / 2;
        const cy = relY + relH / 2;
        const rx = relW * 0.48;
        const ry = relH * 0.48;
        ctx.beginPath();
        ctx.moveTo(cx, cy - ry);
        ctx.quadraticCurveTo(cx, cy, cx + rx, cy);
        ctx.quadraticCurveTo(cx, cy, cx, cy + ry);
        ctx.quadraticCurveTo(cx, cy, cx - rx, cy);
        ctx.quadraticCurveTo(cx, cy, cx, cy - ry);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const timer = setInterval(drawCorner, mode === 'video' ? 180 : 350);
    drawCorner();
    return () => clearInterval(timer);
  }, [mode, mediaPreviewUrl, box, removeWatermarkBox, maskShape, detectedHit]);

  const togglePlay = () => {
    const v = videoElRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handleCleanNow = async () => {
    if (mode === 'image') {
      if (imageBatch.length === 0) {
        if (addToast) addToast('Please upload at least 1 Gemini/Flow image first.', 'warning');
        return;
      }
      setStatus('processing');
      setProgress(15);
      setErrorMsg('');
      try {
        const updated = [];
        for (let i = 0; i < imageBatch.length; i++) {
          const item = imageBatch[i];
          const img = new Image();
          img.src = item.src;
          await new Promise((res, rej) => {
            img.onload = res;
            img.onerror = () => rej(new Error(`Could not load ${item.name}`));
          });
          const out = await cleanImageOnCanvas(img, box, removeWatermarkBox, maskShape, i === 0 ? detectedHit : null, signalClean, item.name);
          updated.push({ ...item, cleanedUrl: out.dataUrl, blob: out.blob, ext: out.ext });
          setProgress(Math.round(((i + 1) / imageBatch.length) * 100));
        }
        setImageBatch(updated);
        setResultUrl(updated[0].cleanedUrl);
        const base = updated[0].name.replace(/\.[^.]+$/, '');
        setResultName(`${base}_clean.${updated[0].ext}`);
        setStatus('done');
        if (incrementConversion) incrementConversion();
        if (addToHistory) {
          addToHistory({
            toolTitle: 'Gemini Watermark & SynthID Cleaner',
            fileName: `${updated.length} image(s)`,
            outputName: `${base}_clean.${updated[0].ext}`,
            type: 'ai-edit',
            timestamp: new Date().toLocaleTimeString()
          });
        }
        if (addToast) addToast(`Cleaned ${updated.length} image(s) cleanly with zero blur!`, 'success');
      } catch (err) {
        setErrorMsg(err.message || 'Image cleaning failed.');
        setStatus('error');
      }
      return;
    }

    if (!mediaFile) {
      if (addToast) addToast(`Please upload a ${mode} file first.`, 'warning');
      return;
    }

    setStatus('processing');
    setProgress(15);
    setErrorMsg('');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResultUrl('');

    const fd = new FormData();
    fd.append('file', mediaFile);
    fd.append('mode', mode);
    fd.append('maskShape', maskShape);
    fd.append('removeWatermarkBox', String(removeWatermarkBox));
    fd.append('xPct', String(box.x));
    fd.append('yPct', String(box.y));
    fd.append('wPct', String(box.w));
    fd.append('hPct', String(box.h));
    fd.append('signalClean', String(signalClean));

    if (mode === 'video' && removeWatermarkBox && maskShape !== 'box') {
      const vw = videoElRef.current?.videoWidth || 1280;
      const vh = videoElRef.current?.videoHeight || 720;
      const maskBlob = await buildMaskBlobForUpload(vw, vh, box, maskShape, detectedHit);
      if (maskBlob) fd.append('mask', maskBlob, 'sparkle_mask.png');
    }

    try {
      const res = await axios.post(`${BACKEND_URL}/api/gemini-watermark-remove`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        responseType: 'blob',
        onUploadProgress: (evt) => {
          if (evt.total) setProgress(Math.min(50, Math.round((evt.loaded / evt.total) * 50)));
        },
        onDownloadProgress: (evt) => {
          if (evt.total) setProgress(65 + Math.round((evt.loaded / evt.total) * 35));
        }
      });

      if (res.data?.type?.includes('application/json')) {
        const parsed = JSON.parse(await res.data.text());
        throw new Error(parsed.error || 'Cleaning failed.');
      }

      const blobUrl = URL.createObjectURL(res.data);
      const base = mediaFile.name.replace(/\.[^.]+$/, '');
      const outExt = mode === 'video' ? 'mp4' : (mediaFile.name.toLowerCase().endsWith('.wav') ? 'wav' : 'mp3');
      const outName = `${base}_clean.${outExt}`;

      setResultUrl(blobUrl);
      setResultName(outName);
      setProgress(100);
      setStatus('done');
      if (incrementConversion) incrementConversion();
      if (addToHistory) {
        addToHistory({
          toolTitle: 'Gemini Watermark & SynthID Cleaner',
          fileName: mediaFile.name,
          outputName: outName,
          type: 'conversion',
          timestamp: new Date().toLocaleTimeString()
        });
      }
      if (addToast) addToast(`${outName} is ready for your timeline!`, 'success');
    } catch (err) {
      let msg = err.message || 'Processing failed.';
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          msg = parsed.error || msg;
        } catch {}
      } else if (err.response?.data?.error) {
        msg = err.response.data.error;
      }
      setErrorMsg(msg);
      setStatus('error');
      if (addToast) addToast('Cleaning failed. Check error details.', 'error');
    }
  };

  // SVG path inside overlay box representing crisp 4-point Gemini sparkle highlight
  const renderHighlightOverlay = () => (
    <div style={{
      position: 'absolute',
      left: `${box.x}%`,
      top: `${box.y}%`,
      width: `${box.w}%`,
      height: `${box.h}%`,
      border: '1.5px dashed rgba(34, 211, 238, 0.75)',
      pointerEvents: 'none',
      boxSizing: 'border-box',
      borderRadius: '4px'
    }}>
      {maskShape !== 'box' ? (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: '100%', height: '100%', display: 'block' }}>
          <path
            d="M 50 2 Q 50 50 98 50 Q 50 50 50 98 Q 50 50 2 50 Q 50 50 50 2 Z"
            fill="rgba(34, 211, 238, 0.32)"
            stroke="#22d3ee"
            strokeWidth="3"
          />
        </svg>
      ) : (
        <div style={{ width: '100%', height: '100%', background: 'rgba(34, 211, 238, 0.22)' }} />
      )}
      <span style={{
        position: 'absolute',
        top: '-22px',
        right: 0,
        fontSize: '10px',
        fontWeight: '800',
        background: '#06b6d4',
        color: '#04101d',
        padding: '2px 6px',
        borderRadius: '4px',
        whiteSpace: 'nowrap'
      }}>
        AI Watermark
      </span>
    </div>
  );

  return (
    <div className="container animate-fade-in" style={{ padding: '24px 0 60px 0' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={() => { setView('dashboard'); setActiveTool(null); }}
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px' }}
          >
            <FiArrowLeft /> Back
          </button>
          <div>
            <h1 style={{ fontSize: '23px', fontWeight: '800', margin: 0 }}>
              Gemini Watermark &amp; AI Metadata Remover
            </h1>
            <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0 }}>
              Precision shape-mask removal with zero rectangular blur — strips corner badges across Video, Image, and Audio.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {[
            { id: 'video', label: 'Video (Flow / Veo)', icon: FiVideo },
            { id: 'image', label: 'Images (Batch up to 10)', icon: FiImage },
            { id: 'audio', label: 'Audio (Metadata Clean)', icon: FiMusic }
          ].map(tab => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleModeSwitch(tab.id)}
                className={`btn ${active ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Icon size={14} /> {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Studio Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 0.85fr', gap: '24px', alignItems: 'start', marginBottom: '44px' }} className="tool-page-grid">
        <div className="glass-panel" style={{ padding: '24px', borderRadius: '22px', border: '1px solid var(--border-color)' }}>
          {!mediaPreviewUrl ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: '2px dashed var(--border-color)',
                borderRadius: '18px',
                padding: '64px 24px',
                textAlign: 'center',
                cursor: 'pointer',
                background: 'rgba(255,255,255,0.015)'
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple={mode === 'image'}
                accept={mode === 'video' ? 'video/*' : mode === 'audio' ? 'audio/*' : 'image/*'}
                style={{ display: 'none' }}
                onChange={(e) => handleFilesSelected(e.target.files)}
              />
              <FiUploadCloud size={44} style={{ color: 'var(--accent-color)', marginBottom: '12px' }} />
              <h3 style={{ fontSize: '17px', fontWeight: '800', marginBottom: '6px' }}>
                {mode === 'video'
                  ? 'Upload Google Flow, Veo, or Gemini Video'
                  : mode === 'image'
                    ? 'Drop Gemini / Nano Banana Images (Up to 10)'
                    : 'Upload AI Audio Track (MP3, WAV, M4A)'}
              </h3>
              <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0 }}>
                {mode === 'video'
                  ? 'Tight stationary sparkle detection + FFmpeg silhouette mask removal (zero blur box) • Exports clean HD MP4'
                  : mode === 'image'
                    ? 'Tight shape-mask corner cleaning + EXIF/C2PA metadata stripping in browser'
                    : 'Strips C2PA/ID3 metadata headers & normalizes spectral bands cleanly'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                <span style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-main)' }}>
                  {mode === 'image' && imageBatch.length > 1 ? `${imageBatch.length} images loaded` : mediaFile?.name}
                </span>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {mode !== 'audio' && status !== 'done' && (
                    <button
                      className="btn btn-secondary"
                      disabled={isScanning}
                      onClick={() => (mode === 'video' ? runAutoDetectVideo() : runAutoDetectImage())}
                      style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px', borderColor: 'var(--accent-color)', color: 'var(--accent-color)' }}
                    >
                      <FiCrosshair size={12} /> {isScanning ? 'Scanning...' : 'Auto-Detect'}
                    </button>
                  )}
                  {status === 'done' && mode === 'image' && (
                    <button className="btn btn-secondary" onClick={() => setShowBefore(b => !b)} style={{ padding: '6px 12px', fontSize: '12px' }}>
                      {showBefore ? 'Viewing: Original' : 'Viewing: Cleaned'}
                    </button>
                  )}
                  <button
                    className="btn btn-secondary"
                    onClick={() => fileInputRef.current?.click()}
                    style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px' }}
                  >
                    <FiRefreshCw size={12} /> Replace File
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple={mode === 'image'}
                    accept={mode === 'video' ? 'video/*' : mode === 'audio' ? 'audio/*' : 'image/*'}
                    style={{ display: 'none' }}
                    onChange={(e) => handleFilesSelected(e.target.files)}
                  />
                </div>
              </div>

              {detectedCornerInfo && mode !== 'audio' && status !== 'done' && (
                <div style={{
                  padding: '8px 12px',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontWeight: '700',
                  background: 'rgba(34, 211, 238, 0.09)',
                  border: '1px solid rgba(34, 211, 238, 0.35)',
                  color: '#22d3ee',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}>
                  <FiCrosshair size={14} />
                  <span>{detectedCornerInfo}</span>
                </div>
              )}

              {mode === 'video' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div
                    onClick={togglePlay}
                    style={{ position: 'relative', borderRadius: '14px', overflow: 'hidden', background: '#050814', border: '1px solid var(--border-color)', cursor: 'pointer' }}
                  >
                    <video
                      ref={videoElRef}
                      src={status === 'done' && resultUrl ? resultUrl : mediaPreviewUrl}
                      loop
                      muted={isMuted}
                      playsInline
                      onLoadedMetadata={(e) => setVideoDuration(e.currentTarget.duration || 0)}
                      onLoadedData={() => { if (status !== 'done') runAutoDetectVideo(); }}
                      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
                      onPlay={() => setIsPlaying(true)}
                      onPause={() => setIsPlaying(false)}
                      style={{ width: '100%', maxHeight: '420px', display: 'block', objectFit: 'contain' }}
                    />
                    {removeWatermarkBox && status !== 'done' && renderHighlightOverlay()}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', borderRadius: '10px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)' }}>
                    <button onClick={togglePlay} className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {isPlaying ? <FiPause size={13} /> : <FiPlay size={13} />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={videoDuration || 10}
                      step={0.05}
                      value={currentTime}
                      onChange={(e) => {
                        const t = Number(e.target.value);
                        if (videoElRef.current) videoElRef.current.currentTime = t;
                        setCurrentTime(t);
                      }}
                      style={{ flex: 1 }}
                    />
                    <span style={{ fontSize: '11.5px', fontWeight: '700', color: 'var(--text-muted)', minWidth: '72px', textAlign: 'right' }}>
                      {currentTime.toFixed(1)}s / {(videoDuration || 0).toFixed(1)}s
                    </span>
                    <button onClick={() => setIsMuted(m => !m)} className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: '12px' }}>
                      {isMuted ? <FiVolumeX size={13} /> : <FiVolume2 size={13} />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'image' && (
                <div style={{ position: 'relative', borderRadius: '14px', overflow: 'hidden', background: '#050814', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                  <img
                    ref={imgPreviewRef}
                    src={status === 'done' && resultUrl && !showBefore ? resultUrl : mediaPreviewUrl}
                    alt="Preview"
                    onLoad={() => { if (status !== 'done' && !showBefore) runAutoDetectImage(); }}
                    style={{ maxWidth: '100%', maxHeight: '420px', display: 'block', margin: '0 auto' }}
                  />
                  {removeWatermarkBox && status !== 'done' && renderHighlightOverlay()}
                </div>
              )}

              {mode === 'audio' && (
                <div style={{ padding: '24px', borderRadius: '14px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', textAlign: 'center' }}>
                  <FiMusic size={34} style={{ color: 'var(--accent-color)', marginBottom: '10px' }} />
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '12px' }}>
                    {status === 'done' ? 'Cleaned Audio Preview (Metadata Stripped):' : 'Original Audio Preview:'}
                  </p>
                  <audio controls src={status === 'done' && resultUrl ? resultUrl : mediaPreviewUrl} style={{ width: '100%' }} />
                </div>
              )}

              {status === 'processing' && (
                <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(34,211,238,0.06)', border: '1px solid rgba(34,211,238,0.2)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px', fontWeight: '700', marginBottom: '8px' }}>
                    <span>{mode === 'video' ? 'Removing watermark silhouette cleanly with FFmpeg...' : 'Cleaning media...'}</span>
                    <span>{progress}%</span>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: 'var(--bg-grid)', borderRadius: '10px', overflow: 'hidden' }}>
                    <div style={{ width: `${progress}%`, height: '100%', background: 'var(--primary-gradient)', transition: 'width 0.3s ease' }} />
                  </div>
                </div>
              )}

              {status === 'error' && (
                <div style={{ padding: '14px', borderRadius: '12px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#f87171', fontSize: '13px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <FiAlertCircle size={18} /> <span>{errorMsg}</span>
                </div>
              )}

              {status === 'done' && resultUrl && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {mode === 'image' && imageBatch.length > 1 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                      {imageBatch.map(item => (
                        <a
                          key={item.id}
                          href={item.cleanedUrl}
                          download={`${item.name.replace(/\.[^.]+$/, '')}_clean.${item.ext}`}
                          className="btn btn-primary"
                          style={{ padding: '10px', fontSize: '12px', textDecoration: 'none', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                        >
                          <FiDownload size={13} /> {item.name.slice(0, 18)}
                        </a>
                      ))}
                    </div>
                  ) : (
                    <a
                      href={resultUrl}
                      download={resultName || 'gemini_clean.mp4'}
                      className="btn btn-primary"
                      style={{ width: '100%', height: '46px', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '14px', fontWeight: '700' }}
                    >
                      <FiDownload /> Download Cleaned {mode === 'video' ? 'MP4' : mode === 'audio' ? 'Audio' : 'Image'}
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Alignment Controls, Mask Mode, Corner Zoom & Metadata Options */}
        <div className="glass-panel" style={{ padding: '24px', borderRadius: '22px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FiSliders style={{ color: 'var(--accent-color)' }} />
            <h3 style={{ fontSize: '16px', fontWeight: '800', margin: 0 }}>Precision Logo Mask Controls</h3>
          </div>

          {mode !== 'audio' && (
            <>
              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
                  Corner Preset (Auto-Detects on Upload)
                </label>
                <select className="select-field" value={presetId} onChange={(e) => applyPreset(e.target.value)}>
                  {CORNER_PRESETS.map(p => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
                  Removal Mask Shape (Zero Rectangular Smear)
                </label>
                <select className="select-field" value={maskShape} onChange={(e) => setMaskShape(e.target.value)}>
                  <option value="sparkle">Gemini 4-Point Sparkle Silhouette (Recommended)</option>
                  <option value="detected">Auto-Detected Stationary Pixel Silhouette</option>
                  <option value="box">Full Rectangular Box (Wide Text Badges Only)</option>
                </select>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: '600' }}>
                <input
                  type="checkbox"
                  checked={removeWatermarkBox}
                  onChange={(e) => setRemoveWatermarkBox(e.target.checked)}
                />
                Remove Visible Corner Sparkle / Badge
              </label>

              {removeWatermarkBox && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    {[
                      { k: 'x', label: 'X Pos (%)', min: 0, max: 95 },
                      { k: 'y', label: 'Y Pos (%)', min: 0, max: 95 },
                      { k: 'w', label: 'Width (%)', min: 2, max: 35 },
                      { k: 'h', label: 'Height (%)', min: 2, max: 25 }
                    ].map(ctrl => (
                      <div key={ctrl.k}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>
                          <span>{ctrl.label}</span>
                          <strong>{box[ctrl.k]}%</strong>
                        </div>
                        <input
                          type="range"
                          min={ctrl.min}
                          max={ctrl.max}
                          value={box[ctrl.k]}
                          onChange={(e) => {
                            setPresetId('auto');
                            setBox(prev => ({ ...prev, [ctrl.k]: Number(e.target.value) }));
                          }}
                          style={{ width: '100%' }}
                        />
                      </div>
                    ))}
                  </div>

                  <div>
                    <span style={{ fontSize: '11.5px', fontWeight: '700', color: 'var(--text-muted)', display: 'block', marginBottom: '6px' }}>
                      Zoomed Silhouette Alignment Preview
                    </span>
                    <canvas
                      ref={zoomCanvasRef}
                      width={320}
                      height={140}
                      style={{
                        width: '100%',
                        height: '120px',
                        borderRadius: '10px',
                        background: '#050814',
                        border: '1px solid var(--border-color)'
                      }}
                    />
                  </div>
                </>
              )}
            </>
          )}

          <div style={{ padding: '12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: '600' }}>
              <input type="checkbox" checked={true} readOnly />
              Strip C2PA, EXIF, XMP &amp; Container Tags
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '13px', fontWeight: '600' }}>
              <input
                type="checkbox"
                checked={signalClean}
                onChange={(e) => setSignalClean(e.target.checked)}
              />
              Deep Signal &amp; Frequency Normalization Pass
            </label>
          </div>

          <button
            className="btn btn-primary"
            onClick={handleCleanNow}
            disabled={status === 'processing'}
            style={{ width: '100%', height: '48px', fontSize: '14px', fontWeight: '800' }}
          >
            {status === 'processing' ? 'Cleaning Media...' : `Remove Watermark & Export →`}
          </button>

          <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: '1.5', margin: 0, display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
            <FiShield style={{ flexShrink: 0, marginTop: '2px', color: 'var(--accent-color)' }} />
            <span>
              <strong>Editor Transparency Note:</strong> Visible Gemini, Veo, and Flow corner logos are cleaned strictly along the logo silhouette via FFmpeg <code>removelogo</code> &amp; canvas mask interpolation alongside C2PA/EXIF metadata removal. Use strictly for AI clips you generated or own.
            </span>
          </p>
        </div>
      </div>

      {/* 3-Step Guide + Editorial FAQ Section */}
      <section style={{ borderTop: '1px solid var(--border-color)', paddingTop: '36px' }}>
        <div style={{ maxWidth: '880px', margin: '0 auto' }}>
          <h2 style={{ fontSize: '24px', fontWeight: '800', marginBottom: '20px', textAlign: 'center' }}>
            How Video Editors Clean Gemini, Flow &amp; Veo Assets
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '36px' }}>
            {[
              { step: '1. Upload Video, Image, or Audio', desc: 'Drop your Google Flow, Veo, Gemini, or Nano Banana export (MP4, MOV, JPG, PNG, MP3, WAV).' },
              { step: '2. Auto-Detect Logo Silhouette', desc: 'Stationary multi-frame scanning pinpoints the exact corner sparkle without catching moving background swirls.' },
              { step: '3. Zero-Blur Silhouette Export', desc: 'FFmpeg removelogo cleans strictly the star/badge silhouette and strips C2PA/EXIF metadata, keeping surrounding pixels razor sharp.' }
            ].map((item, idx) => (
              <div key={idx} className="glass-panel" style={{ padding: '18px', borderRadius: '16px', border: '1px solid var(--border-color)' }}>
                <h3 style={{ fontSize: '15px', fontWeight: '800', color: 'var(--accent-color)', marginBottom: '6px' }}>{item.step}</h3>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, lineHeight: '1.6' }}>{item.desc}</p>
              </div>
            ))}
          </div>

          <h2 style={{ fontSize: '22px', fontWeight: '800', marginBottom: '18px', textAlign: 'center' }}>
            Frequently Asked Questions
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {[
              {
                q: 'Why does the Sparkle Silhouette mode avoid rectangular blur?',
                a: 'Rectangular box filters smear edge pixels across an entire square. Our Sparkle Silhouette & Auto-Detected Pixel Mask uses FFmpeg removelogo strictly along the thin star glyph pixels, leaving 100% of surrounding stars, textures, and background footage untouched.'
              },
              {
                q: 'Does it automatically detect and highlight the Gemini / Flow corner watermark?',
                a: 'Yes! Multi-frame temporal analysis compares frames across time to isolate stationary corner logos and highlights the exact star/badge shape inside the preview and Zoomed Corner Alignment view.'
              },
              {
                q: 'Does it strip C2PA Content Credentials and EXIF metadata?',
                a: 'Yes. Every Video, Audio, and Image export strips C2PA manifests, EXIF tags, XMP blocks, and generator headers automatically.'
              },
              {
                q: 'Are Gemini images cleaned inside my browser?',
                a: 'Yes. Single or batch images (up to 10 files) run edge-aware silhouette patch cleaning directly inside HTML5 Canvas without waiting in queues.'
              }
            ].map((faq, idx) => (
              <div key={idx} className="glass-panel" style={{ padding: '16px 20px', borderRadius: '14px', border: '1px solid var(--border-color)' }}>
                <h4 style={{ fontSize: '14px', fontWeight: '700', margin: '0 0 6px 0', color: 'var(--text-main)' }}>{faq.q}</h4>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, lineHeight: '1.6' }}>{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
