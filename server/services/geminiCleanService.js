import fs from 'fs';
import path from 'path';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import sharp from 'sharp';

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
 * Cleanly removes a rectangular corner logo/watermark from an RGBA buffer
 * using bounding-box concentric distance-weighted inpainting, then strips all metadata.
 */
async function cleanImage({
  filePath,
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
    const rx = clamp(Math.round((xPct / 100) * width), 1, Math.max(1, width - 5));
    const ry = clamp(Math.round((yPct / 100) * height), 1, Math.max(1, height - 5));
    const rw = clamp(Math.round((wPct / 100) * width), 4, width - rx - 1);
    const rh = clamp(Math.round((hPct / 100) * height), 4, height - ry - 1);

    const mask = Array.from({ length: height }, () => new Uint8Array(width));
    let maskedCount = 0;
    const xEnd = rx + rw;
    const yEnd = ry + rh;

    for (let y = ry; y < yEnd; y++) {
      for (let x = rx; x < xEnd; x++) {
        mask[y][x] = 1;
        maskedCount++;
      }
    }

    let iter = 0;
    while (maskedCount > 0 && iter < 400) {
      iter++;
      const boundary = [];
      for (let y = ry; y < yEnd; y++) {
        for (let x = rx; x < xEnd; x++) {
          if (mask[y][x] !== 1) continue;
          let hasCleanNeighbor = false;
          for (let dy = -1; dy <= 1 && !hasCleanNeighbor; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0) continue;
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && nx < width && ny >= 0 && ny < height && mask[ny][nx] === 0) {
                hasCleanNeighbor = true;
                break;
              }
            }
          }
          if (hasCleanNeighbor) boundary.push({ x, y });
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

  // Optional subtle spatial resample & strip all EXIF/XMP/C2PA metadata on output
  let outSharp = sharp(working, { raw: { width, height, channels: 4 } });
  if (signalClean && width > 64 && height > 64) {
    // 1px edge crop + crisp Lanczos restore slightly alters pixel grid & strips residual chunks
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
 * Cleanly removes Gemini / Google Flow / Veo corner watermarks frame-by-frame via FFmpeg delogo,
 * strips C2PA/container metadata, and optionally runs subtle signal normalization.
 */
async function cleanVideo({
  filePath,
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

  if (removeWatermarkBox) {
    // Strictly keep delogo rectangle inside [1 .. W-2] x [1 .. H-2] so FFmpeg never rejects frame bounds
    const x = clamp(Math.round((xPct / 100) * W), 1, Math.max(1, W - 10));
    const y = clamp(Math.round((yPct / 100) * H), 1, Math.max(1, H - 10));
    const w = clamp(Math.round((wPct / 100) * W), 8, W - x - 2);
    const h = clamp(Math.round((hPct / 100) * H), 8, H - y - 2);
    vfParts.push(`delogo=x=${x}:y=${y}:w=${w}:h=${h}:show=0`);
  }

  if (signalClean) {
    // Subtle spatial resample + light temporal noise normalization while keeping sharp editor quality
    const evenW = W % 2 === 0 ? W : W - 1;
    const evenH = H % 2 === 0 ? H : H - 1;
    vfParts.push(`crop=iw-4:ih-4:2:2,scale=${evenW}:${evenH}:flags=lanczos,noise=alls=1:allf=t`);
  }

  const baseName = path.parse(originalName || 'flow_video').name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const outputPath = path.join(uploadsDir, `gemini_clean_${baseName}_${Date.now()}.mp4`);

  await new Promise((resolve, reject) => {
    let cmd = ffmpeg(filePath);
    if (vfParts.length > 0) {
      cmd = cmd.videoFilters(vfParts.join(','));
    }

    const outOpts = [
      '-map_metadata', '-1',
      '-fflags', '+bitexact',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart'
    ];

    if (audioStream) {
      if (signalClean) {
        cmd = cmd.audioFilters('highpass=f=24,lowpass=f=19500,aresample=48000');
        outOpts.push('-c:a', 'aac', '-b:a', '192k');
      } else {
        outOpts.push('-c:a', 'aac', '-b:a', '192k');
      }
    }

    cmd
      .outputOptions(outOpts)
      .on('end', resolve)
      .on('error', (err) => reject(new Error(`Video watermark cleanup failed: ${err.message}`)))
      .save(outputPath);
  });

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
  mimeType = '',
  originalName = 'media',
  mode = 'auto',
  removeWatermarkBox = true,
  xPct = 85,
  yPct = 87,
  wPct = 13,
  hPct = 11,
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
    originalName,
    uploadsDir,
    removeWatermarkBox: removeWatermarkBox !== false && removeWatermarkBox !== 'false',
    xPct: Number.isFinite(Number(xPct)) ? Number(xPct) : 85,
    yPct: Number.isFinite(Number(yPct)) ? Number(yPct) : 87,
    wPct: Number.isFinite(Number(wPct)) ? Number(wPct) : 13,
    hPct: Number.isFinite(Number(hPct)) ? Number(hPct) : 11,
    signalClean: signalClean === true || signalClean === 'true'
  };

  if (detectedMode === 'video') return await cleanVideo(opts);
  if (detectedMode === 'audio') return await cleanAudio(opts);
  return await cleanImage(opts);
}
