import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';
import ffprobeInstaller from '@ffprobe-installer/ffprobe';
import { Readable } from 'stream';
import archiver from 'archiver';
import { convertMedia } from './converter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const binDir = path.join(__dirname, '..', 'bin');
fs.mkdirSync(binDir, { recursive: true });

// Copy ffmpeg and ffprobe to binDir so yt-dlp can locate them in a single place
try {
  const ffmpegDestName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const ffprobeDestName = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
  
  const ffmpegDest = path.join(binDir, ffmpegDestName);
  const ffprobeDest = path.join(binDir, ffprobeDestName);

  if (!fs.existsSync(ffmpegDest) && ffmpegInstaller.path) {
    console.log(`Copying ffmpeg binary to ${ffmpegDest}...`);
    fs.copyFileSync(ffmpegInstaller.path, ffmpegDest);
    if (process.platform !== 'win32') {
      fs.chmodSync(ffmpegDest, '755');
    }
  }
  if (!fs.existsSync(ffprobeDest) && ffprobeInstaller.path) {
    console.log(`Copying ffprobe binary to ${ffprobeDest}...`);
    fs.copyFileSync(ffprobeInstaller.path, ffprobeDest);
    if (process.platform !== 'win32') {
      fs.chmodSync(ffprobeDest, '755');
    }
  }
} catch (err) {
  console.error("Failed to copy ffmpeg/ffprobe binaries to bin folder:", err);
}

function withHardTimeout(promise, ms, name = 'Operation') {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${name} timed out after ${ms}ms`)), ms);
    promise.then(
      val => { clearTimeout(timer); resolve(val); },
      err => { clearTimeout(timer); reject(err); }
    );
  });
}

function isLocalDesktopRuntime() {
  if (process.env.ALLOW_BROWSER_COOKIES === 'true') {
    return true;
  }

  if (process.env.NODE_ENV === 'production' || process.env.RENDER || process.env.SPACE_ID || process.env.HF_SPACE_ID) {
    return false;
  }

  return process.platform === 'win32' || process.platform === 'darwin';
}

// Helper to configure cookies for yt-dlp to bypass bot challenges
function setupCookies() {
  const envCookies = process.env.YOUTUBE_COOKIES;
  const cookiesPath = path.join(binDir, 'cookies.txt');

  if (!envCookies) {
    // Check if a local cookies.txt exists in root or bin
    const rootCookies = path.join(__dirname, '..', 'cookies.txt');
    if (fs.existsSync(rootCookies)) {
      return rootCookies;
    }
    if (fs.existsSync(cookiesPath)) {
      return cookiesPath;
    }
    return null;
  }

  // Write cookies from env variable (support plain Netscape text or base64 encoded)
  try {
    let cookiesContent = envCookies.trim();
    if (!cookiesContent.includes('# Netscape') && !cookiesContent.includes('\t') && cookiesContent.length > 20) {
      try {
        const decoded = Buffer.from(cookiesContent, 'base64').toString('utf8');
        if (decoded.includes('# Netscape') || decoded.includes('\t')) {
          cookiesContent = decoded;
        }
      } catch (e) {
        // Fallback to raw value
      }
    }
    fs.writeFileSync(cookiesPath, cookiesContent, 'utf8');
    return cookiesPath;
  } catch (err) {
    console.error("Failed to write cookies.txt from environment variable:", err);
    return null;
  }
}

// Helper to configure dedicated Instagram cookies for yt-dlp
function setupInstagramCookies() {
  let envCookies = process.env.INSTAGRAM_COOKIES;
  if (!envCookies && process.env.YOUTUBE_COOKIES && process.env.YOUTUBE_COOKIES.includes('instagram.com')) {
    envCookies = process.env.YOUTUBE_COOKIES;
  }
  const cookiesPath = path.join(binDir, 'instagram_cookies.txt');

  if (!envCookies) {
    const rootCookies = path.join(__dirname, '..', 'instagram_cookies.txt');
    if (fs.existsSync(rootCookies)) {
      return rootCookies;
    }
    if (fs.existsSync(cookiesPath)) {
      return cookiesPath;
    }
    return null;
  }

  try {
    let cookiesContent = envCookies.trim();
    if (!cookiesContent.includes('# Netscape') && !cookiesContent.includes('\t') && cookiesContent.length > 20) {
      try {
        const decoded = Buffer.from(cookiesContent, 'base64').toString('utf8');
        if (decoded.includes('# Netscape') || decoded.includes('\t')) {
          cookiesContent = decoded;
        }
      } catch (e) {}
    }
    fs.writeFileSync(cookiesPath, cookiesContent, 'utf8');
    return cookiesPath;
  } catch (err) {
    console.error("Failed to write instagram_cookies.txt:", err);
    return null;
  }
}

// Sanitizes and formats proxy URL if provided
function getSanitizedProxyUrl() {
  if (process.env.DISABLE_DOWNLOAD_PROXY === 'true' || process.env.DISABLE_PROXY === 'true') {
    return null;
  }
  let proxyUrl = process.env.DOWNLOAD_PROXY || process.env.HTTP_PROXY || process.env.HTTPS_PROXY;
  if (!proxyUrl) return null;
  
  proxyUrl = proxyUrl.trim().replace(/^['"]|['"]$/g, '');
  if (!proxyUrl) return null;

  if (!/^[a-z0-9]+:\/\//i.test(proxyUrl)) {
    proxyUrl = `http://${proxyUrl}`;
  }
  return proxyUrl;
}


// Determine binary name and URL
let binaryName = 'yt-dlp';
let downloadUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';

if (process.platform === 'win32') {
  binaryName = 'yt-dlp.exe';
  downloadUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
} else if (process.platform === 'darwin') {
  binaryName = 'yt-dlp_macos';
  downloadUrl = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos';
}

const binaryPath = path.join(binDir, binaryName);

// ── Module-level capability caches (populated after first download) ──────────
let _cachedHasGlobalFfmpeg = null;  // null = not yet checked
let _cachedImpersonateTarget = undefined; // undefined = not yet checked
let _cachedYtdlpBinary = null; // cached binary path

async function checkGlobalFfmpeg() {
  if (_cachedHasGlobalFfmpeg !== null) return _cachedHasGlobalFfmpeg;
  _cachedHasGlobalFfmpeg = await new Promise(resolve => {
    execFile('ffmpeg', ['-version'], (err) => resolve(!err));
  });
  console.log(`[Cache] Global ffmpeg available: ${_cachedHasGlobalFfmpeg}`);
  return _cachedHasGlobalFfmpeg;
}

async function checkImpersonateTarget(binary) {
  if (_cachedImpersonateTarget !== undefined) return _cachedImpersonateTarget;
  _cachedImpersonateTarget = await new Promise(resolve => {
    execFile(binary, ['--list-impersonate-targets'], { maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) return resolve(null);
      const targetList = `${stdout || ''}\n${stderr || ''}`;
      const chromeTarget = targetList
        .split(/\r?\n/)
        .map(line => line.trim().split(/\s+/)[0])
        .find(target => /^chrome(?:-\d+)?$/i.test(target));
      resolve(chromeTarget || null);
    });
  });
  console.log(`[Cache] yt-dlp Chrome impersonate target: ${_cachedImpersonateTarget}`);
  return _cachedImpersonateTarget;
}

/**
 * Automatically downloads yt-dlp binary if it doesn't exist.
 */
