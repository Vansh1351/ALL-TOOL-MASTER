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
  { id: 'auto', label: 'Auto-Detected Region (Recommended)', x: 88, y: 78, w: 8, h: 12, removeBox: true },
  { id: 'gemini-br', label: 'Gemini Sparkle (Bottom-Right)', x: 87, y: 78, w: 10, h: 13, removeBox: true },
  { id: 'flow-veo-br', label: 'Google Flow / Veo Badge (Wide)', x: 78, y: 82, w: 20, h: 12, removeBox: true },
  { id: 'bottom-left', label: 'Bottom-Left Corner', x: 2, y: 82, w: 18, h: 12, removeBox: true },
  { id: 'top-right', label: 'Top-Right Corner', x: 82, y: 3, w: 16, h: 11, removeBox: true },
  { id: 'meta-only', label: 'Metadata / Signal Clean Only (No Box)', x: 88, y: 78, w: 8, h: 12, removeBox: false }
];

/**
 * Scans 4 corners of an RGBA canvas frame (plus optional second video frame for static-logo persistence)
 * to locate bright semi-transparent watermark glyphs like the Gemini Sparkle or Flow/Veo badge.
 */
function detectWatermarkInFrames(framesData, width, height) {
  if (!framesData || framesData.length === 0 || !width || !height) return null;

  const corners = [
    { name: 'Bottom-Right', x0: Math.floor(width * 0.72), x1: Math.floor(width * 0.985), y0: Math.floor(height * 0.68), y1: Math.floor(height * 0.975) },
    { name: 'Bottom-Left',  x0: Math.floor(width * 0.015), x1: Math.floor(width * 0.28), y0: Math.floor(height * 0.68), y1: Math.floor(height * 0.975) },
    { name: 'Top-Right',    x0: Math.floor(width * 0.72), x1: Math.floor(width * 0.985), y0: Math.floor(height * 0.02), y1: Math.floor(height * 0.30) },
    { name: 'Top-Left',     x0: Math.floor(width * 0.015), x1: Math.floor(width * 0.28), y0: Math.floor(height * 0.02), y1: Math.floor(height * 0.30) }
  ];

  const f0 = framesData[0];
  const f1 = framesData.length > 1 ? framesData[1] : null;
  const lum0 = new Float32Array(width * height);
  const lum1 = f1 ? new Float32Array(width * height) : null;

  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    lum0[i] = 0.299 * f0[o] + 0.587 * f0[o + 1] + 0.114 * f0[o + 2];
    if (f1) {
      lum1[i] = 0.299 * f1[o] + 0.587 * f1[o + 1] + 0.114 * f1[o + 2];
    }
  }

  let bestResult = null;
  let bestScore = 0;

  for (const c of corners) {
    // Score pixels that exhibit strong local luminance contrast/edge & persist across frames
    const hits = [];
    for (let y = Math.max(4, c.y0); y < Math.min(height - 4, c.y1); y++) {
      for (let x = Math.max(4, c.x0); x < Math.min(width - 4, c.x1); x++) {
        const idx = y * width + x;
        const center = lum0[idx];

        // Estimate background brightness around a 9x9 ring
        let ringSum = 0;
        let ringCnt = 0;
        for (let dy = -6; dy <= 6; dy += 3) {
          for (let dx = -6; dx <= 6; dx += 3) {
            if (Math.abs(dx) < 3 && Math.abs(dy) < 3) continue;
            ringSum += lum0[(y + dy) * width + (x + dx)];
            ringCnt++;
          }
        }
        const localBg = ringSum / (ringCnt || 1);
        const diff = Math.abs(center - localBg);

        // High local contrast typical of semi-transparent white/dark Gemini/Veo badges
        if (diff > 14) {
          // If 2 video frames available, boost static overlays vs moving background
          const temporalDiff = lum1 ? Math.abs(center - lum1[idx]) : 0;
          const weight = lum1 ? (temporalDiff < 24 ? 2.2 : 0.35) : 1.0;
          if (weight >= 1.0) {
            hits.push({ x, y, w: diff * weight });
          }
        }
      }
    }

    if (hits.length < 12) continue;

    // Find densest sub-cluster via simple grid histogram (avoid stray isolated noise)
    const cell = 10;
    const grid = new Map();
    for (const pt of hits) {
      const gx = Math.floor(pt.x / cell);
      const gy = Math.floor(pt.y / cell);
      const key = `${gx},${gy}`;
      grid.set(key, (grid.get(key) || 0) + pt.w);
    }

    let peakKey = null;
    let peakVal = 0;
    for (const [k, v] of grid) {
      if (v > peakVal) {
        peakVal = v;
        peakKey = k;
      }
    }
    if (!peakKey) continue;

    const [pkx, pky] = peakKey.split(',').map(Number);
    const clusterCenterX = (pkx + 0.5) * cell;
    const clusterCenterY = (pky + 0.5) * cell;

    // Collect hits within ~9% radius of peak cluster
    const maxRx = width * 0.10;
    const maxRy = height * 0.10;
    let minX = width, maxX = 0, minY = height, maxY = 0;
    let clusterScore = 0;
    let count = 0;

    for (const pt of hits) {
      if (Math.abs(pt.x - clusterCenterX) <= maxRx && Math.abs(pt.y - clusterCenterY) <= maxRy) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
        clusterScore += pt.w;
        count++;
      }
    }

    // Prioritize Bottom-Right slightly when tied (standard Gemini/Flow/Veo corner)
    const cornerBonus = c.name === 'Bottom-Right' ? 1.35 : 1.0;
    const finalScore = clusterScore * cornerBonus;

    if (count >= 8 && finalScore > bestScore) {
      bestScore = finalScore;
      const xPct = Math.max(1, Math.floor((minX / width) * 100 - 1.5));
      const yPct = Math.max(1, Math.floor((minY / height) * 100 - 1.5));
      const wPct = Math.max(5, Math.min(30, Math.ceil(((maxX - minX) / width) * 100 + 3.2)));
      const hPct = Math.max(6, Math.min(22, Math.ceil(((maxY - minY) / height) * 100 + 3.2)));
      bestResult = {
        corner: c.name,
        x: Math.min(94, xPct),
        y: Math.min(92, yPct),
        w: Math.min(99 - xPct, wPct),
        h: Math.min(99 - yPct, hPct)
      };
    }
  }

  return bestResult;
}

