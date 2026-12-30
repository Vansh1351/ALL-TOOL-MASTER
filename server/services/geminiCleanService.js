import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import sharp from 'sharp';

const FFMPEG_BIN = process.platform === 'linux' ? '/usr/bin/ffmpeg' : ffmpegInstaller.path;

try {
  if (process.platform === 'linux') {
    ffmpeg.setFfmpegPath('/usr/bin/ffmpeg');
    ffmpeg.setFfprobePath('/usr/bin/ffprobe');
  } else {
    ffmpeg.setFfmpegPath(ffmpegInstaller.path);
    ffmpeg.setFfprobePath(ffprobeInstaller.path);
  }
} catch (e) {
  console.error('[GeminiClean] Failed to configure ffmpeg:', e);
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function probeMedia(filePath) {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (err, meta) => {
      if (err) return reject(err);
      resolve(meta || {});
    });
  });
}

/**
 * Generates an exact concave 4-point Gemini sparkle SVG mask (white glyph on black background)
 * matching [xPct, yPct, wPct, hPct] on a W x H frame.
 */
function buildSparkleMaskSvg(W, H, xPct, yPct, wPct, hPct) {
  const x = clamp((xPct / 100) * W, 1, W - 8);
  const y = clamp((yPct / 100) * H, 1, H - 8);
  const w = clamp((wPct / 100) * W, 6, W - x - 1);
  const h = clamp((hPct / 100) * H, 6, H - y - 1);
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = w * 0.48;
  const ry = h * 0.48;
  return `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <rect width="${W}" height="${H}" fill="black"/>
    <path d="M ${cx} ${cy - ry} Q ${cx} ${cy} ${cx + rx} ${cy} Q ${cx} ${cy} ${cx} ${cy + ry} Q ${cx} ${cy} ${cx - rx} ${cy} Q ${cx} ${cy} ${cx} ${cy - ry} Z" fill="white" stroke="white" stroke-width="2"/>
  </svg>`;
}

/**
 * Prepares a clean binary mask buffer (0 or 1 per pixel, dimensions W x H) from:
 * 1) uploaded mask image path (pixel-exact detected silhouette), or
 * 2) 'sparkle' 4-point Gemini star SVG template, or
 * 3) full rectangular box
 */
async function buildBinaryMaskMatrix(W, H, { maskPath, maskShape, xPct, yPct, wPct, hPct }) {
  let maskImgBuf;
  if (maskPath && fs.existsSync(maskPath)) {
    // Resize uploaded mask to exact target frame W x H, dilate slightly via blur+threshold so anti-aliased fringes are covered
    maskImgBuf = await sharp(maskPath)
      .resize(W, H, { fit: 'fill' })
      .greyscale()
      .blur(1.1)
      .threshold(40)
      .raw()
      .toBuffer();
  } else if (maskShape !== 'box') {
    const svg = buildSparkleMaskSvg(W, H, xPct, yPct, wPct, hPct);
    maskImgBuf = await sharp(Buffer.from(svg))
      .greyscale()
      .threshold(40)
      .raw()
      .toBuffer();
  } else {
    const rx = clamp(Math.round((xPct / 100) * W), 1, Math.max(1, W - 5));
    const ry = clamp(Math.round((yPct / 100) * H), 1, Math.max(1, H - 5));
    const rw = clamp(Math.round((wPct / 100) * W), 4, W - rx - 1);
    const rh = clamp(Math.round((hPct / 100) * H), 4, H - ry - 1);
    const buf = Buffer.alloc(W * H, 0);
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) {
        buf[y * W + x] = 255;
      }
    }
    maskImgBuf = buf;
  }
  return maskImgBuf;
}

/**
 * Cleanly removes ONLY the exact masked watermark silhouette from an image
 * (keeping 100% of surrounding stars/details crisp) and strips EXIF/C2PA metadata.
 */