export async function ensureYtdlp() {
  if (_cachedYtdlpBinary) return _cachedYtdlpBinary;

  // Check if system has a global yt-dlp in PATH
  const hasGlobalYtdlp = await new Promise(resolve => {
    execFile('yt-dlp', ['--version'], (err) => {
      resolve(!err);
    });
  });

  if (hasGlobalYtdlp) {
    console.log("Global yt-dlp found in system PATH. Using system installation.");
    _cachedYtdlpBinary = 'yt-dlp';
    return _cachedYtdlpBinary;
  }

  if (fs.existsSync(binaryPath)) {
    if (process.env.NODE_ENV !== 'production') {
      // Attempt to update the binary in the background during local development only.
      try {
        execFile(binaryPath, ['-U'], (err, stdout, stderr) => {
          if (err) {
            console.warn("Failed to auto-update yt-dlp binary in background:", stderr || err.message);
          } else {
            console.log("yt-dlp binary updated in background:", stdout.trim());
          }
        });
      } catch (e) {
        console.warn("Error running auto-update in background:", e);
      }
    }
    _cachedYtdlpBinary = binaryPath;
    return _cachedYtdlpBinary;
  }

  console.log(`Downloading yt-dlp binary from ${downloadUrl}...`);
  try {
    const response = await fetch(downloadUrl);
    if (!response.ok) {
      throw new Error(`Failed to download yt-dlp: ${response.statusText}`);
    }

    const buffer = await response.arrayBuffer();
    fs.writeFileSync(binaryPath, Buffer.from(buffer));
    
    // Set executable permission on Unix-based OS
    if (process.platform !== 'win32') {
      fs.chmodSync(binaryPath, '755');
    }
    
    console.log(`yt-dlp binary saved to ${binaryPath}`);
    _cachedYtdlpBinary = binaryPath;
    return _cachedYtdlpBinary;
  } catch (error) {
    console.error('Error downloading yt-dlp binary:', error);
    throw error;
  }
}

/**
 * Downloads a video or audio from URL.
 * @param {string} url - Target URL (YouTube, FB, Insta, etc.)
 * @param {string} format - 'mp4' (video) or 'mp3' (audio)
 * @param {string} quality - quality selection (e.g. 'best', '1080p', '720p', etc.)
 * @param {string} outputDir - Directory to save files
 */
