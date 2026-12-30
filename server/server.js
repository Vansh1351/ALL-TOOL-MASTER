import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

import { performConversion } from './services/converter.js';
import { downloadMedia, ensureYtdlp } from './services/downloader.js';
import { processAiTool, removeWatermark } from './services/aiService.js';
import { compressFile } from './services/compressor.js';
import { handlePdfSecurityOrOptimize, handlePdfConversion, handlePdfIntelligence, extractMagicTextFromImage } from './services/pdfService.js';
import { processGeminiClean } from './services/geminiCleanService.js';
import archiver from 'archiver';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors({ origin: '*', exposedHeaders: ['Content-Disposition'] }));

// Normalize request URLs to resolve double-slash issues (e.g. //api/download -> /api/download)
app.use((req, res, next) => {
  if (req.url) {
    const parts = req.url.split('?');
    parts[0] = parts[0].replace(/\/+/g, '/');
    req.url = parts.join('?');
  }
  next();
});

app.use(express.json({ limit: '500mb' }));
app.use(express.urlencoded({ extended: true, limit: '500mb' }));

// Directories setup
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Multer Config for uploads (limit 500MB files)
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const cleanName = file.originalname.replace(/[^a-zA-Z0-9.]/g, '_');
    cb(null, `${Date.now()}_${cleanName}`);
  }
});
const upload = multer({ 
  storage,
  limits: { fileSize: 500 * 1024 * 1024 } // 500MB
});

// Warmup ytdlp binary on start
ensureYtdlp().catch(err => console.error("yt-dlp auto-download failed:", err));

// Health-check routes
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'All Tool Master API', version: '1.0.0' });
});
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});




/**
 * Universal File Converter API
 */
