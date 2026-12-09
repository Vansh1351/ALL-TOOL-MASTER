import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import {
  FiArrowLeft, FiUploadCloud, FiDownload, FiTrash2, FiRotateCw, FiPlus,
  FiMove, FiType, FiSquare, FiCircle, FiImage, FiEdit3, FiLayers,
  FiZoomIn, FiZoomOut, FiLock, FiUnlock, FiFileText, FiScissors,
  FiMinimize2, FiCpu, FiCheckCircle, FiAlertCircle, FiEye, FiEyeOff,
  FiArrowUp, FiArrowDown, FiCopy, FiPaperclip, FiCrop, FiDroplet,
  FiBold, FiItalic, FiUnderline, FiSliders, FiGrid, FiCheckSquare,
  FiSettings, FiAlignLeft, FiAlignCenter, FiAlignRight, FiAlignJustify,
  FiRotateCcw, FiHelpCircle, FiDelete, FiZap, FiTarget
} from 'react-icons/fi';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const rawBackendUrl = import.meta.env.VITE_API_URL || 'https://vansh135-all-tool-master-backend.hf.space';
const BACKEND_URL = rawBackendUrl.replace(/\/+$/, '');

const CATEGORIES = [
  { id: 'organize', label: 'Organize PDF', icon: FiLayers },
  { id: 'optimize', label: 'Optimize PDF', icon: FiMinimize2 },
  { id: 'to-pdf', label: 'Convert to PDF', icon: FiFileText },
  { id: 'from-pdf', label: 'Convert from PDF', icon: FiDownload },
  { id: 'edit', label: 'Edit Studio (PDF/Img/CSV/Txt)', icon: FiEdit3 },
  { id: 'security', label: 'PDF Security', icon: FiLock },
  { id: 'ai', label: 'PDF Intelligence (AI)', icon: FiCpu }
];

const TOOLS_BY_CATEGORY = {
  organize: [
    { id: 'merge', label: 'Merge PDF' },
    { id: 'split', label: 'Split PDF' },
    { id: 'organize-pages', label: 'Organize / Rotate / Remove / Extract' }
  ],
  optimize: [
    { id: 'compress', label: 'Compress PDF' },
    { id: 'repair', label: 'Repair PDF' },
    { id: 'ocr', label: 'OCR PDF' }
  ],
  'to-pdf': [
    { id: 'jpg-to-pdf', label: 'JPG / PNG / Scan to PDF' },
    { id: 'word-to-pdf', label: 'WORD to PDF' },
    { id: 'powerpoint-to-pdf', label: 'POWERPOINT to PDF' },
    { id: 'excel-to-pdf', label: 'EXCEL / CSV to PDF' },
    { id: 'html-to-pdf', label: 'HTML / Text to PDF' }
  ],
  'from-pdf': [
    { id: 'pdf-to-jpg', label: 'PDF to JPG / PNG' },
    { id: 'pdf-to-word', label: 'PDF to WORD' },
    { id: 'pdf-to-powerpoint', label: 'PDF to POWERPOINT' },
    { id: 'pdf-to-excel', label: 'PDF to EXCEL' },
    { id: 'pdf-to-markdown', label: 'PDF to Markdown' },
    { id: 'pdf-to-pdfa', label: 'PDF to PDF/A' }
  ],
  edit: [
    { id: 'editor', label: 'Interactive Document & PDF Editor' }
  ],
  security: [
    { id: 'protect', label: 'Protect PDF' },
    { id: 'unlock', label: 'Unlock PDF' },
    { id: 'sign', label: 'Sign PDF' },
    { id: 'redact', label: 'Redact PDF' }
  ],
  ai: [
    { id: 'ai-summarize', label: 'AI Summarizer' },
    { id: 'ai-translate', label: 'Translate PDF' },
    { id: 'ai-compare', label: 'Compare PDF' },
    { id: 'ai-ocr', label: 'OCR PDF' }
  ]
};

const FONT_OPTIONS = [
  'Helvetica',
  'Times New Roman',
  'Courier New',
  'Arial',
  'Georgia',
  'Verdana',
  'Cursive'
];

const COLOR_SWATCHES = ['#0f172a', '#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#ffffff'];

function hexToRgbNorm(hex) {
  const clean = (hex || '#000000').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const num = parseInt(full, 16) || 0;
  return rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
}