async function downloadMediaWithYtdlp(url, format, quality, outputDir, options = {}) {
  const binary = await ensureYtdlp();
  
  // Unique session token prevents concurrent downloads from picking up each other's output files
  const sessionId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const outputPattern = path.join(outputDir, `download_${sessionId}_%(title)s.%(ext)s`);
  const sessionPrefix = `download_${sessionId}_`;
  
  // Use cached capability checks (avoids ~400ms overhead per download)
  const hasGlobalFfmpeg = await checkGlobalFfmpeg();

  const args = [
    url,
    '-o', outputPattern,
    '--no-playlist',
    '--restrict-filenames',
    '--no-check-certificate',
    '-N', '8',                      // 8 concurrent parallel streams
    '--buffer-size', '16M',          // 16MB socket buffer for sustained high throughput
    '--http-chunk-size', '10M',      // 10MB chunk size to eliminate overhead
    '--socket-timeout', '8',
    '--retries', '1',
    '--js-runtimes', 'node'
  ];

  // Configure proxy ONLY if explicitly requested in options (defaults to false for speed & reliability)
  if (options.useProxy === true) {
    const proxyUrl = getSanitizedProxyUrl();
    if (proxyUrl) {
      console.log(`Configuring yt-dlp to use proxy: ${proxyUrl}`);
      args.push('--proxy', proxyUrl);
    }
  } else {
    console.log(`yt-dlp running with DIRECT connection (proxy disabled for maximum speed).`);
    args.push('--proxy', '');
  }

  // Check impersonate target support (only enabled on specific attempts — can cause 403 on Vimeo/generic!)
  const chromeImpersonateTarget = await checkImpersonateTarget(binary);

  if (!hasGlobalFfmpeg) {
    console.log("Global ffmpeg not found in PATH. Using bundled/bin directory ffmpeg location.");
    args.push('--ffmpeg-location', binDir);
  } else {
    console.log("Global ffmpeg found in PATH. Using system-installed ffmpeg.");
  }

  if (Array.isArray(options.extraArgs) && options.extraArgs.length > 0) {
    args.push(...options.extraArgs);
  }

  const resolvedCookiesPath = options.customCookiesPath || (options.useCookies !== false ? setupCookies() : null);

  if (format === 'mp3') {
    args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
  } else {
    const isYouTube = url.includes('youtube.com') || url.includes('youtu.be');
    
    // Prefer pre-merged single progressive MP4 streams where available (downloads in 2-4s without ffmpeg merging!)
    let formatArg;
    if (isYouTube) {
      if (quality === '720p') {
        formatArg = '22/best[height<=720][ext=mp4]/bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=720]+bestaudio/best[height<=720]/best';
      } else if (quality === '480p') {
        formatArg = 'best[height<=480][ext=mp4]/bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=480]+bestaudio/best[height<=480]/best';
      } else if (quality === '360p') {
        formatArg = '18/best[height<=360][ext=mp4]/bestvideo[height<=360][ext=mp4]+bestaudio[ext=m4a]/bestvideo[height<=360]+bestaudio/best[height<=360]/best';
      } else {
        // Default / best: prefer single MP4 stream (format 22 or 18) for instant 3s download, then mp4 video + m4a audio
        formatArg = '22/18/best[ext=mp4]/bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best';
      }
    } else {
      if (quality === '720p') formatArg = 'b[height<=720]/best';
      else if (quality === '480p') formatArg = 'b[height<=480]/best';
      else if (quality === '360p') formatArg = 'b[height<=360]/best';
      else formatArg = 'b/best';
    }

    args.push('-f', formatArg);
    if (isYouTube) {
      args.push('-S', 'res,vcodec:h264,acodec:m4a');
    }
    // remux-video is instant (repackage streams) vs recode-video (re-encode, takes minutes)
    args.push('--remux-video', 'mp4');
  }

  return new Promise((resolve, reject) => {
    // Base command structure
    const baseArgs = [...args];

    // Helper to filter out args we want to exclude
    const filterArgs = (argList, excludePatterns) => {
      const filtered = [];
      for (let i = 0; i < argList.length; i++) {
        let matched = false;
        for (const pattern of excludePatterns) {
          if (argList[i] === pattern) {
            matched = true;
            break;
          }
        }
        if (matched) {
          // If the excluded argument takes a parameter, skip the next token too
          const hasParam = [
            '-f', '-S', '-o',
            '--cookies', '--extractor-args', '--cookies-from-browser', '--proxy',
            '--remux-video', '--merge-output-format', '--audio-format', '--audio-quality',
            '--impersonate', '--socket-timeout', '--retries'
          ].includes(argList[i]);
          if (hasParam) {
            i++;
          }
        } else {
          filtered.push(argList[i]);
        }
      }
      return filtered;
    };

    // Helper to check if cookies are present in base arguments
    const addCookies = (argList) => {
      if (resolvedCookiesPath && options.useCookies !== false) {
        return [...argList, '--cookies', resolvedCookiesPath];
      }
      return argList;
    };

    // Define a list of attempts
    const attemptsList = [];
    
    // Add all configurations
    const addAttempt = (name, attemptArgs, priorityOnServer = false) => {
      attemptsList.push({ name, args: attemptArgs, priorityOnServer });
    };


    const isYouTube = url.includes('youtube.com') || url.includes('youtu.be');
    const isVimeo = url.includes('vimeo.com');

    // ── Direct (non-proxy) attempts prioritized for maximum speed ──
    if (isYouTube) {
      // 0. If YOUTUBE_COOKIES / cookies.txt is configured, prioritize flexible-format cookie client
      if (resolvedCookiesPath) {
        const stripFormat = (arr) => filterArgs(arr, ['-f', '-S', '--remux-video']);
        const flexFmtArgs = format === 'mp3'
          ? []
          : ['-f', quality === '720p' ? 'bv*[height<=720]+ba/b[height<=720]/bv*+ba/b' : quality === '480p' ? 'bv*[height<=480]+ba/b[height<=480]/bv*+ba/b' : quality === '360p' ? 'bv*[height<=360]+ba/b[height<=360]/bv*+ba/b' : 'bv*+ba/b', '--merge-output-format', 'mp4'];

        const cookieAutoArgs = [...addCookies(stripFormat(filterArgs([...baseArgs], ['--proxy']))), ...flexFmtArgs];
        if (chromeImpersonateTarget) cookieAutoArgs.push('--impersonate', chromeImpersonateTarget);
        addAttempt("With cookies (auto client)", cookieAutoArgs, true);
      }

      // 1. Mobile + PO-Token client (bgutil on 127.0.0.1:4416, works cleanly without --impersonate)
      const attempt1Args = [...filterArgs([...baseArgs], ['--proxy'])];
      attempt1Args.push('--extractor-args', 'youtube:player_client=android_vr,mweb,ios');
      attempt1Args.push('--extractor-args', 'youtubepot-bgutilhttp:base_url=http://127.0.0.1:4416');
      addAttempt("Mobile client (direct)", attempt1Args, true);

      // 2. TV / Web Embedded fallback
      const attempt2Args = [...filterArgs([...baseArgs], ['--proxy'])];
      attempt2Args.push('--extractor-args', 'youtube:player_client=tv_embedded,mweb');
      attempt2Args.push('--extractor-args', 'youtubepot-bgutilhttp:base_url=http://127.0.0.1:4416');
      if (chromeImpersonateTarget) attempt2Args.push('--impersonate', chromeImpersonateTarget);
      addAttempt("Universal fallback client", attempt2Args, true);
    } else {
      // Non-YouTube (Vimeo, SoundCloud, TikTok, Twitter, FB, generic URLs):
      // Try clean standard yt-dlp FIRST (avoids --impersonate 403 errors on Vimeo & generic CDNs!)
      const cleanArgs = [...filterArgs([...baseArgs], ['--proxy'])];
      if (isVimeo) cleanArgs.push('--referer', 'https://vimeo.com/');
      addAttempt("Universal direct client", cleanArgs, true);

      // Fallback WITH Chrome TLS impersonation (for Cloudflare-protected sites)
      if (chromeImpersonateTarget) {
        const impArgs = [...filterArgs([...baseArgs], ['--proxy']), '--impersonate', chromeImpersonateTarget];
        if (isVimeo) impArgs.push('--referer', 'https://vimeo.com/');
        addAttempt("Impersonate Chrome fallback", impArgs, false);
      }
    }

    // 4. Proxy fallback (when DOWNLOAD_PROXY is set in env)
    const configuredProxy = getSanitizedProxyUrl();
    if ((options.useProxy === true || configuredProxy) && configuredProxy) {
      let proxyArgs = filterArgs([...baseArgs], ['--proxy', '-f', '-S', '--remux-video']);
      if (resolvedCookiesPath) proxyArgs = addCookies(proxyArgs);
      proxyArgs.push('--proxy', configuredProxy);
      if (format !== 'mp3') {
        proxyArgs.push('-f', 'bv*+ba/b', '--merge-output-format', 'mp4');
      }
      if (isYouTube) {
        proxyArgs.push('--extractor-args', 'youtube:player_client=mweb,android_vr,ios');
      }
      addAttempt("Proxy client fallback", proxyArgs, false);
    }


    // Priority order: Android/iOS direct FIRST (fastest 3s execution on datacenters), then TV client, then Cookies fallback
    let attempts = [...attemptsList];
    if (options.singleAttempt) {
      attempts = [attempts[0]];
    }

    // Filter duplicates to optimize runs (e.g. if resolvedCookiesPath is null, with/without cookies are identical)
    const uniqueAttempts = [];
    const seenArgs = new Set();
    for (const attempt of attempts) {
      const key = attempt.args.join(' ');
      if (!seenArgs.has(key)) {
        seenArgs.add(key);
        uniqueAttempts.push(attempt);
      }
    }

    let currentAttemptIndex = 0;
    let lastErrorMsg = '';
    const attemptErrors = [];
    let proxyIsDead = false;
    let cookiesAreInvalid = false;

    const runNextAttempt = (triedBrowserCookies = false) => {
      if (currentAttemptIndex >= uniqueAttempts.length) {
        const extra = cookiesAreInvalid ? ' (YOUTUBE_COOKIES expired/rotated by Google)' : '';
        const summary = attemptErrors.length > 0 ? attemptErrors.join(' | ') : lastErrorMsg;
        return reject(new Error(`All yt-dlp fallback attempts failed${extra}: ${summary}`));
      }

      const attempt = uniqueAttempts[currentAttemptIndex];

      if (cookiesAreInvalid && attempt.args.includes('--cookies')) {
        // Skip duplicate cookie attempts if Google already rejected YOUTUBE_COOKIES
        currentAttemptIndex++;
        return runNextAttempt(triedBrowserCookies);
      }

      // If proxy was detected dead, dynamically strip --proxy from remaining attempts and force direct
      if (proxyIsDead) {
        attempt.args = filterArgs(attempt.args, ['--proxy']);
        attempt.args.push('--proxy', '');
      }

      console.log(`[Attempt ${currentAttemptIndex + 1}/${uniqueAttempts.length}] Running: ${attempt.name}`);

      // Keep timeouts crisp so retries finish within ~12-30s instead of hanging >60s
      const hasCookiesArg = attempt.args.includes('--cookies');
      const hasProxyArg = attempt.args.includes('--proxy') && attempt.args[attempt.args.indexOf('--proxy') + 1];
      const execTimeout = options.singleAttempt ? 20000 : ((hasCookiesArg || hasProxyArg) ? 30000 : 14000);
      
      const childEnv = { ...process.env };
      if (options.useProxy !== true || proxyIsDead) {
        delete childEnv.HTTP_PROXY;
        delete childEnv.HTTPS_PROXY;
        delete childEnv.http_proxy;
        delete childEnv.https_proxy;
        delete childEnv.ALL_PROXY;
        delete childEnv.all_proxy;
      }

      execFile(binary, attempt.args, { env: childEnv, maxBuffer: 1024 * 1024 * 10, timeout: execTimeout, killSignal: 'SIGKILL' }, (error, stdout, stderr) => {
        if (error) {
          const rawErr = (stderr || error.message).trim();
          const errMessage = rawErr.replace(/(https?:\/\/)([^:@\s]+):([^@\s]+)@/gi, '$1***:***@');
          lastErrorMsg = errMessage;
          const shortErr = (errMessage.split(/\r?\n/).find(l => /error:/i.test(l)) || errMessage.split(/\r?\n/)[0] || errMessage).slice(0, 220);
          attemptErrors.push(`[${attempt.name}] ${shortErr}`);
          console.error(`Attempt "${attempt.name}" failed:`, errMessage);

          const lowerStderr = (stderr || '').toLowerCase();
          const lowerErr = errMessage.toLowerCase();

          if (lowerStderr.includes('cookies are no longer valid') || lowerStderr.includes('rotated in the browser')) {
            cookiesAreInvalid = true;
            console.warn('[Cookies Expired] Google rotated YOUTUBE_COOKIES. Stripping stale cookies for remaining attempts.');
          }

          // Auto-detect genuinely dead proxy from stderr (do NOT match the '--proxy' CLI flag itself!)
          const isProxyError = lowerStderr.includes("unable to connect to proxy") ||
                               lowerStderr.includes("proxyerror") ||
                               lowerStderr.includes("curl: (28)") ||
                               lowerStderr.includes("curl: (7)") ||
                               lowerStderr.includes("407 proxy authentication") ||
                               lowerStderr.includes("tunnel connection failed") ||
                               lowerStderr.includes("connection refused") ||
                               lowerStderr.includes("host unreachable");

          if (isProxyError && !proxyIsDead) {
            console.warn(`[Proxy Dead] Proxy server timed out or failed (${errMessage}). Disabling proxy for all remaining attempts!`);
            proxyIsDead = true;
          }

          const isBotBlock = lowerErr.includes("confirm you're not a bot") ||
                              lowerErr.includes("sign in to confirm") ||
                              lowerErr.includes("precondition check failed") ||
                              lowerErr.includes("http error 403") ||
                              lowerErr.includes("video unavailable") ||
                              lowerErr.includes("this video is not available") ||
                              lowerErr.includes("private video") ||
                              lowerErr.includes("403 forbidden");

          // Local browser cookies fallback
          if (isBotBlock && !triedBrowserCookies) {
            if (isLocalDesktopRuntime()) {
              const browsers = process.platform === 'win32' 
                ? ['chrome', 'edge', 'firefox', 'opera', 'brave'] 
                : (process.platform === 'darwin' ? ['safari', 'chrome', 'firefox'] : ['firefox', 'chrome']);
              
              console.log(`Bot block detected. Attempting to bypass using local browser cookies...`);
              
              const tryBrowserCookies = (browserList, index) => {
                if (index >= browserList.length) {
                  console.warn("Failed to retrieve cookies from any local browser. Proceeding to next configuration.");
                  currentAttemptIndex++;
                  return runNextAttempt(false);
                }
                
                const browser = browserList[index];
                console.log(`Retrying current configuration with cookies from browser: ${browser}...`);
                
                const fallbackArgs = filterArgs(attempt.args, ['--cookies', '--cookies-from-browser']);
                fallbackArgs.push('--cookies-from-browser', browser);
                
                execFile(binary, fallbackArgs, { maxBuffer: 1024 * 1024 * 10, timeout: 15000, killSignal: 'SIGKILL' }, (err, subStdout, subStderr) => {
                  if (err) {
                    console.warn(`Failed with cookies from browser ${browser}: ${subStderr || err.message}`);
                    return tryBrowserCookies(browserList, index + 1);
                  }
                  
                  console.log(`Successfully downloaded using cookies from browser: ${browser}`);
                  return resolveFile();
                });
              };
              
              return tryBrowserCookies(browsers, 0);
            } else {
              console.warn("Bot block detected, but browser-cookie scraping is disabled for this runtime. Set YOUTUBE_COOKIES or ALLOW_BROWSER_COOKIES=true to opt in.");
            }
          }

          // Move to next configuration
          currentAttemptIndex++;
          return runNextAttempt(triedBrowserCookies);
        }

        console.log(`yt-dlp finished successfully with config: "${attempt.name}"`, stdout);
        return resolveFile();
      });
    };

    const resolveFile = () => {
      // Find files matching THIS session's unique prefix to prevent cross-request collisions
      const files = fs.readdirSync(outputDir);
      const matches = files.filter(f => f.startsWith(sessionPrefix));
      
      if (matches.length === 0) {
        return reject(new Error('File not found after yt-dlp finished processing.'));
      }
      
      const latestFile = matches
        .map(f => ({ name: f, time: fs.statSync(path.join(outputDir, f)).mtimeMs }))
        .sort((a, b) => b.time - a.time)[0].name;

      const fullPath = path.join(outputDir, latestFile);
      
      // Verify the file is not empty (0 bytes)
      const stats = fs.statSync(fullPath);
      if (stats.size === 0) {
        console.error(`yt-dlp produced a 0-byte file: ${fullPath}`);
        try { fs.unlinkSync(fullPath); } catch {}
        return reject(new Error('Download produced a 0-byte file. The video may be unavailable, private, or region-restricted.'));
      }
      
      console.log(`yt-dlp resolved output file: ${latestFile} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
      resolve(fullPath);
    };

    runNextAttempt();
  });
}

export async function downloadWithCobalt(videoUrl, format, quality, outputDir) {
  const activeInstances = [
    'https://api.cobalt.liubquanti.click'
  ];

  const COBALT_TIMEOUT_MS = 4500;

  // Launch all instances in parallel; consume fastest winner immediately without waiting for slow/dead ones
  const inFlight = activeInstances.map(async (instance) => {
    const endpoint = `${instance.replace(/\/+$/, '')}/`;
    const body = {
      url: videoUrl,
      videoQuality: quality === 'best' ? '1080' : quality.replace('p', ''),
      downloadMode: format === 'mp3' ? 'audio' : 'auto',
      audioFormat: format === 'mp3' ? 'mp3' : undefined,
      filenameStyle: 'classic'
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), COBALT_TIMEOUT_MS);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!res.ok) throw new Error(`HTTP error ${res.status} from ${instance}`);
      const json = await res.json();
      if (json.status === 'error') throw new Error(json.error?.code || json.error || `Error from ${instance}`);

      const mediaUrl = json.url || (Array.isArray(json.picker) && json.picker[0]?.url);
      if (!mediaUrl) throw new Error(`No direct URL from ${instance}`);
      if (mediaUrl.includes('/tunnel/clxxped-lime')) {
        throw new Error(`Broken 0-byte relay returned by ${instance}`);
      }

      return { mediaUrl, instance };
    } catch (err) {
      clearTimeout(timeout);
      throw err;
    }
  });

  const createVerifiedStreamResult = async (fileRes, fallbackName, format) => {
    const contentLength = fileRes.headers.get('content-length');
    if (contentLength === '0') {
      throw new Error('Download produced a 0-byte file.');
    }
    const contentType = fileRes.headers.get('content-type') || (format === 'mp3' ? 'audio/mpeg' : 'video/mp4');
    if (format !== 'mp3' && contentType.startsWith('image/')) {
      throw new Error('Cobalt returned an image instead of a video.');
    }

    const cd = fileRes.headers.get('content-disposition');
    let filename = null;
    let ext = format === 'mp3' ? '.mp3' : '.mp4';
    if (cd) {
      const match = cd.match(/filename[*]?=["']?(?:UTF-8'')?([^"';\n]+)["']?/i);
      if (match) {
        let fname = decodeURIComponent(match[1]).trim().replace(/^.*[\/\\]/, '');
        if (fname) {
          filename = fname;
          const lastDot = fname.lastIndexOf('.');
          if (lastDot !== -1) ext = fname.substring(lastDot);
        }
      }
    }

    const safeFilename = (filename || fallbackName || `video${ext}`)
      .replace(/[<>:"\/\\|?*\x00-\x1F]/g, '_')
      .trim();

    if (format !== 'mp3' && /\.(jpg|jpeg|png|webp|gif|heic)$/i.test(safeFilename)) {
      throw new Error('Cobalt returned an image instead of a video.');
    }

    if (!fileRes.body) throw new Error('Empty response body.');
    const reader = fileRes.body.getReader();
    const { done, value: firstChunk } = await reader.read();
    if (done || !firstChunk || firstChunk.length === 0) {
      try { await reader.cancel(); } catch {}
      throw new Error('Download produced a 0-byte file.');
    }

    let sentFirst = false;
    const stream = new Readable({
      async read() {
        try {
          if (!sentFirst) {
            sentFirst = true;
            this.push(Buffer.from(firstChunk));
            return;
          }
          const { done: d, value } = await reader.read();
          if (d) {
            this.push(null);
          } else {
            this.push(Buffer.from(value));
          }
        } catch (err) {
          this.destroy(err);
        }
      },
      destroy(err, cb) {
        reader.cancel().catch(() => {}).finally(() => cb(err));
      }
    });

    return { stream, filename: safeFilename, contentType, contentLength };
  };

  // Track each promise's result as it settles so we can try the 1st winner in ~0.3s, and only wait for others if it fails
  const tryDownloadCandidate = async ({ mediaUrl, instance: chosenInstance }) => {
    console.log(`Cobalt resolved media URL via ${chosenInstance}: ${mediaUrl}`);
    const dlController = new AbortController();
    const dlTimeout = setTimeout(() => dlController.abort(), 8000);

    try {
      const fileRes = await fetch(mediaUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
          'Referer': chosenInstance
        },
        signal: dlController.signal
      });

      if (!fileRes.ok) throw new Error(`Failed to fetch media file: ${fileRes.statusText}`);

      const streamRes = await createVerifiedStreamResult(fileRes, null, format);
      clearTimeout(dlTimeout);
      console.log(`Cobalt streaming directly from ${chosenInstance} (${streamRes.filename})`);
      return streamRes;
    } catch (err) {
      clearTimeout(dlTimeout);
      throw err;
    }
  };

  let firstWinner;
  try {
    firstWinner = await Promise.any(inFlight);
  } catch (err) {
    throw new Error(`All parallel Cobalt instances failed. Errors: ${err.errors?.map(e => e.message).slice(0, 3).join(', ') || err.message}`);
  }

  try {
    return await tryDownloadCandidate(firstWinner);
  } catch (firstErr) {
    console.warn(`First Cobalt tunnel (${firstWinner.instance}) failed: ${firstErr.message}. Checking 1 backup Cobalt instance...`);
    const rest = await Promise.allSettled(inFlight);
    const backups = rest
      .filter(s => s.status === 'fulfilled' && s.value.instance !== firstWinner.instance)
      .map(s => s.value)
      .slice(0, 1);
    for (const candidate of backups) {
      try {
        return await tryDownloadCandidate(candidate);
      } catch (e) {
        console.warn(`Backup Cobalt tunnel (${candidate.instance}) failed: ${e.message}`);
      }
    }
    throw firstErr;
  }
}

async function downloadYouTubeViaPiped(videoUrl, format, outputDir) {
  const m = videoUrl.match(/(?:v=|youtu\.be\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  if (!m) throw new Error('Not a valid YouTube ID');
  const videoId = m[1];
  const pipedInstances = [
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.adminforge.de',
    'https://api.piped.yt'
  ];

  const hit = await Promise.any(pipedInstances.map(async (inst) => {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`${inst}/streams/${videoId}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: controller.signal
      });
      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (format === 'mp3') {
        const audio = (data.audioStreams || []).sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0];
        if (!audio?.url) throw new Error('No audio stream');
        return { streamUrl: audio.url, ext: '.m4a', title: data.title || videoId };
      }
      const muxed = (data.videoStreams || []).filter(s => !s.videoOnly && s.url).sort((a, b) => parseInt(b.quality || '0') - parseInt(a.quality || '0'))[0];
      if (!muxed?.url) throw new Error('No muxed video stream');
      return { streamUrl: muxed.url, ext: '.mp4', title: data.title || videoId };
    } catch (e) {
      clearTimeout(t);
      throw e;
    }
  }));

  const pCtrl = new AbortController();
  const pTimer = setTimeout(() => pCtrl.abort(), 7000);
  try {
    const fileRes = await fetch(hit.streamUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: pCtrl.signal });
    if (!fileRes.ok) throw new Error(`Piped stream HTTP ${fileRes.status}`);
    if (!fileRes.body) throw new Error('Piped stream empty');
    const reader = fileRes.body.getReader();
    const { done, value: firstChunk } = await reader.read();
    clearTimeout(pTimer);
    if (done || !firstChunk || firstChunk.length === 0) {
      try { await reader.cancel(); } catch {}
      throw new Error('Piped stream returned 0 bytes');
    }
    let sentFirst = false;
    const stream = new Readable({
      async read() {
        try {
          if (!sentFirst) { sentFirst = true; this.push(Buffer.from(firstChunk)); return; }
          const { done: d, value } = await reader.read();
          this.push(d ? null : Buffer.from(value));
        } catch (err) { this.destroy(err); }
      },
      destroy(err, cb) { reader.cancel().catch(() => {}).finally(() => cb(err)); }
    });
    const safeTitle = hit.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || videoId;
    console.log(`[Piped] Streaming ${safeTitle}${hit.ext}`);
    return {
      stream,
      filename: `${safeTitle}${hit.ext}`,
      contentType: format === 'mp3' ? 'audio/mp4' : 'video/mp4',
      contentLength: fileRes.headers.get('content-length')
    };
  } catch (err) {
    clearTimeout(pTimer);
    throw err;
  }
}