app.post('/api/convert', upload.single('file'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No file uploaded." });
  }

  const { targetFormat } = req.body;
  if (!targetFormat) {
    try { fs.unlinkSync(req.file.path); } catch (e) {}
    return res.status(400).json({ error: "Target format is required." });
  }

  const inputPath = req.file.path;
  const inputMime = req.file.mimetype;
  const originalName = req.file.originalname;

  console.log(`Starting conversion: ${originalName} (${inputMime}) to ${targetFormat}`);

  try {
    const outputPath = await performConversion(inputPath, inputMime, targetFormat, uploadsDir, originalName);
    
    const origBaseName = path.parse(originalName).name;
    const safeName = origBaseName.replace(/[<>:"\/\\|?*\x00-\x1F]/g, '_').trim() || 'converted_file';
    const outExt = path.extname(outputPath).replace(/^\./, '') || targetFormat;
    const isVocalRemover = ['instrumental', 'karaoke', 'vocals', 'acapella'].includes(targetFormat.toLowerCase());
    const downloadFilename = `${safeName}${isVocalRemover ? '_' + targetFormat.toLowerCase() : ''}.${outExt}`;
    
    res.download(outputPath, downloadFilename, (err) => {
      try {
        fs.unlinkSync(inputPath);
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      } catch (e) {
        console.error("File cleanup error:", e);
      }
      if (global.gc) { try { global.gc(); } catch (e) {} }
      if (err) console.error("Error sending converted file:", err);
    });

  } catch (error) {
    console.error("Conversion failed:", error);
    try { fs.unlinkSync(inputPath); } catch (e) {}
    if (global.gc) { try { global.gc(); } catch (e) {} }
    res.status(400).json({ error: `Conversion failed: ${error.message}` });
  }
});

/**
 * Health check endpoint
 */
app.get('/api/health', async (req, res) => {
  let potAlive = false;
  let potInfo = null;
  try {
    const r = await fetch('http://127.0.0.1:4416/ping', { signal: AbortSignal.timeout(1500) });
    potAlive = r.ok;
    potInfo = await r.text().catch(() => null);
  } catch (e) { potInfo = e.message; }
  const ytEnv = process.env.YOUTUBE_COOKIES || '';
  const hasLoginInfo = ytEnv.includes('LOGIN_INFO');
  const hasSecure3PSID = ytEnv.includes('__Secure-3PSID');
  const ytCookieRows = ytEnv ? ytEnv.split(/\r?\n/).filter(l => l && !l.startsWith('#') && l.split('\t').length >= 7).length : 0;
  res.json({
    ok: true,
    node: process.version,
    uptime: Math.round(process.uptime()),
    potAlive,
    potInfo,
    hasYtCookies: !!(ytEnv.trim().length > 20),
    ytCookieRows,
    hasLoginInfo,
    hasSecure3PSID,
    hasIgCookies: !!(process.env.INSTAGRAM_COOKIES && process.env.INSTAGRAM_COOKIES.trim().length > 20),
    hasProxy: !!(process.env.DOWNLOAD_PROXY && process.env.DOWNLOAD_PROXY.trim())
  });
});

/**
 * URL Downloader API
 */
app.post('/api/download', async (req, res) => {
  req.setTimeout(300000);
  res.setTimeout(300000);
  const { url, format, quality } = req.body;
  if (!url) {
    return res.status(400).json({ error: "URL is required." });
  }

  const targetFormat = format || 'mp4';
  const targetQuality = quality || 'best';

  console.log(`Starting download for URL: ${url} (Format: ${targetFormat}, Quality: ${targetQuality})`);

  try {
    const result = await downloadMedia(url, targetFormat, targetQuality, uploadsDir);

    if (result && typeof result === 'object' && result.stream) {
      let downloadFilename = (result.filename || `downloaded_video.${targetFormat}`)
        .replace(/[<>:"\/\\|?*\x00-\x1F]/g, '_')
        .trim();
      res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
      res.setHeader('Content-Type', result.contentType || 'application/octet-stream');
      if (result.contentLength) res.setHeader('Content-Length', result.contentLength);

      result.stream.on('error', (err) => {
        if (err.code !== 'EPIPE' && err.code !== 'ECONNABORTED') {
          console.error('Stream error:', err);
        }
        if (!res.headersSent) res.status(500).end();
        else res.destroy();
      });
      res.on('close', () => {
        if (!result.stream.destroyed) result.stream.destroy();
      });
      result.stream.pipe(res);
      return;
    }

    const outputPath = result;
    let downloadFilename = path.basename(outputPath).replace(/^download_\d+_(?:[a-z0-9]+_)?/i, '');
    if (!downloadFilename || downloadFilename === `video.${targetFormat}`) {
      downloadFilename = `downloaded_video.${targetFormat}`;
    }
    downloadFilename = downloadFilename.replace(/[<>:"\/\\|?*\x00-\x1F]/g, '_').trim();
    
    res.download(outputPath, downloadFilename, (err) => {
      try {
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
      } catch (e) {
        console.error("Download cleanup error:", e);
      }
      if (global.gc) { try { global.gc(); } catch (e) {} }
      if (err && err.code !== 'EPIPE' && err.code !== 'ECONNABORTED') {
        console.error("Error sending downloaded file:", err);
      }
    });

  } catch (error) {
    console.error("Download failed:", error);
    if (global.gc) { try { global.gc(); } catch (e) {} }
    if (!res.headersSent) {
      res.status(400).json({ error: `Download failed: ${error.message}` });
    }
  }
});

/**
 * AI Productivity Suite API
 */
app.post('/api/ai', upload.single('file'), async (req, res) => {
  const { tool, textContent, apiKey } = req.body;
  if (!tool) {
    if (req.file) { try { fs.unlinkSync(req.file.path); } catch (e) {} }
    return res.status(400).json({ error: "AI tool selection is required." });
  }

  console.log(`Running AI tool: ${tool} (Has file: ${!!req.file}, Has text: ${!!textContent})`);

  const filePath = req.file ? req.file.path : null;
  const mimeType = req.file ? req.file.mimetype : null;

  try {
    const aiResult = await processAiTool({
      tool,
      filePath,
      mimeType,
      textContent,
      apiKey,
      uploadsDir
    });

    if (filePath && fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch (e) {}
    }
    if (global.gc) { try { global.gc(); } catch (e) {} }

    res.json({ result: aiResult });

  } catch (error) {
    console.error("AI processing error:", error);
    if (filePath && fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch (e) {}
    }
    if (global.gc) { try { global.gc(); } catch (e) {} }
    res.status(400).json({ error: error.message });
  }
});

/**
 * AI Object Detection API
 * Accepts: image file
 * Returns: JSON array of detected removable objects with bounding boxes
 */
app.post('/api/ai-detect-objects', upload.single('file'), async (req, res) => {
  const imageFile = req.file;
  if (!imageFile) {
    return res.status(400).json({ error: 'No image file uploaded.' });
  }

  try {
    // Use already-imported processAiTool (no redundant dynamic import)
    const result = await processAiTool({
      tool: 'watermark-remover',
      filePath: imageFile.path,
      mimeType: imageFile.mimetype,
      textContent: null,
      apiKey: req.body?.apiKey || null,
      uploadsDir,
    });

    try { fs.unlinkSync(imageFile.path); } catch (e) {}

    let objects = [];
    try {
      const parsed = JSON.parse(result);
      if (Array.isArray(parsed)) {
        objects = parsed.map((o, i) => ({
          id: i + 1,
          name: o.type || 'Detected Object',
          type: o.type || 'Detected Object',
          x: o.x || 0,
          y: o.y || 0,
          w: o.w || 10,
          h: o.h || 10,
          confidence: o.confidence || 0.8,
          selected: true
        }));
      }
    } catch (parseErr) {
      objects = [];
    }

    return res.json({ objects });

  } catch (error) {
    console.error('[AI Detect Objects] Error:', error.message);
    try { fs.unlinkSync(imageFile.path); } catch (e) {}
    return res.status(400).json({ error: error.message });
  }
});

/**
 * AI Watermark Removal API
 * Accepts: image file + optional mask + region data
 * Returns: cleaned image file
 */
app.post('/api/watermark-remove', upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'mask', maxCount: 1 }
]), async (req, res) => {
  const imageFile = req.files?.file?.[0];
  const maskFile = req.files?.mask?.[0];

  if (!imageFile) {
    if (maskFile) try { fs.unlinkSync(maskFile.path); } catch (e) {}
    return res.status(400).json({ error: "No image file uploaded." });
  }

  const { regions, apiKey } = req.body;
  let parsedRegions = [];
  if (regions) {
    try {
      parsedRegions = JSON.parse(regions);
      if (!Array.isArray(parsedRegions)) parsedRegions = [];
    } catch (e) {
      parsedRegions = [];
    }
  }

  console.log(`[Watermark Remove] Processing image: ${imageFile.originalname}, mask: ${!!maskFile}, regions: ${parsedRegions.length}`);

  try {
    const result = await removeWatermark({
      filePath: imageFile.path,
      mimeType: imageFile.mimetype,
      maskPath: maskFile ? maskFile.path : null,
      regions: parsedRegions,
      apiKey,
      uploadsDir,
    });

    try { fs.unlinkSync(imageFile.path); } catch (e) {}
    if (maskFile) try { fs.unlinkSync(maskFile.path); } catch (e) {}

    if (!fs.existsSync(result.outputPath)) {
      return res.status(500).json({ error: 'Cleaned image file not found after processing.' });
    }

    res.setHeader('Content-Type', result.mimeType || 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="cleaned_image.${result.mimeType?.includes('png') ? 'png' : 'jpg'}"`);

    const stream = fs.createReadStream(result.outputPath);
    stream.on('end', () => { try { fs.unlinkSync(result.outputPath); } catch (e) {} });
    stream.on('error', () => { try { fs.unlinkSync(result.outputPath); } catch (e) {} });
    stream.pipe(res);

  } catch (error) {
    console.error("[Watermark Remove] Error:", error.message);
    try { fs.unlinkSync(imageFile.path); } catch (e) {}
    if (maskFile) try { fs.unlinkSync(maskFile.path); } catch (e) {}
    if (global.gc) { try { global.gc(); } catch (e) {} }
    res.status(400).json({ error: error.message });
  }
});

/**
 * Real File Compressor API
 *
 * Accepts:  multipart/form-data with:
 *   - one or more 'files' fields
 *   - 'compressionLevel': 1 (fast) | 5 (balanced) | 9 (maximum)
 *
 * Returns:
 *   - Single file  → same format, same name
 *   - Multi  files → ZIP containing each file in its original format & name
 */
app.post('/api/compress', upload.array('files', 20), async (req, res) => {
  const files = req.files;
  if (!files || files.length === 0) {
    return res.status(400).json({ error: 'No files uploaded. Please select at least one file to compress.' });
  }

  const level = Math.min(9, Math.max(1, parseInt(req.body.compressionLevel || '5', 10)));

  const compressedFiles = [];

  for (const file of files) {
    const originalName = file.originalname;
    const outputPath   = path.join(uploadsDir, `cmp_${Date.now()}_${originalName}`);

    try {
      await compressFile(file.path, outputPath, level, originalName);
      compressedFiles.push({ outputPath, originalName });
    } catch (err) {
      console.error(`Compression failed for ${originalName}:`, err.message);
      try {
        fs.copyFileSync(file.path, outputPath);
        compressedFiles.push({ outputPath, originalName });
      } catch {}
    }

    try { fs.unlinkSync(file.path); } catch {}
  }

  if (compressedFiles.length === 0) {
    return res.status(500).json({ error: 'All files failed to compress. Please try again.' });
  }

  const cleanup = (paths) => {
    for (const p of paths) { try { fs.unlinkSync(p); } catch {} }
  };

  if (compressedFiles.length === 1) {
    const { outputPath, originalName } = compressedFiles[0];

    const ext = path.extname(originalName).toLowerCase();
    const MIME_MAP = {
      '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.avi': 'video/x-msvideo',
      '.mkv': 'video/x-matroska', '.webm': 'video/webm', '.flv': 'video/x-flv',
      '.wmv': 'video/x-ms-wmv', '.mpeg': 'video/mpeg', '.mpg': 'video/mpeg',
      '.m4v': 'video/mp4', '.3gp': 'video/3gpp', '.ogv': 'video/ogg',
      '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.aac': 'audio/aac',
      '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
      '.wma': 'audio/x-ms-wma',
      '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
      '.webp': 'image/webp', '.gif': 'image/gif', '.tiff': 'image/tiff',
      '.tif': 'image/tiff', '.bmp': 'image/bmp', '.heic': 'image/heic',
      '.pdf': 'application/pdf',
    };
    const mimeType = MIME_MAP[ext] || 'application/octet-stream';

    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(originalName)}"`);
    res.setHeader('Content-Type', mimeType);

    if (!fs.existsSync(outputPath)) {
      return res.status(500).json({ error: 'Compressed file not found after processing.' });
    }

    const stream = fs.createReadStream(outputPath);
    stream.on('end',   () => cleanup([outputPath]));
    stream.on('error', () => cleanup([outputPath]));
    stream.pipe(res);

  } else {
    const zipPath = path.join(uploadsDir, `compressed_${Date.now()}.zip`);

    try {
      await new Promise((resolve, reject) => {
        const output  = fs.createWriteStream(zipPath);
        const archive = archiver('zip', { zlib: { level: 5 } });
        output.on('close', resolve);
        archive.on('error', reject);
        archive.pipe(output);
        for (const { outputPath: fp, originalName } of compressedFiles) {
          if (fs.existsSync(fp)) archive.file(fp, { name: originalName });
        }
        archive.finalize();
      });

      cleanup(compressedFiles.map(f => f.outputPath));

      res.setHeader('Content-Disposition', 'attachment; filename="compressed_files.zip"');
      res.setHeader('Content-Type', 'application/zip');

      const stream = fs.createReadStream(zipPath);
      stream.on('end',   () => cleanup([zipPath]));
      stream.on('error', () => cleanup([zipPath]));
      stream.pipe(res);

    } catch (zipErr) {
      console.error('ZIP packing error:', zipErr.message);
      cleanup(compressedFiles.map(f => f.outputPath));
      try { if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath); } catch {}
      return res.status(500).json({ error: `Failed to package compressed files: ${zipErr.message}` });
    }
  }
});


/**
 * PDF Suite API (Compress, Protect, Unlock, Repair, PDF/A, Conversions)
 */
app.post('/api/pdf-suite', upload.single('file'), async (req, res) => {
  const { action, password, level, textInput } = req.body || {};
  const filePath = req.file ? req.file.path : null;
  const mimeType = req.file ? req.file.mimetype : null;
  const originalName = req.file ? req.file.originalname : 'document';

  if (!action) {
    if (filePath && fs.existsSync(filePath)) try { fs.unlinkSync(filePath); } catch (e) {}
    return res.status(400).json({ error: 'PDF action is required.' });
  }

  try {
    const securityActions = ['protect', 'unlock', 'repair', 'compress', 'pdf-to-pdfa'];
    let result;
    if (securityActions.includes(action)) {
      if (!filePath) return res.status(400).json({ error: 'Please upload a PDF file.' });
      result = await handlePdfSecurityOrOptimize({ action, filePath, password, level, uploadsDir });
    } else {
      result = await handlePdfConversion({ action, filePath, mimeType, originalName, textInput, uploadsDir });
    }

    const downloadName = result.filename || `${path.parse(originalName).name}_${action}.${result.ext || 'pdf'}`;
    res.download(result.outputPath, downloadName, () => {
      if (filePath && fs.existsSync(filePath)) try { fs.unlinkSync(filePath); } catch (e) {}
      if (result.outputPath && fs.existsSync(result.outputPath)) try { fs.unlinkSync(result.outputPath); } catch (e) {}
      if (global.gc) { try { global.gc(); } catch (e) {} }
    });
  } catch (error) {
    console.error(`[PDF Suite] ${action} error:`, error.message);
    if (filePath && fs.existsSync(filePath)) try { fs.unlinkSync(filePath); } catch (e) {}
    if (global.gc) { try { global.gc(); } catch (e) {} }
    res.status(400).json({ error: error.message });
  }
});

/**
 * PDF Intelligence API (AI Summarize, Translate, OCR, Compare 2 PDFs)
 */
app.post('/api/pdf-intelligence', upload.array('files', 2), async (req, res) => {
  const { action, targetLanguage, apiKey } = req.body || {};
  const files = req.files || [];

  if (!action) {
    files.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) {} });
    return res.status(400).json({ error: 'AI PDF action is required.' });
  }

  try {
    const result = await handlePdfIntelligence({ action, files, targetLanguage, apiKey, uploadsDir });
    files.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) {} });
    if (global.gc) { try { global.gc(); } catch (e) {} }
    res.json({ result });
  } catch (error) {
    console.error(`[PDF Intelligence] ${action} error:`, error.message);
    files.forEach(f => { try { fs.unlinkSync(f.path); } catch (e) {} });
    if (global.gc) { try { global.gc(); } catch (e) {} }
    res.status(400).json({ error: error.message });
  }
});

