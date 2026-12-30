import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import {
  FiArrowLeft, FiUploadCloud, FiDownload, FiPlay, FiPause, FiLayers,
  FiTrash2, FiArrowUp, FiArrowDown, FiEye, FiEyeOff, FiPlus, FiType,
  FiVideo, FiImage, FiSliders, FiCheckCircle, FiZap
} from 'react-icons/fi';

const rawBackendUrl = import.meta.env.VITE_API_URL || 'https://vansh135-all-tool-master-backend.hf.space';
const BACKEND_URL = rawBackendUrl.replace(/\/+$/, '');

const ASPECT_RATIOS = [
  { id: '16:9', label: '16:9 Landscape (HD)', width: 1280, height: 720 },
  { id: '9:16', label: '9:16 Reels / Shorts', width: 720, height: 1280 },
  { id: '1:1', label: '1:1 Square', width: 720, height: 720 },
  { id: '4:5', label: '4:5 Portrait', width: 720, height: 900 }
];

const MOTION_PRESETS = [
  { id: 'orbital', label: '3D Orbital Sway' },
  { id: 'pan-x', label: 'Horizontal Pan (L ↔ R)' },
  { id: 'tilt-y', label: 'Vertical Tilt (Up ↔ Down)' },
  { id: 'zoom-in', label: 'Dolly Zoom In' },
  { id: 'diagonal', label: 'Diagonal Ken Burns' }
];