// ═══════════════════════════════════════════════════════════════
// DEDICATED INSTAGRAM DOWNLOADER (bypasses datacenter IP blocks)
// ═══════════════════════════════════════════════════════════════

function extractInstagramShortcode(url) {
  // Extract shortcode from all Instagram URL types:
  // /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE
  const m = url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

/**
 * Strategy 1: Use indown.io free scraper backend
 * This service reverse-engineers Instagram's internal API and works from any IP
 */
async function tryIndownIo(postUrl) {
  const TIMEOUT = 6000;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), TIMEOUT);

  try {
    // Step 1: Get the nonce token from the page
    const pageRes = await fetch('https://indown.io/', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Referer': 'https://indown.io/'
      },
      signal: controller.signal
    });

    clearTimeout(t);
    if (!pageRes.ok) throw new Error(`indown.io page fetch failed: ${pageRes.status}`);

    const pageHtml = await pageRes.text();

    // Extract nonce and referer token from page
    const nonceMatch = pageHtml.match(/name="nonce"\s+value="([^"]+)"/);
    const nonce = nonceMatch ? nonceMatch[1] : '';

    // Step 2: Submit the form with the Instagram URL
    const formData = new URLSearchParams();
    formData.append('url', postUrl);
    formData.append('nonce', nonce);
    formData.append('lang', 'en');
    formData.append('referer', 'https://indown.io/');

    const controller2 = new AbortController();
    const t2 = setTimeout(() => controller2.abort(), TIMEOUT);

    const apiRes = await fetch('https://indown.io/', {
      method: 'POST',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Referer': 'https://indown.io/',
        'Origin': 'https://indown.io'
      },
      body: formData.toString(),
      signal: controller2.signal
    });

    clearTimeout(t2);
    if (!apiRes.ok) throw new Error(`indown.io API response: ${apiRes.status}`);

    const html = await apiRes.text();

    // Extract video download URLs from HTML response
    const videoMatches = [...html.matchAll(/href="(https?:\/\/[^"]+\.mp4[^"]*)"/gi)];
    const directMatches = [...html.matchAll(/src="(https?:\/\/[^"]+\.mp4[^"]*)"/gi)];
    const cdnMatches = [...html.matchAll(/"url"\s*:\s*"(https?:\/\/[^"]+\.mp4[^"]*)"/gi)];

    const allUrls = [
      ...videoMatches.map(m => m[1]),
      ...directMatches.map(m => m[1]),
      ...cdnMatches.map(m => m[1])
    ].filter(u => u && !u.includes('//w.') && !u.includes('thumb'));

    if (allUrls.length > 0) {
      // Prefer the first working URL (often best quality)
      return decodeURIComponent(allUrls[0].replace(/&amp;/g, '&'));
    }

    // Also look for button download links
    const btnMatches = [...html.matchAll(/data-url="(https?:\/\/[^"]+)"/gi)];
    if (btnMatches.length > 0) {
      return decodeURIComponent(btnMatches[0][1].replace(/&amp;/g, '&'));
    }

    throw new Error('indown.io: no video URL found in response HTML');
  } catch (err) {
    clearTimeout(t);
    throw err;
  }
}