/**
 * Canva-style Magic Text API: detects editable text layers on images/scanned pages
 */
app.post('/api/magic-text', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Image file is required.' });
  try {
    const blocks = await extractMagicTextFromImage({
      filePath: req.file.path,
      mimeType: req.file.mimetype,
      apiKey: req.body?.apiKey || null
    });
    try { fs.unlinkSync(req.file.path); } catch (e) {}
    res.json({ blocks });
  } catch (error) {
    try { fs.unlinkSync(req.file.path); } catch (e) {}
    res.status(400).json({ error: error.message });
  }
});

/**
 * Gemini / Flow / Veo Watermark & Metadata Cleaner API
 * Supports Video (MP4/MOV/WebM), Audio (MP3/WAV/M4A), and Image (JPG/PNG/WebP)
 */
app.post('/api/gemini-watermark-remove', upload.fields([
  { name: 'file', maxCount: 1 },
  { name: 'mask', maxCount: 1 }
]), async (req, res) => {
  req.setTimeout(300000);
  res.setTimeout(300000);
  const mediaFile = req.files?.file?.[0];
  const maskFile = req.files?.mask?.[0];

  if (!mediaFile) {
    if (maskFile) try { fs.unlinkSync(maskFile.path); } catch (e) {}
    return res.status(400).json({ error: 'Media file is required.' });
  }

  const inputPath = mediaFile.path;
  const maskPath = maskFile ? maskFile.path : null;
  const { mode, maskShape, removeWatermarkBox, xPct, yPct, wPct, hPct, signalClean } = req.body || {};
  console.log(`[Gemini Clean] Processing ${mediaFile.originalname} (${mediaFile.mimetype}, mode=${mode || 'auto'}, hasMask=${!!maskPath}, shape=${maskShape || 'auto'})`);

  try {
    const result = await processGeminiClean({
      filePath: inputPath,
      maskPath,
      maskShape: maskShape || 'auto',
      mimeType: mediaFile.mimetype,
      originalName: mediaFile.originalname,
      mode: mode || 'auto',
      removeWatermarkBox,
      xPct,
      yPct,
      wPct,
      hPct,
      signalClean,
      uploadsDir
    });

    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch (e) {}
    if (maskPath) try { if (fs.existsSync(maskPath)) fs.unlinkSync(maskPath); } catch (e) {}

    res.setHeader('Content-Type', result.mimeType || 'application/octet-stream');
    res.download(result.outputPath, result.filename, (err) => {
      try { if (result.outputPath && fs.existsSync(result.outputPath)) fs.unlinkSync(result.outputPath); } catch (e) {}
      if (global.gc) { try { global.gc(); } catch (e) {} }
      if (err && err.code !== 'EPIPE' && err.code !== 'ECONNABORTED') {
        console.error('[Gemini Clean] Send error:', err);
      }
    });
  } catch (error) {
    console.error('[Gemini Clean] Error:', error.message);
    try { if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath); } catch (e) {}
    if (maskPath) try { if (fs.existsSync(maskPath)) fs.unlinkSync(maskPath); } catch (e) {}
    if (global.gc) { try { global.gc(); } catch (e) {} }
    res.status(400).json({ error: error.message });
  }
});

// ─── IMPORTANT: Serve frontend static build AFTER all API routes ───────────
// (Must be last to avoid shadowing /api/* routes in production)
const clientBuildPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientBuildPath)) {
  app.use(express.static(clientBuildPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(clientBuildPath, 'index.html'));
  });
}

// Global error handler - catches multer and other errors, returns clean JSON
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'File too large. Maximum upload size is 500MB. Please try a smaller file.' });
    }
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  if (err) {
    console.error('Unhandled server error:', err);
    return res.status(400).json({ error: err.message || 'Internal server error' });
  }
  next();
});

// Start Server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`All Tool Master server is running on http://0.0.0.0:${PORT}`);
});