function cleanImageOnCanvas(img, box, removeBox, signalClean, origName) {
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
    for (let y = ry; y < yEnd; y++) {
      for (let x = rx; x < xEnd; x++) {
        mask[y][x] = 1;
        remaining++;
      }
    }

    let iter = 0;
    while (remaining > 0 && iter < 400) {
      iter++;
      const boundary = [];
      for (let y = ry; y < yEnd; y++) {
        for (let x = rx; x < xEnd; x++) {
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
  const [box, setBox] = useState({ x: 88, y: 78, w: 8, h: 12 });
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
    setDetectedCornerInfo('');
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResultUrl('');
    setMediaFile(null);
    if (mediaPreviewUrl) URL.revokeObjectURL(mediaPreviewUrl);
    setMediaPreviewUrl('');
    setImageBatch([]);

    if (nextMode === 'image') {
      setPresetId('auto');
      setBox({ x: 87, y: 82, w: 10, h: 12 });
      setRemoveWatermarkBox(true);
    } else if (nextMode === 'video') {
      setPresetId('auto');
      setBox({ x: 88, y: 78, w: 8, h: 12 });
      setRemoveWatermarkBox(true);
    }
  };

  const applyPreset = (id) => {
    const p = CORNER_PRESETS.find(item => item.id === id);
    if (!p) return;
    setPresetId(id);
    setBox({ x: p.x, y: p.y, w: p.w, h: p.h });
    setRemoveWatermarkBox(p.removeBox);
    setDetectedCornerInfo('');
  };

  const runAutoDetectVideo = async () => {
    const v = videoElRef.current;
    if (!v || !v.videoWidth || !v.videoHeight) return;
    setIsScanning(true);
    try {
      const scanW = 480;
      const scanH = Math.max(160, Math.round((v.videoHeight / v.videoWidth) * scanW));
      const off = document.createElement('canvas');
      off.width = scanW;
      off.height = scanH;
      const ctx = off.getContext('2d', { willReadFrequently: true });

      const prevPaused = v.paused;
      const prevTime = v.currentTime;
      const dur = v.duration && Number.isFinite(v.duration) ? v.duration : 2;
      const seekTimes = dur > 1.5 ? [Math.min(0.4, dur * 0.15), Math.min(dur * 0.65, 3.0)] : [0];
      const frames = [];

      for (const t of seekTimes) {
        await new Promise((resolve) => {
          const onSeeked = () => {
            v.removeEventListener('seeked', onSeeked);
            resolve();
          };
          v.addEventListener('seeked', onSeeked);
          v.currentTime = t;
          setTimeout(resolve, 350);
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
        setBox({ x: hit.x, y: hit.y, w: hit.w, h: hit.h });
        setDetectedCornerInfo(`Auto-detected at ${hit.corner} (X:${hit.x}% Y:${hit.y}% W:${hit.w}% H:${hit.h}%)`);
        if (addToast) addToast(`Auto-detected watermark at ${hit.corner}!`, 'success');
      } else {
        setDetectedCornerInfo('Using standard Bottom-Right Gemini/Flow corner region');
      }
    } catch (e) {
      setDetectedCornerInfo('Using standard Bottom-Right corner preset');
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
      const scanW = 480;
      const scanH = Math.max(160, Math.round((natH / natW) * scanW));
      const off = document.createElement('canvas');
      off.width = scanW;
      off.height = scanH;
      const ctx = off.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, scanW, scanH);
      const hit = detectWatermarkInFrames([ctx.getImageData(0, 0, scanW, scanH).data], scanW, scanH);
      if (hit) {
        setPresetId('auto');
        setRemoveWatermarkBox(true);
        setBox({ x: hit.x, y: hit.y, w: hit.w, h: hit.h });
        setDetectedCornerInfo(`Auto-detected at ${hit.corner} (X:${hit.x}% Y:${hit.y}% W:${hit.w}% H:${hit.h}%)`);
      } else {
        setDetectedCornerInfo('Using Bottom-Right Gemini Sparkle corner preset');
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

  // Draw zoomed corner alignment preview for Video/Image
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

      const padPct = 6;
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

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.fillRect(relX, relY, relW, relH);
      ctx.strokeRect(relX, relY, relW, relH);
    };

    const timer = setInterval(drawCorner, mode === 'video' ? 180 : 350);
    drawCorner();
    return () => clearInterval(timer);
  }, [mode, mediaPreviewUrl, box, removeWatermarkBox]);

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
          const out = await cleanImageOnCanvas(img, box, removeWatermarkBox, signalClean, item.name);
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
        if (addToast) addToast(`Cleaned ${updated.length} image(s) in browser!`, 'success');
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
    fd.append('removeWatermarkBox', String(removeWatermarkBox));
    fd.append('xPct', String(box.x));
    fd.append('yPct', String(box.y));
    fd.append('wPct', String(box.w));
    fd.append('hPct', String(box.h));
    fd.append('signalClean', String(signalClean));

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
              Automatically detects &amp; highlights Gemini, Google Flow &amp; Veo corner watermarks across Video, Image, and Audio.
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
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
        {/* Left: Workspace & Preview */}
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
                  ? 'Auto-detects & highlights Gemini/Flow corner badges automatically • Exports clean HD MP4'
                  : mode === 'image'
                    ? 'Auto-detects corner logo & removes EXIF/C2PA metadata in your browser'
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

              {/* Video Stage (custom controls placed BELOW frame so bottom-right watermark is 100% visible!) */}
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
                    {removeWatermarkBox && status !== 'done' && (
                      <div style={{
                        position: 'absolute',
                        left: `${box.x}%`,
                        top: `${box.y}%`,
                        width: `${box.w}%`,
                        height: `${box.h}%`,
                        border: '2px dashed #22d3ee',
                        boxShadow: '0 0 0 2px rgba(34, 211, 238, 0.25), 0 0 18px rgba(34, 211, 238, 0.55)',
                        background: 'rgba(34, 211, 238, 0.22)',
                        pointerEvents: 'none',
                        boxSizing: 'border-box',
                        borderRadius: '4px'
                      }}>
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
                    )}
                  </div>

                  {/* Clean playback controls BELOW video so corner sparkle isn't covered */}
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
                  {removeWatermarkBox && status !== 'done' && (
                    <div style={{
                      position: 'absolute',
                      left: `${box.x}%`,
                      top: `${box.y}%`,
                      width: `${box.w}%`,
                      height: `${box.h}%`,
                      border: '2px dashed #22d3ee',
                      boxShadow: '0 0 0 2px rgba(34, 211, 238, 0.25), 0 0 18px rgba(34, 211, 238, 0.55)',
                      background: 'rgba(34, 211, 238, 0.22)',
                      pointerEvents: 'none',
                      borderRadius: '4px'
                    }}>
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
                  )}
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
                    <span>{mode === 'video' ? 'Processing frame-by-frame with FFmpeg...' : 'Cleaning media...'}</span>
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

        {/* Right: Alignment Controls, Corner Zoom & Metadata Options */}
        <div className="glass-panel" style={{ padding: '24px', borderRadius: '22px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FiSliders style={{ color: 'var(--accent-color)' }} />
            <h3 style={{ fontSize: '16px', fontWeight: '800', margin: 0 }}>Watermark &amp; Signal Controls</h3>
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
                      { k: 'w', label: 'Width (%)', min: 2, max: 40 },
                      { k: 'h', label: 'Height (%)', min: 2, max: 30 }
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
                      Zoomed Corner Alignment Preview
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

          {/* Metadata & Signal Normalization Options */}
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
              <strong>Editor Transparency Note:</strong> Visible Gemini, Veo, and Flow corner logos are cleaned frame-by-frame alongside C2PA/EXIF metadata removal and spectral/spatial normalization. Cryptographic SynthID verification relies on proprietary external detectors and cannot be guaranteed 100% erased by public client or FFmpeg tools. Use strictly for AI clips you generated or own.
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
              { step: '2. Auto-Detect & Verify Corner', desc: 'Corner watermark is scanned & highlighted automatically across frames, ready for fine-tuning in the Zoomed Preview.' },
              { step: '3. Export Clean Timeline Media', desc: 'Remove corner marks frame-by-frame, strip C2PA/EXIF metadata, and download ready for Premiere or CapCut.' }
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
                q: 'Does it automatically detect and highlight the Gemini / Flow corner watermark?',
                a: 'Yes! As soon as your video or image finishes loading, our multi-frame corner scanner checks all 4 corners for semi-transparent logo badges, highlights the region automatically with a glowing box, and lets you fine-tune with sliders or click Auto-Detect again.'
              },
              {
                q: 'Does it work on Google Flow & Veo MP4 videos?',
                a: 'Yes! Select Video mode, verify the highlighted box in the Zoomed Corner Preview, and our FFmpeg delogo pipeline removes the corner badge cleanly across every frame.'
              },
              {
                q: 'Does it strip C2PA Content Credentials and EXIF metadata?',
                a: 'Yes. Every Video, Audio, and Image export strips C2PA manifests, EXIF tags, XMP blocks, and generator headers automatically.'
              },
              {
                q: 'Are Gemini images cleaned inside my browser?',
                a: 'Yes. Single or batch images (up to 10 files) run edge-aware corner patch cleaning directly inside HTML5 Canvas without waiting in queues.'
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