/**
 * Strategy 2: Use sssinsta.com (SSSInstagram) API
 * An open Instagram downloader service that works without Instagram auth
 */
async function trySSSInstagram(postUrl) {
  const TIMEOUT = 6000;
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), TIMEOUT);

  try {
    // SSS provides a JSON API endpoint
    const params = new URLSearchParams({ url: postUrl });
    const res = await fetch(`https://sssinsta.com/api/ajaxSearch`, {
      method: 'POST',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Accept': 'application/json, text/javascript, */*; q=0.01',
        'Referer': 'https://sssinsta.com/',
        'Origin': 'https://sssinsta.com',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: params.toString(),
      signal: controller.signal
    });

    clearTimeout(t);
    if (!res.ok) throw new Error(`SSS API response: ${res.status}`);

    const data = await res.json();
    
    if (data.status === 'ok' && data.data) {
      // Parse the HTML response in data.data for download links
      const html = data.data;
      const videoMatches = [...html.matchAll(/href="(https?:\/\/[^"]+\.mp4[^"]*)"/gi)];
      if (videoMatches.length > 0) {
        return decodeURIComponent(videoMatches[0][1].replace(/&amp;/g, '&'));
      }
    }

    throw new Error('SSS Instagram: no video URL found in API response');
  } catch (err) {
    clearTimeout(t);
    throw err;
  }
}

/**
 * Strategy 3: Use Cobalt instances with Instagram support
 * Some cobalt instances have working Instagram support
 */
async function tryCobaltForInstagram(postUrl) {
  const instaInstances = [
    'https://api.cobalt.liubquanti.click',
    'https://lime.clxxped.lol',
    'https://cobalt.alpha.wolfy.love',
    'https://rue-cobalt.xenon.zone'
  ];

  const promises = instaInstances.map(async (instance) => {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 12000);

    try {
      const res = await fetch(`${instance}/`, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
        },
        body: JSON.stringify({
          url: postUrl,
          downloadMode: 'auto',
          videoQuality: '1080',
          filenameStyle: 'classic'
        }),
        signal: controller.signal
      });

      clearTimeout(t);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const json = await res.json();
      if (json.status === 'error') throw new Error(json.error?.code || 'error');
      const mediaUrl = json.url || (Array.isArray(json.picker) && json.picker[0]?.url);
      if (!mediaUrl) throw new Error('no url');

      return mediaUrl;
    } catch (err) {
      clearTimeout(t);
      throw err;
    }
  });

  try {
    return await Promise.any(promises);
  } catch (err) {
    throw new Error('All Instagram Cobalt instances failed');
  }
}