export default function PDFSuite({ tool, setView, setActiveTool, addToast, incrementConversion, addToHistory }) {
  const [category, setCategory] = useState('organize');
  const [activeSubTool, setActiveSubTool] = useState('merge');

  // Shared processing state for standard tools
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | processing | success | error
  const [errorMsg, setErrorMsg] = useState('');
  const [downloadUrl, setDownloadUrl] = useState('');
  const [downloadName, setDownloadName] = useState('output.pdf');
  const [aiOutput, setAiOutput] = useState('');
  const [multiOutputs, setMultiOutputs] = useState([]); // for PDF -> JPG / Split pages

  // Tool-specific options
  const [splitRange, setSplitRange] = useState('1-1');
  const [compressLevel, setCompressLevel] = useState('medium');
  const [pdfPassword, setPdfPassword] = useState('');
  const [targetLang, setTargetLang] = useState('Hindi');
  const [htmlTextInput, setHtmlTextInput] = useState('');

  // Visual Page Organizer & Split Preview state
  const [orgPages, setOrgPages] = useState([]); // { uid, index, thumb, rotate, selected }
  const [orgPdfBytes, setOrgPdfBytes] = useState(null);
  const [orgDragIdx, setOrgDragIdx] = useState(null);
  const [splitPages, setSplitPages] = useState([]); // { index, dataUrl }

  // ─── Interactive Document & PDF Edit Studio State ─────────────────────────
  const [docPages, setDocPages] = useState([
    { width: 595, height: 842, bgDataUrl: null, bgType: 'blank' }
  ]);
  const [editorPdfBytes, setEditorPdfBytes] = useState(null);
  const [currentPageIdx, setCurrentPageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [editorTool, setEditorTool] = useState('select'); // select | text | rect | circle | line | arrow | triangle | star | draw | highlight | image | sign | form-text | form-check | redact | crop
  const [elements, setElements] = useState([]); // { id, pageIdx, type, x, y, w, h, text, fontFamily, fontSize, bold, italic, underline, strike, color, bgColor, fillColor, strokeColor, strokeWidth, opacity, shadow, rotation, visible, points, imgDataUrl, fieldName }
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [historyPast, setHistoryPast] = useState([]);
  const [historyFuture, setHistoryFuture] = useState([]);
  const [attachments, setAttachments] = useState([]); // { name, bytes, type }
  const [watermarkCfg, setWatermarkCfg] = useState({ enabled: false, text: 'CONFIDENTIAL', color: '#ef4444', opacity: 0.25, rotation: -35 });
  const [pageNumbersCfg, setPageNumbersCfg] = useState({ enabled: false, position: 'bottom-center', prefix: 'Page ' });
  const [cropCfg, setCropCfg] = useState({ top: 0, right: 0, bottom: 0, left: 0 });

  // Brush / Drawing / Eraser / Retouch defaults
  const [drawColor, setDrawColor] = useState('#06b6d4');
  const [drawSize, setDrawSize] = useState(3);
  const [retouchSize, setRetouchSize] = useState(18);
  const [eraserColor, setEraserColor] = useState('auto');
  const [spotBox, setSpotBox] = useState(null);
  const [brushCursor, setBrushCursor] = useState(null);

  // Signature & Custom Blank Page modal state
  const [showSignModal, setShowSignModal] = useState(false);
  const [signMode, setSignMode] = useState('draw'); // draw | type
  const [typedSign, setTypedSign] = useState('Your Signature');
  const signCanvasRef = useRef(null);
  const isSigningRef = useRef(false);

  const [showBlankModal, setShowBlankModal] = useState(false);
  const [blankCfg, setBlankCfg] = useState({
    preset: 'a4-portrait',
    width: 595,
    height: 842,
    bgColor: '#ffffff',
    mode: 'add' // add | replace
  });

  const [showPrefsModal, setShowPrefsModal] = useState(false);
  const [studioPrefs, setStudioPrefs] = useState(() => {
    try {
      const saved = localStorage.getItem('pdf_studio_prefs');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {
      showGrid: false,
      snapToGrid: false,
      gridSize: 20,
      showGuides: false,
      marginPx: 36,
      defaultFont: 'Helvetica'
    };
  });

  useEffect(() => {
    try { localStorage.setItem('pdf_studio_prefs', JSON.stringify(studioPrefs)); } catch (e) {}
  }, [studioPrefs]);

  // Canvas drag/draw & Magic Text refs
  const stageRef = useRef(null);
  const dragStateRef = useRef(null);
  const drawPathRef = useRef(null);
  const [liveDrawPoints, setLiveDrawPoints] = useState(null);
  const [magicLoading, setMagicLoading] = useState(false);
  const [editingTextId, setEditingTextId] = useState(null);

  const fileInputRef = useRef(null);
  const editorUploadRef = useRef(null);
  const insertImageRef = useRef(null);
  const attachFileRef = useRef(null);

  const handleCategorySwitch = (catId) => {
    setCategory(catId);
    const first = TOOLS_BY_CATEGORY[catId]?.[0]?.id;
    if (first) {
      if (first === 'sign') {
        setCategory('edit');
        setActiveSubTool('editor');
        setEditorTool('sign');
        setShowSignModal(true);
        return;
      }
      if (first === 'redact') {
        setCategory('edit');
        setActiveSubTool('editor');
        setEditorTool('redact');
        return;
      }
      setActiveSubTool(first);
    }
    resetToolOutputs();
  };

  const handleSubToolSwitch = (subId) => {
    if (subId === 'sign') {
      setCategory('edit');
      setActiveSubTool('editor');
      setEditorTool('sign');
      setShowSignModal(true);
      return;
    }
    if (subId === 'redact') {
      setCategory('edit');
      setActiveSubTool('editor');
      setEditorTool('redact');
      return;
    }
    setActiveSubTool(subId);
    resetToolOutputs();
    if (subId === 'organize-pages' && files.length > 0 && orgPages.length === 0) {
      loadOrganizerFromFiles(files, false);
    }
    if (subId === 'split') {
      const pdfFile = files.find(f => f.type === 'application/pdf' || f.name?.toLowerCase().endsWith('.pdf'));
      if (pdfFile) {
        loadSplitPreview(pdfFile);
      } else if (files.length > 0) {
        setFiles([]);
        setSplitPages([]);
      }
    }
  };

  const resetToolOutputs = () => {
    setStatus('idle');
    setErrorMsg('');
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    setDownloadUrl('');
    setAiOutput('');
    setMultiOutputs([]);
  };

  const triggerDownloadBlob = (blob, name) => {
    const url = URL.createObjectURL(blob);
    setDownloadUrl(url);
    setDownloadName(name);
    setStatus('success');
    if (incrementConversion) incrementConversion();
    if (addToHistory) {
      addToHistory({
        toolTitle: `PDF Suite (${activeSubTool})`,
        fileName: files[0]?.name || 'document',
        outputName: name,
        type: 'conversion',
        timestamp: new Date().toLocaleTimeString()
      });
    }
    if (addToast) addToast(`${name} is ready!`, 'success');
  };

  // ─── Render PDF pages to thumbnails/canvases via pdfjs-dist ───────────────
  const renderPdfPagesToImages = async (arrayBuffer, scale = 1.5) => {
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
    const rendered = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
      const baseViewport = page.getViewport({ scale: 1 });
      rendered.push({
        index: i - 1,
        width: baseViewport.width,
        height: baseViewport.height,
        dataUrl: canvas.toDataURL('image/png')
      });
    }
    return rendered;
  };

  const loadOrganizerFromFiles = async (fileList, append = true) => {
    if (!fileList || fileList.length === 0) return;
    const newItems = [];
    for (const f of fileList) {
      const lower = (f.name || '').toLowerCase();
      if (f.type === 'application/pdf' || lower.endsWith('.pdf')) {
        try {
          const buf = await f.arrayBuffer();
          setOrgPdfBytes(buf);
          const pages = await renderPdfPagesToImages(buf, 0.45);
          pages.forEach((p, idx) => {
            newItems.push({
              ...p,
              kind: 'pdf',
              sourceBytes: buf,
              fileName: f.name,
              uid: `${f.name}_${p.index}_${Date.now()}_${idx}`,
              rotate: 0,
              selected: true
            });
          });
        } catch (e) {
          if (addToast) addToast(`Failed to preview ${f.name}: ${e.message}`, 'error');
        }
      } else if (f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(lower)) {
        try {
          const buf = await f.arrayBuffer();
          const dataUrl = await new Promise((res) => {
            const reader = new FileReader();
            reader.onload = () => res(reader.result);
            reader.readAsDataURL(f);
          });
          newItems.push({
            uid: `${f.name}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            kind: 'image',
            imgBytes: buf,
            imgType: f.type,
            fileName: f.name,
            index: 0,
            dataUrl,
            rotate: 0,
            selected: true
          });
        } catch (e) {
          if (addToast) addToast(`Failed to load image ${f.name}: ${e.message}`, 'error');
        }
      }
    }
    if (newItems.length > 0) {
      setOrgPages(prev => append ? [...prev, ...newItems] : newItems);
    }
  };

  const moveOrgPage = (fromIdx, toIdx) => {
    setOrgPages(prev => {
      if (toIdx < 0 || toIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, item);
      return copy;
    });
  };

  const loadSplitPreview = async (pdfFile) => {
    if (!pdfFile) return;
    try {
      const buf = await pdfFile.arrayBuffer();
      const pages = await renderPdfPagesToImages(buf, 0.45);
      setSplitPages(pages);
      if (pages.length > 1 && splitRange === '1-1') {
        const mid = Math.ceil(pages.length / 2);
        setSplitRange(`1-${mid}, ${mid + 1}-${pages.length}`);
      } else if (pages.length === 1) {
        setSplitRange('1-1');
      }
    } catch (e) {
      if (addToast) addToast('Failed to preview PDF for splitting: ' + e.message, 'error');
    }
  };

  // Load PDFs & Images into Organizer when organize-pages is active
  const handleFilesSelected = async (selectedFiles) => {
    const list = Array.from(selectedFiles || []);
    if (list.length === 0) return;
    const isMulti = ['merge', 'jpg-to-pdf', 'ai-compare', 'organize-pages'].includes(activeSubTool);
    setFiles(prev => isMulti ? [...prev, ...list] : list);
    resetToolOutputs();

    if (activeSubTool === 'organize-pages') {
      await loadOrganizerFromFiles(list, true);
    } else if (activeSubTool === 'split' && (list[0]?.type === 'application/pdf' || list[0]?.name?.toLowerCase().endsWith('.pdf'))) {
      await loadSplitPreview(list[0]);
    }
  };

  // ─── Execute Standard Organize / Optimize / Convert / Security / AI Tools ───
  const runStandardTool = async () => {
    setStatus('processing');
    setErrorMsg('');
    try {
      // 1. Client-Side Merge PDF (supports PDFs + JPG/PNG/WebP images)
      if (activeSubTool === 'merge') {
        if (files.length < 2) throw new Error('Please upload at least 2 files (PDFs or images) to merge.');
        const merged = await PDFDocument.create();
        for (const f of files) {
          const lower = (f.name || '').toLowerCase();
          if (f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(lower)) {
            const buf = await f.arrayBuffer();
            let img;
            if (f.type === 'image/png' || lower.endsWith('.png')) img = await merged.embedPng(buf);
            else if (f.type === 'image/jpeg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) img = await merged.embedJpg(buf);
            else {
              const pngBytes = await new Promise((res) => {
                const im = new Image();
                im.onload = () => {
                  const c = document.createElement('canvas');
                  c.width = im.width; c.height = im.height;
                  c.getContext('2d').drawImage(im, 0, 0);
                  c.toBlob(b => b.arrayBuffer().then(res), 'image/png');
                };
                im.src = URL.createObjectURL(f);
              });
              img = await merged.embedPng(pngBytes);
            }
            const page = merged.addPage([img.width, img.height]);
            page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
          } else {
            const bytes = await f.arrayBuffer();
            const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
            const copied = await merged.copyPages(doc, doc.getPageIndices());
            copied.forEach(p => merged.addPage(p));
          }
        }
        const outBytes = await merged.save();
        triggerDownloadBlob(new Blob([outBytes], { type: 'application/pdf' }), 'merged_document.pdf');
        return;
      }

      // 2. Client-Side Split PDF
      if (activeSubTool === 'split') {
        if (!files[0]) throw new Error('Please upload a PDF file.');
        const bytes = await files[0].arrayBuffer();
        const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const total = srcDoc.getPageCount();
        const parts = splitRange.split(',').map(s => s.trim()).filter(Boolean);
        const outputs = [];
        for (let idx = 0; idx < parts.length; idx++) {
          const part = parts[idx];
          const [startStr, endStr] = part.split('-');
          const start = Math.max(1, parseInt(startStr, 10) || 1);
          const end = Math.min(total, parseInt(endStr || startStr, 10) || start);
          const outDoc = await PDFDocument.create();
          const indices = [];
          for (let p = start - 1; p < end; p++) indices.push(p);
          const copied = await outDoc.copyPages(srcDoc, indices);
          copied.forEach(p => outDoc.addPage(p));
          const outBytes = await outDoc.save();
          outputs.push({
            name: `split_${start}-${end}.pdf`,
            url: URL.createObjectURL(new Blob([outBytes], { type: 'application/pdf' }))
          });
        }
        if (outputs.length === 1) {
          setDownloadUrl(outputs[0].url);
          setDownloadName(outputs[0].name);
        } else {
          setMultiOutputs(outputs);
        }
        setStatus('success');
        if (incrementConversion) incrementConversion();
        return;
      }

      // 3. Client-Side Organize / Rotate / Remove / Extract Pages (supports multiple PDFs & Images)
      if (activeSubTool === 'organize-pages') {
        if (orgPages.length === 0) throw new Error('Please upload one or more PDFs or images first.');
        const kept = orgPages.filter(p => p.selected);
        if (kept.length === 0) throw new Error('Select at least 1 page to keep/extract.');
        const outDoc = await PDFDocument.create();
        const docCache = new Map();

        for (const p of kept) {
          if (p.kind === 'image') {
            let img;
            const lower = (p.fileName || '').toLowerCase();
            if (p.imgType === 'image/png' || lower.endsWith('.png')) {
              img = await outDoc.embedPng(p.imgBytes);
            } else if (p.imgType === 'image/jpeg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
              img = await outDoc.embedJpg(p.imgBytes);
            } else {
              const pngBytes = await new Promise((res) => {
                const im = new Image();
                im.onload = () => {
                  const c = document.createElement('canvas');
                  c.width = im.width; c.height = im.height;
                  c.getContext('2d').drawImage(im, 0, 0);
                  c.toBlob(b => b.arrayBuffer().then(res), 'image/png');
                };
                im.src = p.dataUrl;
              });
              img = await outDoc.embedPng(pngBytes);
            }
            const page = outDoc.addPage([img.width, img.height]);
            page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
            if (p.rotate) page.setRotation(degrees(p.rotate % 360));
          } else {
            const bytes = p.sourceBytes || orgPdfBytes;
            let srcDoc = docCache.get(bytes);
            if (!srcDoc) {
              srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
              docCache.set(bytes, srcDoc);
            }
            const [copied] = await outDoc.copyPages(srcDoc, [p.index]);
            if (p.rotate) copied.setRotation(degrees((copied.getRotation().angle + p.rotate) % 360));
            outDoc.addPage(copied);
          }
        }
        const outBytes = await outDoc.save();
        triggerDownloadBlob(new Blob([outBytes], { type: 'application/pdf' }), 'organized_document.pdf');
        return;
      }

      // 4. Client-Side JPG/PNG/Scan to PDF
      if (activeSubTool === 'jpg-to-pdf') {
        if (files.length === 0) throw new Error('Please upload one or more images (JPG, PNG).');
        const pdfDoc = await PDFDocument.create();
        for (const f of files) {
          const buf = await f.arrayBuffer();
          let img;
          if (f.type === 'image/png' || f.name.toLowerCase().endsWith('.png')) {
            img = await pdfDoc.embedPng(buf);
          } else {
            img = await pdfDoc.embedJpg(buf);
          }
          const page = pdfDoc.addPage([img.width, img.height]);
          page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
        }
        const outBytes = await pdfDoc.save();
        triggerDownloadBlob(new Blob([outBytes], { type: 'application/pdf' }), 'images_to_pdf.pdf');
        return;
      }

      // 5. Client-Side PDF to JPG/PNG (HD)
      if (activeSubTool === 'pdf-to-jpg') {
        if (!files[0]) throw new Error('Please upload a PDF file.');
        const buf = await files[0].arrayBuffer();
        const pages = await renderPdfPagesToImages(buf, 2);
        const outputs = pages.map((p, i) => ({
          name: `page_${i + 1}.png`,
          url: p.dataUrl
        }));
        setMultiOutputs(outputs);
        setStatus('success');
        if (incrementConversion) incrementConversion();
        return;
      }

      // 6. AI Intelligence Endpoints (Summarize, Translate, Compare, OCR)
      if (category === 'ai' || activeSubTool === 'ocr') {
        const aiAction = activeSubTool === 'ocr' ? 'ai-ocr' : activeSubTool;
        if (files.length === 0) throw new Error('Please upload the required PDF/image file(s).');
        const fd = new FormData();
        fd.append('action', aiAction);
        if (targetLang) fd.append('targetLanguage', targetLang);
        files.forEach(f => fd.append('files', f));
        const res = await axios.post(`${BACKEND_URL}/api/pdf-intelligence`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        setAiOutput(res.data.result || '');
        setStatus('success');
        if (incrementConversion) incrementConversion();
        return;
      }

      // 7. Server-Side PDF Suite Actions (Compress, Repair, Protect, Unlock, Word/Excel/PPT/HTML/Markdown/PDF-A)
      const fd = new FormData();
      fd.append('action', activeSubTool);
      if (files[0]) fd.append('file', files[0]);
      if (pdfPassword) fd.append('password', pdfPassword);
      if (compressLevel) fd.append('level', compressLevel);
      if (htmlTextInput) fd.append('textInput', htmlTextInput);

      const res = await axios.post(`${BACKEND_URL}/api/pdf-suite`, fd, {
        responseType: 'blob',
        headers: { 'Content-Type': 'multipart/form-data' }
      });

      const contentDisp = res.headers['content-disposition'] || '';
      const match = contentDisp.match(/filename="?([^";\n]+)"?/i);
      const extMap = { 'pdf-to-word': 'docx', 'pdf-to-excel': 'xlsx', 'pdf-to-powerpoint': 'pptx', 'pdf-to-markdown': 'md' };
      const fallbackName = `output_${activeSubTool}.${extMap[activeSubTool] || 'pdf'}`;
      const finalName = match ? match[1] : fallbackName;

      triggerDownloadBlob(res.data, finalName);
    } catch (err) {
      let msg = err.message || 'Operation failed.';
      if (err.response?.data instanceof Blob) {
        try {
          const parsed = JSON.parse(await err.response.data.text());
          msg = parsed.error || msg;
        } catch (e) {}
      }
      setErrorMsg(msg);
      setStatus('error');
    }
  };

  // ─── Edit Studio: Load PDF, Image, Text, or CSV onto Canvas ───────────────
  const handleLoadIntoEditor = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setElements([]);
    setSelectedId(null);
    setCurrentPageIdx(0);

    try {
      if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
        const buf = await f.arrayBuffer();
        setEditorPdfBytes(buf);
        const rendered = await renderPdfPagesToImages(buf, 1.5);
        setDocPages(rendered.map(p => ({ width: p.width, height: p.height, bgDataUrl: p.dataUrl, bgType: 'pdf' })));
      } else if (f.type.startsWith('image/')) {
        setEditorPdfBytes(null);
        const dataUrl = await new Promise((res) => {
          const reader = new FileReader();
          reader.onload = () => res(reader.result);
          reader.readAsDataURL(f);
        });
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, 800 / img.width);
          setDocPages([{ width: Math.round(img.width * scale), height: Math.round(img.height * scale), rawWidth: img.width, rawHeight: img.height, bgDataUrl: dataUrl, bgType: 'image' }]);
        };
        img.src = dataUrl;
      } else {
        // TXT or CSV
        setEditorPdfBytes(null);
        const text = await f.text();
        setDocPages([{ width: 595, height: 842, bgDataUrl: null, bgType: 'blank' }]);
        const lines = text.split(/\r?\n/).slice(0, 35);
        const formatted = f.name.toLowerCase().endsWith('.csv')
          ? lines.map(l => l.split(',').join('  |  ')).join('\n')
          : lines.join('\n');
        setElements([{
          id: `el_${Date.now()}`,
          pageIdx: 0,
          type: 'text',
          x: 40,
          y: 40,
          w: 515,
          h: 600,
          text: formatted,
          fontFamily: f.name.toLowerCase().endsWith('.csv') ? 'Courier New' : 'Helvetica',
          fontSize: 12,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          color: '#0f172a',
          bgColor: 'transparent',
          opacity: 1,
          shadow: false,
          rotation: 0,
          visible: true
        }]);
      }
      if (addToast) addToast(`Loaded ${f.name} into Edit Studio!`, 'success');
    } catch (err) {
      if (addToast) addToast('Failed to load document: ' + err.message, 'error');
    }
  };

  // Add elements onto current page
  const addElement = (overrides) => {
    const id = `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newEl = {
      id,
      pageIdx: currentPageIdx,
      x: 80,
      y: 100,
      w: 180,
      h: 48,
      fontFamily: 'Helvetica',
      fontSize: 18,
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      color: '#0f172a',
      bgColor: 'transparent',
      fillColor: 'rgba(6, 182, 212, 0.2)',
      strokeColor: '#06b6d4',
      strokeWidth: 2,
      opacity: 1,
      shadow: false,
      rotation: 0,
      visible: true,
      ...overrides
    };
    setElements(prev => [...prev, newEl]);
    setSelectedId(id);
    setEditorTool('select');
  };

  const handleInsertImage = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const dataUrl = await new Promise((res) => {
      const reader = new FileReader();
      reader.onload = () => res(reader.result);
      reader.readAsDataURL(f);
    });
    addElement({ type: 'image', imgDataUrl: dataUrl, w: 200, h: 150 });
  };

  const handleAttachFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const bytes = await f.arrayBuffer();
    setAttachments(prev => [...prev, { name: f.name, bytes, type: f.type }]);
    if (addToast) addToast(`Attached ${f.name} to PDF`, 'success');
  };

  const pushHistory = (els = elements, pages = docPages) => {
    setHistoryPast(prev => [...prev.slice(-29), { elements: els, docPages: pages }]);
    setHistoryFuture([]);
  };

  const handleUndo = () => {
    setHistoryPast(prev => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setHistoryFuture(f => [{ elements, docPages }, ...f.slice(0, 29)]);
      if (Array.isArray(previous)) {
        setElements(previous);
      } else {
        setElements(previous.elements);
        setDocPages(previous.docPages);
      }
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setHistoryFuture(prev => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setHistoryPast(p => [...p.slice(-29), { elements, docPages }]);
      if (Array.isArray(next)) {
        setElements(next);
      } else {
        setElements(next.elements);
        setDocPages(next.docPages);
      }
      return prev.slice(1);
    });
  };

  const duplicateSelected = () => {
    if (!selectedId) return;
    const src = elements.find(e => e.id === selectedId);
    if (!src) return;
    pushHistory();
    const copy = { ...src, id: `el_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, x: src.x + 16, y: src.y + 16 };
    setElements(prev => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    pushHistory();
    setElements(prev => prev.filter(e => e.id !== selectedId));
    setSelectedId(null);
    setEditingTextId(null);
  };

  useEffect(() => {
    if (category !== 'edit') return;
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toUpperCase();
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;

      if (e.key === 'Escape') {
        if (editingTextId) { setEditingTextId(null); return; }
        if (showShortcutsModal) { setShowShortcutsModal(false); return; }
        setSelectedId(null);
        setEditorTool('select');
        return;
      }

      if (isTyping) return;

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelected();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        deleteSelected();
        return;
      }

      if (e.key === 'Enter' && selectedId) {
        const sel = elements.find(x => x.id === selectedId);
        if (sel?.type === 'text') {
          e.preventDefault();
          setEditingTextId(sel.id);
        }
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && selectedId) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        setElements(prev => prev.map(el => el.id === selectedId ? { ...el, x: el.x + dx, y: el.y + dy } : el));
        return;
      }

      if (mod) return;

      const k = e.key.toLowerCase();
      const toolMap = {
        v: 'select',
        t: 'text',
        r: 'rect',
        o: 'circle',
        c: 'circle',
        l: 'line',
        b: 'draw',
        p: 'draw',
        h: 'highlight',
        e: 'eraser',
        u: 'retouch',
        j: 'spot-hide',
        x: 'redact',
        f: 'form-text',
        k: 'form-check'
      };
      if (toolMap[k]) {
        e.preventDefault();
        setEditorTool(toolMap[k]);
        return;
      }
      if (k === 'g') { e.preventDefault(); setStudioPrefs(p => ({ ...p, showGrid: !p.showGrid })); return; }
      if (k === ';') { e.preventDefault(); setStudioPrefs(p => ({ ...p, showGuides: !p.showGuides })); return; }
      if (k === 's') { e.preventDefault(); setStudioPrefs(p => ({ ...p, snapToGrid: !p.snapToGrid })); return; }
      if (e.key === '=' || e.key === '+') { e.preventDefault(); setZoom(z => Math.min(2.5, +(z + 0.15).toFixed(2))); return; }
      if (e.key === '-') { e.preventDefault(); setZoom(z => Math.max(0.4, +(z - 0.15).toFixed(2))); return; }
      if (e.key === '0') { e.preventDefault(); setZoom(1); return; }
      if (e.key === '?') { e.preventDefault(); setShowShortcutsModal(s => !s); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [category, selectedId, editingTextId, showShortcutsModal, elements, historyPast, historyFuture]);

  const updateSelected = (patch) => {
    if (!selectedId) return;
    setElements(prev => prev.map(el => el.id === selectedId ? { ...el, ...patch } : el));
  };

  const alignSelected = (mode) => {
    if (!selectedId) return;
    const page = docPages[currentPageIdx] || docPages[0];
    setElements(prev => prev.map(el => {
      if (el.id !== selectedId) return el;
      const m = studioPrefs.showGuides ? (studioPrefs.marginPx || 0) : 0;
      if (mode === 'left') return { ...el, x: m };
      if (mode === 'center-h') return { ...el, x: Math.round((page.width - el.w) / 2) };
      if (mode === 'right') return { ...el, x: Math.max(0, page.width - el.w - m) };
      if (mode === 'top') return { ...el, y: m };
      if (mode === 'center-v') return { ...el, y: Math.round((page.height - el.h) / 2) };
      if (mode === 'bottom') return { ...el, y: Math.max(0, page.height - el.h - m) };
      return el;
    }));
  };

  const moveLayer = (id, dir) => {
    setElements(prev => {
      const idx = prev.findIndex(e => e.id === id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  // Stage pointer handlers (Drag elements + Freehand Drawing)
  const getStageCoords = (e) => {
    const rect = stageRef.current.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / zoom,
      y: (e.clientY - rect.top) / zoom
    };
  };

  // Apply Eraser, Retouch (Heal), or Spot Hider directly onto the page background
  const applyBgCleanOp = async (op, payload) => {
    const page = docPages[currentPageIdx];
    if (!page) return;
    pushHistory(elements, docPages);

    const canvas = document.createElement('canvas');
    let sx = 1;
    let sy = 1;

    if (page.bgDataUrl) {
      await new Promise((res) => {
        const img = new Image();
        img.onload = () => {
          canvas.width = img.width;
          canvas.height = img.height;
          sx = img.width / page.width;
          sy = img.height / page.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0);
          res();
        };
        img.onerror = res;
        img.src = page.bgDataUrl;
      });
    } else {
      canvas.width = page.width * 2;
      canvas.height = page.height * 2;
      sx = 2;
      sy = 2;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (page.bgColor && page.bgColor !== 'transparent') {
        ctx.fillStyle = page.bgColor;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const cw = canvas.width;
    const ch = canvas.height;

    const sampleMedianRing = (cx, cy, rx, ry) => {
      const samples = [];
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const px = Math.max(0, Math.min(cw - 1, Math.round(cx + Math.cos(ang) * rx)));
        const py = Math.max(0, Math.min(ch - 1, Math.round(cy + Math.sin(ang) * ry)));
        const d = ctx.getImageData(px, py, 1, 1).data;
        samples.push({ r: d[0], g: d[1], b: d[2], a: d[3], lum: d[0] * 0.299 + d[1] * 0.587 + d[2] * 0.114 });
      }
      samples.sort((a, b) => a.lum - b.lum);
      return samples[Math.floor(samples.length * 0.55)] || { r: 255, g: 255, b: 255, a: 255 };
    };

    if (op === 'eraser') {
      const pts = payload.points || [];
      if (pts.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = retouchSize * sx;
      if (eraserColor === 'auto' && page.bgColor === 'transparent') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
        ctx.fillStyle = 'rgba(0,0,0,1)';
      } else {
        const col = eraserColor === 'auto' ? (page.bgColor && page.bgColor !== 'transparent' ? page.bgColor : '#ffffff') : eraserColor;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
      }
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x * sx, pts[0].y * sy, (retouchSize * sx) / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(pts[0].x * sx, pts[0].y * sy);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * sx, pts[i].y * sy);
        ctx.stroke();
      }
      ctx.restore();
    } else if (op === 'retouch') {
      const pts = payload.points || [];
      const radius = (retouchSize * sx) / 2;
      let lastX = -9999;
      let lastY = -9999;
      for (const pt of pts) {
        const px = pt.x * sx;
        const py = pt.y * sy;
        if (Math.hypot(px - lastX, py - lastY) < Math.max(2, radius * 0.35)) continue;
        lastX = px;
        lastY = py;
        const ring = sampleMedianRing(px, py, radius + 3 * sx, radius + 3 * sy);
        const grad = ctx.createRadialGradient(px, py, radius * 0.25, px, py, radius);
        grad.addColorStop(0, `rgba(${ring.r},${ring.g},${ring.b},0.96)`);
        grad.addColorStop(0.75, `rgba(${ring.r},${ring.g},${ring.b},0.85)`);
        grad.addColorStop(1, `rgba(${ring.r},${ring.g},${ring.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (op === 'spot-hide') {
      const { x, y, w, h } = payload;
      if (w < 4 && h < 4) {
        // Single-click spot heal
        const cx = x * sx;
        const cy = y * sy;
        const r = (retouchSize * sx) / 2;
        const ring = sampleMedianRing(cx, cy, r + 4 * sx, r + 4 * sy);
        const grad = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r);
        grad.addColorStop(0, `rgba(${ring.r},${ring.g},${ring.b},1)`);
        grad.addColorStop(1, `rgba(${ring.r},${ring.g},${ring.b},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const bx = x * sx;
        const by = y * sy;
        const bw = w * sx;
        const bh = h * sy;
        const ring = sampleMedianRing(bx + bw / 2, by + bh / 2, bw / 2 + 4 * sx, bh / 2 + 4 * sy);
        ctx.save();
        ctx.filter = 'blur(1px)';
        ctx.fillStyle = `rgb(${ring.r},${ring.g},${ring.b})`;
        ctx.fillRect(bx, by, bw, bh);
        ctx.restore();
      }
    }

    const updatedUrl = canvas.toDataURL('image/png');
    setDocPages(prev => prev.map((pg, idx) => idx === currentPageIdx ? { ...pg, bgDataUrl: updatedUrl, magicCleaned: true } : pg));
  };

  const handleStageMouseDown = (e) => {
    if (e.target === stageRef.current || e.target.dataset.bg === '1') {
      setSelectedId(null);
    }
    const { x, y } = getStageCoords(e);

    if (editorTool === 'draw' || editorTool === 'highlight' || editorTool === 'eraser' || editorTool === 'retouch') {
      drawPathRef.current = [{ x, y }];
      setLiveDrawPoints([{ x, y }]);
      return;
    }

    if (editorTool === 'spot-hide') {
      setSpotBox({ startX: x, startY: y, x, y, w: 0, h: 0 });
      return;
    }

    if (editorTool === 'text') {
      addElement({ type: 'text', x, y, w: 220, h: 42, text: 'Double-click or edit text in panel' });
      return;
    }
    if (['rect', 'circle', 'line', 'arrow', 'triangle', 'star'].includes(editorTool)) {
      addElement({ type: editorTool, x, y, w: 140, h: editorTool === 'line' || editorTool === 'arrow' ? 40 : 100 });
      return;
    }
    if (editorTool === 'redact') {
      addElement({ type: 'rect', x, y, w: 180, h: 36, fillColor: '#000000', strokeColor: '#000000', strokeWidth: 0 });
      return;
    }
    if (editorTool === 'form-text') {
      addElement({ type: 'form-text', x, y, w: 200, h: 34, fieldName: `field_${Date.now()}`, text: 'Form Text Input' });
      return;
    }
    if (editorTool === 'form-check') {
      addElement({ type: 'form-check', x, y, w: 26, h: 26, fieldName: `check_${Date.now()}` });
      return;
    }
  };

  const handleStageMouseMove = (e) => {
    const pt = getStageCoords(e);
    if (['eraser', 'retouch', 'spot-hide'].includes(editorTool)) {
      setBrushCursor(pt);
    } else if (brushCursor) {
      setBrushCursor(null);
    }

    if (spotBox) {
      setSpotBox(sb => sb ? {
        ...sb,
        x: Math.min(sb.startX, pt.x),
        y: Math.min(sb.startY, pt.y),
        w: Math.abs(pt.x - sb.startX),
        h: Math.abs(pt.y - sb.startY)
      } : null);
      return;
    }

    if (drawPathRef.current) {
      drawPathRef.current.push(pt);
      setLiveDrawPoints([...drawPathRef.current]);
      return;
    }
    if (dragStateRef.current) {
      const { id, startX, startY, origX, origY, mode, origW, origH } = dragStateRef.current;
      const { x, y } = getStageCoords(e);
      const dx = x - startX;
      const dy = y - startY;
      const snap = (v) => studioPrefs.snapToGrid ? Math.round(v / (studioPrefs.gridSize || 20)) * (studioPrefs.gridSize || 20) : v;
      setElements(prev => prev.map(el => {
        if (el.id !== id) return el;
        if (mode === 'resize' || mode === 'resize-br') {
          return { ...el, w: Math.max(20, snap(origW + dx)), h: Math.max(20, snap(origH + dy)) };
        }
        if (mode === 'resize-tr') {
          const newH = Math.max(20, snap(origH - dy));
          return { ...el, y: origY + (origH - newH), w: Math.max(20, snap(origW + dx)), h: newH };
        }
        if (mode === 'resize-bl') {
          const newW = Math.max(20, snap(origW - dx));
          return { ...el, x: origX + (origW - newW), w: newW, h: Math.max(20, snap(origH + dy)) };
        }
        if (mode === 'resize-tl') {
          const newW = Math.max(20, snap(origW - dx));
          const newH = Math.max(20, snap(origH - dy));
          return { ...el, x: origX + (origW - newW), y: origY + (origH - newH), w: newW, h: newH };
        }
        return { ...el, x: snap(origX + dx), y: snap(origY + dy) };
      }));
    }
  };

  const handleStageMouseUp = () => {
    if (spotBox) {
      const box = { ...spotBox };
      setSpotBox(null);
      applyBgCleanOp('spot-hide', box);
      return;
    }

    if (drawPathRef.current && (editorTool === 'eraser' || editorTool === 'retouch')) {
      const pts = [...drawPathRef.current];
      drawPathRef.current = null;
      setLiveDrawPoints(null);
      applyBgCleanOp(editorTool, { points: pts });
      return;
    }

    if (drawPathRef.current && drawPathRef.current.length > 1) {
      const pts = drawPathRef.current;
      const xs = pts.map(p => p.x);
      const ys = pts.map(p => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const w = Math.max(10, Math.max(...xs) - minX);
      const h = Math.max(10, Math.max(...ys) - minY);
      const relPts = pts.map(p => ({ x: p.x - minX, y: p.y - minY }));
      addElement({
        type: 'path',
        x: minX,
        y: minY,
        w,
        h,
        points: relPts,
        strokeColor: drawColor,
        strokeWidth: editorTool === 'highlight' ? Math.max(12, drawSize * 3) : drawSize,
        opacity: editorTool === 'highlight' ? 0.35 : 1
      });
    }
    drawPathRef.current = null;
    setLiveDrawPoints(null);
    dragStateRef.current = null;
  };

  // Signature pad helpers
  const startSignDraw = (e) => {
    isSigningRef.current = true;
    const canvas = signCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  };
  const moveSignDraw = (e) => {
    if (!isSigningRef.current) return;
    const canvas = signCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0f172a';
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };
  const endSignDraw = () => { isSigningRef.current = false; };
  const insertSignatureFromModal = () => {
    let dataUrl;
    if (signMode === 'draw') {
      dataUrl = signCanvasRef.current.toDataURL('image/png');
    } else {
      const c = document.createElement('canvas');
      c.width = 400;
      c.height = 120;
      const ctx = c.getContext('2d');
      ctx.font = 'italic 42px Georgia, serif';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(typedSign || 'Signature', 20, 75);
      dataUrl = c.toDataURL('image/png');
    }
    addElement({ type: 'image', imgDataUrl: dataUrl, w: 180, h: 65 });
    setShowSignModal(false);
  };

  // Export Edited Document as Real PDF via pdf-lib
  const exportEditedPdf = async () => {
    try {
      let pdfDoc;
      const hasMagicCleaned = docPages.some(p => p.magicCleaned);
      if (editorPdfBytes && !hasMagicCleaned) {
        pdfDoc = await PDFDocument.load(editorPdfBytes.slice(0), { ignoreEncryption: true });
      } else {
        pdfDoc = await PDFDocument.create();
        for (const p of docPages) {
          const page = pdfDoc.addPage([p.width, p.height]);
          if (p.bgColor && p.bgColor !== '#ffffff' && p.bgColor !== 'transparent') {
            page.drawRectangle({ x: 0, y: 0, width: p.width, height: p.height, color: hexToRgbNorm(p.bgColor) });
          }
          if (p.bgDataUrl) {
            const bytes = await fetch(p.bgDataUrl).then(r => r.arrayBuffer());
            const img = p.bgDataUrl.includes('image/png') ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
            page.drawImage(img, { x: 0, y: 0, width: p.width, height: p.height });
          }
        }
      }

      const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
      const fontTimes = await pdfDoc.embedFont(StandardFonts.TimesRoman);
      const fontCourier = await pdfDoc.embedFont(StandardFonts.Courier);
      const form = pdfDoc.getForm();
      const pages = pdfDoc.getPages();

      for (let pIdx = 0; pIdx < pages.length; pIdx++) {
        const page = pages[pIdx];
        const { width: pw, height: ph } = page.getSize();
        const pageEls = elements.filter(el => el.pageIdx === pIdx && el.visible !== false);

        for (const el of pageEls) {
          const pdfY = ph - el.y - el.h;

          if (el.type === 'text') {
            const font = el.fontFamily?.includes('Times') ? fontTimes
              : el.fontFamily?.includes('Courier') ? fontCourier
              : el.bold ? fontBold
              : el.italic ? fontItalic : fontRegular;

            if (el.bgColor && el.bgColor !== 'transparent') {
              page.drawRectangle({ x: el.x, y: pdfY, width: el.w, height: el.h, color: hexToRgbNorm(el.bgColor), opacity: el.opacity ?? 1 });
            }
            const lines = (el.text || '').split('\n');
            const lh = el.lineHeight || 1.3;
            lines.forEach((line, li) => {
              const safeLine = line
                .replace(/[•●▪]/g, '*')
                .replace(/[—–]/g, '-')
                .replace(/[‘’]/g, "'")
                .replace(/[“”]/g, '"')
                .replace(/[^\x20-\x7E]/g, ' ');
              const fSize = el.fontSize || 16;
              const ly = ph - el.y - fSize - li * (fSize * lh);
              const tw = font.widthOfTextAtSize(safeLine, fSize);
              let drawX = el.x;
              if (el.textAlign === 'center') drawX = el.x + Math.max(0, (el.w - tw) / 2);
              else if (el.textAlign === 'right') drawX = el.x + Math.max(0, el.w - tw);
              page.drawText(safeLine, {
                x: drawX,
                y: ly,
                size: fSize,
                font,
                color: hexToRgbNorm(el.color || '#000000'),
                opacity: el.opacity ?? 1
              });
              if (el.underline) {
                page.drawLine({ start: { x: drawX, y: ly - 2 }, end: { x: drawX + tw, y: ly - 2 }, thickness: 1, color: hexToRgbNorm(el.color || '#000000') });
              }
              if (el.strike) {
                page.drawLine({ start: { x: drawX, y: ly + fSize * 0.35 }, end: { x: drawX + tw, y: ly + fSize * 0.35 }, thickness: 1, color: hexToRgbNorm(el.color || '#000000') });
              }
            });
          } else if (el.type === 'rect') {
            page.drawRectangle({
              x: el.x,
              y: pdfY,
              width: el.w,
              height: el.h,
              color: el.fillColor && el.fillColor !== 'transparent' ? hexToRgbNorm(el.fillColor) : undefined,
              borderColor: el.strokeColor ? hexToRgbNorm(el.strokeColor) : undefined,
              borderWidth: el.strokeWidth ?? 1,
              opacity: el.opacity ?? 1
            });
          } else if (el.type === 'circle') {
            page.drawEllipse({
              x: el.x + el.w / 2,
              y: pdfY + el.h / 2,
              xScale: el.w / 2,
              yScale: el.h / 2,
              color: el.fillColor && el.fillColor !== 'transparent' ? hexToRgbNorm(el.fillColor) : undefined,
              borderColor: el.strokeColor ? hexToRgbNorm(el.strokeColor) : undefined,
              borderWidth: el.strokeWidth ?? 1,
              opacity: el.opacity ?? 1
            });
          } else if (el.type === 'line' || el.type === 'arrow') {
            page.drawLine({
              start: { x: el.x, y: ph - el.y - el.h / 2 },
              end: { x: el.x + el.w, y: ph - el.y - el.h / 2 },
              thickness: el.strokeWidth || 2,
              color: hexToRgbNorm(el.strokeColor || '#06b6d4'),
              opacity: el.opacity ?? 1
            });
          } else if (el.type === 'path' && el.points?.length > 1) {
            for (let i = 1; i < el.points.length; i++) {
              const p1 = el.points[i - 1];
              const p2 = el.points[i];
              page.drawLine({
                start: { x: el.x + p1.x, y: ph - (el.y + p1.y) },
                end: { x: el.x + p2.x, y: ph - (el.y + p2.y) },
                thickness: el.strokeWidth || 2,
                color: hexToRgbNorm(el.strokeColor || '#06b6d4'),
                opacity: el.opacity ?? 1
              });
            }
          } else if (el.type === 'image' && el.imgDataUrl) {
            const bytes = await fetch(el.imgDataUrl).then(r => r.arrayBuffer());
            const img = el.imgDataUrl.includes('image/png') ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);
            page.drawImage(img, { x: el.x, y: pdfY, width: el.w, height: el.h, opacity: el.opacity ?? 1 });
          } else if (el.type === 'form-text') {
            const tf = form.createTextField(el.fieldName || `tf_${el.id}`);
            tf.setText(el.text || '');
            tf.addToPage(page, { x: el.x, y: pdfY, width: el.w, height: el.h });
          } else if (el.type === 'form-check') {
            const cb = form.createCheckBox(el.fieldName || `cb_${el.id}`);
            cb.addToPage(page, { x: el.x, y: pdfY, width: el.w, height: el.h });
          }
        }

        // Apply Watermark
        if (watermarkCfg.enabled && watermarkCfg.text) {
          page.drawText(watermarkCfg.text.replace(/[^\x20-\x7E]/g, '?'), {
            x: pw * 0.2,
            y: ph * 0.45,
            size: 48,
            font: fontBold,
            color: hexToRgbNorm(watermarkCfg.color),
            opacity: watermarkCfg.opacity,
            rotate: degrees(watermarkCfg.rotation)
          });
        }

        // Apply Page Numbers
        if (pageNumbersCfg.enabled) {
          const label = `${pageNumbersCfg.prefix}${pIdx + 1} / ${pages.length}`;
          const yPos = pageNumbersCfg.position.startsWith('top') ? ph - 28 : 18;
          page.drawText(label, { x: pw / 2 - 25, y: yPos, size: 11, font: fontRegular, color: rgb(0.3, 0.3, 0.3) });
        }

        // Apply Crop Box
        if (cropCfg.top || cropCfg.right || cropCfg.bottom || cropCfg.left) {
          const cx = (cropCfg.left / 100) * pw;
          const cy = (cropCfg.bottom / 100) * ph;
          const cw = pw * (1 - (cropCfg.left + cropCfg.right) / 100);
          const ch = ph * (1 - (cropCfg.top + cropCfg.bottom) / 100);
          if (cw > 50 && ch > 50) page.setCropBox(cx, cy, cw, ch);
        }
      }

      // Embed Attachments
      for (const att of attachments) {
        await pdfDoc.attach(att.bytes, att.name, { mimeType: att.type || 'application/octet-stream' });
      }

      const outBytes = await pdfDoc.save();
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'edited_document.pdf';
      a.click();
      URL.revokeObjectURL(url);
      if (incrementConversion) incrementConversion();
      if (addToast) addToast('Exported edited_document.pdf!', 'success');
    } catch (err) {
      if (addToast) addToast('Export failed: ' + err.message, 'error');
    }
  };

  // ─── Canva-Style Magic Text: Extract Editable Text Layers from PDF or Image ─
  const runMagicText = async () => {
    const page = docPages[currentPageIdx];
    if (!page) return;
    setMagicLoading(true);
    try {
      let extractedLayers = [];
      const sourceBgUrl = page.originalBgDataUrl || page.bgDataUrl;

      // 1. Try instant vector text extraction if this is a native PDF page
      if (editorPdfBytes && page.bgType === 'pdf') {
        const pdf = await pdfjsLib.getDocument({ data: editorPdfBytes.slice(0) }).promise;
        const pdfPage = await pdf.getPage(currentPageIdx + 1);
        const viewport = pdfPage.getViewport({ scale: 1 });
        const textContent = await pdfPage.getTextContent();
        const items = (textContent.items || []).filter(it => it.str && it.str.trim());
        const styles = textContent.styles || {};

        // Prepare offscreen canvas to sample real background & text colors from original page
        let sampleCtx = null;
        let sampleScaleX = 1;
        let sampleScaleY = 1;
        if (sourceBgUrl) {
          await new Promise((res) => {
            const img = new Image();
            img.onload = () => {
              const c = document.createElement('canvas');
              c.width = img.width;
              c.height = img.height;
              sampleCtx = c.getContext('2d', { willReadFrequently: true });
              sampleCtx.drawImage(img, 0, 0);
              sampleScaleX = img.width / page.width;
              sampleScaleY = img.height / page.height;
              res();
            };
            img.onerror = res;
            img.src = sourceBgUrl;
          });
        }

        const rgbToHex = (r, g, b) => '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');

        // Transform every item to top-down viewport coordinates and sort top-to-bottom, left-to-right
        const mapped = items.map(it => {
          const m = pdfjsLib.Util.transform(viewport.transform, it.transform);
          const fontSize = Math.max(8, Math.round(Math.hypot(m[0], m[1])));
          const x = m[4];
          const yTop = m[5] - fontSize * 0.9;
          const w = Math.max(8, (it.width || it.str.length * fontSize * 0.5) * viewport.scale);
          const styleInfo = styles[it.fontName] || {};
          const fontStr = `${it.fontName || ''} ${styleInfo.fontFamily || ''}`.toLowerCase();
          return {
            str: it.str,
            x,
            y: yTop,
            w,
            fontSize,
            bold: fontStr.includes('bold') || fontStr.includes('black') || fontStr.includes('heavy') || fontSize >= 15
          };
        }).sort((a, b) => Math.abs(a.y - b.y) < 4 ? a.x - b.x : a.y - b.y);

        // Group adjacent spans on the same horizontal line (only if gap < 1.8 * fontSize)
        const lines = [];
        for (const it of mapped) {
          const prev = lines[lines.length - 1];
          if (prev && Math.abs(prev.y - it.y) < Math.max(prev.fontSize, it.fontSize) * 0.55) {
            const gap = it.x - (prev.x + prev.w);
            if (gap >= -8 && gap <= Math.max(prev.fontSize, it.fontSize) * 2.0) {
              prev.text += (gap > 2 ? ' ' : '') + it.str;
              prev.w = Math.max(prev.w, it.x + it.w - prev.x);
              prev.fontSize = Math.max(prev.fontSize, it.fontSize);
              prev.bold = prev.bold || it.bold;
              continue;
            }
          }
          lines.push({
            text: it.str,
            x: it.x,
            y: it.y,
            w: it.w,
            h: Math.max(16, it.fontSize * 1.35),
            fontSize: it.fontSize,
            bold: it.bold
          });
        }

        if (lines.length > 0) {
          extractedLayers = lines.map((l, i) => {
            let bgColor = '#ffffff';
            let color = '#0f172a';

            if (sampleCtx) {
              try {
                // Sample 8 perimeter points around the text box and pick median-luminance background color
                const cw = sampleCtx.canvas.width;
                const ch = sampleCtx.canvas.height;
                const clampX = (vx) => Math.max(0, Math.min(cw - 1, Math.round(vx * sampleScaleX)));
                const clampY = (vy) => Math.max(0, Math.min(ch - 1, Math.round(vy * sampleScaleY)));
                const pts = [
                  [l.x - 2, l.y - 2],
                  [l.x + l.w * 0.5, l.y - 2],
                  [l.x + l.w + 2, l.y - 2],
                  [l.x - 2, l.y + l.h * 0.5],
                  [l.x + l.w + 2, l.y + l.h * 0.5],
                  [l.x - 2, l.y + l.h + 2],
                  [l.x + l.w * 0.5, l.y + l.h + 2],
                  [l.x + l.w + 2, l.y + l.h + 2]
                ];
                const bgSamples = pts.map(([px, py]) => {
                  const d = sampleCtx.getImageData(clampX(px), clampY(py), 1, 1).data;
                  return { r: d[0], g: d[1], b: d[2], lum: d[0] * 0.299 + d[1] * 0.587 + d[2] * 0.114 };
                }).sort((a, b) => a.lum - b.lum);
                const bgPxObj = bgSamples[Math.floor(bgSamples.length * 0.65)] || bgSamples[0];
                bgColor = rgbToHex(bgPxObj.r, bgPxObj.g, bgPxObj.b);

                // Sample central band every pixel to find true ink color even on thin fonts
                const bx = Math.max(0, Math.round(l.x * sampleScaleX));
                const by = Math.max(0, Math.round((l.y + l.h * 0.2) * sampleScaleY));
                const bw = Math.max(1, Math.min(cw - bx, Math.round(l.w * sampleScaleX)));
                const bh = Math.max(1, Math.min(ch - by, Math.round(l.h * 0.6 * sampleScaleY)));
                const boxData = sampleCtx.getImageData(bx, by, bw, bh).data;
                let maxDist = 25;
                for (let p = 0; p < boxData.length; p += 4) {
                  const dist = Math.abs(boxData[p] - bgPxObj.r) + Math.abs(boxData[p + 1] - bgPxObj.g) + Math.abs(boxData[p + 2] - bgPxObj.b);
                  if (dist > maxDist) {
                    maxDist = dist;
                    color = rgbToHex(boxData[p], boxData[p + 1], boxData[p + 2]);
                  }
                }
              } catch (e) {}
            }

            return {
              id: `magic_${Date.now()}_${i}`,
              pageIdx: currentPageIdx,
              type: 'text',
              x: Math.max(0, l.x - 2),
              y: Math.max(0, l.y - 2),
              w: Math.min(page.width - Math.max(0, l.x - 2), l.w + 18),
              h: l.h + 4,
              _eraseBox: {
                x: Math.max(0, l.x - 1),
                y: Math.max(0, l.y - 1),
                w: Math.min(page.width - Math.max(0, l.x - 1), l.w + 3),
                h: l.h + 2
              },
              text: l.text,
              fontFamily: 'Helvetica',
              fontSize: l.fontSize,
              bold: l.bold,
              italic: false,
              underline: false,
              strike: false,
              color,
              bgColor,
              opacity: 1,
              shadow: false,
              rotation: 0,
              visible: true
            };
          });
        }
      }

      // 2. Fallback / Image Mode: Send current page image to Gemini Vision /api/magic-text
      if (extractedLayers.length === 0) {
        if (!sourceBgUrl) throw new Error('Load a PDF or image first to run Magic Text.');
        const imgBlob = await fetch(sourceBgUrl).then(r => r.blob());
        const fd = new FormData();
        fd.append('file', imgBlob, 'magic_page.png');
        const res = await axios.post(`${BACKEND_URL}/api/magic-text`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
        const blocks = res.data?.blocks || [];
        if (blocks.length === 0) throw new Error('No editable text detected on this page.');

        // Auto-detect coordinate system: 0..100 (%), 0..1000 (Gemini normalized), or raw image pixels
        const maxX = Math.max(...blocks.map(b => (Number(b.x) || 0) + (Number(b.w) || 0)), 1);
        const maxY = Math.max(...blocks.map(b => (Number(b.y) || 0) + (Number(b.h) || 0)), 1);
        const maxAny = Math.max(maxX, maxY);
        let divX = 100;
        let divY = 100;
        if (maxAny > 105 && maxAny <= 1020) {
          divX = 1000;
          divY = 1000;
        } else if (maxAny > 1020) {
          divX = page.rawWidth || page.width;
          divY = page.rawHeight || page.height;
        }

        extractedLayers = blocks.map((b, i) => {
          const rx = Math.max(0, Math.min(page.width - 20, ((Number(b.x) || 0) / divX) * page.width));
          const ry = Math.max(0, Math.min(page.height - 14, ((Number(b.y) || 0) / divY) * page.height));
          const rw = Math.max(40, Math.min(page.width - rx, ((Number(b.w) || (divX * 0.2)) / divX) * page.width));
          const rh = Math.max(16, Math.min(page.height - ry, ((Number(b.h) || (divY * 0.03)) / divY) * page.height));
          const lineCount = Math.max(1, (b.text || '').split('\n').length);
          const estFont = Math.round((rh / lineCount) * 0.72);
          let fSize = Number(b.fontSize) || estFont || 13;
          if (maxAny > 1020 && page.rawWidth && page.rawWidth > page.width) {
            fSize = Math.round(fSize * (page.width / page.rawWidth));
          }
          fSize = Math.max(8, Math.min(72, fSize || estFont));

          return {
            id: `magic_ai_${Date.now()}_${i}`,
            pageIdx: currentPageIdx,
            type: 'text',
            x: rx,
            y: ry,
            w: Math.min(page.width - rx, rw + 10),
            h: rh,
            _eraseBox: { x: rx, y: ry, w: rw, h: rh },
            text: b.text || '',
            fontFamily: 'Helvetica',
            fontSize: fSize,
            bold: !!b.bold,
            italic: false,
            underline: false,
            strike: false,
            color: b.color || '#0f172a',
            bgColor: b.bgColor || '#ffffff',
            opacity: 1,
            shadow: false,
            rotation: 0,
            visible: true
          };
        });
      }

      // Paint out original flat text onto a clean background copy so moving/editing/deleting Magic Text layers leaves zero ghost text
      if (sourceBgUrl && extractedLayers.length > 0) {
        await new Promise((res) => {
          const img = new Image();
          img.onload = () => {
            const cleanCanvas = document.createElement('canvas');
            cleanCanvas.width = img.width;
            cleanCanvas.height = img.height;
            const ctx = cleanCanvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            const sx = img.width / page.width;
            const sy = img.height / page.height;
            extractedLayers.forEach(l => {
              const eb = l._eraseBox || l;
              ctx.fillStyle = l.bgColor && l.bgColor !== 'transparent' ? l.bgColor : '#ffffff';
              ctx.fillRect(eb.x * sx, eb.y * sy, eb.w * sx, eb.h * sy);
            });
            const cleanedUrl = cleanCanvas.toDataURL('image/png');
            setDocPages(prev => prev.map((pg, idx) => idx === currentPageIdx ? { ...pg, originalBgDataUrl: pg.originalBgDataUrl || pg.bgDataUrl, bgDataUrl: cleanedUrl, magicCleaned: true } : pg));
            res();
          };
          img.onerror = res;
          img.src = sourceBgUrl;
        });
        extractedLayers = extractedLayers.map(({ _eraseBox, ...l }) => ({ ...l, bgColor: 'transparent', textAlign: 'left', lineHeight: 1.3, letterSpacing: 0 }));
      }

      setElements(prev => [
        ...prev.filter(e => !(e.pageIdx === currentPageIdx && e.id.startsWith('magic_'))),
        ...extractedLayers
      ]);
      if (extractedLayers[0]) setSelectedId(extractedLayers[0].id);
      setEditorTool('select');
      if (addToast) addToast(`Magic Text created ${extractedLayers.length} independent editable layers!`, 'success');
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Magic Text failed.';
      if (addToast) addToast(msg, 'error');
    } finally {
      setMagicLoading(false);
    }
  };

  // Export current page as PNG / JPG
  const exportCurrentPageImage = async (fmt = 'png') => {
    const page = docPages[currentPageIdx];
    const canvas = document.createElement('canvas');
    canvas.width = page.width * 2;
    canvas.height = page.height * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    if (page.bgColor !== 'transparent' || fmt === 'jpg') {
      ctx.fillStyle = page.bgColor && page.bgColor !== 'transparent' ? page.bgColor : '#ffffff';
      ctx.fillRect(0, 0, page.width, page.height);
    }

    if (page.bgDataUrl) {
      await new Promise((res) => {
        const img = new Image();
        img.onload = () => { ctx.drawImage(img, 0, 0, page.width, page.height); res(); };
        img.src = page.bgDataUrl;
      });
    }

    const pageEls = elements.filter(el => el.pageIdx === currentPageIdx && el.visible !== false);
    for (const el of pageEls) {
      ctx.save();
      ctx.globalAlpha = el.opacity ?? 1;
      if (el.type === 'text') {
        if (el.bgColor && el.bgColor !== 'transparent') {
          ctx.fillStyle = el.bgColor;
          ctx.fillRect(el.x, el.y, el.w, el.h);
        }
        ctx.font = `${el.italic ? 'italic ' : ''}${el.bold ? 'bold ' : ''}${el.fontSize || 16}px ${el.fontFamily || 'Helvetica'}`;
        ctx.fillStyle = el.color || '#0f172a';
        (el.text || '').split('\n').forEach((line, i) => {
          ctx.fillText(line, el.x, el.y + (el.fontSize || 16) + i * (el.fontSize || 16) * 1.3);
        });
      } else if (el.type === 'rect') {
        if (el.fillColor && el.fillColor !== 'transparent') { ctx.fillStyle = el.fillColor; ctx.fillRect(el.x, el.y, el.w, el.h); }
        if (el.strokeWidth) { ctx.strokeStyle = el.strokeColor || '#06b6d4'; ctx.lineWidth = el.strokeWidth; ctx.strokeRect(el.x, el.y, el.w, el.h); }
      } else if (el.type === 'circle') {
        ctx.beginPath();
        ctx.ellipse(el.x + el.w / 2, el.y + el.h / 2, el.w / 2, el.h / 2, 0, 0, Math.PI * 2);
        if (el.fillColor && el.fillColor !== 'transparent') { ctx.fillStyle = el.fillColor; ctx.fill(); }
        if (el.strokeWidth) { ctx.strokeStyle = el.strokeColor || '#06b6d4'; ctx.lineWidth = el.strokeWidth; ctx.stroke(); }
      } else if (el.type === 'path' && el.points?.length > 1) {
        ctx.beginPath();
        ctx.strokeStyle = el.strokeColor || '#06b6d4';
        ctx.lineWidth = el.strokeWidth || 2;
        ctx.lineCap = 'round';
        ctx.moveTo(el.x + el.points[0].x, el.y + el.points[0].y);
        el.points.forEach(p => ctx.lineTo(el.x + p.x, el.y + p.y));
        ctx.stroke();
      } else if (el.type === 'image' && el.imgDataUrl) {
        await new Promise((res) => {
          const img = new Image();
          img.onload = () => { ctx.drawImage(img, el.x, el.y, el.w, el.h); res(); };
          img.src = el.imgDataUrl;
        });
      }
      ctx.restore();
    }

    const mime = fmt === 'jpg' ? 'image/jpeg' : 'image/png';
    const url = canvas.toDataURL(mime, 0.95);
    const a = document.createElement('a');
    a.href = url;
    a.download = `edited_page_${currentPageIdx + 1}.${fmt}`;
    a.click();
    if (addToast) addToast(`Exported page as ${fmt.toUpperCase()}`, 'success');
  };

  const [isDragging, setIsDragging] = useState(false);

  const selectedEl = elements.find(e => e.id === selectedId);
  const currentPage = docPages[currentPageIdx] || docPages[0];
  const currentPageElements = elements.filter(e => e.pageIdx === currentPageIdx);
  const currentSubLabel = (TOOLS_BY_CATEGORY[category] || []).find(t => t.id === activeSubTool)?.label || activeSubTool;

  return (
    <div className="container animate-fade-in pdf-suite-root" style={{ maxWidth: category === 'edit' ? '1440px' : '1160px', margin: '0 auto', padding: '24px 20px 60px 20px' }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px', flexWrap: 'wrap', gap: '14px', padding: '18px 22px', borderRadius: '18px', background: 'linear-gradient(135deg, rgba(6,182,212,0.08), rgba(139,92,246,0.06))', border: '1px solid var(--border-color)' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
            <span className="badge" style={{ fontSize: '10.5px', padding: '3px 10px' }}>ALL-IN-ONE PDF STUDIO</span>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>100% Free • No Watermark • Privacy-First</span>
          </div>
          <h1 style={{ fontSize: '26px', fontWeight: '800', margin: 0, letterSpacing: '-0.4px' }}>PDF Suite & Document Studio</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
            Organize, Optimize, Convert, Edit (PDF, Image, Text, CSV), Sign, Secure & AI Intelligence
          </p>
        </div>
        <button
          onClick={() => { setView('dashboard'); setActiveTool(null); }}
          className="btn btn-secondary"
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 16px', fontSize: '13px', borderRadius: '12px' }}
        >
          <FiArrowLeft size={14} /> Back to Dashboard
        </button>
      </div>

      {/* Category Tabs */}
      <div style={{
        display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px',
        padding: '8px', borderRadius: '16px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)'
      }}>
        {CATEGORIES.map(cat => {
          const Icon = cat.icon;
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => handleCategorySwitch(cat.id)}
              style={{
                flex: '1 1 auto', justifyContent: 'center',
                display: 'flex', alignItems: 'center', gap: '7px',
                padding: '10px 14px', borderRadius: '11px', fontSize: '13px', fontWeight: '700',
                border: active ? '1px solid var(--accent-color)' : '1px solid transparent',
                background: active ? 'var(--primary-gradient)' : 'transparent',
                color: active ? '#fff' : 'var(--text-muted)', cursor: 'pointer',
                transition: 'all 0.2s ease',
                boxShadow: active ? '0 4px 14px rgba(6, 182, 212, 0.28)' : 'none'
              }}
            >
              <Icon size={15} /> {cat.label}
            </button>
          );
        })}
      </div>

      {/* Sub-Tool Pills (for non-editor categories) */}
      {category !== 'edit' && (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '24px' }}>
          {(TOOLS_BY_CATEGORY[category] || []).map(sub => {
            const active = activeSubTool === sub.id;
            return (
              <button
                key={sub.id}
                onClick={() => handleSubToolSwitch(sub.id)}
                style={{
                  padding: '7px 14px', borderRadius: '20px', fontSize: '12.5px', fontWeight: '600',
                  border: active ? '1px solid var(--accent-color)' : '1px solid var(--border-color)',
                  background: active ? 'rgba(6, 182, 212, 0.14)' : 'var(--bg-grid)',
                  color: active ? 'var(--accent-color)' : 'var(--text-muted)', cursor: 'pointer'
                }}
              >
                {sub.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ─── MODE A: EDIT STUDIO (CANVA / SEJDA-STYLE DOCUMENT EDITOR) ─────── */}
      {category === 'edit' ? (
        <div className="glass-panel" style={{ borderRadius: '20px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
          {/* Studio Top Action Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', padding: '12px 16px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-grid)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <input ref={editorUploadRef} type="file" accept=".pdf,image/*,.txt,.csv" style={{ display: 'none' }} onChange={handleLoadIntoEditor} />
              <button className="btn btn-secondary" onClick={() => editorUploadRef.current.click()} style={{ padding: '7px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FiUploadCloud /> Open PDF / Img / TXT / CSV
              </button>
              <button className="btn btn-secondary" onClick={() => setShowBlankModal(true)} style={{ padding: '7px 10px', fontSize: '12px' }}>
                + Custom Blank Page
              </button>
              <button
                className="btn btn-primary"
                disabled={magicLoading}
                onClick={runMagicText}
                style={{ padding: '7px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '5px', background: 'linear-gradient(135deg, #8b5cf6, #ec4899)' }}
                title="Analyze document/image and turn text into live editable Canva-style Magic Layers"
              >
                <FiCpu size={14} /> {magicLoading ? 'Analyzing...' : 'Magic Text'}
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '6px' }}>
                <button className="btn btn-secondary" onClick={() => setCurrentPageIdx(i => Math.max(0, i - 1))} style={{ padding: '5px 9px', fontSize: '12px' }}>‹</button>
                <span style={{ fontSize: '12px', fontWeight: '700' }}>Page {currentPageIdx + 1}/{docPages.length}</span>
                <button className="btn btn-secondary" onClick={() => setCurrentPageIdx(i => Math.min(docPages.length - 1, i + 1))} style={{ padding: '5px 9px', fontSize: '12px' }}>›</button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '6px' }}>
                <button className="btn btn-secondary" onClick={() => setZoom(z => Math.max(0.4, +(z - 0.15).toFixed(2)))} style={{ padding: '5px 8px' }}><FiZoomOut size={14} /></button>
                <span style={{ fontSize: '12px', minWidth: '42px', textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
                <button className="btn btn-secondary" onClick={() => setZoom(z => Math.min(2.5, +(z + 0.15).toFixed(2)))} style={{ padding: '5px 8px' }}><FiZoomIn size={14} /></button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '6px' }}>
                <button
                  className="btn btn-secondary"
                  onClick={() => setStudioPrefs(p => ({ ...p, showGrid: !p.showGrid }))}
                  title="Toggle Grid Overlay"
                  style={{ padding: '5px 8px', fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px', background: studioPrefs.showGrid ? 'rgba(6,182,212,0.18)' : undefined, borderColor: studioPrefs.showGrid ? '#06b6d4' : undefined }}
                >
                  <FiGrid size={13} /> Grid
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => setStudioPrefs(p => ({ ...p, showGuides: !p.showGuides }))}
                  title="Toggle Reference Guides & Safe Margins"
                  style={{ padding: '5px 8px', fontSize: '11.5px', background: studioPrefs.showGuides ? 'rgba(6,182,212,0.18)' : undefined, borderColor: studioPrefs.showGuides ? '#06b6d4' : undefined }}
                >
                  Guides
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => setStudioPrefs(p => ({ ...p, snapToGrid: !p.snapToGrid }))}
                  title="Snap Elements to Grid"
                  style={{ padding: '5px 8px', fontSize: '11.5px', background: studioPrefs.snapToGrid ? 'rgba(16,185,129,0.18)' : undefined, borderColor: studioPrefs.snapToGrid ? '#10b981' : undefined }}
                >
                  Snap
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowPrefsModal(true)}
                  title="Studio Preferences"
                  style={{ padding: '5px 8px', fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <FiSettings size={13} /> Prefs
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={handleUndo}
                  disabled={historyPast.length === 0}
                  title="Undo (Ctrl+Z)"
                  style={{ padding: '5px 8px', fontSize: '11.5px', opacity: historyPast.length === 0 ? 0.45 : 1 }}
                >
                  <FiRotateCcw size={13} />
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={handleRedo}
                  disabled={historyFuture.length === 0}
                  title="Redo (Ctrl+Y)"
                  style={{ padding: '5px 8px', fontSize: '11.5px', opacity: historyFuture.length === 0 ? 0.45 : 1 }}
                >
                  <FiRotateCw size={13} />
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => setShowShortcutsModal(true)}
                  title="Keyboard Shortcuts (?)"
                  style={{ padding: '5px 8px', fontSize: '11.5px', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <FiHelpCircle size={13} /> Keys
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={() => exportCurrentPageImage('png')} style={{ padding: '7px 12px', fontSize: '12px' }}>Export PNG</button>
              <button className="btn btn-secondary" onClick={() => exportCurrentPageImage('jpg')} style={{ padding: '7px 12px', fontSize: '12px' }}>Export JPG</button>
              <button className="btn btn-primary" onClick={exportEditedPdf} style={{ padding: '7px 14px', fontSize: '12.5px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FiDownload /> Export PDF
              </button>
            </div>
          </div>

          {/* Studio 3-Column Workspace */}
          <div style={{ display: 'grid', gridTemplateColumns: '116px 1fr 300px', minHeight: '640px' }} className="studio-grid">
            {/* Left Tool Dock (2-column compact grid) */}
            <div style={{ borderRight: '1px solid var(--border-color)', padding: '10px 6px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '5px', alignContent: 'start', background: 'var(--bg-grid)' }}>
              {[
                { id: 'select', label: 'Select', key: 'V', icon: FiMove },
                { id: 'text', label: 'Text', key: 'T', icon: FiType },
                { id: 'rect', label: 'Box', key: 'R', icon: FiSquare },
                { id: 'circle', label: 'Circle', key: 'O', icon: FiCircle },
                { id: 'line', label: 'Line', key: 'L', icon: FiScissors },
                { id: 'draw', label: 'Draw', key: 'B', icon: FiEdit3 },
                { id: 'highlight', label: 'Annotate', key: 'H', icon: FiDroplet },
                { id: 'eraser', label: 'Eraser', key: 'E', icon: FiDelete },
                { id: 'retouch', label: 'Retouch', key: 'U', icon: FiZap },
                { id: 'spot-hide', label: 'SpotHide', key: 'J', icon: FiTarget },
                { id: 'redact', label: 'Redact', key: 'X', icon: FiEyeOff },
                { id: 'form-text', label: 'Form', key: 'F', icon: FiFileText },
                { id: 'form-check', label: 'Check', key: 'K', icon: FiCheckSquare }
              ].map(t => {
                const Icon = t.icon;
                const active = editorTool === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setEditorTool(t.id)}
                    title={`${t.label} (${t.key})`}
                    style={{
                      position: 'relative',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                      padding: '8px 4px', borderRadius: '10px', fontSize: '10px', fontWeight: '700',
                      border: active ? '1px solid var(--accent-color)' : '1px solid transparent',
                      background: active ? 'rgba(6, 182, 212, 0.18)' : 'transparent',
                      color: active ? 'var(--accent-color)' : 'var(--text-muted)', cursor: 'pointer'
                    }}
                  >
                    <span style={{ position: 'absolute', top: 3, right: 4, fontSize: '8.5px', opacity: 0.65 }}>{t.key}</span>
                    <Icon size={16} />
                    <span>{t.label}</span>
                  </button>
                );
              })}

              <input ref={insertImageRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleInsertImage} />
              <button onClick={() => insertImageRef.current.click()} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', padding: '8px 4px', borderRadius: '10px', fontSize: '10px', fontWeight: '700', border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <FiImage size={16} /><span>Image</span>
              </button>

              <button onClick={() => setShowSignModal(true)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', padding: '8px 4px', borderRadius: '10px', fontSize: '10px', fontWeight: '700', border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <FiEdit3 size={16} /><span>Sign</span>
              </button>

              <input ref={attachFileRef} type="file" style={{ display: 'none' }} onChange={handleAttachFile} />
              <button onClick={() => attachFileRef.current.click()} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px', padding: '8px 4px', borderRadius: '10px', fontSize: '10px', fontWeight: '700', border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <FiPaperclip size={16} /><span>Attach</span>
              </button>
            </div>

            {/* Center Interactive Document Canvas */}
            <div style={{ overflow: 'auto', padding: '24px', background: '#0b1120', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
              <div
                ref={stageRef}
                data-bg="1"
                onMouseDown={handleStageMouseDown}
                onMouseMove={handleStageMouseMove}
                onMouseUp={handleStageMouseUp}
                onMouseLeave={() => setBrushCursor(null)}
                style={{
                  position: 'relative',
                  width: currentPage.width * zoom,
                  height: currentPage.height * zoom,
                  background: currentPage.bgColor === 'transparent'
                    ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #f8fafc 0% 50%) 50% / 16px 16px'
                    : (currentPage.bgColor || '#ffffff'),
                  boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
                  cursor: editorTool === 'select' ? 'default' : 'crosshair',
                  userSelect: 'none',
                  overflow: 'hidden'
                }}
              >
                {currentPage.bgDataUrl && (
                  <img
                    src={currentPage.bgDataUrl}
                    alt="Document Page"
                    data-bg="1"
                    draggable={false}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill', pointerEvents: 'none' }}
                  />
                )}

                {/* Grid Overlay */}
                {studioPrefs.showGrid && (
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      pointerEvents: 'none',
                      backgroundImage: `linear-gradient(to right, rgba(6,182,212,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(6,182,212,0.18) 1px, transparent 1px)`,
                      backgroundSize: `${(studioPrefs.gridSize || 20) * zoom}px ${(studioPrefs.gridSize || 20) * zoom}px`,
                      zIndex: 1
                    }}
                  />
                )}

                {/* Reference Guides & Safe Margins */}
                {studioPrefs.showGuides && (
                  <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 2 }}>
                    <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, borderLeft: '1px dashed rgba(244,63,94,0.55)' }} />
                    <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, borderTop: '1px dashed rgba(244,63,94,0.55)' }} />
                    <div
                      style={{
                        position: 'absolute',
                        left: (studioPrefs.marginPx || 36) * zoom,
                        right: (studioPrefs.marginPx || 36) * zoom,
                        top: (studioPrefs.marginPx || 36) * zoom,
                        bottom: (studioPrefs.marginPx || 36) * zoom,
                        border: '1px dashed rgba(59,130,246,0.55)'
                      }}
                    />
                  </div>
                )}

                {/* Watermark Preview */}
                {watermarkCfg.enabled && (
                  <div style={{
                    position: 'absolute', left: '50%', top: '50%',
                    transform: `translate(-50%, -50%) rotate(${watermarkCfg.rotation}deg)`,
                    fontSize: `${44 * zoom}px`, fontWeight: '800', color: watermarkCfg.color,
                    opacity: watermarkCfg.opacity, pointerEvents: 'none', whiteSpace: 'nowrap'
                  }}>
                    {watermarkCfg.text}
                  </div>
                )}

                {/* Rendered Elements on Current Page */}
                {currentPageElements.map(el => {
                  if (el.visible === false) return null;
                  const isSel = el.id === selectedId;
                  const isHov = el.id === hoveredId && !isSel;
                  const isEditing = editingTextId === el.id;
                  return (
                    <div
                      key={el.id}
                      onMouseEnter={() => setHoveredId(el.id)}
                      onMouseLeave={() => setHoveredId(h => h === el.id ? null : h)}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setSelectedId(el.id);
                        if (editorTool === 'select') {
                          pushHistory();
                          const pt = getStageCoords(e);
                          dragStateRef.current = { id: el.id, startX: pt.x, startY: pt.y, origX: el.x, origY: el.y, mode: 'move' };
                        }
                      }}
                      style={{
                        position: 'absolute',
                        left: el.x * zoom,
                        top: el.y * zoom,
                        width: el.w * zoom,
                        height: el.type === 'text' ? 'auto' : el.h * zoom,
                        minHeight: el.h * zoom,
                        zIndex: isEditing ? 30 : isSel ? 20 : 10,
                        opacity: el.opacity ?? 1,
                        transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
                        outline: isEditing
                          ? '2px solid #ec4899'
                          : isSel
                            ? '2px solid #06b6d4'
                            : isHov
                              ? '1.5px dashed rgba(6,182,212,0.8)'
                              : 'none',
                        boxShadow: isEditing
                          ? '0 0 0 4px rgba(236,72,153,0.22)'
                          : isSel
                            ? '0 0 0 3px rgba(6,182,212,0.16)'
                            : 'none',
                        background: isHov && (!el.bgColor || el.bgColor === 'transparent')
                          ? 'rgba(6,182,212,0.06)'
                          : undefined,
                        cursor: editorTool === 'select' ? 'move' : 'inherit',
                        pointerEvents: ['eraser', 'retouch', 'spot-hide', 'draw', 'highlight'].includes(editorTool) ? 'none' : 'auto',
                        transition: 'outline 0.08s ease, box-shadow 0.08s ease'
                      }}
                    >
                      {/* Active / Editing Badge (Canva / Photopea style) */}
                      {(isSel || isEditing) && (
                        <div
                          style={{
                            position: 'absolute',
                            top: -21,
                            left: 0,
                            padding: '1px 7px',
                            borderRadius: '4px',
                            fontSize: '9.5px',
                            fontWeight: '800',
                            letterSpacing: '0.3px',
                            color: '#ffffff',
                            background: isEditing ? '#ec4899' : '#06b6d4',
                            whiteSpace: 'nowrap',
                            pointerEvents: 'none',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.25)'
                          }}
                        >
                          {isEditing ? 'EDITING TEXT' : `${el.type.toUpperCase()} • ${Math.round(el.w)}×${Math.round(el.h)}`}
                        </div>
                      )}
                      {el.type === 'text' && (
                        editingTextId === el.id ? (
                          <textarea
                            autoFocus
                            rows={Math.max(1, (el.text || '').split('\n').length)}
                            value={el.text}
                            onChange={e => setElements(prev => prev.map(x => x.id === el.id ? { ...x, text: e.target.value } : x))}
                            onBlur={() => setEditingTextId(null)}
                            onMouseDown={e => e.stopPropagation()}
                            style={{
                              width: '100%', minHeight: el.h * zoom, resize: 'none', border: '1px solid #06b6d4', outline: 'none',
                              fontFamily: el.fontFamily, fontSize: (el.fontSize || 16) * zoom,
                              fontWeight: el.bold ? 'bold' : 'normal',
                              fontStyle: el.italic ? 'italic' : 'normal',
                              textAlign: el.textAlign || 'left',
                              letterSpacing: el.letterSpacing ? `${el.letterSpacing * zoom}px` : undefined,
                              color: el.color, backgroundColor: el.bgColor === 'transparent' ? '#ffffff' : el.bgColor,
                              lineHeight: el.lineHeight || 1.3, padding: '2px'
                            }}
                          />
                        ) : (
                          <div
                            onDoubleClick={(e) => { e.stopPropagation(); setSelectedId(el.id); setEditingTextId(el.id); }}
                            title="Double-click to edit text inline"
                            style={{
                              width: '100%', height: '100%',
                              fontFamily: el.fontFamily, fontSize: (el.fontSize || 16) * zoom,
                              fontWeight: el.bold ? 'bold' : 'normal',
                              fontStyle: el.italic ? 'italic' : 'normal',
                              textAlign: el.textAlign || 'left',
                              letterSpacing: el.letterSpacing ? `${el.letterSpacing * zoom}px` : undefined,
                              textDecoration: `${el.underline ? 'underline' : ''} ${el.strike ? 'line-through' : ''}`.trim(),
                              color: el.color, backgroundColor: el.bgColor,
                              textShadow: el.shadow ? '2px 2px 4px rgba(0,0,0,0.35)' : 'none',
                              whiteSpace: 'pre-wrap', lineHeight: el.lineHeight || 1.3, padding: '2px'
                            }}
                          >
                            {el.text}
                          </div>
                        )
                      )}

                      {el.type === 'rect' && (
                        <div style={{ width: '100%', height: '100%', background: el.fillColor, border: `${(el.strokeWidth ?? 2) * zoom}px solid ${el.strokeColor}` }} />
                      )}

                      {el.type === 'circle' && (
                        <div style={{ width: '100%', height: '100%', borderRadius: '50%', background: el.fillColor, border: `${(el.strokeWidth ?? 2) * zoom}px solid ${el.strokeColor}` }} />
                      )}

                      {(el.type === 'line' || el.type === 'arrow') && (
                        <svg width="100%" height="100%" viewBox={`0 0 ${el.w} ${el.h}`}>
                          <line x1="0" y1={el.h / 2} x2={el.w - (el.type === 'arrow' ? 10 : 0)} y2={el.h / 2} stroke={el.strokeColor} strokeWidth={el.strokeWidth || 2} />
                          {el.type === 'arrow' && <polygon points={`${el.w},${el.h / 2} ${el.w - 12},${el.h / 2 - 6} ${el.w - 12},${el.h / 2 + 6}`} fill={el.strokeColor} />}
                        </svg>
                      )}

                      {el.type === 'path' && el.points && (
                        <svg width="100%" height="100%" viewBox={`0 0 ${el.w} ${el.h}`} style={{ overflow: 'visible' }}>
                          <polyline
                            fill="none"
                            stroke={el.strokeColor}
                            strokeWidth={el.strokeWidth || 2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={el.points.map(p => `${p.x},${p.y}`).join(' ')}
                          />
                        </svg>
                      )}

                      {el.type === 'image' && (
                        <img src={el.imgDataUrl} alt="Inserted" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                      )}

                      {el.type === 'form-text' && (
                        <div style={{ width: '100%', height: '100%', border: '1px solid #3b82f6', background: 'rgba(59,130,246,0.08)', color: '#1e3a8a', fontSize: 12 * zoom, padding: '4px 8px', display: 'flex', alignItems: 'center' }}>
                          [Form Field: {el.text}]
                        </div>
                      )}

                      {el.type === 'form-check' && (
                        <div style={{ width: '100%', height: '100%', border: '2px solid #3b82f6', background: 'rgba(59,130,246,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1d4ed8', fontWeight: 'bold' }}>✓</div>
                      )}

                      {/* 4-Corner Resize Handles (Canva / Photopea style) */}
                      {isSel && (
                        <>
                          {[
                            { mode: 'resize-tl', style: { left: -5, top: -5, cursor: 'nwse-resize' } },
                            { mode: 'resize-tr', style: { right: -5, top: -5, cursor: 'nesw-resize' } },
                            { mode: 'resize-bl', style: { left: -5, bottom: -5, cursor: 'nesw-resize' } },
                            { mode: 'resize-br', style: { right: -5, bottom: -5, cursor: 'nwse-resize' } }
                          ].map(h => (
                            <div
                              key={h.mode}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                pushHistory();
                                const pt = getStageCoords(e);
                                dragStateRef.current = { id: el.id, startX: pt.x, startY: pt.y, origX: el.x, origY: el.y, origW: el.w, origH: el.h, mode: h.mode };
                              }}
                              style={{ position: 'absolute', width: 10, height: 10, background: '#ffffff', border: '2px solid #06b6d4', borderRadius: '2px', ...h.style }}
                            />
                          ))}
                        </>
                      )}
                    </div>
                  );
                })}

                {/* Live Freehand Stroke Preview */}
                {liveDrawPoints && liveDrawPoints.length > 1 && (
                  <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 35 }} viewBox={`0 0 ${currentPage.width} ${currentPage.height}`}>
                    <polyline
                      fill="none"
                      stroke={editorTool === 'eraser' ? '#f43f5e' : editorTool === 'retouch' ? '#a855f7' : drawColor}
                      strokeWidth={editorTool === 'highlight' ? Math.max(12, drawSize * 3) : (editorTool === 'eraser' || editorTool === 'retouch') ? retouchSize : drawSize}
                      strokeOpacity={editorTool === 'highlight' ? 0.35 : (editorTool === 'eraser' || editorTool === 'retouch') ? 0.45 : 1}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={liveDrawPoints.map(p => `${p.x},${p.y}`).join(' ')}
                    />
                  </svg>
                )}

                {/* Spot Hider Drag Box Preview */}
                {spotBox && spotBox.w > 2 && spotBox.h > 2 && (
                  <div
                    style={{
                      position: 'absolute',
                      left: spotBox.x * zoom,
                      top: spotBox.y * zoom,
                      width: spotBox.w * zoom,
                      height: spotBox.h * zoom,
                      border: '2px dashed #10b981',
                      background: 'rgba(16,185,129,0.18)',
                      pointerEvents: 'none',
                      zIndex: 36
                    }}
                  />
                )}

                {/* Live Eraser / Retouch / Spot Brush Cursor */}
                {brushCursor && ['eraser', 'retouch', 'spot-hide'].includes(editorTool) && !spotBox?.w && (
                  <div
                    style={{
                      position: 'absolute',
                      left: (brushCursor.x - retouchSize / 2) * zoom,
                      top: (brushCursor.y - retouchSize / 2) * zoom,
                      width: retouchSize * zoom,
                      height: retouchSize * zoom,
                      borderRadius: '50%',
                      border: `2px solid ${editorTool === 'eraser' ? '#f43f5e' : editorTool === 'retouch' ? '#a855f7' : '#10b981'}`,
                      background: 'rgba(255,255,255,0.15)',
                      pointerEvents: 'none',
                      zIndex: 40
                    }}
                  />
                )}
              </div>
            </div>

            {/* Right Properties, Effects, Watermark/PageNumbers/Crop & Layers Panel */}
            <div style={{ borderLeft: '1px solid var(--border-color)', padding: '14px', overflowY: 'auto', maxHeight: '700px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Brush / Draw / Eraser / Retouch / Spot Hider Controls */}
              {(editorTool === 'draw' || editorTool === 'highlight') && (
                <div style={{ padding: '10px', borderRadius: '10px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)' }}>
                  <div style={{ fontSize: '12px', fontWeight: '800', marginBottom: '8px' }}>Brush / Highlighter</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <span style={{ fontSize: '11px' }}>Color:</span>
                    <input type="color" value={drawColor} onChange={e => setDrawColor(e.target.value)} />
                    <span style={{ fontSize: '11px' }}>Size: {drawSize}px</span>
                  </div>
                  <input type="range" min="1" max="24" value={drawSize} onChange={e => setDrawSize(Number(e.target.value))} style={{ width: '100%' }} />
                </div>
              )}

              {['eraser', 'retouch', 'spot-hide'].includes(editorTool) && (
                <div style={{ padding: '10px', borderRadius: '10px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: '800' }}>
                    {editorTool === 'eraser' ? 'Eraser Tool (E)' : editorTool === 'retouch' ? 'Retouch / Heal Brush (U)' : 'Spot Hider / Patch (J)'}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {editorTool === 'eraser'
                      ? 'Brush over stray marks or text remnants to erase them cleanly.'
                      : editorTool === 'retouch'
                        ? 'Brush over blemishes or remnants to blend smoothly with surrounding pixels.'
                        : 'Click a spot or drag a box over leftover text/artifacts to hide seamlessly.'}
                  </div>
                  <div style={{ fontSize: '11px' }}>Brush / Spot Size: {retouchSize}px</div>
                  <input type="range" min="4" max="70" value={retouchSize} onChange={e => setRetouchSize(Number(e.target.value))} style={{ width: '100%' }} />
                  {editorTool === 'eraser' && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px' }}>
                      <span>Erase Fill:</span>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <button
                          className="btn btn-secondary"
                          onClick={() => setEraserColor('auto')}
                          style={{ fontSize: '10px', padding: '2px 7px', borderColor: eraserColor === 'auto' ? 'var(--accent-color)' : undefined }}
                        >
                          Auto
                        </button>
                        <input type="color" value={eraserColor === 'auto' ? '#ffffff' : eraserColor} onChange={e => setEraserColor(e.target.value)} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Selected Element Inspector */}
              {selectedEl ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '12px', fontWeight: '800', textTransform: 'uppercase' }}>{selectedEl.type} Properties</span>
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <button onClick={duplicateSelected} title="Duplicate (Ctrl+D)" style={{ background: 'none', border: 'none', color: 'var(--accent-color)', cursor: 'pointer' }}><FiCopy /></button>
                      <button onClick={deleteSelected} title="Delete (Del)" style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}><FiTrash2 /></button>
                    </div>
                  </div>

                  {selectedEl.type === 'text' && (
                    <>
                      <textarea rows={3} value={selectedEl.text} onChange={e => updateSelected({ text: e.target.value })} style={{ width: '100%', padding: '6px', fontSize: '12px' }} />
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 64px', gap: '6px' }}>
                        <select value={selectedEl.fontFamily} onChange={e => updateSelected({ fontFamily: e.target.value })} style={{ fontSize: '11.5px', padding: '5px' }}>
                          {FONT_OPTIONS.map(f => <option key={f} value={f}>{f}</option>)}
                        </select>
                        <input type="number" min="8" max="96" value={selectedEl.fontSize} onChange={e => updateSelected({ fontSize: Number(e.target.value) })} style={{ fontSize: '12px', padding: '5px' }} />
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button onClick={() => updateSelected({ bold: !selectedEl.bold })} className="btn btn-secondary" style={{ flex: 1, padding: '5px', background: selectedEl.bold ? 'var(--accent-color)' : undefined, color: selectedEl.bold ? '#fff' : undefined }}><FiBold /></button>
                        <button onClick={() => updateSelected({ italic: !selectedEl.italic })} className="btn btn-secondary" style={{ flex: 1, padding: '5px', background: selectedEl.italic ? 'var(--accent-color)' : undefined, color: selectedEl.italic ? '#fff' : undefined }}><FiItalic /></button>
                        <button onClick={() => updateSelected({ underline: !selectedEl.underline })} className="btn btn-secondary" style={{ flex: 1, padding: '5px', background: selectedEl.underline ? 'var(--accent-color)' : undefined, color: selectedEl.underline ? '#fff' : undefined }}><FiUnderline /></button>
                        <button onClick={() => updateSelected({ strike: !selectedEl.strike })} className="btn btn-secondary" style={{ flex: 1, padding: '5px', fontSize: '11px', background: selectedEl.strike ? 'var(--accent-color)' : undefined, color: selectedEl.strike ? '#fff' : undefined }}>S̶</button>
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        {[
                          { id: 'left', icon: FiAlignLeft, title: 'Align Left' },
                          { id: 'center', icon: FiAlignCenter, title: 'Align Center' },
                          { id: 'right', icon: FiAlignRight, title: 'Align Right' },
                          { id: 'justify', icon: FiAlignJustify, title: 'Justify' }
                        ].map(a => {
                          const Icon = a.icon;
                          const active = (selectedEl.textAlign || 'left') === a.id;
                          return (
                            <button key={a.id} title={a.title} onClick={() => updateSelected({ textAlign: a.id })} className="btn btn-secondary" style={{ flex: 1, padding: '5px', background: active ? 'var(--accent-color)' : undefined, color: active ? '#fff' : undefined }}>
                              <Icon size={13} />
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                        <div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Line Height ({selectedEl.lineHeight || 1.3})</div>
                          <input type="number" step="0.1" min="0.8" max="3" value={selectedEl.lineHeight || 1.3} onChange={e => updateSelected({ lineHeight: Number(e.target.value) })} style={{ width: '100%', fontSize: '11px', padding: '4px' }} />
                        </div>
                        <div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Letter Spacing (px)</div>
                          <input type="number" step="0.5" min="-2" max="20" value={selectedEl.letterSpacing || 0} onChange={e => updateSelected({ letterSpacing: Number(e.target.value) })} style={{ width: '100%', fontSize: '11px', padding: '4px' }} />
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '4px' }}>Text Color & Custom Picker</div>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }}>
                          {COLOR_SWATCHES.map(c => (
                            <button key={c} onClick={() => updateSelected({ color: c })} style={{ width: 18, height: 18, borderRadius: '50%', background: c, border: selectedEl.color === c ? '2px solid #06b6d4' : '1px solid #475569', cursor: 'pointer' }} />
                          ))}
                          <input type="color" value={selectedEl.color} onChange={e => updateSelected({ color: e.target.value })} title="Custom Text Color" />
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px' }}>
                        <span>Highlight BG:</span>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <input type="color" value={selectedEl.bgColor === 'transparent' ? '#ffff00' : selectedEl.bgColor} onChange={e => updateSelected({ bgColor: e.target.value })} />
                          <button onClick={() => updateSelected({ bgColor: 'transparent' })} style={{ fontSize: '10px', padding: '2px 6px' }}>Clear</button>
                        </div>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px' }}>
                        <input type="checkbox" checked={!!selectedEl.shadow} onChange={e => updateSelected({ shadow: e.target.checked })} /> Drop Shadow Effect
                      </label>
                    </>
                  )}

                  {['rect', 'circle', 'line', 'arrow', 'path'].includes(selectedEl.type) && (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                        <span>Fill:</span>
                        <input type="color" value={selectedEl.fillColor?.startsWith('#') ? selectedEl.fillColor : '#06b6d4'} onChange={e => updateSelected({ fillColor: e.target.value })} />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                        <span>Stroke:</span>
                        <input type="color" value={selectedEl.strokeColor || '#06b6d4'} onChange={e => updateSelected({ strokeColor: e.target.value })} />
                      </div>
                      <div style={{ fontSize: '11px' }}>Stroke Width: {selectedEl.strokeWidth}px</div>
                      <input type="range" min="0" max="20" value={selectedEl.strokeWidth ?? 2} onChange={e => updateSelected({ strokeWidth: Number(e.target.value) })} />
                    </>
                  )}

                  <div style={{ fontSize: '11px' }}>Opacity: {Math.round((selectedEl.opacity ?? 1) * 100)}%</div>
                  <input type="range" min="0.1" max="1" step="0.05" value={selectedEl.opacity ?? 1} onChange={e => updateSelected({ opacity: Number(e.target.value) })} />
                  <div style={{ fontSize: '11px' }}>Rotation: {selectedEl.rotation || 0}°</div>
                  <input type="range" min="-180" max="180" value={selectedEl.rotation || 0} onChange={e => updateSelected({ rotation: Number(e.target.value) })} />

                  {/* Canvas Alignment & Coordinates */}
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: '700', marginBottom: '4px' }}>Align on Canvas</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '4px' }}>
                      {[
                        { id: 'left', label: 'Left' },
                        { id: 'center-h', label: 'Center' },
                        { id: 'right', label: 'Right' },
                        { id: 'top', label: 'Top' },
                        { id: 'center-v', label: 'Middle' },
                        { id: 'bottom', label: 'Bottom' }
                      ].map(al => (
                        <button key={al.id} className="btn btn-secondary" onClick={() => alignSelected(al.id)} style={{ padding: '4px', fontSize: '10.5px' }}>
                          {al.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px' }}>
                    {[
                      { key: 'x', label: 'X' },
                      { key: 'y', label: 'Y' },
                      { key: 'w', label: 'W' },
                      { key: 'h', label: 'H' }
                    ].map(f => (
                      <div key={f.key}>
                        <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{f.label}</div>
                        <input
                          type="number"
                          value={Math.round(selectedEl[f.key] || 0)}
                          onChange={e => updateSelected({ [f.key]: Number(e.target.value) })}
                          style={{ width: '100%', fontSize: '11px', padding: '4px' }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '10px', borderRadius: '10px', background: 'var(--bg-grid)' }}>
                  Click any tool on the left to add Text, Shapes, Drawings, Forms, Signatures, or Images, then click an element to style it.
                </div>
              )}

              {/* Watermark, Page Numbers, Crop & Attachments */}
              <div style={{ padding: '12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontSize: '12px', fontWeight: '800' }}>Page Options (Export)</div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px' }}>
                  <input type="checkbox" checked={watermarkCfg.enabled} onChange={e => setWatermarkCfg(w => ({ ...w, enabled: e.target.checked }))} /> Add Watermark
                </label>
                {watermarkCfg.enabled && (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input type="text" value={watermarkCfg.text} onChange={e => setWatermarkCfg(w => ({ ...w, text: e.target.value }))} style={{ flex: 1, fontSize: '11px', padding: '4px' }} />
                    <input type="color" value={watermarkCfg.color} onChange={e => setWatermarkCfg(w => ({ ...w, color: e.target.value }))} />
                  </div>
                )}
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px' }}>
                  <input type="checkbox" checked={pageNumbersCfg.enabled} onChange={e => setPageNumbersCfg(p => ({ ...p, enabled: e.target.checked }))} /> Add Page Numbers
                </label>
                <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Crop Margins % (Top / Bottom):</div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input type="number" min="0" max="40" value={cropCfg.top} onChange={e => setCropCfg(c => ({ ...c, top: Number(e.target.value) }))} placeholder="Top %" style={{ width: '50%', fontSize: '11px', padding: '4px' }} />
                  <input type="number" min="0" max="40" value={cropCfg.bottom} onChange={e => setCropCfg(c => ({ ...c, bottom: Number(e.target.value) }))} placeholder="Bottom %" style={{ width: '50%', fontSize: '11px', padding: '4px' }} />
                </div>
                {attachments.length > 0 && (
                  <div style={{ fontSize: '11px', color: 'var(--accent-color)' }}>Attachments ({attachments.length}): {attachments.map(a => a.name).join(', ')}</div>
                )}
              </div>

              {/* Layers Panel */}
              <div style={{ padding: '12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '12px', fontWeight: '800', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <FiLayers /> Layers ({currentPageElements.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {[...currentPageElements].reverse().map(el => (
                    <div
                      key={el.id}
                      onClick={() => setSelectedId(el.id)}
                      onMouseEnter={() => setHoveredId(el.id)}
                      onMouseLeave={() => setHoveredId(h => h === el.id ? null : h)}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 8px',
                        borderRadius: '8px', fontSize: '11.5px', cursor: 'pointer',
                        background: el.id === selectedId ? 'rgba(6, 182, 212, 0.16)' : el.id === hoveredId ? 'rgba(6, 182, 212, 0.08)' : 'var(--bg-card)',
                        border: el.id === selectedId ? '1px solid var(--accent-color)' : el.id === hoveredId ? '1px dashed var(--accent-color)' : '1px solid var(--border-color)'
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '120px' }}>
                        {el.type === 'text' ? (el.text || 'Text') : el.type}
                      </span>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button onClick={(e) => { e.stopPropagation(); setElements(prev => prev.map(x => x.id === el.id ? { ...x, visible: x.visible === false ? true : false } : x)); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                          {el.visible === false ? <FiEyeOff size={12} /> : <FiEye size={12} />}
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); moveLayer(el.id, 1); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><FiArrowUp size={12} /></button>
                        <button onClick={(e) => { e.stopPropagation(); moveLayer(el.id, -1); }} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><FiArrowDown size={12} /></button>
                        <button onClick={(e) => { e.stopPropagation(); setElements(prev => prev.filter(x => x.id !== el.id)); }} style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}><FiTrash2 size={12} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ─── MODE B: STANDARD PDF OPERATIONS WORKSPACE ─────────────────────── */
        <div className="glass-panel" style={{ padding: '28px', borderRadius: '20px', border: '1px solid var(--border-color)', boxShadow: '0 20px 50px rgba(0,0,0,0.28)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '20px', paddingBottom: '16px', borderBottom: '1px solid var(--border-color)' }}>
            <div>
              <h2 style={{ fontSize: '21px', fontWeight: '800', margin: '0 0 6px 0' }}>
                {(TOOLS_BY_CATEGORY[category] || []).find(t => t.id === activeSubTool)?.label || activeSubTool}
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0 }}>
                {activeSubTool === 'merge' && 'Upload 2 or more PDF files, reorder them, and merge into one clean PDF.'}
                {activeSubTool === 'split' && 'Enter page ranges (e.g. 1-2, 3-5) to split your PDF into separate files.'}
                {activeSubTool === 'organize-pages' && 'Visual page manager: rotate pages, toggle pages to remove/extract, and export.'}
                {activeSubTool === 'ai-compare' && 'Upload 2 PDF files to generate a detailed AI comparison & diff report.'}
                {activeSubTool === 'html-to-pdf' && 'Upload an HTML/TXT file or paste HTML/text below to convert into a formatted PDF.'}
                {!['merge', 'split', 'organize-pages', 'ai-compare', 'html-to-pdf'].includes(activeSubTool) && 'Upload your file below for instant, high-precision processing with zero watermarks.'}
              </p>
            </div>
            <span style={{ fontSize: '11px', fontWeight: '700', padding: '5px 11px', borderRadius: '999px', background: 'rgba(6, 182, 212, 0.12)', color: 'var(--accent-color)', border: '1px solid rgba(6, 182, 212, 0.25)' }}>
              Zero Watermark • Secure
            </span>
          </div>

          {/* File Dropzone */}
          <div
            onClick={() => fileInputRef.current.click()}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer?.files?.length) handleFilesSelected(e.dataTransfer.files);
            }}
            style={{
              padding: '36px 20px',
              border: isDragging ? '2px dashed var(--accent-color)' : '2px dashed var(--border-color)',
              borderRadius: '16px',
              textAlign: 'center',
              cursor: 'pointer',
              marginBottom: '20px',
              background: isDragging ? 'rgba(6, 182, 212, 0.08)' : 'var(--bg-grid)',
              transition: 'all 0.2s ease'
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple={['merge', 'jpg-to-pdf', 'ai-compare', 'organize-pages'].includes(activeSubTool)}
              accept={
                activeSubTool === 'jpg-to-pdf' ? 'image/*' :
                activeSubTool === 'merge' || activeSubTool === 'organize-pages' ? '.pdf,image/*' :
                activeSubTool === 'word-to-pdf' ? '.doc,.docx' :
                activeSubTool === 'powerpoint-to-pdf' ? '.ppt,.pptx' :
                activeSubTool === 'excel-to-pdf' ? '.xls,.xlsx,.csv' :
                activeSubTool === 'html-to-pdf' ? '.html,.htm,.txt' :
                activeSubTool === 'ocr' || activeSubTool === 'ai-ocr' ? '.pdf,image/*' : '.pdf'
              }
              style={{ display: 'none' }}
              onChange={(e) => { handleFilesSelected(e.target.files); e.target.value = ''; }}
            />
            <FiUploadCloud size={38} style={{ color: 'var(--accent-color)', marginBottom: '10px' }} />
            <div style={{ fontSize: '14.5px', fontWeight: '700' }}>
              {files.length > 0 ? `${files.length} file(s) selected: ${files.map(f => f.name).join(', ')}` : 'Drag & drop file(s) here, or click to browse'}
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '6px' }}>
              {['merge', 'organize-pages'].includes(activeSubTool)
                ? 'Supports multiple PDF, JPG, PNG, and WebP files'
                : 'Processed securely with zero watermarks'}
            </div>
          </div>

          {/* Reorderable File List for Merge PDF / JPG to PDF */}
          {(activeSubTool === 'merge' || activeSubTool === 'jpg-to-pdf') && files.length > 0 && (
            <div style={{ marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', fontWeight: '700', color: 'var(--text-muted)' }}>
                <span>File Order ({files.length}):</span>
                <button className="btn btn-secondary" onClick={() => setFiles([])} style={{ padding: '3px 8px', fontSize: '11px' }}>Clear All</button>
              </div>
              {files.map((f, idx) => (
                <div key={`${f.name}_${idx}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', borderRadius: '10px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', fontSize: '12.5px' }}>
                  <span><strong>#{idx + 1}</strong> {f.name} ({(f.size / 1024).toFixed(0)} KB)</span>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button className="btn btn-secondary" disabled={idx === 0} onClick={() => setFiles(prev => { const c = [...prev]; [c[idx], c[idx - 1]] = [c[idx - 1], c[idx]]; return c; })} style={{ padding: '3px 7px', fontSize: '11px' }}><FiArrowUp /></button>
                    <button className="btn btn-secondary" disabled={idx === files.length - 1} onClick={() => setFiles(prev => { const c = [...prev]; [c[idx], c[idx + 1]] = [c[idx + 1], c[idx]]; return c; })} style={{ padding: '3px 7px', fontSize: '11px' }}><FiArrowDown /></button>
                    <button className="btn btn-secondary" onClick={() => setFiles(prev => prev.filter((_, i) => i !== idx))} style={{ padding: '3px 7px', fontSize: '11px', color: '#ef4444' }}><FiTrash2 /></button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Tool-Specific Options & Live Visual Split Preview */}
          {activeSubTool === 'split' && (
            <div style={{ marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
                <label style={{ fontSize: '12.5px', fontWeight: '700' }}>Page Ranges (comma separated, e.g. 1-2, 3-4)</label>
                {splitPages.length > 1 && (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setSplitRange(splitPages.map((_, i) => `${i + 1}`).join(', '))}
                      style={{ padding: '4px 10px', fontSize: '11.5px' }}
                    >
                      Split Every Page
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        const mid = Math.ceil(splitPages.length / 2);
                        setSplitRange(`1-${mid}, ${mid + 1}-${splitPages.length}`);
                      }}
                      style={{ padding: '4px 10px', fontSize: '11.5px' }}
                    >
                      Split in Half
                    </button>
                  </div>
                )}
              </div>
              <input
                type="text"
                value={splitRange}
                onChange={e => setSplitRange(e.target.value)}
                style={{ width: '100%', padding: '10px 12px', borderRadius: '10px', background: 'var(--bg-grid)', color: 'var(--text-main)', border: '1px solid var(--border-color)', marginBottom: '14px' }}
              />

              {splitPages.length > 0 && (() => {
                const groupColors = ['#06b6d4', '#a855f7', '#10b981', '#f59e0b', '#ec4899', '#3b82f6'];
                const ranges = splitRange.split(',').map(s => s.trim()).filter(Boolean).map((part, rIdx) => {
                  const [a, b] = part.split('-');
                  const start = Math.max(1, parseInt(a, 10) || 1);
                  const end = Math.min(splitPages.length, parseInt(b || a, 10) || start);
                  return { rIdx, start, end, color: groupColors[rIdx % groupColors.length], label: `File ${rIdx + 1}` };
                });
                return (
                  <div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '10px', fontWeight: '600' }}>
                      Split Preview ({ranges.length} output PDF{ranges.length === 1 ? '' : 's'}):{' '}
                      {ranges.map(r => `${r.label} (p.${r.start}${r.end !== r.start ? `-${r.end}` : ''})`).join(' • ')}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: '12px' }}>
                      {splitPages.map((p, idx) => {
                        const pageNum = idx + 1;
                        const matched = ranges.find(r => pageNum >= r.start && pageNum <= r.end);
                        return (
                          <div
                            key={p.index}
                            style={{
                              padding: '8px', borderRadius: '12px', background: 'var(--bg-grid)', textAlign: 'center',
                              border: matched ? `2px solid ${matched.color}` : '1px dashed var(--border-color)',
                              opacity: matched ? 1 : 0.4
                            }}
                          >
                            <img src={p.dataUrl} alt={`Page ${pageNum}`} style={{ width: '100%', height: '140px', objectFit: 'contain' }} />
                            <div style={{ fontSize: '11px', fontWeight: '700', marginTop: '6px' }}>Page {pageNum}</div>
                            <div style={{
                              marginTop: '4px', fontSize: '10.5px', fontWeight: '800', padding: '2px 8px', borderRadius: '10px', display: 'inline-block',
                              background: matched ? `${matched.color}22` : 'transparent',
                              color: matched ? matched.color : 'var(--text-muted)'
                            }}>
                              {matched ? matched.label : 'Not Included'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {activeSubTool === 'compress' && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '12.5px', fontWeight: '700', display: 'block', marginBottom: '6px' }}>Compression Level</label>
              <select value={compressLevel} onChange={e => setCompressLevel(e.target.value)} style={{ width: '100%' }}>
                <option value="medium">Recommended Compression (Balanced Quality)</option>
                <option value="high">Extreme Compression (Smallest Size)</option>
              </select>
            </div>
          )}

          {(activeSubTool === 'protect' || activeSubTool === 'unlock') && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '12.5px', fontWeight: '700', display: 'block', marginBottom: '6px' }}>
                {activeSubTool === 'protect' ? 'Set PDF Password' : 'Enter Current Password (if required)'}
              </label>
              <input type="password" value={pdfPassword} onChange={e => setPdfPassword(e.target.value)} placeholder="Enter password..." style={{ width: '100%' }} />
            </div>
          )}

          {activeSubTool === 'ai-translate' && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '12.5px', fontWeight: '700', display: 'block', marginBottom: '6px' }}>Target Language</label>
              <input type="text" value={targetLang} onChange={e => setTargetLang(e.target.value)} placeholder="e.g. Hindi, Hinglish, Gujarati, Marathi, Tamil, Spanish..." style={{ width: '100%' }} />
            </div>
          )}

          {activeSubTool === 'html-to-pdf' && (
            <div style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '12.5px', fontWeight: '700', display: 'block', marginBottom: '6px' }}>Or Paste HTML / Text Content</label>
              <textarea rows={5} value={htmlTextInput} onChange={e => setHtmlTextInput(e.target.value)} placeholder="<h1>Hello</h1><p>Paste HTML or plain text here...</p>" style={{ width: '100%' }} />
            </div>
          )}

          {/* Visual Page Grid for Organize / Rotate / Remove / Extract */}
          {activeSubTool === 'organize-pages' && orgPages.length > 0 && (
            <div style={{ marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
                <span style={{ fontSize: '12.5px', fontWeight: '700', color: 'var(--text-muted)' }}>
                  Drag & drop pages or use ← / → to reorder ({orgPages.filter(p => p.selected).length}/{orgPages.length} kept)
                </span>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button className="btn btn-secondary" onClick={() => setOrgPages(prev => prev.map(p => ({ ...p, selected: true })))} style={{ padding: '5px 10px', fontSize: '11.5px' }}>Select All</button>
                  <button className="btn btn-secondary" onClick={() => setOrgPages(prev => prev.map(p => ({ ...p, selected: false })))} style={{ padding: '5px 10px', fontSize: '11.5px' }}>Deselect All</button>
                  <button className="btn btn-secondary" onClick={() => { setOrgPages([]); setFiles([]); }} style={{ padding: '5px 10px', fontSize: '11.5px', color: '#ef4444' }}>Clear All</button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))', gap: '12px' }}>
                {orgPages.map((p, idx) => (
                  <div
                    key={p.uid || `${p.index}_${idx}`}
                    draggable
                    onDragStart={() => setOrgDragIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (orgDragIdx !== null && orgDragIdx !== idx) {
                        moveOrgPage(orgDragIdx, idx);
                      }
                      setOrgDragIdx(null);
                    }}
                    style={{
                      padding: '8px', borderRadius: '12px', background: 'var(--bg-grid)',
                      border: p.selected ? '2px solid var(--accent-color)' : '1px solid var(--border-color)',
                      opacity: p.selected ? 1 : 0.45, textAlign: 'center', cursor: 'grab'
                    }}
                  >
                    <img src={p.dataUrl} alt={`Page ${p.index + 1}`} draggable={false} style={{ width: '100%', height: '150px', objectFit: 'contain', transform: `rotate(${p.rotate}deg)`, transition: '0.2s' }} />
                    <div style={{ fontSize: '11px', fontWeight: '700', margin: '6px 0' }}>
                      #{idx + 1} <span style={{ color: 'var(--text-muted)', fontWeight: '500' }}>(Orig p.{p.index + 1})</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'center', gap: '4px', flexWrap: 'wrap' }}>
                      <button onClick={() => moveOrgPage(idx, idx - 1)} disabled={idx === 0} className="btn btn-secondary" style={{ padding: '4px 6px', fontSize: '11px' }} title="Move Left">←</button>
                      <button onClick={() => moveOrgPage(idx, idx + 1)} disabled={idx === orgPages.length - 1} className="btn btn-secondary" style={{ padding: '4px 6px', fontSize: '11px' }} title="Move Right">→</button>
                      <button onClick={() => setOrgPages(prev => prev.map((x, i) => i === idx ? { ...x, rotate: (x.rotate + 90) % 360 } : x))} className="btn btn-secondary" style={{ padding: '4px 6px', fontSize: '11px' }} title="Rotate 90°"><FiRotateCw /></button>
                      <button onClick={() => setOrgPages(prev => { const c = [...prev]; c.splice(idx + 1, 0, { ...p, uid: `${p.index}_${Date.now()}_dup` }); return c; })} className="btn btn-secondary" style={{ padding: '4px 6px', fontSize: '11px' }} title="Duplicate Page"><FiPlus /></button>
                      <button onClick={() => setOrgPages(prev => prev.map((x, i) => i === idx ? { ...x, selected: !x.selected } : x))} className="btn btn-secondary" style={{ padding: '4px 7px', fontSize: '11px', color: p.selected ? '#10b981' : '#ef4444' }} title="Keep/Remove">{p.selected ? 'Keep' : 'Removed'}</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Process Action Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginTop: '6px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {files.length > 0 ? `${files.length} file(s) ready to process` : 'Select or drop file(s) above to begin'}
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              {files.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => { setFiles([]); setStatus('idle'); setDownloadUrl(null); setErrorMsg(''); }}
                  style={{ height: '44px', padding: '0 18px', fontSize: '13px', fontWeight: '600' }}
                >
                  Clear
                </button>
              )}
              <button
                className="btn btn-primary"
                disabled={status === 'processing'}
                onClick={runStandardTool}
                style={{ minWidth: '230px', height: '44px', padding: '0 26px', fontSize: '14.5px', fontWeight: '700' }}
              >
                {status === 'processing' ? 'Processing...' : `${currentSubLabel} →`}
              </button>
            </div>
          </div>

          {/* Quick Trust & Feature Strip */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginTop: '22px', paddingTop: '18px', borderTop: '1px solid var(--border-color)' }}>
            {[
              ['Instant & Free', 'No signup, no limits, zero watermarks.'],
              ['High Precision', 'Preserves vector quality, fonts & layout.'],
              ['Edit Studio Ready', 'Switch to Edit Studio anytime for Magic Text & Retouch.']
            ].map(([title, desc]) => (
              <div key={title} style={{ padding: '10px 12px', borderRadius: '12px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)' }}>
                <div style={{ fontSize: '12px', fontWeight: '800', marginBottom: '2px' }}>{title}</div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{desc}</div>
              </div>
            ))}
          </div>

          {/* Error Display */}
          {status === 'error' && (
            <div style={{ marginTop: '16px', padding: '14px', borderRadius: '12px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiAlertCircle /> {errorMsg}
            </div>
          )}

          {/* Success Download / AI Output */}
          {status === 'success' && (
            <div style={{ marginTop: '20px', padding: '20px', borderRadius: '14px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)' }}>
              {downloadUrl && (
                <a href={downloadUrl} download={downloadName} className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', textDecoration: 'none' }}>
                  <FiDownload /> Download {downloadName}
                </a>
              )}
              {multiOutputs.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  {multiOutputs.map((out, i) => (
                    <a key={i} href={out.url} download={out.name} className="btn btn-secondary" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none', fontSize: '13px' }}>
                      <FiDownload /> {out.name}
                    </a>
                  ))}
                </div>
              )}
              {aiOutput && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
                    <span style={{ fontWeight: '700', color: '#10b981' }}><FiCheckCircle /> Result Ready</span>
                    <button className="btn btn-secondary" onClick={() => { navigator.clipboard.writeText(aiOutput); if (addToast) addToast('Copied!', 'success'); }} style={{ padding: '5px 10px', fontSize: '12px' }}>
                      <FiCopy /> Copy
                    </button>
                  </div>
                  <pre style={{ whiteSpace: 'pre-wrap', fontSize: '13px', lineHeight: '1.6', maxHeight: '420px', overflowY: 'auto', margin: 0 }}>{aiOutput}</pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ─── Keyboard Shortcuts Modal ─────────────────────────────────────── */}
      {showShortcutsModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
            <h3 style={{ margin: '0 0 14px 0', fontSize: '18px', fontWeight: '800' }}>Studio Keyboard Shortcuts (Canva / Photopea)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', fontSize: '12.5px' }}>
              {[
                ['V', 'Select / Move Tool'],
                ['T', 'Text Tool'],
                ['R', 'Rectangle / Box Tool'],
                ['O / C', 'Circle / Ellipse Tool'],
                ['L', 'Line Tool'],
                ['B / P', 'Brush / Draw Tool'],
                ['H', 'Highlight / Annotate'],
                ['E', 'Eraser Tool'],
                ['U', 'Retouch / Heal Brush'],
                ['J', 'Spot Hider / Patch'],
                ['X', 'Redact Tool'],
                ['F / K', 'Form Input / Check'],
                ['Enter', 'Inline Edit Selected Text'],
                ['Ctrl + D', 'Duplicate Layer'],
                ['Ctrl + Z', 'Undo'],
                ['Ctrl + Y', 'Redo'],
                ['Del / Backspace', 'Delete Layer'],
                ['Arrows / +Shift', 'Nudge 1px / 10px'],
                ['G / ; / S', 'Grid / Guides / Snap'],
                ['+ / - / 0', 'Zoom In / Out / 100%'],
                ['Esc', 'Finish Edit / Deselect']
              ].map(([k, desc]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid var(--border-color)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>{desc}</span>
                  <kbd style={{ padding: '2px 7px', borderRadius: '5px', background: 'var(--bg-grid)', border: '1px solid var(--border-color)', fontSize: '11px', fontWeight: '700' }}>{k}</kbd>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button className="btn btn-primary" onClick={() => setShowShortcutsModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Studio Preferences Modal ─────────────────────────────────────── */}
      {showPrefsModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '420px', padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
            <h3 style={{ margin: '0 0 14px 0', fontSize: '18px', fontWeight: '800' }}>Edit Studio Preferences</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
                <span>Show Grid Overlay</span>
                <input type="checkbox" checked={studioPrefs.showGrid} onChange={e => setStudioPrefs(p => ({ ...p, showGrid: e.target.checked }))} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
                <span>Snap Elements to Grid</span>
                <input type="checkbox" checked={studioPrefs.snapToGrid} onChange={e => setStudioPrefs(p => ({ ...p, snapToGrid: e.target.checked }))} />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
                <span>Show Reference Guides & Margins</span>
                <input type="checkbox" checked={studioPrefs.showGuides} onChange={e => setStudioPrefs(p => ({ ...p, showGuides: e.target.checked }))} />
              </label>
              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', display: 'block', marginBottom: '4px' }}>Grid Size</label>
                <select value={studioPrefs.gridSize} onChange={e => setStudioPrefs(p => ({ ...p, gridSize: Number(e.target.value) }))} style={{ width: '100%' }}>
                  <option value={10}>10 px (Fine)</option>
                  <option value={20}>20 px (Standard)</option>
                  <option value={40}>40 px (Coarse)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', display: 'block', marginBottom: '4px' }}>Safe Margin Guide (px)</label>
                <input type="number" min="0" max="150" value={studioPrefs.marginPx} onChange={e => setStudioPrefs(p => ({ ...p, marginPx: Number(e.target.value) }))} style={{ width: '100%' }} />
              </div>
              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', display: 'block', marginBottom: '4px' }}>Default Font Family</label>
                <select value={studioPrefs.defaultFont} onChange={e => setStudioPrefs(p => ({ ...p, defaultFont: e.target.value }))} style={{ width: '100%' }}>
                  {FONT_OPTIONS.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '8px' }}>
                <button className="btn btn-primary" onClick={() => setShowPrefsModal(false)}>Done</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Custom Blank Page Modal (Photoshop-style) ────────────────────── */}
      {showBlankModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
            <h3 style={{ margin: '0 0 14px 0', fontSize: '18px', fontWeight: '800' }}>New Custom Blank Page / Canvas</h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', display: 'block', marginBottom: '5px' }}>Document Preset</label>
                <select
                  value={blankCfg.preset}
                  onChange={(e) => {
                    const p = e.target.value;
                    const map = {
                      'a4-portrait': [595, 842],
                      'a4-landscape': [842, 595],
                      'us-letter': [612, 792],
                      'ig-square': [1080, 1080],
                      'ig-story': [1080, 1920],
                      'yt-hd': [1280, 720],
                      'biz-card': [1050, 600]
                    };
                    if (map[p]) {
                      setBlankCfg(c => ({ ...c, preset: p, width: map[p][0], height: map[p][1] }));
                    } else {
                      setBlankCfg(c => ({ ...c, preset: 'custom' }));
                    }
                  }}
                  style={{ width: '100%' }}
                >
                  <option value="a4-portrait">A4 Portrait (595 × 842)</option>
                  <option value="a4-landscape">A4 Landscape (842 × 595)</option>
                  <option value="us-letter">US Letter (612 × 792)</option>
                  <option value="ig-square">Instagram Post 1:1 (1080 × 1080)</option>
                  <option value="ig-story">Reels / Story 9:16 (1080 × 1920)</option>
                  <option value="yt-hd">YouTube / HD 16:9 (1280 × 720)</option>
                  <option value="biz-card">Business Card (1050 × 600)</option>
                  <option value="custom">Custom Dimensions</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'end' }}>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: '700', display: 'block', marginBottom: '4px' }}>Width (px/pt)</label>
                  <input type="number" min="100" max="4000" value={blankCfg.width} onChange={e => setBlankCfg(c => ({ ...c, preset: 'custom', width: Math.max(100, Number(e.target.value)) }))} style={{ width: '100%' }} />
                </div>
                <div>
                  <label style={{ fontSize: '11.5px', fontWeight: '700', display: 'block', marginBottom: '4px' }}>Height (px/pt)</label>
                  <input type="number" min="100" max="4000" value={blankCfg.height} onChange={e => setBlankCfg(c => ({ ...c, preset: 'custom', height: Math.max(100, Number(e.target.value)) }))} style={{ width: '100%' }} />
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setBlankCfg(c => ({ ...c, width: c.height, height: c.width }))}
                  style={{ padding: '9px 12px', fontSize: '12px' }}
                  title="Swap Portrait / Landscape"
                >
                  ⇄ Flip
                </button>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', display: 'block', marginBottom: '6px' }}>Background Contents</label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {[
                    { label: 'White', val: '#ffffff' },
                    { label: 'Dark', val: '#0f172a' },
                    { label: 'Transparent', val: 'transparent' }
                  ].map(bg => (
                    <button
                      key={bg.val}
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setBlankCfg(c => ({ ...c, bgColor: bg.val }))}
                      style={{
                        padding: '6px 12px', fontSize: '12px',
                        borderColor: blankCfg.bgColor === bg.val ? 'var(--accent-color)' : undefined,
                        background: blankCfg.bgColor === bg.val ? 'rgba(6, 182, 212, 0.16)' : undefined
                      }}
                    >
                      {bg.label}
                    </button>
                  ))}
                  <input
                    type="color"
                    value={blankCfg.bgColor === 'transparent' ? '#ffffff' : blankCfg.bgColor}
                    onChange={e => setBlankCfg(c => ({ ...c, bgColor: e.target.value }))}
                    title="Custom Background Color"
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '12px', fontWeight: '700', display: 'block', marginBottom: '6px' }}>Action</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setBlankCfg(c => ({ ...c, mode: 'add' }))} style={{ flex: 1, fontSize: '12px', borderColor: blankCfg.mode === 'add' ? 'var(--accent-color)' : undefined }}>
                    + Add New Page
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setBlankCfg(c => ({ ...c, mode: 'replace' }))} style={{ flex: 1, fontSize: '12px', borderColor: blankCfg.mode === 'replace' ? 'var(--accent-color)' : undefined }}>
                    New Blank Document
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '8px', marginTop: '18px', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setShowBlankModal(false)}>Cancel</button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  const newPage = { width: blankCfg.width, height: blankCfg.height, bgDataUrl: null, bgType: 'blank', bgColor: blankCfg.bgColor };
                  if (blankCfg.mode === 'replace') {
                    setEditorPdfBytes(null);
                    setElements([]);
                    setSelectedId(null);
                    setDocPages([newPage]);
                    setCurrentPageIdx(0);
                  } else {
                    setDocPages(prev => {
                      const next = [...prev, newPage];
                      setCurrentPageIdx(next.length - 1);
                      return next;
                    });
                  }
                  setShowBlankModal(false);
                  if (addToast) addToast(`Created ${blankCfg.width}×${blankCfg.height} canvas!`, 'success');
                }}
              >
                Create Canvas
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Signature Modal ───────────────────────────────────────────────── */}
      {showSignModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '24px', borderRadius: '20px', border: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '18px', fontWeight: '800' }}>Create Signature</h3>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '14px' }}>
              <button className="btn btn-secondary" onClick={() => setSignMode('draw')} style={{ flex: 1, background: signMode === 'draw' ? 'var(--accent-color)' : undefined, color: signMode === 'draw' ? '#fff' : undefined }}>Draw</button>
              <button className="btn btn-secondary" onClick={() => setSignMode('type')} style={{ flex: 1, background: signMode === 'type' ? 'var(--accent-color)' : undefined, color: signMode === 'type' ? '#fff' : undefined }}>Type</button>
            </div>
            {signMode === 'draw' ? (
              <canvas
                ref={signCanvasRef}
                width={400}
                height={140}
                onMouseDown={startSignDraw}
                onMouseMove={moveSignDraw}
                onMouseUp={endSignDraw}
                onMouseLeave={endSignDraw}
                style={{ width: '100%', height: '140px', background: '#fff', borderRadius: '12px', cursor: 'crosshair', border: '1px solid var(--border-color)' }}
              />
            ) : (
              <input type="text" value={typedSign} onChange={e => setTypedSign(e.target.value)} style={{ width: '100%', fontSize: '26px', fontFamily: 'Georgia, serif', fontStyle: 'italic', padding: '14px' }} />
            )}
            <div style={{ display: 'flex', gap: '8px', marginTop: '16px', justifyContent: 'flex-end' }}>
              {signMode === 'draw' && (
                <button className="btn btn-secondary" onClick={() => signCanvasRef.current.getContext('2d').clearRect(0, 0, 400, 140)}>Clear</button>
              )}
              <button className="btn btn-secondary" onClick={() => setShowSignModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={insertSignatureFromModal}>Insert Signature</button>
            </div>
          </div>
        </div>
      )}
      <style>{`
        .pdf-suite-root input:not([type="checkbox"]):not([type="range"]):not([type="color"]),
        .pdf-suite-root select,
        .pdf-suite-root textarea {
          background: var(--bg-grid);
          color: var(--text-main);
          border: 1px solid var(--border-color);
          border-radius: 10px;
          padding: 9px 12px;
          outline: none;
          font-family: inherit;
        }
        .pdf-suite-root input:focus,
        .pdf-suite-root select:focus,
        .pdf-suite-root textarea:focus {
          border-color: var(--accent-color);
        }
        @media (max-width: 960px) {
          .studio-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