export default function ParallaxMaker({ tool, setView, setActiveTool, addToast, incrementConversion, addToHistory }) {
  const [layers, setLayers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [aspectId, setAspectId] = useState('16:9');
  const [motionPreset, setMotionPreset] = useState('orbital');
  const [duration, setDuration] = useState(5);
  const [intensity, setIntensity] = useState(55);
  const [particlesEnabled, setParticlesEnabled] = useState(true);
  const [vignetteEnabled, setVignetteEnabled] = useState(true);
  const [mouseInteractive, setMouseInteractive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);

  const [exportStatus, setExportStatus] = useState('idle'); // idle | recording | converting | done | error
  const [exportProgress, setExportProgress] = useState(0);
  const [exportedUrl, setExportedUrl] = useState('');
  const [exportedName, setExportedName] = useState('parallax_video.mp4');
  const [exportError, setExportError] = useState('');

  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const animRef = useRef(null);
  const startTsRef = useRef(performance.now());
  const mousePosRef = useRef({ x: 0, y: 0 });
  const particlesRef = useRef(
    Array.from({ length: 35 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 2.5,
      speed: 0.02 + Math.random() * 0.05,
      alpha: 0.15 + Math.random() * 0.45
    }))
  );

  const aspect = ASPECT_RATIOS.find(a => a.id === aspectId) || ASPECT_RATIOS[0];

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      if (exportedUrl) URL.revokeObjectURL(exportedUrl);
    };
  }, []);

  // Load images or videos as parallax layers
  const handleFilesAdded = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const newLayers = [];
    for (let i = 0; i < incoming.length; i++) {
      const f = incoming[i];
      const objUrl = URL.createObjectURL(f);
      const isVideo = f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/i.test(f.name);

      if (isVideo) {
        const vid = document.createElement('video');
        vid.src = objUrl;
        vid.loop = true;
        vid.muted = true;
        vid.playsInline = true;
        await new Promise((res) => {
          vid.onloadeddata = res;
          vid.onerror = res;
        });
        vid.play().catch(() => {});
        newLayers.push({
          id: `layer_${Date.now()}_${i}`,
          name: f.name,
          kind: 'video',
          src: objUrl,
          element: vid,
          depth: layers.length === 0 && i === 0 ? 0.35 : 1.0 + i * 0.35,
          scale: 1.15,
          opacity: 1,
          blur: 0,
          offsetX: 0,
          offsetY: 0,
          visible: true
        });
      } else {
        const img = new Image();
        img.src = objUrl;
        await new Promise((res) => {
          img.onload = res;
          img.onerror = res;
        });
        newLayers.push({
          id: `layer_${Date.now()}_${i}`,
          name: f.name,
          kind: 'image',
          src: objUrl,
          element: img,
          depth: layers.length === 0 && i === 0 ? 0.4 : 1.0 + i * 0.4,
          scale: 1.15,
          opacity: 1,
          blur: 0,
          offsetX: 0,
          offsetY: 0,
          visible: true
        });
      }
    }

    setLayers(prev => [...prev, ...newLayers]);
    if (newLayers[0]) setSelectedId(newLayers[0].id);
    if (addToast) addToast(`Added ${newLayers.length} parallax layer(s)!`, 'success');
  };

  // Auto-split a single photo into 2 depth planes (ambient blurred background + sharp foreground)
  const createAuto3DFromFirst = () => {
    const base = layers.find(l => l.kind === 'image' || l.kind === 'video');
    if (!base) return;
    const bgLayer = {
      ...base,
      id: `layer_bg_${Date.now()}`,
      name: `${base.name} (Depth BG)`,
      depth: 0.25,
      scale: 1.32,
      blur: 10,
      opacity: 0.95
    };
    const fgLayer = {
      ...base,
      id: `layer_fg_${Date.now()}`,
      name: `${base.name} (Foreground)`,
      depth: 1.35,
      scale: 1.08,
      blur: 0,
      opacity: 1
    };
    setLayers([bgLayer, fgLayer]);
    setSelectedId(fgLayer.id);
    if (addToast) addToast('Created 2-plane 3D Depth Parallax!', 'success');
  };

  const addTextLayer = () => {
    const id = `layer_txt_${Date.now()}`;
    setLayers(prev => [
      ...prev,
      {
        id,
        name: 'Parallax Text',
        kind: 'text',
        text: '3D PARALLAX',
        fontSize: 64,
        color: '#ffffff',
        depth: 1.85,
        scale: 1,
        opacity: 1,
        blur: 0,
        offsetX: 0,
        offsetY: 0,
        visible: true
      }
    ]);
    setSelectedId(id);
  };

  const updateLayer = (id, patch) => {
    setLayers(prev => prev.map(l => l.id === id ? { ...l, ...patch } : l));
  };

  const moveLayer = (idx, dir) => {
    setLayers(prev => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  // Compute camera motion (normalized -1..1) for progress t in [0..1]
  const getCameraState = (t) => {
    const amp = intensity / 100;
    const angle = t * Math.PI * 2;

    if (mouseInteractive) {
      return {
        camX: mousePosRef.current.x * 90 * amp,
        camY: mousePosRef.current.y * 65 * amp,
        camZoom: 1 + 0.04 * amp
      };
    }

    switch (motionPreset) {
      case 'pan-x':
        return { camX: Math.sin(angle) * 95 * amp, camY: 0, camZoom: 1 + 0.03 * amp };
      case 'tilt-y':
        return { camX: 0, camY: Math.sin(angle) * 75 * amp, camZoom: 1 + 0.03 * amp };
      case 'zoom-in': {
        const ease = 0.5 - 0.5 * Math.cos(t * Math.PI * 2);
        return { camX: Math.sin(angle) * 20 * amp, camY: 0, camZoom: 1 + ease * 0.22 * amp };
      }
      case 'diagonal':
        return { camX: Math.sin(angle) * 80 * amp, camY: Math.cos(angle) * 50 * amp, camZoom: 1 + Math.sin(angle * 0.5) * 0.08 * amp };
      case 'orbital':
      default:
        return { camX: Math.cos(angle) * 75 * amp, camY: Math.sin(angle) * 45 * amp, camZoom: 1 + 0.05 * amp };
    }
  };

  // Draw one frame onto target canvas
  const drawFrame = (ctx, W, H, t) => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, W, H);

    const { camX, camY, camZoom } = getCameraState(t);

    for (const layer of layers) {
      if (!layer.visible) continue;
      ctx.save();
      ctx.globalAlpha = layer.opacity ?? 1;
      ctx.filter = layer.blur > 0 ? `blur(${layer.blur}px)` : 'none';

      const dx = camX * (layer.depth ?? 1) + (layer.offsetX || 0);
      const dy = camY * (layer.depth ?? 1) + (layer.offsetY || 0);
      const layerZoom = (layer.scale ?? 1) * (1 + (camZoom - 1) * Math.max(0.3, layer.depth ?? 1));

      if (layer.kind === 'text') {
        ctx.font = `800 ${Math.round((layer.fontSize || 56) * layerZoom)}px Inter, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 18;
        ctx.fillStyle = layer.color || '#ffffff';
        ctx.fillText(layer.text || '', W / 2 + dx, H / 2 + dy);
      } else if (layer.element) {
        const el = layer.element;
        const natW = el.videoWidth || el.naturalWidth || el.width || W;
        const natH = el.videoHeight || el.naturalHeight || el.height || H;
        if (natW > 0 && natH > 0) {
          const coverScale = Math.max(W / natW, H / natH) * layerZoom;
          const drawW = natW * coverScale;
          const drawH = natH * coverScale;
          ctx.drawImage(el, (W - drawW) / 2 + dx, (H - drawH) / 2 + dy, drawW, drawH);
        }
      }
      ctx.restore();
    }

    // Floating atmospheric particles for depth
    if (particlesEnabled && layers.length > 0) {
      ctx.save();
      for (const pt of particlesRef.current) {
        const px = ((pt.x + t * pt.speed) % 1) * W + camX * 1.4;
        const py = ((pt.y - t * pt.speed * 0.5 + 1) % 1) * H + camY * 1.4;
        ctx.beginPath();
        ctx.arc(px, py, pt.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${pt.alpha})`;
        ctx.fill();
      }
      ctx.restore();
    }

    // Cinematic radial vignette
    if (vignetteEnabled && layers.length > 0) {
      const grad = ctx.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.72);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
  };

  // Continuous 60fps preview loop
  useEffect(() => {
    const loop = (now) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        const elapsed = ((now - startTsRef.current) / 1000) % duration;
        const t = isPlaying ? elapsed / duration : 0;
        drawFrame(ctx, aspect.width, aspect.height, t);
      }
      animRef.current = requestAnimationFrame(loop);
    };
    animRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animRef.current);
  }, [layers, aspectId, motionPreset, duration, intensity, particlesEnabled, vignetteEnabled, mouseInteractive, isPlaying]);

  // Export Parallax Video (WebM instant or MP4 via backend FFmpeg)
  const handleExportVideo = async (format = 'mp4') => {
    if (layers.length === 0) {
      if (addToast) addToast('Please add at least 1 image or video layer first.', 'warning');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || !canvas.captureStream) {
      if (addToast) addToast('Your browser does not support canvas video recording.', 'error');
      return;
    }

    setExportStatus('recording');
    setExportProgress(0);
    setExportError('');
    if (exportedUrl) URL.revokeObjectURL(exportedUrl);
    setExportedUrl('');

    // Reset clock & play videos from start for clean loop
    startTsRef.current = performance.now();
    setIsPlaying(true);
    layers.forEach(l => {
      if (l.kind === 'video' && l.element) {
        try { l.element.currentTime = 0; l.element.play(); } catch (e) {}
      }
    });

    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });
      const chunks = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      const webmBlob = await new Promise((resolve, reject) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
        recorder.onerror = (e) => reject(e.error || new Error('Recording failed'));
        recorder.start(100);

        const startMs = Date.now();
        const totalMs = duration * 1000;
        const progTimer = setInterval(() => {
          const pct = Math.min(99, Math.round(((Date.now() - startMs) / totalMs) * 100));
          setExportProgress(pct);
        }, 120);

        setTimeout(() => {
          clearInterval(progTimer);
          setExportProgress(100);
          if (recorder.state !== 'inactive') recorder.stop();
        }, totalMs + 120);
      });

      let finalBlob = webmBlob;
      let finalName = `parallax_effect_${Date.now()}.webm`;

      if (format === 'mp4') {
        setExportStatus('converting');
        const fd = new FormData();
        fd.append('file', webmBlob, 'parallax_raw.webm');
        fd.append('targetFormat', 'mp4');
        const res = await axios.post(`${BACKEND_URL}/api/convert`, fd, {
          responseType: 'blob',
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        if (res.data?.type?.includes('application/json')) {
          const errJson = JSON.parse(await res.data.text());
          throw new Error(errJson.error || 'MP4 conversion failed.');
        }
        finalBlob = res.data;
        finalName = `parallax_effect_${Date.now()}.mp4`;
      }

      const url = URL.createObjectURL(finalBlob);
      setExportedUrl(url);
      setExportedName(finalName);
      setExportStatus('done');
      if (incrementConversion) incrementConversion();
      if (addToHistory) {
        addToHistory({
          toolTitle: '3D Parallax Video Maker',
          fileName: layers[0]?.name || 'parallax',
          outputName: finalName,
          type: 'conversion',
          timestamp: new Date().toLocaleTimeString()
        });
      }
      if (addToast) addToast(`${finalName} is ready!`, 'success');
    } catch (err) {
      setExportError(err.message || 'Video export failed.');
      setExportStatus('error');
    }
  };

  const selectedLayer = layers.find(l => l.id === selectedId);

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
            <h1 style={{ fontSize: '22px', fontWeight: '800', margin: 0 }}>3D Parallax Effect Video Maker</h1>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: 0 }}>
              Turn JPG, PNG, WebP images & MP4/MOV videos into smooth multi-layer 3D parallax videos.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className="btn btn-secondary"
            disabled={exportStatus === 'recording' || exportStatus === 'converting'}
            onClick={() => handleExportVideo('webm')}
            style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <FiDownload /> Export WebM (Instant)
          </button>
          <button
            className="btn btn-primary"
            disabled={exportStatus === 'recording' || exportStatus === 'converting'}
            onClick={() => handleExportVideo('mp4')}
            style={{ padding: '8px 16px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <FiVideo /> {exportStatus === 'recording' ? `Recording ${exportProgress}%...` : exportStatus === 'converting' ? 'Converting to MP4...' : 'Export HD MP4'}
          </button>
        </div>
      </div>

      {/* Main Studio Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.7fr', gap: '24px', alignItems: 'start' }} className="parallax-grid">
        {/* Left: Live 60fps Canvas Preview */}
        <div className="glass-panel" style={{ padding: '18px', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button className="btn btn-secondary" onClick={() => setIsPlaying(p => !p)} style={{ padding: '6px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                {isPlaying ? <><FiPause /> Pause</> : <><FiPlay /> Play</>}
              </button>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <input type="checkbox" checked={mouseInteractive} onChange={e => setMouseInteractive(e.target.checked)} />
                Mouse Hover Parallax
              </label>
            </div>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: '600' }}>
              {aspect.width} × {aspect.height} • {duration}s
            </span>
          </div>

          <div
            onMouseMove={(e) => {
              if (!mouseInteractive || !canvasRef.current) return;
              const rect = canvasRef.current.getBoundingClientRect();
              mousePosRef.current = {
                x: ((e.clientX - rect.left) / rect.width - 0.5) * 2,
                y: ((e.clientY - rect.top) / rect.height - 0.5) * 2
              };
            }}
            style={{
              background: '#050814', borderRadius: '14px', overflow: 'hidden', border: '1px solid var(--border-color)',
              display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '360px', position: 'relative'
            }}
          >
            <canvas
              ref={canvasRef}
              width={aspect.width}
              height={aspect.height}
              style={{ maxWidth: '100%', maxHeight: '520px', width: 'auto', height: 'auto', display: 'block' }}
            />
            {layers.length === 0 && (
              <div
                onClick={() => fileInputRef.current.click()}
                style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', padding: '24px', textAlign: 'center' }}
              >
                <FiUploadCloud size={44} style={{ color: 'var(--accent-color)', marginBottom: '10px' }} />
                <div style={{ fontSize: '16px', fontWeight: '800', marginBottom: '4px' }}>Upload Images (JPG, PNG) or Videos (MP4, MOV)</div>
                <div style={{ fontSize: '12.5px', color: 'var(--text-muted)' }}>
                  Upload 1 photo for auto 3D depth parallax, or stack multiple PNG/video layers!
                </div>
              </div>
            )}
          </div>

          {/* Export Status Banner */}
          {exportStatus === 'done' && exportedUrl && (
            <div style={{ marginTop: '14px', padding: '14px 16px', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.35)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <span style={{ color: '#10b981', fontWeight: '700', fontSize: '13.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FiCheckCircle /> Parallax Video Ready!
              </span>
              <a href={exportedUrl} download={exportedName} className="btn btn-primary" style={{ textDecoration: 'none', padding: '8px 16px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <FiDownload /> Download {exportedName}
              </a>
            </div>
          )}
          {exportStatus === 'error' && (
            <div style={{ marginTop: '14px', padding: '12px', borderRadius: '12px', background: 'rgba(239,68,68,0.12)', color: '#ef4444', fontSize: '13px' }}>
              {exportError}
            </div>
          )}
        </div>

        {/* Right: Controls & Parallax Layers */}
        <div className="glass-panel" style={{ padding: '18px', borderRadius: '20px', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Upload & Quick Actions */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input ref={fileInputRef} type="file" multiple accept="image/*,video/*" style={{ display: 'none' }} onChange={e => { handleFilesAdded(e.target.files); e.target.value = ''; }} />
            <button className="btn btn-primary" onClick={() => fileInputRef.current.click()} style={{ flex: 1, padding: '9px 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
              <FiPlus /> Add Image / Video
            </button>
            <button className="btn btn-secondary" onClick={addTextLayer} style={{ padding: '9px 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <FiType /> Add Text
            </button>
          </div>

          {layers.length === 1 && layers[0].kind !== 'text' && (
            <button
              className="btn btn-secondary"
              onClick={createAuto3DFromFirst}
              style={{ width: '100%', padding: '9px 12px', fontSize: '12.5px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', borderColor: 'var(--accent-color)', color: 'var(--accent-color)' }}
            >
              <FiZap /> Auto-Split Into 2-Plane 3D Parallax
            </button>
          )}

          {/* Camera Motion & Video Settings */}
          <div style={{ padding: '12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ fontSize: '12px', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '6px' }}><FiSliders /> Camera & Motion</div>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Motion Preset</label>
              <select value={motionPreset} onChange={e => setMotionPreset(e.target.value)} style={{ width: '100%', padding: '7px', fontSize: '12.5px', marginTop: '3px' }}>
                {MOTION_PRESETS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Aspect Ratio</label>
              <select value={aspectId} onChange={e => setAspectId(e.target.value)} style={{ width: '100%', padding: '7px', fontSize: '12.5px', marginTop: '3px' }}>
                {ASPECT_RATIOS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Duration: {duration}s</div>
                <input type="range" min="2" max="15" value={duration} onChange={e => setDuration(Number(e.target.value))} style={{ width: '100%' }} />
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Intensity: {intensity}%</div>
                <input type="range" min="10" max="100" value={intensity} onChange={e => setIntensity(Number(e.target.value))} style={{ width: '100%' }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px', fontSize: '11.5px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <input type="checkbox" checked={particlesEnabled} onChange={e => setParticlesEnabled(e.target.checked)} /> 3D Dust Particles
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                <input type="checkbox" checked={vignetteEnabled} onChange={e => setVignetteEnabled(e.target.checked)} /> Vignette
              </label>
            </div>
          </div>

          {/* Selected Layer Inspector */}
          {selectedLayer && (
            <div style={{ padding: '12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '12px', fontWeight: '800' }}>Layer: {selectedLayer.name}</div>
              {selectedLayer.kind === 'text' && (
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input type="text" value={selectedLayer.text} onChange={e => updateLayer(selectedLayer.id, { text: e.target.value })} style={{ flex: 1, fontSize: '12px', padding: '5px' }} />
                  <input type="color" value={selectedLayer.color} onChange={e => updateLayer(selectedLayer.id, { color: e.target.value })} />
                </div>
              )}
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Parallax Depth: {selectedLayer.depth.toFixed(2)}x (low = far, high = fast foreground)</div>
                <input type="range" min="0" max="2.5" step="0.05" value={selectedLayer.depth} onChange={e => updateLayer(selectedLayer.id, { depth: Number(e.target.value) })} style={{ width: '100%' }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Scale: {selectedLayer.scale.toFixed(2)}x</div>
                  <input type="range" min="0.5" max="2.2" step="0.02" value={selectedLayer.scale} onChange={e => updateLayer(selectedLayer.id, { scale: Number(e.target.value) })} style={{ width: '100%' }} />
                </div>
                <div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Blur: {selectedLayer.blur}px</div>
                  <input type="range" min="0" max="20" step="1" value={selectedLayer.blur} onChange={e => updateLayer(selectedLayer.id, { blur: Number(e.target.value) })} style={{ width: '100%' }} />
                </div>
              </div>
              <div>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Opacity: {Math.round(selectedLayer.opacity * 100)}%</div>
                <input type="range" min="0.1" max="1" step="0.05" value={selectedLayer.opacity} onChange={e => updateLayer(selectedLayer.id, { opacity: Number(e.target.value) })} style={{ width: '100%' }} />
              </div>
            </div>
          )}

          {/* Layer Stack */}
          <div style={{ padding: '12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '12px', fontWeight: '800', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FiLayers /> Layers ({layers.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
              {layers.map((l, idx) => (
                <div
                  key={l.id}
                  onClick={() => setSelectedId(l.id)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 9px',
                    borderRadius: '8px', fontSize: '12px', cursor: 'pointer',
                    background: l.id === selectedId ? 'rgba(6, 182, 212, 0.16)' : 'var(--bg-card)',
                    border: l.id === selectedId ? '1px solid var(--accent-color)' : '1px solid var(--border-color)'
                  }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '140px' }}>
                    {l.name} ({l.depth.toFixed(1)}x)
                  </span>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button onClick={(e) => { e.stopPropagation(); updateLayer(l.id, { visible: !l.visible }); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>{l.visible ? <FiEye size={13} /> : <FiEyeOff size={13} />}</button>
                    <button onClick={(e) => { e.stopPropagation(); moveLayer(idx, -1); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><FiArrowUp size={13} /></button>
                    <button onClick={(e) => { e.stopPropagation(); moveLayer(idx, 1); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><FiArrowDown size={13} /></button>
                    <button onClick={(e) => { e.stopPropagation(); setLayers(prev => prev.filter(x => x.id !== l.id)); }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}><FiTrash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 960px) {
          .parallax-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