/**
 * Main Instagram download orchestrator
 * Tries multiple strategies in sequence:
 * 1. Method 1: yt-dlp with proxy (using DOWNLOAD_PROXY/HTTP_PROXY/HTTPS_PROXY)
 * 2. Method 2: yt-dlp with cookies (using INSTAGRAM_COOKIES/YOUTUBE_COOKIES)
 * 3. Scrapers fallback: indown.io, SSSInstagram, Cobalt
 */
async function downloadInstagram(postUrl, format, outputDir) {
  // ── 1. Run online scrapers (indown.io, SSSInstagram, Cobalt) in PARALLEL first for instant 1-2s response ──
  const scrapers = [
    { name: 'indown.io', fn: () => tryIndownIo(postUrl) },
    { name: 'SSSInstagram', fn: () => trySSSInstagram(postUrl) },
    { name: 'Cobalt', fn: () => tryCobaltForInstagram(postUrl) }
  ];

  let mediaUrl;
  let winningScraper;

  try {
    console.log(`[Instagram] Launching parallel scrapers (5s max)...`);
    const promises = scrapers.map(async (scraper) => {
      const url = await withHardTimeout(scraper.fn(), 5000, scraper.name);
      return { url, name: scraper.name };
    });

    const result = await Promise.any(promises);
    mediaUrl = result.url;
    winningScraper = result.name;
    console.log(`[Instagram] ${winningScraper} resolved URL in parallel: ${mediaUrl.slice(0, 80)}...`);
  } catch (parallelErr) {
    console.warn(`[Instagram] Parallel scrapers failed or timed out. Falling back to yt-dlp...`);
  }

  // Stream media URL to output file with fast direct buffer write
  if (mediaUrl) {
    const dlController = new AbortController();
    const dlTimeout = setTimeout(() => dlController.abort(), 20000);

    try {
      const fileRes = await fetch(mediaUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
          'Referer': 'https://www.instagram.com/'
        },
        signal: dlController.signal
      });
      clearTimeout(dlTimeout);

      if (!fileRes.ok) throw new Error(`Media fetch failed: ${fileRes.status}`);

      const contentType = fileRes.headers.get('content-type') || '';
      const isVideo = contentType.includes('video') || mediaUrl.includes('.mp4');
      const ext = format === 'mp3' ? '.mp3' : (isVideo ? '.mp4' : '.mp4');
      const finalPath = path.join(outputDir, `download_${Date.now()}_instagram${ext}`);
      
      const arrayBuffer = await fileRes.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      fs.writeFileSync(finalPath, buffer);

      if (buffer.length > 0) {
        console.log(`[Instagram] Successfully downloaded via ${winningScraper}: ${(buffer.length / 1024 / 1024).toFixed(2)} MB`);
        return finalPath;
      }
      try { fs.unlinkSync(finalPath); } catch {}
    } catch (streamErr) {
      clearTimeout(dlTimeout);
      console.warn(`[Instagram] Media stream download failed: ${streamErr.message}. Falling back to yt-dlp...`);
    }
  }

  // ── 2. Fallback: Cookie-authenticated yt-dlp (if INSTAGRAM_COOKIES configured) ──
  const cookiesPath = setupInstagramCookies();
  if (cookiesPath) {
    try {
      console.log(`[Instagram] Trying Cookie-authenticated yt-dlp (30s max)...`);
      const filePath = await withHardTimeout(
        downloadMediaWithYtdlp(postUrl, format, 'best', outputDir, { 
          useProxy: false, 
          useCookies: true, 
          customCookiesPath: cookiesPath,
          singleAttempt: true
        }),
        30000,
        'Cookie yt-dlp'
      );
      console.log(`[Instagram] Cookie strategy succeeded: ${filePath}`);
      return filePath;
    } catch (cookieErr) {
      console.warn(`[Instagram] Cookie strategy failed: ${cookieErr.message}`);
    }
  }

  // ── 3. Fallback: Direct yt-dlp (15s max) ──
  try {
    console.log(`[Instagram] Trying Direct yt-dlp (15s max)...`);
    const filePath = await withHardTimeout(
      downloadMediaWithYtdlp(postUrl, format, 'best', outputDir, { 
        useProxy: false, 
        useCookies: false,
        singleAttempt: true
      }),
      15000,
      'Direct yt-dlp'
    );
    console.log(`[Instagram] Direct yt-dlp succeeded: ${filePath}`);
    return filePath;
  } catch (directErr) {
    console.warn(`[Instagram] Direct yt-dlp failed: ${directErr.message}`);
  }

  throw new Error(
    'Instagram media access requires account authentication. Instagram actively blocks cloud server IPs from accessing posts without active session cookies.\n\n' +
    '✅ You can download this post for free at:\n' +
    '• https://indown.io\n' +
    '• https://snapinsta.app\n' +
    '• https://sssinsta.com'
  );
}

// ═══════════════════════════════════════════════════════════════
// DEDICATED VIMEO DOWNLOADER (0.5s open player config resolution)
// ═══════════════════════════════════════════════════════════════