async function cleanImage({
  filePath,
  maskPath,
  maskShape,
  originalName,
  uploadsDir,
  removeWatermarkBox,
  xPct,
  yPct,
  wPct,
  hPct,
  signalClean
}) {
  const img = sharp(filePath);
  const meta = await img.metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  if (!width || !height) throw new Error('Invalid image dimensions.');

  const baseName = path.parse(originalName || 'cleaned').name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const outExt = (meta.format === 'png' || originalName?.toLowerCase().endsWith('.png')) ? 'png' : 'jpg';
  const outputPath = path.join(uploadsDir, `gemini_clean_${baseName}_${Date.now()}.${outExt}`);

  const working = await img.ensureAlpha().raw().toBuffer();

  if (removeWatermarkBox) {
    const maskBytes = await buildBinaryMaskMatrix(width, height, { maskPath, maskShape, xPct, yPct, wPct, hPct });
    const mask = Array.from({ length: height }, () => new Uint8Array(width));
    let maskedCount = 0;
    let minX = width, minY = height, maxX = -1, maxY = -1;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (maskBytes[y * width + x] > 127) {
          mask[y][x] = 1;
          maskedCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    let iter = 0;
    while (maskedCount > 0 && iter < 300) {
      iter++;
      const boundary = [];
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (mask[y][x] !== 1) continue;
          let hasClean = false;
          for (let dy = -1; dy <= 1 && !hasClean; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask[ny][nx] === 0) {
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
            if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask[ny][nx] === 0) {
              const w = 1 / (dx * dx + dy * dy || 1);
              const idx = (ny * width + nx) * 4;
              sumR += working[idx] * w;
              sumG += working[idx + 1] * w;
              sumB += working[idx + 2] * w;
              sumW += w;
            }
          }
        }
        const idx = (y * width + x) * 4;
        if (sumW > 0) {
          updates.push({
            x, y,
            r: Math.round(sumR / sumW),
            g: Math.round(sumG / sumW),
            b: Math.round(sumB / sumW)
          });
        } else {
          updates.push({ x, y, r: working[idx], g: working[idx + 1], b: working[idx + 2] });
        }
      }

      for (const u of updates) {
        const idx = (u.y * width + u.x) * 4;
        working[idx] = u.r;
        working[idx + 1] = u.g;
        working[idx + 2] = u.b;
        mask[u.y][u.x] = 0;
        maskedCount--;
      }
    }
  }

  let outSharp = sharp(working, { raw: { width, height, channels: 4 } });
  if (signalClean && width > 64 && height > 64) {
    outSharp = outSharp
      .extract({ left: 1, top: 1, width: width - 2, height: height - 2 })
      .resize(width, height, { kernel: 'lanczos3' });
  }

  if (outExt === 'png') {
    await outSharp.png({ compressionLevel: 6 }).toFile(outputPath);
  } else {
    await outSharp.flatten({ background: '#000000' }).jpeg({ quality: 95, mozjpeg: true }).toFile(outputPath);
  }

  return {
    outputPath,
    filename: `${baseName}_clean.${outExt}`,
    mimeType: outExt === 'png' ? 'image/png' : 'image/jpeg'
  };
}

/**
 * Cleanly removes Gemini / Flow / Veo watermarks frame-by-frame via FFmpeg `removelogo`
 * using a tight shape mask (eliminating rectangular blur smears!), strips metadata, and normalizes signal.
 */
async function cleanVideo({
  filePath,
  maskPath,
  maskShape,
  originalName,
  uploadsDir,
  removeWatermarkBox,
  xPct,
  yPct,
  wPct,
  hPct,
  signalClean
}) {
  const meta = await probeMedia(filePath);
  const videoStream = (meta.streams || []).find(s => s.codec_type === 'video');
  const audioStream = (meta.streams || []).find(s => s.codec_type === 'audio');
  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error('Could not detect video stream dimensions. Please upload a valid MP4, MOV, or WebM file.');
  }

  const W = videoStream.width;
  const H = videoStream.height;
  const vfParts = [];
  let tempMaskFile = null;

  if (removeWatermarkBox) {
    if (maskShape === 'box' && !maskPath) {
      // Explicit rectangular box fallback only when requested
      const x = clamp(Math.round((xPct / 100) * W), 1, Math.max(1, W - 10));
      const y = clamp(Math.round((yPct / 100) * H), 1, Math.max(1, H - 10));
      const w = clamp(Math.round((wPct / 100) * W), 8, W - x - 2);
      const h = clamp(Math.round((hPct / 100) * H), 8, H - y - 2);
      vfParts.push(`delogo=x=${x}:y=${y}:w=${w}:h=${h}:show=0`);
    } else {
      // Precision zero-blur `removelogo` mask image (either auto-detected pixel silhouette or crisp 4-point Gemini sparkle SVG)
      const maskFileName = `removelogo_mask_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.png`;
      tempMaskFile = path.join(uploadsDir, maskFileName);
      const maskBytes = await buildBinaryMaskMatrix(W, H, { maskPath, maskShape, xPct, yPct, wPct, hPct });

      // Write grayscale PNG (FFmpeg removelogo treats black=keep, non-black=inpaint along silhouette)
      await sharp(maskBytes, { raw: { width: W, height: H, channels: 1 } }).png().toFile(tempMaskFile);

      // Use relative filename via cwd=uploadsDir so Windows drive colons never break FFmpeg filtergraph syntax
      vfParts.push(`removelogo=filename=${maskFileName}`);
    }
  }

  if (signalClean) {
    const evenW = W % 2 === 0 ? W : W - 1;
    const evenH = H % 2 === 0 ? H : H - 1;
    vfParts.push(`crop=iw-4:ih-4:2:2,scale=${evenW}:${evenH}:flags=lanczos,noise=alls=1:allf=t`);
  }

  const baseName = path.parse(originalName || 'flow_video').name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const outName = `gemini_clean_${baseName}_${Date.now()}.mp4`;
  const outputPath = path.join(uploadsDir, outName);

  try {
    const ffArgs = ['-y', '-i', path.resolve(filePath)];
    if (vfParts.length > 0) {
      ffArgs.push('-vf', vfParts.join(','));
    }

    if (audioStream) {
      if (signalClean) {
        ffArgs.push('-af', 'highpass=f=24,lowpass=f=19500,aresample=48000');
      }
      ffArgs.push('-c:a', 'aac', '-b:a', '192k');
    } else {
      ffArgs.push('-an');
    }

    ffArgs.push(
      '-map_metadata', '-1',
      '-fflags', '+bitexact',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      outName
    );

    await new Promise((resolve, reject) => {
      execFile(FFMPEG_BIN, ffArgs, { cwd: uploadsDir, maxBuffer: 1024 * 1024 * 20 }, (err, stdout, stderr) => {
        if (err) {
          return reject(new Error(`Video watermark cleanup failed: ${(stderr || err.message).slice(-350)}`));
        }
        resolve();
      });
    });
  } finally {
    if (tempMaskFile && fs.existsSync(tempMaskFile)) {
      try { fs.unlinkSync(tempMaskFile); } catch {}
    }
  }

  return {
    outputPath,
    filename: `${baseName}_clean.mp4`,
    mimeType: 'video/mp4'
  };
}

