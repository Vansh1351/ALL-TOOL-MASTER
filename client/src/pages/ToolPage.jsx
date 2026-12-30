import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { 
  FiArrowLeft, FiDownload, FiUploadCloud, FiClipboard, 
  FiCheckCircle, FiAlertCircle, FiCopy, FiFile, FiChevronDown, FiChevronUp, FiExternalLink,
  FiStar, FiKey
} from 'react-icons/fi';
import { SEO_DATA } from '../seoData';
import { TOOLS_DATA } from '../components/ToolGrid';
import { AFFILIATE_LINKS } from '../affiliateLinks';

const rawBackendUrl = import.meta.env.VITE_API_URL || 'https://vansh135-all-tool-master-backend.hf.space';
const BACKEND_URL = rawBackendUrl.replace(/\/+$/, '');

const rawBackupUrl = import.meta.env.VITE_BACKUP_API_URL || '';
const BACKUP_URL = rawBackupUrl ? rawBackupUrl.replace(/\/+$/, '') : '';

export default function ToolPage({ tool, setView, setActiveTool, addToHistory, navigate, addToast, incrementConversion, bookmarks = [], toggleBookmark = () => {} }) {
  if (!tool) return null;

  const currentRoutePath = typeof window !== 'undefined' ? (window.location.pathname.replace(/\/+$/, '') || '/') : '';
  const baseSeoInfo = SEO_DATA[tool.id] || {
    title: `${tool.title} - Free Online Utilities | All Tool Master`,
    description: tool.desc,
    h1: tool.title,
    introduction: tool.desc,
    howTo: ['Upload your files or enter required input details.', 'Click the "Process" button to start.', 'Download the formatted file or copy results.'],
    features: [{ title: 'Free & Fast', desc: 'Convert as many files as you need.' }],
    article: '',
    faqs: []
  };
  const seoInfo = {
    ...baseSeoInfo,
    ...(SEO_DATA[currentRoutePath] || {})
  };

  const renderMarkdown = (text) => {
    if (!text) return null;
    return text.split('\n\n').map((paragraph, idx) => {
      const trimmed = paragraph.trim();
      if (!trimmed) return null;
      
      if (trimmed.startsWith('### ')) {
        return (
          <h3 
            key={idx} 
            style={{ 
              fontSize: '20px', 
              fontWeight: '800', 
              marginTop: '32px', 
              marginBottom: '12px', 
              color: 'var(--text-main)',
              letterSpacing: '-0.3px'
            }}
          >
            {trimmed.replace(/^###\s+/, '')}
          </h3>
        );
      }
      
      if (trimmed.startsWith('## ')) {
        return (
          <h2 
            key={idx} 
            style={{ 
              fontSize: '24px', 
              fontWeight: '800', 
              marginTop: '36px', 
              marginBottom: '16px', 
              color: 'var(--text-main)',
              letterSpacing: '-0.5px'
            }}
          >
            {trimmed.replace(/^##\s+/, '')}
          </h2>
        );
      }
      
      if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
        const items = trimmed.split('\n').map((item, itemIdx) => (
          <li key={itemIdx} style={{ marginBottom: '8px', color: 'var(--text-muted)' }}>
            {item.replace(/^[\*\-]\s+/, '')}
          </li>
        ));
        return (
          <ul key={idx} style={{ paddingLeft: '24px', marginBottom: '20px', listStyleType: 'disc' }}>
            {items}
          </ul>
        );
      }
      
      if (/^\d+\.\s+/.test(trimmed)) {
        const items = trimmed.split('\n').map((item, itemIdx) => (
          <li key={itemIdx} style={{ marginBottom: '8px', color: 'var(--text-muted)' }}>
            {item.replace(/^\d+\.\s+/, '')}
          </li>
        ));
        return (
          <ol key={idx} style={{ paddingLeft: '24px', marginBottom: '20px', listStyleType: 'decimal' }}>
            {items}
          </ol>
        );
      }
      
      const parts = trimmed.split(/(\*\*[^*]+\*\*)/g);
      const content = parts.map((part, pIdx) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return <strong key={pIdx} style={{ color: 'var(--text-main)', fontWeight: '800' }}>{part.slice(2, -2)}</strong>;
        }
        return part;
      });
      
      return (
        <p key={idx} style={{ marginBottom: '20px', lineHeight: '1.8', color: 'var(--text-muted)', fontSize: '14px' }}>
          {content}
        </p>
      );
    });
  };

  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [textInput, setTextInput] = useState('');
  const [targetFormat, setTargetFormat] = useState('');
  const [quality, setQuality] = useState('best');
  
  const [status, setStatus] = useState('idle'); // idle, processing, success, error
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [aiResult, setAiResult] = useState('');
  const [downloadBlobUrl, setDownloadBlobUrl] = useState('');
  const [downloadFilename, setDownloadFilename] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [openFAQIndex, setOpenFAQIndex] = useState(null);
  const [processingStage, setProcessingStage] = useState(0);
  const [elapsedSecs, setElapsedSecs] = useState(0);
  const [inlineKey, setInlineKey] = useState(localStorage.getItem('gemini_api_key') || '');

  const fileInputRef = useRef(null);
  const timerRef = useRef(null);
  const stageTimersRef = useRef([]);
  const startTimeRef = useRef(null);

  const saveInlineKeyAndProcess = (e) => {
    if (e) e.preventDefault();
    if (!inlineKey.trim()) return;
    localStorage.setItem('gemini_api_key', inlineKey.trim());
    if (addToast) addToast('Gemini API key saved! Retrying transcription...', 'success');
    handleProcess();
  };

  // Set default format on tool change
  useEffect(() => {
    const path = window.location.pathname;
    
    // Check path-specific format overrides
    if (path === '/convert/mp4-to-mp3') setTargetFormat('mp3');
    else if (path === '/convert/mp4-to-wav') setTargetFormat('wav');
    else if (path === '/convert/mov-to-mp4') setTargetFormat('mp4');
    else if (path === '/convert/mp3-to-wav') setTargetFormat('wav');
    else if (path === '/convert/jpg-to-png') setTargetFormat('png');
    else if (path === '/convert/png-to-jpg') setTargetFormat('jpg');
    else if (path === '/convert/jpg-to-pdf') setTargetFormat('pdf');
    else if (path === '/convert/png-to-pdf') setTargetFormat('pdf');
    else if (path === '/convert/pdf-to-docx' || path === '/convert/pdf-to-word') setTargetFormat('docx');
    else if (path === '/convert/docx-to-pdf' || path === '/convert/word-to-pdf') setTargetFormat('pdf');
    else if (path === '/convert/pdf-to-jpg') setTargetFormat('jpg');
    else if (path === '/convert/zip-extractor') setTargetFormat('unzip');
    else {
      // General fallbacks
      if (tool.id === 'mp4-to-mp3' || tool.id === 'soundcloud-downloader') setTargetFormat('mp3');
      else if (tool.id === 'image-converter') setTargetFormat('png');
      else if (tool.id === 'pdf-converter') setTargetFormat('docx');
      else if (tool.id === 'zip-extractor') setTargetFormat('unzip');
      else if (tool.id === 'video-to-gif') setTargetFormat('gif');
      else if (tool.id === 'vocal-remover') setTargetFormat('instrumental');
      else if (tool.id === 'pdf-suite') setTargetFormat('pdf');
      else setTargetFormat('mp4');
    }
    
    // Reset states
    setUrl('');
    setFile(null);
    setTextInput('');
    setStatus('idle');
    setProgress(0);
    setErrorMessage('');
    setAiResult('');
    setDownloadBlobUrl('');
    setOpenFAQIndex(null);

    // Scroll to top of page
    window.scrollTo({ top: 0, behavior: 'instant' });

    // Cleanup: revoke any previously created blob URL to prevent memory leaks
    return () => {
      setDownloadBlobUrl(prev => {
        if (prev) window.URL.revokeObjectURL(prev);
        return '';
      });
    };
  }, [tool]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      setUrl(text);
      if (addToast) addToast('URL pasted from clipboard', 'info');
    } catch (err) {
      if (addToast) addToast('Could not access clipboard. Please paste manually.', 'warning');
      else alert('Could not access clipboard. Please paste manually.');
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const getCompatibleFormats = (selectedFile) => {
    if (!selectedFile) return [];
    if (tool.id === 'vocal-remover') {
      return [
        { value: 'instrumental', label: 'Instrumental / Karaoke (Remove Vocals)' },
        { value: 'vocals', label: 'Vocals Only / Acapella (Isolate Voice)' }
      ];
    }
    if (tool.id === 'video-to-gif') {
      return [
        { value: 'gif', label: 'High-Quality Animated GIF' },
        { value: 'mp4', label: 'Optimized MP4 Video' }
      ];
    }
    if (tool.id === 'pdf-suite') {
      return [
        { value: 'pdf', label: 'Compress & Optimize PDF' },
        { value: 'rotate', label: 'Rotate All Pages 90°' },
        { value: 'docx', label: 'Convert to Word DOCX' }
      ];
    }
    const ext = selectedFile.name ? selectedFile.name.substring(selectedFile.name.lastIndexOf('.')).toLowerCase() : '';
    
    const videoExts = ['.mp4', '.mov', '.avi', '.mkv', '.webm', '.wmv', '.flv', '.m2ts', '.m4v', '.mod', '.wtv', '.mpeg', '.mpg', '.ogv', '.swf', '.ts', '.dv', '.dvr', '.m4k'];
    const audioExts = ['.mp3', '.wav', '.ogg', '.aac', '.m4a', '.flac', '.wma', '.amr', '.mid', '.m4r', '.oog'];
    const imageExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.tiff', '.bmp', '.svg', '.heic', '.heif', '.eps', '.ps', '.ai'];
    const sheetExts = ['.xlsx', '.xls', '.ods', '.csv', '.tsv'];
    const presentationExts = ['.pptx', '.ppt'];
    const docExts = ['.docx', '.doc', '.pdf', '.odt', '.txt', '.rtf', '.html', '.epub', '.md'];
    const zipExts = ['.zip', '.rar', '.7z', '.tar', '.gz', '.tgz'];

    if (videoExts.includes(ext) || audioExts.includes(ext)) {
      return [
        { value: 'mp4', label: 'MP4 Video' },
        { value: 'mov', label: 'MOV QuickTime' },
        { value: 'avi', label: 'AVI Video' },
        { value: 'webm', label: 'WEBM Web Video' },
        { value: 'wmv', label: 'WMV Windows Media' },
        { value: 'mkv', label: 'MKV Matroska' },
        { value: 'flv', label: 'FLV Flash' },
        { value: 'mpeg', label: 'MPEG Video' },
        { value: 'mpg', label: 'MPG Video' },
        { value: 'ts', label: 'TS Transport Stream' },
        { value: 'm2ts', label: 'M2TS Blu-ray' },
        { value: 'm4v', label: 'M4V Video' },
        { value: 'm4k', label: 'M4K Video' },
        { value: 'gif', label: 'GIF Animated' },
        { value: 'ogv', label: 'OGV Ogg Video' },
        { value: 'swf', label: 'SWF Flash' },
        { value: 'dv', label: 'DV Video' },
        { value: 'dvr', label: 'DVR Video' },
        { value: 'wtv', label: 'WTV Video' },
        { value: 'mod', label: 'MOD Video' },
        { value: 'mp3', label: 'MP3 Audio' },
        { value: 'wav', label: 'WAV Audio' },
        { value: 'ogg', label: 'OGG Audio' },
        { value: 'zip', label: 'ZIP Archive' }
      ];
    }
    if (imageExts.includes(ext)) {
      return [
        { value: 'png', label: 'PNG Image' },
        { value: 'jpg', label: 'JPG Image' },
        { value: 'webp', label: 'WEBP Image' },
        { value: 'eps', label: 'EPS Vector' },
        { value: 'ps', label: 'PS PostScript' },
        { value: 'ai', label: 'AI Illustrator' },
        { value: 'pdf', label: 'PDF Document' },
        { value: 'docx', label: 'DOCX Word' },
        { value: 'odt', label: 'ODT Document' },
        { value: 'gif', label: 'GIF Image' },
        { value: 'tiff', label: 'TIFF Image' },
        { value: 'bmp', label: 'BMP Image' },
        { value: 'txt', label: 'TXT Plain Text' },
        { value: 'rtf', label: 'RTF Rich Text' },
        { value: 'html', label: 'HTML Webpage' },
        { value: 'epub', label: 'EPUB Publication' },
        { value: 'md', label: 'Markdown (.md)' },
        { value: 'xlsx', label: 'XLSX Excel' },
        { value: 'ods', label: 'ODS OpenDocument Sheet' },
        { value: 'csv', label: 'CSV Values' },
        { value: 'tsv', label: 'TSV Values' },
        { value: 'ppt', label: 'PPT Presentation' },
        { value: 'avi', label: 'AVI Video' },
        { value: 'zip', label: 'ZIP Archive' }
      ];
    }
    if (sheetExts.includes(ext)) {
      return [
        { value: 'xlsx', label: 'XLSX Excel' },
        { value: 'csv', label: 'CSV Values' },
        { value: 'tsv', label: 'TSV Values' },
        { value: 'ods', label: 'ODS OpenDocument' },
        { value: 'pdf', label: 'PDF Document' },
        { value: 'docx', label: 'DOCX Word' },
        { value: 'jpg', label: 'JPG Image' },
        { value: 'png', label: 'PNG Image' },
        { value: 'txt', label: 'TXT Text' },
        { value: 'html', label: 'HTML Webpage' },
        { value: 'rtf', label: 'RTF Rich Text' },
        { value: 'epub', label: 'EPUB E-book' },
        { value: 'md', label: 'Markdown (.md)' },
        { value: 'zip', label: 'ZIP Archive' }
      ];
    }
    if (presentationExts.includes(ext)) {
      return [
        { value: 'pdf', label: 'PDF Document' },
        { value: 'docx', label: 'DOCX Word' },
        { value: 'txt', label: 'TXT Text' },
        { value: 'jpg', label: 'JPG Image' },
        { value: 'png', label: 'PNG Image' },
        { value: 'html', label: 'HTML Webpage' },
        { value: 'md', label: 'Markdown (.md)' },
        { value: 'rtf', label: 'RTF Rich Text' },
        { value: 'epub', label: 'EPUB E-book' },
        { value: 'zip', label: 'ZIP Archive' }
      ];
    }
    if (docExts.includes(ext)) {
      return [
        { value: 'docx', label: 'DOCX Word' },
        { value: 'pdf', label: 'PDF Document' },
        { value: 'odt', label: 'ODT Document' },
        { value: 'txt', label: 'TXT Plain Text' },
        { value: 'rtf', label: 'RTF Rich Text' },
        { value: 'html', label: 'HTML Webpage' },
        { value: 'epub', label: 'EPUB E-book' },
        { value: 'md', label: 'Markdown (.md)' },
        { value: 'jpg', label: 'JPG Image' },
        { value: 'png', label: 'PNG Image' },
        { value: 'webp', label: 'WEBP Image' },
        { value: 'zip', label: 'ZIP Archive' }
      ];
    }
    if (zipExts.includes(ext)) {
      return [
        { value: 'unzip', label: 'Extract All Files' }
      ];
    }
    return [
      { value: 'zip', label: 'ZIP Archive' }
    ];
  };

  const autoSetDefaultTarget = (selectedFile) => {
    const formats = getCompatibleFormats(selectedFile);
    if (formats.length > 0) {
      const exists = formats.some(f => f.value === targetFormat);
      if (!exists) {
        setTargetFormat(formats[0].value);
      }
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const selectedFile = e.dataTransfer.files[0];
      setFile(selectedFile);
      autoSetDefaultTarget(selectedFile);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      autoSetDefaultTarget(selectedFile);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(aiResult);
    if (addToast) addToast('Copied to clipboard!', 'success');
    else alert('Copied to clipboard!');
  };

  const triggerTextDownload = (content, filename, mimeType = 'text/plain;charset=utf-8') => {
    const blob = new Blob([content], { type: mimeType });
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = u;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(u);
    if (addToast) addToast(`Downloaded ${filename}`, 'success');
  };

  const getBaseExportName = () => {
    if (file && file.name) {
      return (file.name.substring(0, file.name.lastIndexOf('.')) || file.name).replace(/[^a-zA-Z0-9_-]/g, '_');
    }
    return 'transcript';
  };

  const buildTimedSegments = (text) => {
    const clean = (text || '').trim();
    if (!clean) return [];
    // Split into sentences or natural ~12-word chunks
    const rawSentences = clean
      .split(/(?<=[.!?।])\s+|\n+/)
      .map(s => s.trim())
      .filter(Boolean);

    const cues = [];
    for (const sentence of rawSentences) {
      const words = sentence.split(/\s+/);
      if (words.length <= 14) {
        cues.push(sentence);
      } else {
        for (let i = 0; i < words.length; i += 12) {
          cues.push(words.slice(i, i + 12).join(' '));
        }
      }
    }

    const formatTime = (secs, sep = ',') => {
      const hrs = Math.floor(secs / 3600);
      const mins = Math.floor((secs % 3600) / 60);
      const s = Math.floor(secs % 60);
      const ms = Math.round((secs - Math.floor(secs)) * 1000);
      return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(ms).padStart(3, '0')}`;
    };

    let currentSec = 0;
    return cues.map((cueText, idx) => {
      const wordCount = cueText.split(/\s+/).length;
      const duration = Math.max(1.8, Math.min(6.5, wordCount / 2.4));
      const startSec = currentSec;
      const endSec = currentSec + duration;
      currentSec = endSec;
      return {
        index: idx + 1,
        startSrt: formatTime(startSec, ','),
        endSrt: formatTime(endSec, ','),
        startVtt: formatTime(startSec, '.'),
        endVtt: formatTime(endSec, '.'),
        text: cueText
      };
    });
  };

  const downloadSrt = () => {
    triggerTextDownload(aiResult, 'subtitles.srt');
  };

  const downloadVtt = () => {
    const vtt = "WEBVTT\n\n" + aiResult.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    triggerTextDownload(vtt, 'subtitles.vtt', 'text/vtt;charset=utf-8');
  };

  const downloadTranscriptTxt = () => {
    triggerTextDownload(aiResult, `${getBaseExportName()}.txt`);
  };

  const downloadTranscriptSrt = () => {
    const segments = buildTimedSegments(aiResult);
    const srtContent = segments
      .map(seg => `${seg.index}\n${seg.startSrt} --> ${seg.endSrt}\n${seg.text}`)
      .join('\n\n');
    triggerTextDownload(srtContent || aiResult, `${getBaseExportName()}.srt`);
  };

  const downloadTranscriptVtt = () => {
    const segments = buildTimedSegments(aiResult);
    const vttBody = segments
      .map(seg => `${seg.startVtt} --> ${seg.endVtt}\n${seg.text}`)
      .join('\n\n');
    triggerTextDownload(`WEBVTT\n\n${vttBody}`, `${getBaseExportName()}.vtt`, 'text/vtt;charset=utf-8');
  };

  const downloadTranscriptJson = () => {
    const segments = buildTimedSegments(aiResult).map(({ index, startVtt, endVtt, text }) => ({
      index,
      start: startVtt,
      end: endVtt,
      text
    }));
    const payload = {
      tool: tool.title,
      sourceFile: file ? file.name : 'text-input',
      generatedAt: new Date().toISOString(),
      wordCount: aiResult.trim() ? aiResult.trim().split(/\s+/).length : 0,
      characterCount: aiResult.length,
      paragraphs: aiResult.split(/\n\s*\n/).filter(Boolean),
      transcript: aiResult,
      segments
    };
    triggerTextDownload(JSON.stringify(payload, null, 2), `${getBaseExportName()}.json`, 'application/json;charset=utf-8');
  };

  // Validate blob responses — catches 0-byte files and JSON error responses disguised as blobs
  const validateBlobResponse = async (response, fallbackName) => {
    const blob = response.data;
    const contentType = response.headers['content-type'] || '';
    
    // If server returned JSON error instead of a file (common when backend fails)
    if (contentType.includes('application/json')) {
      const text = await blob.text();
      try {
        const parsed = JSON.parse(text);
        throw new Error(parsed.error || 'Server returned an error instead of a file.');
      } catch (e) {
        if (e instanceof SyntaxError) {
          throw new Error(text || 'Server returned an unexpected response.');
        }
        throw e;
      }
    }
    
    // Check for empty/zero-byte responses
    if (!blob || blob.size === 0) {
      throw new Error(
        'Download produced an empty file (0 bytes). This can happen when:\n' +
        '• The video is private, age-restricted, or region-locked\n' +
        '• The download service is temporarily unavailable\n' +
        '• The backend server timed out during processing\n\n' +
        'Please try again in a few minutes, or try a different video.'
      );
    }
    
    // Warn if file is suspiciously small (under 1KB) — might be an HTML error page
    if (blob.size < 1024) {
      const text = await blob.text();
      // Check if it looks like an error message rather than actual file content
      if (text.includes('error') || text.includes('Error') || text.includes('<html')) {
        try {
          const parsed = JSON.parse(text);
          throw new Error(parsed.error || 'Server returned an error instead of a file.');
        } catch (e) {
          if (e instanceof SyntaxError) {
            throw new Error(`Download failed: ${text.substring(0, 200)}`);
          }
          throw e;
        }
      }
    }
    
    return blob;
  };

  const handleProcess = async () => {
    setStatus('processing');
    setProgress(20);
    setErrorMessage('');
    setProcessingStage(0);
    setElapsedSecs(0);
    startTimeRef.current = Date.now();

    // Start elapsed-time counter & smooth progress simulation
    timerRef.current = setInterval(() => {
      setElapsedSecs(Math.floor((Date.now() - startTimeRef.current) / 1000));
      setProgress(prev => {
        if (prev >= 92) return prev;
        const bump = Math.random() * 3 + 1;
        return Math.min(92, prev + bump);
      });
    }, 500);

    // Advance stage labels to give user feedback during server-side processing
    stageTimersRef.current.forEach(t => clearTimeout(t));
    const stageTimings = [2500, 6000, 12000, 22000]; // ms when each stage kicks in
    stageTimersRef.current = stageTimings.map((ms, idx) => setTimeout(() => setProcessingStage(s => Math.max(s, idx + 1)), ms));

    const apiKey = localStorage.getItem('gemini_api_key') || '';

    const makeRequestWithFallback = async (method, path, data, config = {}) => {
      try {
        console.log(`Sending request to primary backend: ${BACKEND_URL}${path}`);
        if (method === 'post') {
          return await axios.post(`${BACKEND_URL}${path}`, data, config);
        } else {
          return await axios.get(`${BACKEND_URL}${path}`, config);
        }
      } catch (err) {
        if (BACKUP_URL && BACKUP_URL !== BACKEND_URL) {
          console.warn(`Primary backend request failed. Retrying with backup backend: ${BACKUP_URL}${path}`);
          setProgress(prev => Math.max(10, prev - 10)); // Reset progress slightly
          try {
            if (method === 'post') {
              return await axios.post(`${BACKUP_URL}${path}`, data, config);
            } else {
              return await axios.get(`${BACKUP_URL}${path}`, config);
            }
          } catch (backupErr) {
            console.error("Backup backend request also failed:", backupErr);
            throw err;
          }
        }
        throw err;
      }
    };

    try {
      if (tool.category === 'Downloader') {
        if (!url) throw new Error('Please enter a valid URL.');
        setProgress(40);
        const response = await makeRequestWithFallback('post', '/api/download', {
          url,
          format: targetFormat,
          quality
        }, {
          responseType: 'blob',
          onDownloadProgress: (progressEvent) => {
            const percent = Math.round((progressEvent.loaded * 100) / (progressEvent.total || progressEvent.loaded));
            setProgress(60 + percent * 0.35);
          }
        });

        // CRITICAL: Validate the blob BEFORE creating download URL
        const validatedBlob = await validateBlobResponse(response, `downloaded_file.${targetFormat}`);

        const contentDisposition = response.headers['content-disposition'];
        let filename = `downloaded_file.${targetFormat}`;
        if (contentDisposition) {
          const match = contentDisposition.match(/filename[*]?=["']?(?:UTF-8'')?([^"';\n]+)["']?/i);
          if (match) {
            filename = decodeURIComponent(match[1]).trim();
          }
        }
        // Sanitize filename for browser download
        filename = filename.replace(/[<>:"\/\\|?*]/g, '_').trim() || `downloaded_file.${targetFormat}`;

        const blobUrl = window.URL.createObjectURL(validatedBlob);
        setDownloadBlobUrl(blobUrl);
        setDownloadFilename(filename);
        setStatus('success');
        setProgress(100);
        if (addToast) addToast(`Video downloaded successfully! (${(validatedBlob.size / 1024 / 1024).toFixed(1)} MB)`, 'success');
        clearInterval(timerRef.current);
        if (incrementConversion) incrementConversion();
        addToHistory({
          toolTitle: tool.title,
          fileName: filename,
          type: 'download',
          timestamp: new Date().toLocaleTimeString()
        });

      } else if (tool.category === 'Converter' || tool.category === 'Utility') {
        if (!file) throw new Error('Please select or drag a file to convert.');
        setProgress(30);

        const formData = new FormData();
        formData.append('file', file);
        formData.append('targetFormat', targetFormat);

        const response = await makeRequestWithFallback('post', '/api/convert', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          responseType: 'blob',
          onUploadProgress: (progressEvent) => {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setProgress(30 + percent * 0.3);
          },
          onDownloadProgress: (progressEvent) => {
            const percent = Math.round((progressEvent.loaded * 100) / (progressEvent.total || progressEvent.loaded));
            setProgress(70 + percent * 0.25);
          }
        });

        // CRITICAL: Validate the blob BEFORE creating download URL
        const validatedBlob = await validateBlobResponse(response, `converted_file.${targetFormat}`);

        // Use original upload filename with new extension (e.g., "my-resume.pdf" → "my-resume.docx")
        const origBaseName = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
        let filename = `${origBaseName}.${targetFormat}`;
        
        // Override with server-provided name if available
        const contentDisposition = response.headers['content-disposition'];
        if (contentDisposition) {
          const match = contentDisposition.match(/filename[*]?=["']?(?:UTF-8'')?([^"';\n]+)["']?/i);
          if (match) {
            const serverName = decodeURIComponent(match[1]).trim();
            if (serverName && !serverName.startsWith('converted_')) {
              filename = serverName;
            }
          }
        }
        // Sanitize filename
        filename = filename.replace(/[<>:"\/\\|?*]/g, '_').trim() || `converted_file.${targetFormat}`;

        const blobUrl = window.URL.createObjectURL(validatedBlob);
        setDownloadBlobUrl(blobUrl);
        setDownloadFilename(filename);
        setStatus('success');
        setProgress(100);
        if (addToast) addToast('File processed successfully!', 'success');
        clearInterval(timerRef.current);
        if (incrementConversion) incrementConversion();
        addToHistory({
          toolTitle: tool.title,
          fileName: file.name,
          outputName: filename,
          type: 'conversion',
          timestamp: new Date().toLocaleTimeString()
        });

      } else if (tool.category === 'AI Tool') {
        if (!file && !textInput) {
          throw new Error('Please upload an audio/video/pdf file or write text content.');
        }
        setProgress(35);

        const formData = new FormData();
        if (file) formData.append('file', file);
        formData.append('tool', tool.id);
        if (textInput) formData.append('textContent', textInput);
        if (apiKey && apiKey.length > 10 && !apiKey.toLowerCase().includes('your_')) {
          formData.append('apiKey', apiKey);
        }

        const response = await makeRequestWithFallback('post', '/api/ai', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (progressEvent) => {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setProgress(30 + percent * 0.4);
          }
        });

        setProgress(90);
        setAiResult(response.data.result);
        setStatus('success');
        setProgress(100);
        if (addToast) addToast('AI report generated successfully!', 'success');
        clearInterval(timerRef.current);
        if (incrementConversion) incrementConversion();
        addToHistory({
          toolTitle: tool.title,
          fileName: file ? file.name : 'Text Input',
          type: 'ai-report',
          timestamp: new Date().toLocaleTimeString()
        });
      }
    } catch (err) {
      clearInterval(timerRef.current);
      console.error(err);
      let errMsg = 'Something went wrong during processing. Please try again.';
      if (err.message && err.message.toLowerCase().includes('network error')) {
        if (BACKEND_URL.includes('localhost') || BACKEND_URL.includes('127.0.0.1')) {
          errMsg = `Network Connection Error.
This happens because your React frontend is unable to reach the local backend server (running at http://localhost:5000).

If you are running the project locally:
1. Open a new terminal.
2. Navigate to the server folder: "cd server"
3. Install dependencies: "npm install"
4. Start the backend: "npm run dev"

If you have deployed this site to production (e.g. Vercel):
Vercel only hosts static frontend pages. You must deploy the "server" backend to a platform like Render, Railway, or a VPS. After deploying, add the hosted backend URL to your Vercel project environment variables as:
VITE_API_URL=https://your-backend-server.com`;
        } else {
          errMsg = `Network Connection Error.
Unable to reach the backend server at ${BACKEND_URL}.

This can happen because:
1. The remote server is sleeping/inactive and still waking up (which is common for free hosting tiers).
2. The server is temporarily offline due to rate limits or heavy load.
3. Your network connection is unstable or blocking requests.

Please verify the server status above or try again in a few seconds.`;
        }
      } else if (err.response && err.response.data) {
        if (err.response.data instanceof Blob) {
          const text = await err.response.data.text();
          try {
            const parsed = JSON.parse(text);
            errMsg = parsed.error || errMsg;
          } catch(e) {
            errMsg = text || errMsg;
          }
        } else {
          errMsg = err.response.data.error || errMsg;
        }
      } else if (err.message) {
        errMsg = err.message;
      }
      setErrorMessage(errMsg);
      setStatus('error');
      if (addToast) addToast('Processing failed. Check instructions.', 'error');
    }
  };

  const getFormatSelector = () => {
    if (file) {
      const formats = getCompatibleFormats(file);
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          {formats.map(f => (
            <option key={f.value} value={f.value}>{f.label}</option>
          ))}
        </select>
      );
    }

    if (tool.id === 'vocal-remover') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="instrumental">Instrumental / Karaoke (Remove Vocals)</option>
          <option value="vocals">Vocals Only / Acapella (Isolate Voice)</option>
        </select>
      );
    }
    if (tool.id === 'video-to-gif') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="gif">High-Quality Animated GIF</option>
          <option value="mp4">MP4 Video</option>
        </select>
      );
    }
    if (tool.id === 'pdf-suite') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="pdf">Compress & Optimize PDF</option>
          <option value="rotate">Rotate All Pages 90°</option>
          <option value="docx">Convert to Word DOCX</option>
        </select>
      );
    }
    if (tool.id === 'soundcloud-downloader') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="mp3">MP3 Audio (320kbps)</option>
          <option value="wav">WAV Audio</option>
        </select>
      );
    }
    if (['tiktok-downloader', 'facebook-downloader', 'instagram-downloader', 'twitter-downloader', 'pinterest-downloader', 'url-to-mp4'].includes(tool.id)) {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="mp4">MP4 Video (HD)</option>
          <option value="mp3">MP3 Audio (320kbps)</option>
        </select>
      );
    }

    if (tool.id === 'mp4-to-mp3') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="mp4">MP4 Video</option>
          <option value="mov">MOV QuickTime</option>
          <option value="avi">AVI Video</option>
          <option value="webm">WEBM Web Video</option>
          <option value="wmv">WMV Windows Media</option>
          <option value="mkv">MKV Matroska</option>
          <option value="flv">FLV Flash</option>
          <option value="mpeg">MPEG Video</option>
          <option value="mpg">MPG Video</option>
          <option value="ts">TS Transport Stream</option>
          <option value="m2ts">M2TS Blu-ray</option>
          <option value="m4v">M4V Video</option>
          <option value="m4k">M4K Video</option>
          <option value="gif">GIF Animated</option>
          <option value="ogv">OGV Ogg Video</option>
          <option value="swf">SWF Flash</option>
          <option value="dv">DV Video</option>
          <option value="dvr">DVR Video</option>
          <option value="wtv">WTV Video</option>
          <option value="mod">MOD Video</option>
          <option value="mp3">MP3 Audio</option>
          <option value="wav">WAV Audio</option>
          <option value="ogg">OGG Audio</option>
          <option value="oog">OOG Audio</option>
          <option value="zip">ZIP Archive</option>
        </select>
      );
    }
    if (tool.id === 'image-converter') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="png">PNG Image</option>
          <option value="jpg">JPG Image</option>
          <option value="webp">WEBP Image</option>
          <option value="gif">GIF Image</option>
          <option value="tiff">TIFF Image</option>
          <option value="bmp">BMP Image</option>
          <option value="eps">EPS Vector</option>
          <option value="ps">PS PostScript</option>
          <option value="ai">AI Illustrator</option>
          <option value="pdf">PDF Document</option>
          <option value="docx">DOCX Word</option>
          <option value="odt">ODT Document</option>
          <option value="txt">TXT Plain Text</option>
          <option value="rtf">RTF Rich Text</option>
          <option value="html">HTML Webpage</option>
          <option value="epub">EPUB Publication</option>
          <option value="md">Markdown (.md)</option>
          <option value="xlsx">XLSX Excel</option>
          <option value="ods">ODS OpenDocument Sheet</option>
          <option value="csv">CSV Values</option>
          <option value="tsv">TSV Values</option>
          <option value="ppt">PPT Presentation</option>
          <option value="avi">AVI Video</option>
          <option value="zip">ZIP Archive</option>
        </select>
      );
    }
    if (tool.id === 'pdf-converter') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="docx">DOCX Word</option>
          <option value="pdf">PDF Document</option>
          <option value="odt">ODT Document</option>
          <option value="txt">TXT Plain Text</option>
          <option value="rtf">RTF Rich Text</option>
          <option value="html">HTML Webpage</option>
          <option value="epub">EPUB E-book</option>
          <option value="md">Markdown (.md)</option>
          <option value="jpg">JPG Image</option>
          <option value="png">PNG Image</option>
          <option value="webp">WEBP Image</option>
          <option value="zip">ZIP Archive</option>
        </select>
      );
    }
    if (tool.id === 'zip-extractor') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="unzip">Extract All Files</option>
        </select>
      );
    }
    if (tool.category === 'Downloader') {
      return (
        <select className="select-field" value={targetFormat} onChange={(e) => setTargetFormat(e.target.value)}>
          <option value="mp4">MP4 Video</option>
          <option value="mp3">MP3 Audio</option>
        </select>
      );
    }
    return null;
  };

  const handleRelatedToolClick = (relatedTool) => {
    navigate('tool-page', relatedTool);
  };

  const preferredRelatedTools = Array.isArray(seoInfo.relatedTools)
    ? seoInfo.relatedTools.map(id => TOOLS_DATA.find(t => t.id === id)).filter(Boolean)
    : [];
  const relatedTools = preferredRelatedTools.length > 0
    ? preferredRelatedTools
    : TOOLS_DATA.filter(t => t.id !== tool.id && t.category === tool.category).slice(0, 3);
  const fallbackRelatedTools = TOOLS_DATA.filter(t => t.id !== tool.id).slice(0, 3);
  const displayRelated = relatedTools.length > 0 ? relatedTools : fallbackRelatedTools;

  const catNavMap = {
    'Converter': { label: 'Converters', path: '/converter', view: 'converter' },
    'Downloader': { label: 'Downloaders', path: '/downloader', view: 'downloader' },
    'AI Tool': { label: 'AI Notes & Tools', path: '/ai-notes', view: 'ai-notes' },
    'Utility': { label: 'Utilities', path: '/utility', view: 'utility' }
  };
  const currentCat = catNavMap[tool.category] || { label: tool.category, path: '/converter', view: 'converter' };

  return (
    <div className="container animate-fade-in" style={{ padding: '30px 0 60px 0' }}>
      
      {/* Breadcrumbs & Navigation */}
      <div style={{ marginBottom: '24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <nav aria-label="Breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-muted)' }}>
          <a 
            href="/" 
            onClick={(e) => {
              e.preventDefault();
              setView('dashboard');
              setActiveTool(null);
              if (window.location.pathname !== '/') window.history.pushState({}, '', '/');
            }}
            style={{ color: 'var(--text-muted)', textDecoration: 'none', transition: 'color 0.2s ease' }}
            onMouseEnter={(e) => e.currentTarget.style.color = 'var(--accent-color)'}
            onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            Home
          </a>
          <span>/</span>
          <a 
            href={currentCat.path} 
            onClick={(e) => {
              e.preventDefault();
              navigate(currentCat.view);
            }}
            style={{ color: 'var(--text-muted)', textDecoration: 'none', transition: 'color 0.2s ease' }}
            onMouseEnter={(e) => e.currentTarget.style.color = 'var(--accent-color)'}
            onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            {currentCat.label}
          </a>
          <span>/</span>
          <span style={{ color: 'var(--text-main)', fontWeight: '600' }}>
            {tool.title}
          </span>
        </nav>

        <button 
          onClick={() => {
            setView('dashboard');
            setActiveTool(null);
          }}
          className="btn btn-secondary" 
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 14px', fontSize: '13px' }}
        >
          <FiArrowLeft size={14} /> Back to Dashboard
        </button>
      </div>

      {/* Main Grid: Tool Workspace + Feature Highlights Left, Sticky Info Panel Right */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1.2fr 0.8fr',
        gap: '32px',
        alignItems: 'start',
        marginBottom: '40px'
      }} className="tool-page-grid">
        
        {/* Left Column: Tool workspace panel + Key Features (fills column space cleanly) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div className="glass-panel" style={{ padding: '28px', borderRadius: '24px', border: '1px solid var(--border-color)' }}>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '28px' }}>
            <div style={{
              width: '46px',
              height: '46px',
              borderRadius: '12px',
              background: 'var(--primary-gradient)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '22px'
            }}>
              {React.createElement(tool.icon)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h1 style={{ fontSize: '24px', fontWeight: '800', margin: 0 }}>{seoInfo.h1}</h1>
                <button
                  onClick={() => toggleBookmark(tool.id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: bookmarks.includes(tool.id) ? 'var(--accent-color)' : 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: '18px',
                    padding: '4px',
                    transition: 'var(--transition-smooth)'
                  }}
                  title={bookmarks.includes(tool.id) ? 'Remove Bookmark' : 'Add Bookmark'}
                >
                  <FiStar style={{ fill: bookmarks.includes(tool.id) ? 'var(--accent-color)' : 'none' }} />
                </button>
              </div>
              <div>
                <span className="badge" style={{ display: 'inline-block' }}>{tool.category}</span>
              </div>
            </div>
          </div>

          <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: '1.6', marginBottom: '24px' }}>
            {seoInfo.introduction}
          </p>

          {/* Tool actions interface */}
          {status === 'idle' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {/* Downloader Input */}
              {tool.category === 'Downloader' && (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>Paste Media URL</label>
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <input
                        type="url"
                        placeholder={
                          tool.id === 'tiktok-downloader' ? "e.g. https://www.tiktok.com/@user/video/..." :
                          tool.id === 'facebook-downloader' ? "e.g. https://www.facebook.com/watch/?v=... or reels link" :
                          tool.id === 'instagram-downloader' ? "e.g. https://www.instagram.com/reel/... or post link" :
                          tool.id === 'twitter-downloader' ? "e.g. https://x.com/user/status/..." :
                          tool.id === 'pinterest-downloader' ? "e.g. https://www.pinterest.com/pin/..." :
                          tool.id === 'soundcloud-downloader' ? "e.g. https://soundcloud.com/artist/track..." :
                          tool.id === 'url-to-mp4' ? "e.g. paste any video or audio link to convert to MP4/MP3..." :
                          "e.g. https://www.youtube.com/watch?v=..."
                        }
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        className="input-field"
                      />
                      <button className="btn btn-secondary" onClick={handlePaste} title="Paste from Clipboard">
                        <FiClipboard />
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <label style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>Format Selection</label>
                      {getFormatSelector()}
                    </div>
                    {targetFormat === 'mp4' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        <label style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>Max Quality</label>
                        <select className="select-field" value={quality} onChange={(e) => setQuality(e.target.value)}>
                          <option value="best">Best Available</option>
                          <option value="720p">720p HD</option>
                          <option value="480p">480p SD</option>
                          <option value="360p">360p Mobile</option>
                        </select>
                      </div>
                    )}
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: '1.5', margin: 0, padding: '10px 12px', borderRadius: '10px', background: 'rgba(0, 210, 255, 0.05)', border: '1px solid var(--border-color)' }}>
                    <strong>Authorized &amp; Personal Use Only:</strong> Use this tool strictly for public-domain videos, Creative Commons clips, or media you own or have permission to save. Private or DRM-protected streams are not supported.
                  </p>
                </>
              )}

              {/* Converter & Utility Dropzone */}
              {(tool.category === 'Converter' || tool.category === 'Utility') && (
                <>
                  <div 
                    className={`dropzone ${dragActive ? 'active' : ''}`}
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current.click()}
                    style={{ border: '2px dashed var(--border-color)', padding: '40px 20px', borderRadius: '16px', textAlign: 'center', cursor: 'pointer' }}
                  >
                    <input
                      type="file"
                      ref={fileInputRef}
                      style={{ display: 'none' }}
                      onChange={handleFileChange}
                    />
                    <FiUploadCloud size={44} style={{ color: 'var(--accent-color)', marginBottom: '14px' }} />
                    {file ? (
                      <div>
                        <span style={{ fontSize: '15px', fontWeight: '700' }}>{file.name}</span>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          {(file.size / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                    ) : (
                      <div>
                        <span style={{ fontSize: '15px', fontWeight: '700' }}>Drag & drop file here, or click to browse</span>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                          Supports popular formats up to 100MB
                        </p>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>Target Conversion Format</label>
                    {getFormatSelector()}
                  </div>
                </>
              )}

              {/* AI Suite Layout */}
              {tool.category === 'AI Tool' && (
                <>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>Upload Media File (Audio / Video / PDF)</label>
                    <div 
                      className="dropzone"
                      onClick={() => fileInputRef.current.click()}
                      style={{ padding: '30px 10px', border: '2px dashed var(--border-color)', borderRadius: '16px', textAlign: 'center', cursor: 'pointer' }}
                    >
                      <input
                        type="file"
                        ref={fileInputRef}
                        style={{ display: 'none' }}
                        onChange={handleFileChange}
                        accept="audio/*,video/*,application/pdf"
                      />
                      {file ? (
                        <div>
                          <span style={{ fontSize: '14px', fontWeight: '700' }}>{file.name}</span>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {(file.size / (1024 * 1024)).toFixed(2)} MB
                          </p>
                        </div>
                      ) : (
                        <div>
                          <FiUploadCloud size={32} style={{ color: 'var(--accent-color)', marginBottom: '6px' }} />
                          <span style={{ fontSize: '14px', fontWeight: '700', display: 'block' }}>Drag or select a media recording</span>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)' }}>MP3, WAV, MP4, PDF, etc.</p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <label style={{ fontSize: '13px', fontWeight: '700', color: 'var(--text-muted)' }}>Or Paste Text Content (Optional)</label>
                    <textarea
                      rows={5}
                      placeholder={
                        tool.id === 'ai-humanizer' ? "Paste AI-generated text or ChatGPT drafts here to rewrite into an authentic human voice..." :
                        tool.id === 'ai-resume-reviewer' ? "Paste resume text, bullet points, or target job description here (or upload PDF resume above)..." :
                        tool.id === 'ai-cover-letter' ? "Paste target job role, company name, and your background here to generate tailored cover letter..." :
                        tool.id === 'ai-subtitles' ? "Upload audio/video above, or paste transcript text here to convert into timed .SRT/.VTT subtitles..." :
                        "Paste meeting transcripts, articles, or lecture drafts here if you do not have a media file..."
                      }
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      className="input-field"
                      style={{ resize: 'vertical', fontSize: '14px' }}
                    />
                  </div>
                </>
              )}

              <button className="btn btn-primary" onClick={handleProcess} style={{ width: '100%', height: '50px', marginTop: '10px' }}>
                Process Command &rarr;
              </button>
            </div>
          )}

          {/* Processing State — animated stages with elapsed timer */}
          {status === 'processing' && (() => {
            const isDownloader = tool.category === 'Downloader';
            const stages = isDownloader
              ? ['⚡ Connecting to high-speed stream...', '🔍 Resolving media at 4x speed...', '⬇️ Streaming media content...', '📦 Packaging output file...', '✨ Almost done!']
              : ['📤 Uploading file...', '🔍 Analyzing format...', '⚙️ Converting file...', '🔧 Finalizing output...', '📦 Almost done...'];
            const currentStage = stages[Math.min(processingStage, stages.length - 1)];

            return (
              <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                {/* Spinner */}
                <div style={{
                  width: '54px',
                  height: '54px',
                  border: '4px solid var(--border-color)',
                  borderTop: '4px solid var(--accent-color)',
                  borderRadius: '50%',
                  margin: '0 auto 20px auto',
                  animation: 'spin 0.9s linear infinite'
                }} />

                {/* Stage label */}
                <h4 style={{ fontSize: '17px', fontWeight: '700', marginBottom: '6px', color: 'var(--text-main)' }}>
                  {currentStage}
                </h4>

                {/* Elapsed timer */}
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '20px' }}>
                  {elapsedSecs < 5
                    ? 'Connecting at high speed with multi-threaded streaming...'
                    : elapsedSecs < 15
                    ? `Downloading at 4x speed... ${elapsedSecs}s elapsed`
                    : elapsedSecs < 45
                    ? `Streaming high-definition video... ${elapsedSecs}s elapsed`
                    : `${Math.floor(elapsedSecs / 60)}m ${elapsedSecs % 60}s — almost ready!`}
                </p>

                {/* Progress bar */}
                <div style={{ width: '100%', height: '8px', background: 'var(--bg-grid)', borderRadius: '10px', overflow: 'hidden', marginBottom: '10px' }}>
                  <div style={{
                    width: `${progress}%`,
                    height: '100%',
                    background: 'var(--primary-gradient)',
                    borderRadius: '10px',
                    transition: 'width 0.6s ease-out',
                    boxShadow: 'var(--accent-glow)'
                  }} />
                </div>
                <span style={{ fontSize: '12px', color: 'var(--accent-color)', fontWeight: '700' }}>
                  {Math.round(progress)}% — Keep this page open
                </span>

                {/* Stage dots */}
                <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', marginTop: '20px' }}>
                  {stages.map((_, i) => (
                    <div key={i} style={{
                      width: '8px', height: '8px', borderRadius: '50%',
                      background: i <= processingStage ? 'var(--accent-color)' : 'var(--border-color)',
                      transition: 'background 0.4s ease'
                    }} />
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Success State */}
          {status === 'success' && (
            <div style={{ padding: '10px 0' }}>
              {tool.category !== 'AI Tool' ? (
                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                  <FiCheckCircle size={56} style={{ color: '#10b981', marginBottom: '16px' }} />
                  <h4 style={{ fontSize: '20px', fontWeight: '800', marginBottom: '8px' }}>Conversion Complete!</h4>
                  <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '24px' }}>
                    Your output file <strong>{downloadFilename}</strong> is ready.
                  </p>
                  <a 
                    href={downloadBlobUrl} 
                    download={downloadFilename} 
                    className="btn btn-primary"
                    style={{ width: '100%', height: '48px', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                  >
                    <FiDownload /> Download File
                  </a>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#10b981' }}>
                      <FiCheckCircle size={20} />
                      <span style={{ fontWeight: '700' }}>Analysis Complete</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {tool.id === 'ai-subtitles' && (
                        <>
                          <button className="btn btn-secondary" onClick={downloadSrt} style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FiDownload /> .SRT
                          </button>
                          <button className="btn btn-secondary" onClick={downloadVtt} style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FiDownload /> .VTT
                          </button>
                        </>
                      )}
                      {['ai-transcript', 'transcript', 'speech-to-text', 'ai-speech-to-text'].includes(tool.id) && (
                        <>
                          <button className="btn btn-secondary" onClick={downloadTranscriptTxt} style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FiDownload /> .TXT
                          </button>
                          <button className="btn btn-secondary" onClick={downloadTranscriptSrt} style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FiDownload /> .SRT
                          </button>
                          <button className="btn btn-secondary" onClick={downloadTranscriptVtt} style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FiDownload /> .VTT
                          </button>
                          <button className="btn btn-secondary" onClick={downloadTranscriptJson} style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FiDownload /> .JSON
                          </button>
                        </>
                      )}
                      <button className="btn btn-secondary" onClick={copyToClipboard} style={{ padding: '8px 14px', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <FiCopy /> Copy Text
                      </button>
                    </div>
                  </div>
                  <div style={{
                    padding: '24px',
                    borderRadius: '14px',
                    background: 'var(--bg-grid)',
                    maxHeight: '450px',
                    overflowY: 'auto',
                    textAlign: 'left',
                    fontFamily: 'monospace',
                    fontSize: '13.5px',
                    whiteSpace: 'pre-wrap',
                    lineHeight: '1.6',
                    border: '1px solid var(--border-color)'
                  }}>
                    {aiResult}
                  </div>
                </div>
              )}

              <button 
                className="btn btn-secondary" 
                onClick={() => setStatus('idle')} 
                style={{ width: '100%', marginTop: '20px' }}
              >
                Process Another File
              </button>
            </div>
          )}

          {/* Error State */}
          {status === 'error' && (
            <div style={{ textAlign: 'center', padding: '30px 0' }}>
              <FiAlertCircle size={56} style={{ color: '#ef4444', marginBottom: '16px' }} />
              <h4 style={{ fontSize: '20px', fontWeight: '800', marginBottom: '8px' }}>Operation Failed</h4>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px', whiteSpace: 'pre-wrap', textAlign: 'left', background: 'var(--bg-grid)', padding: '14px 18px', borderRadius: '10px', lineHeight: '1.7' }}>
                {errorMessage}
              </p>

              {/* AI Key Helper Box */}
              {((errorMessage || '').includes('AIzaSy') || (errorMessage || '').includes('OpenRouter') || (errorMessage || '').includes('Groq') || (errorMessage || '').includes('API key') || (errorMessage || '').toLowerCase().includes('generative language api')) && (
                <div style={{
                  marginBottom: '20px',
                  padding: '20px',
                  background: 'rgba(20, 184, 166, 0.08)',
                  border: '1px solid rgba(20, 184, 166, 0.3)',
                  borderRadius: '16px',
                  textAlign: 'left'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <FiKey style={{ color: 'var(--accent-color)' }} size={18} />
                    <h5 style={{ margin: 0, fontSize: '15px', fontWeight: '800', color: 'var(--accent-color)' }}>
                      Free AI Key Setup (Google Gemini, Groq, OpenRouter, or NVIDIA)
                    </h5>
                  </div>
                  <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: '1.6', margin: '0 0 12px 0' }}>
                    You can provide a 100% free API key from any of the following providers:
                  </p>
                  <ul style={{ fontSize: '12px', color: 'var(--text-muted)', paddingLeft: '18px', margin: '0 0 14px 0', lineHeight: '1.8' }}>
                    <li>
                      <strong>Google Gemini (Free):</strong> <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-color)', fontWeight: '700', textDecoration: 'underline' }}>Google AI Studio</a> (Key starts with <code>AIzaSy...</code> or <code>AQ...</code>).
                    </li>
                    <li>
                      <strong>Groq Whisper (Free & Instant):</strong> <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-color)', fontWeight: '700', textDecoration: 'underline' }}>Groq Console</a> (Key starts with <code>gsk_...</code>).
                    </li>
                    <li>
                      <strong>OpenRouter / NVIDIA:</strong> OpenRouter (starts with <code>sk-or-...</code>) or NVIDIA NIM (starts with <code>nvapi-...</code>).
                    </li>
                  </ul>
                  <form onSubmit={saveInlineKeyAndProcess} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <input
                      type="password"
                      placeholder="Paste your AIzaSy..., gsk_..., or sk-or-... key here"
                      value={inlineKey}
                      onChange={(e) => setInlineKey(e.target.value)}
                      className="input-field"
                      style={{ flex: 1, minWidth: '220px' }}
                      required
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      style={{ whiteSpace: 'nowrap' }}
                    >
                      Save & Transcribe Now
                    </button>
                  </form>
                </div>
              )}

              {/* Instagram-specific alternative links */}
              {(errorMessage || '').toLowerCase().includes('instagram') && (
                <div style={{ marginBottom: '20px', padding: '16px 18px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: '12px', textAlign: 'left' }}>
                  <p style={{ fontSize: '13px', fontWeight: '700', color: '#f59e0b', marginBottom: '10px' }}>
                    ✅ Download this Instagram video for free:
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {[
                      { label: 'indown.io — Fast & Free (Link auto-copied)', href: 'https://indown.io' },
                      { label: 'snapinsta.app — No Watermark (Link auto-copied)', href: 'https://snapinsta.app' },
                      { label: 'sssinsta.com — HD Download (Link auto-copied)', href: 'https://sssinsta.com' }
                    ].map(({ label, href }) => (
                      <a
                        key={href}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          if (url) {
                            try {
                              navigator.clipboard?.writeText(url);
                              if (addToast) addToast('Link copied to clipboard! Paste it on the downloader.', 'info');
                            } catch (e) {}
                          }
                        }}
                        style={{
                          display: 'flex', alignItems: 'center', gap: '8px',
                          padding: '10px 14px', borderRadius: '8px',
                          background: 'var(--bg-card)', border: '1px solid var(--border-color)',
                          color: 'var(--accent-color)', textDecoration: 'none',
                          fontSize: '13px', fontWeight: '600', transition: 'all 0.2s'
                        }}
                      >
                        <FiExternalLink size={14} /> {label}
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <button className="btn btn-primary" onClick={() => setStatus('idle')} style={{ width: '100%' }}>
                Try Again
              </button>
            </div>
          )}

          </div>

          {/* Feature Highlights Grid inside left column to eliminate empty vertical void */}
          {seoInfo.features && seoInfo.features.length > 0 && (
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '16px'
            }}>
              {seoInfo.features.map((feat, i) => (
                <div key={i} className="glass-panel" style={{ padding: '18px', borderRadius: '16px', background: 'rgba(0,0,0,0.03)', border: '1px solid var(--border-color)' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: '700', marginBottom: '6px', color: 'var(--accent-color)' }}>{feat.title}</h4>
                  <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', lineHeight: '1.5', margin: 0 }}>{feat.desc}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Sticky instruction / Related tools panel */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', position: 'sticky', top: '90px' }} className="tool-page-sidebar">
          {/* Quick How-To steps */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
            <h3 style={{ fontSize: '16px', fontWeight: '800', marginBottom: '16px' }}>How to use:</h3>
            <ol style={{ paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', lineHeight: '1.6', color: 'var(--text-muted)' }}>
              {seoInfo.howTo.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>

          {/* Partner Promo: Namecheap Affiliate Banner */}
          <div className="glass-panel" style={{ 
            padding: '20px', 
            borderRadius: '20px', 
            border: '1px solid var(--border-color)',
            background: 'linear-gradient(135deg, rgba(222,75,26,0.05) 0%, rgba(0,0,0,0.03) 100%)',
            position: 'relative',
            overflow: 'hidden'
          }}>
            <div style={{
              position: 'absolute',
              top: '-20px',
              right: '-20px',
              width: '60px',
              height: '60px',
              borderRadius: '50%',
              background: '#de4b1a',
              filter: 'blur(30px)',
              opacity: 0.2,
              zIndex: 0
            }} />
            
            <div style={{ position: 'relative', zIndex: 1 }}>
              <span className="badge" style={{ fontSize: '10px', padding: '3px 8px', marginBottom: '8px', display: 'inline-block' }}>Verified Partner</span>
              <h4 style={{ fontSize: '14px', fontWeight: '800', marginBottom: '6px' }}>Need a Domain Name?</h4>
              <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', lineHeight: '1.4', marginBottom: '14px' }}>
                Get cheap domains from <strong>Namecheap</strong> — starting at $0.99 with free privacy protection and SSL.
              </p>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <a 
                  href={AFFILIATE_LINKS.namecheap}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                  style={{
                    height: '34px',
                    fontSize: '12px',
                    background: '#de4b1a',
                    borderColor: '#de4b1a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px',
                    textDecoration: 'none'
                  }}
                >
                  Get Domain Deal <FiExternalLink size={12} />
                </a>
              </div>
              
              <div style={{ textAlign: 'center', marginTop: '10px' }}>
                <span 
                  onClick={() => navigate('deals')}
                  style={{ fontSize: '11px', color: 'var(--accent-color)', fontWeight: '700', textDecoration: 'underline', cursor: 'pointer' }}
                >
                  View all partner deals
                </span>
              </div>
            </div>
          </div>

          {/* Internal Linking: Related Tools list */}
          <div className="glass-panel" style={{ padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)' }}>
            <h3 style={{ fontSize: '16px', fontWeight: '800', marginBottom: '16px' }}>Related Tools:</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {displayRelated.map((relTool) => (
                <a 
                  key={relTool.id} 
                  href={relTool.routes ? relTool.routes[0] : '#'}
                  onClick={(e) => {
                    e.preventDefault();
                    handleRelatedToolClick(relTool);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '12px',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    background: 'var(--bg-grid)',
                    border: '1px solid var(--border-color)',
                    transition: 'all 0.2s ease',
                    textDecoration: 'none',
                    color: 'inherit'
                  }}
                  className="related-tool-card"
                >
                  <div style={{ color: relTool.color, fontSize: '18px', display: 'flex', alignItems: 'center' }}>
                    {React.createElement(relTool.icon)}
                  </div>
                  <div>
                    <h4 style={{ fontSize: '13px', fontWeight: '700', margin: 0 }}>{relTool.title}</h4>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{relTool.category}</span>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Programmatic SEO content article (1000+ words) */}
      <section style={{ borderTop: '1px solid var(--border-color)', paddingTop: '36px', marginBottom: '48px' }}>
        <div style={{ maxWidth: '850px', margin: '0 auto' }}>
          <h2 style={{ fontSize: '26px', fontWeight: '800', marginBottom: '20px', textAlign: 'center' }}>
            Complete Guide & Reference Manual
          </h2>

          {/* Markdown dynamic content body */}
          <div 
            style={{
              fontSize: '14px',
              lineHeight: '1.8',
              color: 'var(--text-muted)',
              textAlign: 'justify'
            }}
            className="seo-article-content"
          >
            {renderMarkdown(seoInfo.article)}
          </div>
        </div>
      </section>

      {/* Dynamic Specific FAQs */}
      {seoInfo.faqs && seoInfo.faqs.length > 0 && (
        <section style={{ borderTop: '1px solid var(--border-color)', paddingTop: '40px' }}>
          <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <h2 style={{ fontSize: '26px', fontWeight: '800', marginBottom: '28px', textAlign: 'center' }}>
              Frequently Asked Questions (FAQs)
            </h2>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {seoInfo.faqs.map((faq, idx) => {
                const isOpen = openFAQIndex === idx;
                return (
                  <div 
                    key={idx}
                    className="glass-panel"
                    style={{
                      borderRadius: '12px',
                      overflow: 'hidden',
                      cursor: 'pointer',
                      borderColor: isOpen ? 'var(--accent-color)' : 'var(--border-color)',
                    }}
                    onClick={() => setOpenFAQIndex(isOpen ? null : idx)}
                  >
                    <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                      <h4 style={{ fontSize: '14px', fontWeight: '700', color: isOpen ? 'var(--accent-color)' : 'var(--text-main)', margin: 0 }}>
                        {faq.question}
                      </h4>
                      {isOpen ? <FiChevronUp style={{ color: 'var(--accent-color)' }} /> : <FiChevronDown style={{ color: 'var(--text-muted)' }} />}
                    </div>
                    <div style={{ padding: '0 20px 16px 20px', fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.6', borderTop: '1px solid var(--border-color)', paddingTop: '10px' }}>
                      {faq.answer}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <style>{`
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @media (max-width: 900px) {
          .tool-page-grid {
            grid-template-columns: 1fr !important;
            gap: 30px !important;
          }
          .tool-page-sidebar {
            position: static !important;
          }
        }
        .related-tool-card:hover {
          border-color: var(--accent-color) !important;
          transform: translateY(-2px);
          box-shadow: var(--accent-glow);
        }
        .seo-article-content h3 {
          font-size: 18px;
          font-weight: 800;
          color: var(--text-main);
          margin-top: 24px;
          margin-bottom: 8px;
        }
        .seo-article-content p {
          margin-bottom: 16px;
        }
        .seo-article-content ul {
          padding-left: 20px;
          margin-bottom: 16px;
        }
        .seo-article-content li {
          margin-bottom: 8px;
        }
      `}</style>
    </div>
  );
}