async function downloadVimeo(vimeoUrl, format, outputDir) {
  const m = vimeoUrl.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (!m) throw new Error('Invalid Vimeo URL format.');
  const id = m[1];

  console.log(`[Vimeo] Resolving direct Vimeo stream for video ID: ${id}...`);
  const configRes = await fetch(`https://player.vimeo.com/video/${id}/config`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Referer': 'https://vimeo.com/'
    }
  });

  if (!configRes.ok) {
    throw new Error(`Vimeo player API returned HTTP ${configRes.status}`);
  }

  const json = await configRes.json();
  const rawTitle = json.video?.title || 'vimeo_video';
  const cleanTitle = rawTitle.replace(/[^a-zA-Z0-9_-]/g, '_').trim();
  const files = json.request?.files?.progressive || [];

  if (files.length === 0) {
    throw new Error('No direct progressive MP4 streams found for this Vimeo video.');
  }

  // Sort by quality height (descending) -> pick highest quality stream
  files.sort((a, b) => (parseInt(b.quality) || 0) - (parseInt(a.quality) || 0));
  const bestStream = files[0];
  const streamUrl = bestStream.url;

  console.log(`[Vimeo] Selected ${bestStream.quality} stream for "${cleanTitle}". Downloading...`);

  const dlRes = await fetch(streamUrl);
  if (!dlRes.ok) {
    throw new Error(`Failed to stream Vimeo media file: HTTP ${dlRes.status}`);
  }

  const ext = format === 'mp3' ? '.mp3' : '.mp4';
  const finalPath = path.join(outputDir, `download_${Date.now()}_vimeo_${cleanTitle}${ext}`);
  const fileStream = fs.createWriteStream(finalPath);

  await new Promise((resolve, reject) => {
    const readable = Readable.fromWeb(dlRes.body);
    readable.pipe(fileStream);
    readable.on('error', (err) => { fileStream.close(); try { fs.unlinkSync(finalPath); } catch {} reject(err); });
    fileStream.on('finish', () => resolve());
    fileStream.on('error', (err) => { try { fs.unlinkSync(finalPath); } catch {} reject(err); });
  });

  const stats = fs.statSync(finalPath);
  if (stats.size === 0) {
    try { fs.unlinkSync(finalPath); } catch {}
    throw new Error('Vimeo download produced a 0-byte file.');
  }

  console.log(`[Vimeo] Successfully downloaded: ${finalPath} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
  return finalPath;
}

// ═══════════════════════════════════════════════════════════════
// MAIN EXPORT
// ═══════════════════════════════════════════════════════════════

function getFriendlyErrorMessage(rawError, url) {
  const err = (rawError || '').toLowerCase();
  
  if (url.includes('instagram.com') || url.includes('instagr.am')) {
    if (err.includes('empty media response') || err.includes('login') || err.includes('cookies') || err.includes('authentication')) {
      return "Instagram requires account authentication to download this media.\n\nThe server IP is currently restricted by Instagram. If you are the site administrator, please export your Instagram session cookies as a Netscape cookies.txt file and set it in the YOUTUBE_COOKIES environment variable to resume downloads.";
    }
  }
  
  if (err.includes('407 proxy authentication')) {
    return "The server's DOWNLOAD_PROXY returned 407 Proxy Authentication Required. Please update or remove DOWNLOAD_PROXY in Hugging Face Space Secrets.";
  }

  if (err.includes('cookies are no longer valid') || err.includes('rotated') || err.includes('youtube_cookies expired')) {
    return "YouTube rejected the server's YOUTUBE_COOKIES because Google rotated/expired the browser session.\n\nTo fix: open a new Incognito window, sign into YouTube, export fresh Netscape cookies with 'Get cookies.txt LOCALLY', update YOUTUBE_COOKIES in Hugging Face Space Secrets, and close the Incognito window immediately.";
  }

  if (err.includes('confirm you\'re not a bot') || err.includes('sign in to confirm') || err.includes('confirm you are not a bot')) {
    return "The media platform is blocking the download request (bot detection/rate limit).\n\nIf you are the site administrator, please configure a cookies file (YOUTUBE_COOKIES) or a proxy on the server to bypass this block.";
  }
  
  if (err.includes('private') || err.includes('not available') || err.includes('removed')) {
    return "This video is private, age-restricted, or deleted. It cannot be downloaded anonymously.";
  }
  
  return `Download failed: ${rawError || 'Unknown extractor error'}`;
}

function normalizeUrl(rawUrl) {
  if (!rawUrl) return rawUrl;
  let clean = rawUrl.trim();

  // Normalize x.com to twitter.com for yt-dlp Twitter extractor compatibility
  if (clean.includes('x.com/')) {
    clean = clean.replace('x.com/', 'twitter.com/');
  }

  // Keep canonical Vimeo page URL for reliable player/yt-dlp resolution
  const vimeoMatch = clean.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch) {
    return `https://vimeo.com/${vimeoMatch[1]}`;
  }

  // Strip tracking query params from Instagram URLs (e.g. ?dmpr=..., ?igsh=...)
  const igMatch = clean.match(/https?:\/\/(?:www\.)?instagram\.com\/(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  if (igMatch) {
    return `https://www.instagram.com/${igMatch[1]}/${igMatch[2]}/`;
  }

  // Handle YouTube Mix / Radio links (list=RD<11char_videoId>) -> extract the video ID
  const rdMatch = clean.match(/[?&]list=RD([a-zA-Z0-9_-]{11})/);
  if (rdMatch && !clean.match(/[?&]v=[a-zA-Z0-9_-]{11}/)) {
    return `https://www.youtube.com/watch?v=${rdMatch[1]}`;
  }

  // Preserve real YouTube Playlist links (/playlist?list=...)
  const playlistMatch = clean.match(/youtube\.com\/playlist\?[^#]*list=([a-zA-Z0-9_-]+)/);
  if (playlistMatch) {
    return `https://www.youtube.com/playlist?list=${playlistMatch[1]}`;
  }

  // Normalize YouTube shortlinks / single videos
  const match = clean.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|v\/|shorts\/))([a-zA-Z0-9_-]{11})/);
  if (match) {
    return `https://www.youtube.com/watch?v=${match[1]}`;
  }
  return clean;
}

async function resolvePlaylistEntries(playlistUrl) {
  const listMatch = playlistUrl.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  const listId = listMatch?.[1];
  const entries = [];
  let playlistTitle = `playlist_${listId || Date.now()}`;

  // 1. Try yt-dlp --flat-playlist
  try {
    const binary = await ensureYtdlp();
    const cookiesPath = setupCookies();
    const args = [playlistUrl, '--flat-playlist', '--dump-single-json', '--playlist-end', '12', '--no-warnings', '--no-check-certificate', '--js-runtimes', 'node'];
    if (cookiesPath) args.push('--cookies', cookiesPath);

    const jsonStr = await new Promise((resolve, reject) => {
      execFile(binary, args, { maxBuffer: 1024 * 1024 * 10, timeout: 18000, killSignal: 'SIGKILL' }, (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve(stdout);
      });
    });
    const parsed = JSON.parse(jsonStr);
    if (parsed.title) playlistTitle = parsed.title;
    for (const item of (parsed.entries || [])) {
      const id = item.id || item.url;
      if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) {
        entries.push({ url: `https://www.youtube.com/watch?v=${id}`, title: item.title || id });
      }
    }
    if (entries.length > 0) return { playlistTitle, entries };
  } catch (e) {
    console.warn(`[Playlist] yt-dlp flat-playlist failed (${e.message}), trying Piped API...`);
  }

  // 2. Fallback: Piped Playlist API
  if (listId) {
    const pipedInstances = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de', 'https://api.piped.yt'];
    const data = await Promise.any(pipedInstances.map(async (inst) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetch(`${inst}/playlists/${listId}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: ctrl.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        clearTimeout(t);
        throw err;
      }
    }));
    if (data.name) playlistTitle = data.name;
    for (const s of (data.relatedStreams || []).slice(0, 12)) {
      const vid = (s.url || '').match(/v=([a-zA-Z0-9_-]{11})/)?.[1];
      if (vid) entries.push({ url: `https://www.youtube.com/watch?v=${vid}`, title: s.title || vid });
    }
  }
  return { playlistTitle, entries };
}

async function downloadYouTubePlaylist(playlistUrl, format, quality, outputDir) {
  console.log(`[Playlist] Resolving YouTube playlist: ${playlistUrl}`);
  const { playlistTitle, entries } = await resolvePlaylistEntries(playlistUrl);
  if (!entries.length) {
    throw new Error('Could not extract videos from this playlist. Make sure the playlist is public or unlisted.');
  }

  console.log(`[Playlist] Found ${entries.length} videos in "${playlistTitle}". Downloading in batches...`);
  const plDir = path.join(outputDir, `playlist_${Date.now()}`);
  fs.mkdirSync(plDir, { recursive: true });

  const downloadedFiles = [];
  const batchSize = 3;
  for (let i = 0; i < entries.length; i += batchSize) {
    const batch = entries.slice(i, i + batchSize);
    await Promise.all(batch.map(async (entry, bIdx) => {
      const idxLabel = String(i + bIdx + 1).padStart(2, '0');
      try {
        const res = await downloadSingleMedia(entry.url, format, quality, plDir);
        if (res && typeof res === 'object' && res.stream) {
          const safeName = `${idxLabel}_${(entry.title || 'video').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50)}.${format === 'mp3' ? 'mp3' : 'mp4'}`;
          const destPath = path.join(plDir, safeName);
          await new Promise((resolve, reject) => {
            const ws = fs.createWriteStream(destPath);
            res.stream.pipe(ws);
            ws.on('finish', resolve);
            ws.on('error', reject);
          });
          downloadedFiles.push(destPath);
        } else if (typeof res === 'string' && fs.existsSync(res)) {
          downloadedFiles.push(res);
        }
      } catch (itemErr) {
        console.warn(`[Playlist] Skipped item ${idxLabel} (${entry.url}): ${itemErr.message}`);
      }
    }));
  }

  if (downloadedFiles.length === 0) {
    try { fs.rmSync(plDir, { recursive: true, force: true }); } catch {}
    throw new Error('All playlist items were blocked by YouTube or unavailable.');
  }

  if (downloadedFiles.length === 1) {
    const single = downloadedFiles[0];
    const dest = path.join(outputDir, path.basename(single));
    fs.renameSync(single, dest);
    try { fs.rmSync(plDir, { recursive: true, force: true }); } catch {}
    return dest;
  }

  const safePlTitle = playlistTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50) || 'youtube_playlist';
  const zipPath = path.join(outputDir, `download_${Date.now()}_${safePlTitle}.zip`);
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 5 } });
    out.on('close', resolve);
    archive.on('error', reject);
    archive.pipe(out);
    for (const f of downloadedFiles) {
      archive.file(f, { name: path.basename(f).replace(/^download_[^_]+_[^_]+_/, '') });
    }
    archive.finalize();
  });

  try { fs.rmSync(plDir, { recursive: true, force: true }); } catch {}
  console.log(`[Playlist] Created ZIP with ${downloadedFiles.length} items: ${zipPath}`);
  return zipPath;
}