/**
 * Strips all AI / C2PA / ID3 container metadata from audio tracks and applies optional
 * frequency-domain normalization cleanly while preserving audio fidelity.
 */
async function cleanAudio({ filePath, originalName, uploadsDir, signalClean }) {
  const baseName = path.parse(originalName || 'audio').name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const origExt = path.extname(originalName || '').toLowerCase();
  const outExt = origExt === '.wav' ? 'wav' : origExt === '.m4a' ? 'm4a' : 'mp3';
  const outputPath = path.join(uploadsDir, `gemini_clean_${baseName}_${Date.now()}.${outExt}`);

  await new Promise((resolve, reject) => {
    let cmd = ffmpeg(filePath).noVideo();
    if (signalClean) {
      cmd = cmd.audioFilters('highpass=f=22,lowpass=f=19200,aresample=48000');
    }
    const opts = ['-map_metadata', '-1', '-fflags', '+bitexact'];
    if (outExt === 'mp3') opts.push('-c:a', 'libmp3lame', '-b:a', '320k');
    else if (outExt === 'm4a') opts.push('-c:a', 'aac', '-b:a', '256k');
    else opts.push('-c:a', 'pcm_s16le');

    cmd
      .outputOptions(opts)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Audio cleanup failed: ${err.message}`)))
      .save(outputPath);
  });

  const mimeMap = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4' };
  return {
    outputPath,
    filename: `${baseName}_clean.${outExt}`,
    mimeType: mimeMap[outExt] || 'audio/mpeg'
  };
}

export async function processGeminiClean({
  filePath,
  maskPath = null,
  maskShape = 'auto',
  mimeType = '',
  originalName = 'media',
  mode = 'auto',
  removeWatermarkBox = true,
  xPct = 88,
  yPct = 78,
  wPct = 8,
  hPct = 12,
  signalClean = false,
  uploadsDir
}) {
  const lowerMime = (mimeType || '').toLowerCase();
  const lowerExt = path.extname(originalName || '').toLowerCase();

  let detectedMode = mode;
  if (!detectedMode || detectedMode === 'auto') {
    if (lowerMime.startsWith('video/') || ['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.avi'].includes(lowerExt)) {
      detectedMode = 'video';
    } else if (lowerMime.startsWith('audio/') || ['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg'].includes(lowerExt)) {
      detectedMode = 'audio';
    } else {
      detectedMode = 'image';
    }
  }

  const opts = {
    filePath,
    maskPath,
    maskShape: maskShape || 'auto',
    originalName,
    uploadsDir,
    removeWatermarkBox: removeWatermarkBox !== false && removeWatermarkBox !== 'false',
    xPct: Number.isFinite(Number(xPct)) ? Number(xPct) : 88,
    yPct: Number.isFinite(Number(yPct)) ? Number(yPct) : 78,
    wPct: Number.isFinite(Number(wPct)) ? Number(wPct) : 8,
    hPct: Number.isFinite(Number(hPct)) ? Number(hPct) : 12,
    signalClean: signalClean === true || signalClean === 'true'
  };

  if (detectedMode === 'video') return await cleanVideo(opts);
  if (detectedMode === 'audio') return await cleanAudio(opts);
  return await cleanImage(opts);
}