/**
 * Fast-path streaming for direct CDN media URLs (.mp4, .mov, .webm, .mp3, etc.)
 * avoiding yt-dlp HTML extractor failures and dead community proxy waits.
 */
async function tryDirectMediaUrl(url, format, outputDir) {
  const isKnownPlatform = /(youtube\.com|youtu\.be|instagram\.com|instagr\.am|tiktok\.com|facebook\.com|fb\.watch|twitter\.com|x\.com|vimeo\.com|soundcloud\.com|pinterest\.com)/i.test(url);
  if (isKnownPlatform) return null;

  const looksLikeMediaExt = /\.(mp4|mov|webm|mkv|m4v|avi|mp3|wav|m4a|aac|ogg)(\?|#|$)/i.test(url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36'
      },
      redirect: 'follow',
      signal: controller.signal
    });
    clearTimeout(timeout);
    if (!res.ok || !res.body) return null;

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const isMediaStream = ct.startsWith('video/') || ct.startsWith('audio/') || (looksLikeMediaExt && ct.includes('octet-stream'));
    if (!isMediaStream) {
      try { await res.body.cancel(); } catch {}
      return null;
    }

    const urlPathName = (() => {
      try { return path.basename(new URL(url).pathname); } catch { return ''; }
    })();
    const extMatch = (urlPathName.match(/\.(mp4|mov|webm|mkv|m4v|mp3|wav|m4a|aac|ogg)$/i)?.[0]) || (ct.includes('audio') ? '.mp3' : '.mp4');
    const baseTitle = urlPathName ? urlPathName.replace(/\.[^.]+$/, '') : `media_${Date.now()}`;

    // If user asked for MP3 from a direct video URL, save and extract audio with FFmpeg
    if (format === 'mp3' && ct.startsWith('video/')) {
      const tmpIn = path.join(outputDir, `direct_${Date.now()}${extMatch}`);
      const outMp3 = path.join(outputDir, `download_${Date.now()}_${baseTitle}.mp3`);
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(tmpIn, buf);
      try {
        await convertMedia(tmpIn, outMp3, 'mp3');
      } finally {
        try { fs.unlinkSync(tmpIn); } catch {}
      }
      return outMp3;
    }

    const reader = res.body.getReader();
    const { done, value: firstChunk } = await reader.read();
    if (done || !firstChunk || firstChunk.length === 0) {
      try { await reader.cancel(); } catch {}
      return null;
    }

    let sentFirst = false;
    const stream = new Readable({
      async read() {
        try {
          if (!sentFirst) { sentFirst = true; this.push(Buffer.from(firstChunk)); return; }
          const { done: d, value } = await reader.read();
          this.push(d ? null : Buffer.from(value));
        } catch (err) { this.destroy(err); }
      },
      destroy(err, cb) { reader.cancel().catch(() => {}).finally(() => cb(err)); }
    });

    console.log(`[Direct Stream] Streaming ${baseTitle}${extMatch} (${ct})`);
    return {
      stream,
      filename: `${baseTitle}${extMatch}`.replace(/[^a-zA-Z0-9._-]/g, '_'),
      contentType: ct,
      contentLength: res.headers.get('content-length')
    };
  } catch (err) {
    clearTimeout(timeout);
    return null;
  }
}

async function downloadSingleMedia(url, format, quality, outputDir) {
  const isInstagram = url.includes('instagram.com') || url.includes('instagr.am');
  const isVimeo = url.includes('vimeo.com');

  // ── 0. Direct media URL fast-path (/url-to-mp4-converter CDN links) ───────
  const directRes = await tryDirectMediaUrl(url, format, outputDir);
  if (directRes) return directRes;

  // ── Vimeo: dedicated fast open player config scraper -> clean yt-dlp fallback ──────
  if (isVimeo) {
    console.log('[Vimeo] Detected Vimeo URL. Using dedicated fast Vimeo resolver...');
    try {
      const filePath = await downloadVimeo(url, format, outputDir);
      return filePath;
    } catch (vimeoErr) {
      console.warn(`[Vimeo] Dedicated resolver failed (${vimeoErr.message}). Falling back to yt-dlp...`);
    }
  }

  // ── Instagram: dedicated multi-strategy downloader ──────
  if (isInstagram) {
    console.log('[Instagram] Detected Instagram URL. Using dedicated Instagram downloader...');
    try {
      const filePath = await downloadInstagram(url, format, outputDir);
      return filePath;
    } catch (igError) {
      console.error(`[Instagram] Dedicated strategies failed: ${igError.message}`);
      throw new Error(
        'Instagram media access is currently restricted by Instagram on this cloud server.\n\n' +
        '✅ You can download this post for free at:\n' +
        '• https://indown.io\n' +
        '• https://snapinsta.app\n' +
        '• https://sssinsta.com'
      );
    }
  }

  // ── Optional Cobalt resolver (only if COBALT_API_URL is configured; skip dead hardcoded hosts) ──
  if (process.env.COBALT_API_URL) {
    try {
      console.log('[Media Engine] Attempting configured Cobalt resolver...');
      const filePath = await downloadWithCobalt(url, format, quality, outputDir);
      return filePath;
    } catch (cobaltErr) {
      console.warn(`[Media Engine] Configured Cobalt failed (${cobaltErr.message}). Proceeding to yt-dlp...`);
    }
  }

  // ── Fast multi-threaded yt-dlp engine ───────────────────────────────────
  try {
    const filePath = await downloadMediaWithYtdlp(url, format, quality, outputDir);
    return filePath;
  } catch (ytdlpError) {
    console.error(`[Media Engine] yt-dlp failed: ${ytdlpError.message}`);
    throw new Error(getFriendlyErrorMessage(ytdlpError.message, url));
  }
}

export async function downloadMedia(rawUrl, format, quality, outputDir) {
  const url = normalizeUrl(rawUrl);
  if (url.includes('youtube.com/playlist?list=')) {
    return await downloadYouTubePlaylist(url, format, quality, outputDir);
  }
  return await downloadSingleMedia(url, format, quality, outputDir);
}
