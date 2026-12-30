import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SEO_DATA } from './src/seoData.js';
import { BLOG_POSTS } from './src/blogData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DOMAIN = 'https://alltoolmaster.me';

// Helper to extract TOOLS_DATA dynamically from ToolGrid.jsx
function getToolsData() {
  const toolGridPath = path.join(__dirname, 'src', 'components', 'ToolGrid.jsx');
  if (!fs.existsSync(toolGridPath)) {
    console.error('ToolGrid.jsx not found');
    return [];
  }
  let content = fs.readFileSync(toolGridPath, 'utf8');
  const startIdx = content.indexOf('export const TOOLS_DATA = [');
  if (startIdx === -1) {
    console.error('export const TOOLS_DATA not found in ToolGrid.jsx');
    return [];
  }
  const nextExportIdx = content.indexOf('export default function ToolGrid', startIdx);
  let arrayContent = content.substring(startIdx, nextExportIdx).trim();
  arrayContent = arrayContent.replace('export const TOOLS_DATA =', '').trim();
  // Remove react-icons components reference
  arrayContent = arrayContent.replace(/icon:\s*Fi[A-Za-z0-9]+/g, 'icon: null');
  if (arrayContent.endsWith(';')) arrayContent = arrayContent.slice(0, -1);
  
  try {
    const tools = new Function(`return ${arrayContent}`)();
    return tools;
  } catch (e) {
    console.error('Error evaluating TOOLS_DATA:', e);
    return [];
  }
}

// Convert blog date (e.g. "May 26, 2026") to ISO format
function parseDateToISO(dateStr) {
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  } catch (e) {}
  return '2026-06-15';
}

// Escape text safely for HTML bodies and attributes
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}

// Convert markdown subset into clean semantic HTML for crawlers
function markdownToHtml(md) {
  if (!md) return '';
  const formatInline = (txt) =>
    escapeHtml(txt)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>');

  return String(md)
    .replace(/\r\n/g, '\n')
    .split(/\n\n+/)
    .map(block => {
      const t = block.trim();
      if (!t) return '';
      const lines = t.split('\n');
      const out = [];
      let bodyStart = 0;

      if (lines[0].startsWith('### ')) {
        out.push(`<h3>${formatInline(lines[0].replace(/^###\s+/, ''))}</h3>`);
        bodyStart = 1;
      } else if (lines[0].startsWith('## ')) {
        out.push(`<h2>${formatInline(lines[0].replace(/^##\s+/, ''))}</h2>`);
        bodyStart = 1;
      } else if (lines[0].startsWith('# ')) {
        out.push(`<h2>${formatInline(lines[0].replace(/^#\s+/, ''))}</h2>`);
        bodyStart = 1;
      }

      const rest = lines.slice(bodyStart).join('\n').trim();
      if (!rest) return out.join('\n');

      if (rest.startsWith('* ') || rest.startsWith('- ')) {
        const items = rest
          .split('\n')
          .map(line => `<li>${formatInline(line.replace(/^[\*\-]\s+/, '').trim())}</li>`)
          .join('');
        out.push(`<ul>${items}</ul>`);
      } else if (/^\d+\.\s+/.test(rest)) {
        const items = rest
          .split('\n')
          .map(line => `<li>${formatInline(line.replace(/^\d+\.\s+/, '').trim())}</li>`)
          .join('');
        out.push(`<ol>${items}</ol>`);
      } else {
        out.push(`<p>${formatInline(rest)}</p>`);
      }
      return out.join('\n');
    })
    .filter(Boolean)
    .join('\n');
}

const SITE_HEADER_HTML = `<header style="padding:16px 24px;border-bottom:1px solid #1e293b;">
  <nav aria-label="Main navigation" style="display:flex;flex-wrap:wrap;gap:16px;align-items:center;">
    <a href="/"><strong>All Tool Master</strong></a>
    <a href="/converter">File Converters</a>
    <a href="/downloader">Video Downloaders</a>
    <a href="/ai-notes">AI Notes &amp; Subtitles</a>
    <a href="/utility">Digital Utilities</a>
    <a href="/url-to-mp4-converter">URL to MP4 Converter</a>
    <a href="/blog">Blog</a>
    <a href="/about">About Us</a>
    <a href="/faqs">FAQs</a>
    <a href="/contact">Contact Us</a>
  </nav>
</header>`;

const SITE_FOOTER_HTML = `<footer style="padding:24px;border-top:1px solid #1e293b;margin-top:40px;">
  <p><strong>All Tool Master</strong> by Vansh Shah — Free online file converters, public media tools, and AI productivity utilities.</p>
  <nav aria-label="Footer navigation" style="display:flex;flex-wrap:wrap;gap:14px;">
    <a href="/converter">All File Converters</a>
    <a href="/downloader">Video Downloaders</a>
    <a href="/ai-notes">AI Notes &amp; Subtitles</a>
    <a href="/utility">Utilities</a>
    <a href="/url-to-mp4-converter">URL to MP4 Converter</a>
    <a href="/convert/mp4-to-mp3">MP4 to MP3 Converter</a>
    <a href="/downloader/youtube">YouTube Downloader</a>
    <a href="/ai-notes/subtitles">AI Subtitles Generator</a>
    <a href="/blog">Guides &amp; Blog</a>
    <a href="/about">About Us</a>
    <a href="/contact">Contact Us</a>
    <a href="/privacy">Privacy Policy</a>
    <a href="/terms">Terms of Service</a>
    <a href="/disclaimer">Disclaimer</a>
    <a href="/dmca">DMCA Notice</a>
    <a href="/cookie-policy">Cookie Policy</a>
  </nav>
</footer>`;

function wrapBodyHtml(innerHtml) {
  return `${SITE_HEADER_HTML}<main style="max-width:960px;margin:0 auto;padding:24px;">${innerHtml}</main>${SITE_FOOTER_HTML}`;
}

function prerender() {
  const distDir = path.join(__dirname, 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  
  if (!fs.existsSync(indexHtmlPath)) {
    console.error('index.html not found in dist. Make sure you run vite build first.');
    return;
  }
  
  const templateHtml = fs.readFileSync(indexHtmlPath, 'utf8');
  const tools = getToolsData();
  
  const staticRoutes = [
    { path: '/portfolio', view: 'portfolio' },
    { path: '/about', view: 'about' },
    { path: '/contact', view: 'contact' },
    { path: '/faqs', view: 'faqs' },
    { path: '/editorial-policy', view: 'editorial-policy' },
    { path: '/cookie-policy', view: 'cookie-policy' },
    { path: '/accessibility', view: 'accessibility' },
    { path: '/affiliate-disclosure', view: 'affiliate-disclosure' },
    { path: '/author/vansh-shah', view: 'author' },
    { path: '/author', view: 'author' }
  ];
  
  const hubRoutes = [
    { path: '/converter', title: 'Free File Converters Online — PDF, Word, Image, Video | All Tool Master', desc: 'Convert PDF to Word, Word to PDF, JPG to PNG, MP4 to MP3 and more. All converters are free, browser-based and require no account.' },
    { path: '/downloader', title: 'Free Video Downloader — YouTube, Instagram, TikTok & More | All Tool Master', desc: 'Download videos from YouTube, Instagram, TikTok, Facebook, Twitter and Vimeo for free. No watermark, no signup required.' },
    { path: '/ai-notes', title: 'Free AI Notes Tools — Lecture Notes, Transcripts & Summaries | All Tool Master', desc: 'AI-powered tools to generate lecture notes, meeting minutes, transcripts, study guides and video summaries. Free, no account needed.' },
    { path: '/utility', title: 'Free Digital Utilities & Productivity Tools Online | All Tool Master', desc: 'Free online utilities including ZIP Extractor, File Compressor, and Resume Builder. Browser-based, fast, secure, and no signup required.' },
    { path: '/blog', title: 'Blog — File Conversion Tips & Video Download Guides | All Tool Master', desc: 'Guides and tutorials on file conversion, video downloading, AI note-taking and online productivity tools. Free tips, updated regularly.' }
  ];
  
  const excludedRoutes = [
    { path: '/deals', title: 'Hosting Deals & Domains | All Tool Master', desc: 'Domain registration discounts with our affiliate promo tools via Namecheap.' },
    { path: '/deals/namecheap', title: 'Namecheap Discount Deals | All Tool Master', desc: 'Claim student and domain discounts on Namecheap.' },
    { path: '/deals/elevenlabs', title: 'ElevenLabs AI Voice Deals | All Tool Master', desc: 'Get starting offers on ElevenLabs AI voices.' },
    { path: '/deals/canva', title: 'Canva Pro Trial Deals | All Tool Master', desc: 'Claim Canva Pro free trial and graphic templates.' },
    { path: '/deals/grammarly', title: 'Grammarly AI writing assistant | All Tool Master', desc: 'Elevate your writing tone with Grammarly AI.' },
    { path: '/deals/nordvpn', title: 'NordVPN security discount | All Tool Master', desc: 'Secure your digital footprint with NordVPN.' },
    { path: '/deals/elementor', title: 'Elementor Pro builder deals | All Tool Master', desc: 'Build responsive WordPress sites with Elementor.' },
    { path: '/privacy', title: 'Privacy Policy | All Tool Master', desc: 'Read our privacy policy. We respect your security; no files are logged or stored on our servers.' },
    { path: '/terms', title: 'Terms & Conditions | All Tool Master', desc: 'Review the terms and conditions for using All Tool Master utilities.' },
    { path: '/dmca', title: 'DMCA Policy | All Tool Master', desc: 'DMCA copyright policy and takedown instructions for All Tool Master.' },
    { path: '/disclaimer', title: 'Disclaimer | All Tool Master', desc: 'Legal disclaimers for the All Tool Master toolset and conversions.' }
  ];

  const infoPageTitles = {
    portfolio: "Vansh Hemanshu Shah — Creative Developer Portfolio",
    about: "About All Tool Master — Free Online Tools for Everyone",
    contact: "Contact All Tool Master — Get in Touch",
    faqs: "FAQs — Frequently Asked Questions | All Tool Master",
    'editorial-policy': "Editorial Policy & Editorial Standards | All Tool Master",
    'cookie-policy': "Cookie Policy & Cookie Consent | All Tool Master",
    accessibility: "Accessibility Statement & Web Standards | All Tool Master",
    'affiliate-disclosure': "FTC Affiliate Disclosure & Partnerships | All Tool Master",
    author: "About the Author: Vansh Shah | All Tool Master"
  };

  const infoPageDescs = {
    portfolio: "Creative Developer specializing in Frontend Development, Motion Graphics, Video Editing, VFX, AI Applications, and Web Engineering.",
    about: "All Tool Master is a free platform built for students, professionals and content creators who need fast, reliable online tools with no signup.",
    contact: "Have a question or suggestion? Contact the All Tool Master team. We respond to all inquiries.",
    faqs: "Answers to common questions about All Tool Master's free file converters, video downloaders and AI note-taking tools.",
    'editorial-policy': "Review our editorial guidelines, fact-checking process, and quality standards for all content on All Tool Master.",
    'cookie-policy': "Understand how All Tool Master uses cookies to manage user settings and web preferences safely.",
    accessibility: "Read our commitment to WCAG 2.1 AA web accessibility standards and user features.",
    'affiliate-disclosure': "Read our transparent affiliate link disclosure complying with FTC requirements.",
    author: "Learn more about Vansh Shah, founder and lead developer of All Tool Master. Software engineer from Mumbai, India."
  };
  
  const pagesToPrerender = [];

  // 1. Homepage (special rewrite directly to dist/index.html)
  const substantiveBlogs = BLOG_POSTS.filter(
    p => (p.content || '').trim().split(/\s+/).length >= 250 && !p.slug.includes('namecheap-review-domain-hosting-deals')
  );
  const homeToolsHtml = tools
    .filter(t => t.routes && t.routes.length > 0)
    .map(t => `<li><a href="${escapeAttr(t.routes[0])}">${escapeHtml(t.title)}</a> — ${escapeHtml(t.desc)}</li>`)
    .join('\n');
  const homeBlogsHtml = substantiveBlogs.slice(0, 12)
    .map(p => `<li><a href="/blog/${escapeAttr(p.slug)}">${escapeHtml(p.title)}</a></li>`)
    .join('\n');

  pagesToPrerender.push({
    path: '/',
    title: 'All Tool Master — Free Online File Converter, Downloader & AI Notes',
    desc: 'Free online tools to convert PDF, Word, images and videos. Download videos from YouTube, Instagram & TikTok. AI-powered notes and transcription. No signup needed.',
    h1: 'Convert Files, Download Videos, & Create AI Notes Instantly',
    noindex: false,
    bodyHtml: wrapBodyHtml(`
      <article>
        <h1>Convert Files, Download Videos, &amp; Create AI Notes Instantly</h1>
        <p>Welcome to <strong>All Tool Master</strong>, an all-in-one free online suite for converting documents, images, audio, and video files, preparing personal public video archives, generating AI lecture notes and subtitles, and running creative studio tools directly in your browser without mandatory account registration.</p>
        <h2>Core Tool Categories</h2>
        <ul>
          <li><a href="/converter"><strong>Free File Converters</strong></a> — Convert PDF, Word (DOCX), JPG, PNG, HEIC, WebP, MOV, MP4, MP3, and WAV files online.</li>
          <li><a href="/downloader"><strong>Video &amp; Audio Link Tools</strong></a> — Save public-domain and authorized web clips cleanly as MP4 or MP3 via <a href="/url-to-mp4-converter">URL to MP4 Converter</a> or <a href="/downloader/youtube">YouTube Downloader</a>.</li>
          <li><a href="/ai-notes"><strong>AI Notes &amp; Subtitles</strong></a> — Turn videos, audio recordings, and PDFs into transcripts, SRT/VTT subtitles, lecture notes, and study guides.</li>
          <li><a href="/utility"><strong>Digital Utilities &amp; Creative Studio</strong></a> — Extract ZIP archives, compress large files, build ATS-friendly resumes, and generate 3D parallax videos.</li>
        </ul>
        <h2>All Free Online Tools</h2>
        <ul>${homeToolsHtml}</ul>
        <h2>Latest Tutorials &amp; Guides</h2>
        <ul>${homeBlogsHtml}</ul>
      </article>
    `),
    schemas: [
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'All Tool Master',
        url: DOMAIN,
        logo: `${DOMAIN}/logo.png`,
        sameAs: [
          'https://www.linkedin.com/in/vansh-shah-824926291/',
          'https://www.youtube.com/@VANSHSHAH-india'
        ]
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'All Tool Master',
        url: DOMAIN,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${DOMAIN}/search?q={search_term_string}`,
          'query-input': 'required name=search_term_string'
        }
      }
    ]
  });

  // 2. Hub pages
  const hubExtraCopy = {
    '/converter': '<p>All Tool Master provides free browser-based conversion across document, spreadsheet, image, audio, and video formats. Every converter validates headers accurately, preserves typography or resolution wherever possible, and clears temporary files immediately after processing finishes. No email signup, desktop installer, or paid watermark unlocks are required.</p>',
    '/downloader': '<p>Our media URL tools are designed for personal archiving, educational classrooms, Creative Commons assets, and public-domain recordings that you own or have permission to save. Choose universal MP4 video or 320kbps MP3 audio directly in your desktop or mobile browser.</p>',
    '/ai-notes': '<p>Transform long lectures, team meetings, PDFs, and spoken voice memos into structured notes, action items, subtitles (SRT/VTT), and readable drafts in seconds. Powered by modern speech and language models with optional BYO API key privacy.</p>',
    '/utility': '<p>Boost daily productivity with instant client and cloud utilities including lossless file compression, multi-format archive extraction, ATS-ready resume templates, QR code vector exports, and our 3D Parallax Motion Video Studio.</p>',
    '/blog': '<p>Browse step-by-step technical guides, format comparison tutorials, PDF editing walkthroughs, and creative productivity workflows authored and maintained for All Tool Master users.</p>'
  };
  hubRoutes.forEach(route => {
    const h1 = route.title.split(' — ')[0].split(' | ')[0];
    const catMap = {
      '/converter': ['Converter'],
      '/downloader': ['Downloader'],
      '/ai-notes': ['AI Tool'],
      '/utility': ['Utility', 'AI Creative Studio']
    };
    let listHtml = '';
    if (route.path === '/blog') {
      listHtml = `<h2>Featured Tutorials &amp; Guides</h2><ul>${substantiveBlogs.map(p => `<li><a href="/blog/${escapeAttr(p.slug)}">${escapeHtml(p.title)}</a> — ${escapeHtml(p.excerpt)}</li>`).join('\n')}</ul>`;
    } else {
      const cats = catMap[route.path] || [];
      const matched = tools.filter(t => t.routes && t.routes.length > 0 && cats.includes(t.category));
      const allToolLinks = tools.filter(t => t.routes && t.routes.length > 0).map(t => `<li><a href="${escapeAttr(t.routes[0])}">${escapeHtml(t.title)}</a> — ${escapeHtml(t.desc)}</li>`).join('\n');
      listHtml = `<h2>Available Tools in This Category</h2><ul>${matched.map(t => `<li><a href="${escapeAttr(t.routes[0])}">${escapeHtml(t.title)}</a> — ${escapeHtml(t.desc)}</li>`).join('\n')}</ul><h2>Explore the Complete Utility Suite</h2><ul>${allToolLinks}</ul>`;
    }

    pagesToPrerender.push({
      path: route.path,
      title: route.title,
      desc: route.desc,
      h1,
      noindex: false,
      bodyHtml: wrapBodyHtml(`
        <article>
          <h1>${escapeHtml(h1)}</h1>
          <p>${escapeHtml(route.desc)}</p>
          ${hubExtraCopy[route.path] || ''}
          ${listHtml}
        </article>
      `),
      schemas: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              item: DOMAIN
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: route.path.substring(1).charAt(0).toUpperCase() + route.path.substring(2),
              item: `${DOMAIN}${route.path}`
            }
          ]
        }
      ]
    });
  });

  const infoPageDetails = {
    about: `<h2>Our Mission &amp; Platform Architecture</h2><p>All Tool Master is an independent web utility platform developed by Vansh Hemanshu Shah in Mumbai, India. We built this suite for students, educators, software engineers, designers, and everyday professionals who need fast browser-based document converters, audio extractors, PDF editors, and AI note generators without mandatory signup walls, deceptive pop-ups, or heavyweight desktop installers.</p><h2>Security, Speed &amp; Privacy First</h2><p>Client-side tools such as our PDF Studio canvas, QR Code Maker, Resume Builder, and Background Cutout run directly inside your browser memory. Server-assisted file conversions use isolated temporary processing buffers that are deleted immediately after transfer completes. Every tool page includes clear instructions, codec details, and transparent copyright guidelines.</p>`,
    contact: `<h2>Direct Support &amp; Inquiries</h2><p>Have a bug report, feature request, partnership inquiry, or copyright/compliance question? Email founder Vansh Shah directly at <a href="mailto:vhshah1711@gmail.com">vhshah1711@gmail.com</a> or reach out via LinkedIn. We review support messages regularly and typically respond within 24–48 business hours.</p><h2>What to Include in Support Emails</h2><p>To help us resolve technical issues quickly, please include the tool URL, your browser version (Chrome, Safari, Edge, Firefox), file format used, file size, and any visible error message shown on screen. You can also send suggestions for new document formats or AI productivity workflows you would like us to build next.</p>`,
    faqs: `<h2>General Platform Questions</h2><p>Every utility on All Tool Master is completely free to use directly inside modern desktop and mobile browsers without creating an account or entering payment details. Uploaded files are processed strictly to generate your requested output and cleared automatically after completion.</p><h2>Supported Formats &amp; Mobile Compatibility</h2><p>Our document, image, audio, and video converters support MP4, MOV, WebM, MP3, WAV, PDF, DOCX, JPG, PNG, WebP, HEIC, XLSX, ZIP, and 7z across Windows, macOS, Linux, iOS Safari, and Android Chrome.</p><h2>Privacy &amp; File Security</h2><p>Client-side studio editors never upload your artwork or PDFs to external storage, while cloud conversion jobs delete both input and output artifacts immediately after streaming the file back to your device.</p>`,
    'cookie-policy': `<h2>How We Use Cookies &amp; Local Storage</h2><p>We use essential browser storage to remember interface settings such as light/dark theme preferences, bookmarked tools, and local task history. These local preferences remain solely on your device and can be cleared anytime from browser settings.</p><h2>Third-Party Advertising Cookies</h2><p>We also display third-party advertisements through Google AdSense, which uses cookies to serve relevant ads based on prior visits to this site or other sites across the web. You can manage or opt out of personalized advertising anytime via <a href="https://adssettings.google.com">Google Ads Settings</a> or <a href="https://www.aboutads.info/choices/">aboutads.info</a>.</p>`,
    'editorial-policy': `<h2>Editorial Standards &amp; Fact-Checking</h2><p>All guides, tool reference manuals, and workflow tutorials published on All Tool Master are written, reviewed, and updated regularly by technical contributors led by Vansh Shah. Every step-by-step tutorial reflects verified browser workflows, supported file codecs, realistic quality limits, and transparent copyright guidance.</p><h2>Corrections &amp; Content Independence</h2><p>Product comparisons and tool recommendations are evaluated independently using hands-on testing. Whenever format specifications or software capabilities change, our editorial team updates existing guides and stamps the revised date clearly on each page.</p>`,
    accessibility: `<h2>Commitment to Web Accessibility</h2><p>All Tool Master strives to conform with WCAG 2.1 Level AA usability criteria by maintaining keyboard-navigable forms, descriptive button and ARIA labels, clear typographic contrast in both light and dark themes, and responsive mobile-friendly controls across all converters and studio editors.</p><h2>Assistive Technology &amp; Feedback</h2><p>If you encounter any keyboard trap, unlabeled control, contrast barrier, or screen-reader issue on any tool page or studio modal, please email <a href="mailto:vhshah1711@gmail.com">vhshah1711@gmail.com</a> with the page URL so we can prioritize an accessibility fix.</p>`,
    'affiliate-disclosure': `<h2>Transparent Partner &amp; Affiliate Relationships</h2><p>All core document converters, AI note generators, and browser utilities on this platform are 100% free to use with no paywalls. To cover cloud server hosting, FFmpeg bandwidth, AI inference, and engineering maintenance costs, certain dedicated partner deal pages contain affiliate links to third-party software services.</p><h2>Editorial Integrity</h2><p>Clicking and purchasing through a partner link may earn All Tool Master a commission at no additional cost to you. Partner compensation never alters our editorial reviews, comparison benchmarks, or tool documentation accuracy.</p>`,
    author: `<h2>About Vansh Hemanshu Shah</h2><p><strong>Vansh Hemanshu Shah</strong> is a creative full-stack developer, AI engineer, and multimedia technologist based in Mumbai, India. He founded All Tool Master to unify everyday document, media, PDF, and AI productivity workflows inside one clean, fast, accessible web workspace.</p><h2>Technical Focus &amp; Experience</h2><p>His work spans frontend React architectures, HTML5 Canvas and WebGL motion graphics, video post-production pipelines with FFmpeg, server-side Node.js document processing, and multimodal generative AI workflows built for students, creators, and teams worldwide.</p>`,
    portfolio: `<h2>Selected Engineering &amp; Creative Work</h2><p>Explore full-stack web engineering applications, real-time HTML5 canvas editors, video post-production and 3D parallax pipelines, VFX tracking breakdowns, and generative AI productivity tools designed and built by Vansh Hemanshu Shah.</p><h2>Core Technical Capabilities</h2><p>Specializing in React, TypeScript/JavaScript, Node.js, Python, Docker, FFmpeg media engineering, Adobe After Effects/Premiere Pro motion workflows, and modern AI integrations tailored for fast consumer web applications.</p>`
  };

  // 3. Info static pages
  staticRoutes.forEach(route => {
    const title = infoPageTitles[route.view];
    const desc = infoPageDescs[route.view];
    const h1 = title.split(' — ')[0].split(' | ')[0];
    const isAuthorAlias = route.path === '/author';
    const toolsSummaryHtml = `<h2>Popular Utilities</h2><ul>${tools.filter(t => t.routes && t.routes[0]).slice(0, 8).map(t => `<li><a href="${escapeAttr(t.routes[0])}">${escapeHtml(t.title)}</a></li>`).join('')}</ul>`;
    pagesToPrerender.push({
      path: route.path,
      canonicalPath: isAuthorAlias ? '/author/vansh-shah' : route.path,
      title,
      desc,
      h1,
      noindex: isAuthorAlias,
      bodyHtml: wrapBodyHtml(`
        <article>
          <h1>${escapeHtml(h1)}</h1>
          <p>${escapeHtml(desc)}</p>
          ${infoPageDetails[route.view] || ''}
          ${toolsSummaryHtml}
        </article>
      `),
      schemas: [
        {
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              item: DOMAIN
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: route.view.replace('-', ' '),
              item: `${DOMAIN}${route.path}`
            }
          ]
        }
      ]
    });
  });

  // 4. Excluded pages (noindex)
  const excludedExtra = {
    '/privacy': '<p>We respect your privacy and do not store or sell uploaded files. Third-party advertising partners, including Google AdSense, use cookies to serve relevant ads; manage preferences at https://adssettings.google.com. Contact: vhshah1711@gmail.com.</p>',
    '/terms': '<p>By using All Tool Master, you agree to process only files and public links that you own or have permission to access under applicable copyright law.</p>',
    '/dmca': '<p>If you believe copyrighted content has been referenced improperly, please submit a detailed DMCA notice to vhshah1711@gmail.com.</p>',
    '/disclaimer': '<p>All conversion and AI tools on All Tool Master are provided for lawful personal, educational, and authorized productivity workflows on an as-is basis.</p>'
  };
  excludedRoutes.forEach(route => {
    const h1 = route.title.split(' | ')[0];
    pagesToPrerender.push({
      path: route.path,
      title: route.title,
      desc: route.desc,
      h1,
      noindex: true,
      bodyHtml: wrapBodyHtml(`
        <article>
          <h1>${escapeHtml(h1)}</h1>
          <p>${escapeHtml(route.desc)}</p>
          ${excludedExtra[route.path] || ''}
        </article>
      `),
      schemas: []
    });
  });

  // 5. Tool pages
  tools.forEach(tool => {
    if (!tool.routes) return;
    tool.routes.forEach(route => {
      const seoInfo = { ...SEO_DATA[tool.id], ...SEO_DATA[route] };
      const title = seoInfo?.title || `${tool.title} | Free Online Converter & AI Notes | All Tool Master`;
      const desc = seoInfo?.description || `${tool.desc} Safe, fast, and browser-based format utilities by All Tool Master.`;
      const h1 = seoInfo?.h1 || tool.title;
      
      const appCategoryMap = {
        'Converter': { name: 'Converters', path: '/converter' },
        'Downloader': { name: 'Downloaders', path: '/downloader' },
        'AI Tool': { name: 'AI Notes & Tools', path: '/ai-notes' },
        'Utility': { name: 'Utilities', path: '/utility' },
        'AI Creative Studio': { name: 'AI Creative Studio', path: '/utility' }
      };
      
      const categoryInfo = appCategoryMap[tool.category] || { name: 'Converters', path: '/converter' };
      const parentName = categoryInfo.name;
      const parentPath = categoryInfo.path;
      
      const webAppSchema = {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: seoInfo?.h1 || tool.title,
        url: `${DOMAIN}${route}`,
        description: desc,
        applicationCategory: (tool.category === 'Downloader' || tool.category === 'Converter') ? 'MultimediaApplication' : 'UtilityApplication',
        operatingSystem: 'All',
        browserRequirements: 'Requires JavaScript. Works in modern desktop and mobile browsers.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD'
        },
        provider: {
          '@type': 'Organization',
          name: 'All Tool Master',
          url: `${DOMAIN}/`
        }
      };

      const breadcrumbSchema = {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${DOMAIN}/`
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: parentName,
            item: `${DOMAIN}${parentPath}`
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: seoInfo?.h1 || tool.title,
            item: `${DOMAIN}${route}`
          }
        ]
      };

      const schemas = [webAppSchema, breadcrumbSchema];
      
      if (seoInfo?.faqs && seoInfo.faqs.length > 0) {
        schemas.push({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: seoInfo.faqs.map(f => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: f.answer
            }
          }))
        });
      }

      const introText = seoInfo?.introduction || desc;
      const howToHtml = Array.isArray(seoInfo?.howTo) && seoInfo.howTo.length > 0
        ? `<section><h2>How to Use ${escapeHtml(h1)}</h2><ol>${seoInfo.howTo.map(step => `<li>${escapeHtml(step)}</li>`).join('')}</ol></section>`
        : '';
      const featuresHtml = Array.isArray(seoInfo?.features) && seoInfo.features.length > 0
        ? `<section><h2>Key Features</h2><ul>${seoInfo.features.map(f => `<li><strong>${escapeHtml(f.title)}:</strong> ${escapeHtml(f.desc)}</li>`).join('')}</ul></section>`
        : '';
      const articleHtml = seoInfo?.article
        ? `<section><h2>Complete Guide &amp; Reference Manual</h2>${markdownToHtml(seoInfo.article)}</section>`
        : '';
      const faqsHtml = Array.isArray(seoInfo?.faqs) && seoInfo.faqs.length > 0
        ? `<section><h2>Frequently Asked Questions</h2>${seoInfo.faqs.map(f => `<div><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></div>`).join('')}</section>`
        : '';
      const noticeHtml = tool.category === 'Downloader'
        ? `<p><strong>Authorized &amp; Personal Use Only:</strong> Use this tool strictly for public-domain videos, Creative Commons content, or media you own or have permission to save.</p>`
        : '';

      const preferredRel = Array.isArray(seoInfo?.relatedTools)
        ? seoInfo.relatedTools.map(id => tools.find(t => t.id === id)).filter(Boolean)
        : [];
      const relList = preferredRel.length > 0
        ? preferredRel
        : tools.filter(t => t.id !== tool.id && t.category === tool.category && t.routes && t.routes.length > 0).slice(0, 4);
      const relatedHtml = relList.length > 0
        ? `<aside><h2>Related Tools</h2><ul>${relList.filter(t => t.routes && t.routes[0]).map(t => `<li><a href="${escapeAttr(t.routes[0])}">${escapeHtml(t.title)}</a> — ${escapeHtml(t.desc)}</li>`).join('')}</ul></aside>`
        : '';

      const toolBodyHtml = wrapBodyHtml(`
        <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="${escapeAttr(parentPath)}">${escapeHtml(parentName)}</a> / <span>${escapeHtml(h1)}</span></nav>
        <article>
          <h1>${escapeHtml(h1)}</h1>
          <p>${escapeHtml(introText)}</p>
          ${noticeHtml}
          ${howToHtml}
          ${featuresHtml}
          ${articleHtml}
          ${faqsHtml}
          ${relatedHtml}
        </article>
      `);

      const primaryRoute = tool.routes[0];
      const isPrimaryOrDifferentiated = route === primaryRoute || route === '/url-to-mp4-converter';

      pagesToPrerender.push({
        path: route,
        canonicalPath: isPrimaryOrDifferentiated ? route : primaryRoute,
        title,
        desc,
        h1,
        noindex: !isPrimaryOrDifferentiated,
        bodyHtml: toolBodyHtml,
        schemas
      });
    });
  });

  // 6. Blog Posts
  BLOG_POSTS.forEach(post => {
    const title = post.seoTitle || `${post.title} | All Tool Master Blog`;
    const desc = post.metaDescription || post.excerpt;
    const h1 = post.title;
    const url = `${DOMAIN}/blog/${post.slug}`;
    const isoDate = parseDateToISO(post.date);

    const articleSchema = {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: post.title,
      description: post.excerpt,
      url,
      author: {
        '@type': 'Person',
        name: 'Vansh Shah',
        jobTitle: 'Founder',
        url: 'https://www.linkedin.com/in/vansh-shah-824926291/'
      },
      publisher: {
        '@type': 'Organization',
        name: 'All Tool Master',
        logo: {
          '@type': 'ImageObject',
          url: `${DOMAIN}/logo.png`
        }
      },
      datePublished: isoDate,
      dateModified: '2026-06-15',
      image: `${DOMAIN}/logo.png`
    };

    const breadcrumbs = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: DOMAIN
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Blog',
          item: `${DOMAIN}/blog`
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: post.title,
          item: url
        }
      ]
    };

    const schemas = [articleSchema, breadcrumbs];

    const relatedBlogTool = post.relatedToolId ? tools.find(t => t.id === post.relatedToolId) : null;
    const blogBodyHtml = wrapBodyHtml(`
      <nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/blog">Blog</a> / <span>${escapeHtml(post.title)}</span></nav>
      <article>
        <h1>${escapeHtml(post.title)}</h1>
        <p>By ${escapeHtml(post.author || 'Vansh Shah')} &bull; ${escapeHtml(post.date || '')} &bull; ${escapeHtml(post.readTime || '5 min read')}</p>
        <p><strong>${escapeHtml(post.excerpt)}</strong></p>
        ${markdownToHtml(post.content)}
        ${relatedBlogTool && relatedBlogTool.routes && relatedBlogTool.routes[0] ? `<aside><h2>Try the Related Tool</h2><p><a href="${escapeAttr(relatedBlogTool.routes[0])}">${escapeHtml(relatedBlogTool.title)}</a> — ${escapeHtml(relatedBlogTool.desc)}</p></aside>` : ''}
      </article>
    `);

    const wordCount = (post.content || '').trim().split(/\s+/).length;
    const isThinPost = wordCount < 250 || post.slug.includes('namecheap-review-domain-hosting-deals');

    pagesToPrerender.push({
      path: `/blog/${post.slug}`,
      title,
      desc,
      h1,
      noindex: isThinPost,
      bodyHtml: blogBodyHtml,
      schemas
    });
  });

  console.log(`Prerendering ${pagesToPrerender.length} routes...`);

  // Write pre-rendered pages
  pagesToPrerender.forEach(page => {
    let html = templateHtml;
    
    // Replace title
    html = html.replace(/<title>[^<]*<\/title>/g, () => `<title>${escapeHtml(page.title)}</title>`);
    
    // Replace description
    html = html.replace(
      /<meta name="description" content="[^"]*" \/>/g,
      () => `<meta name="description" content="${escapeAttr(page.desc)}" />`
    );

    // Inject full semantic HTML inside root for search crawlers and AdSense verification
    const rootHtml = page.bodyHtml || `<h1>${escapeHtml(page.h1)}</h1><p>${escapeHtml(page.desc)}</p>`;
    html = html.replace(
      /<div id="root"><\/div>/g,
      () => `<div id="root">${rootHtml}</div>`
    );
    
    // Replace canonical URL (homepage has trailing slash, subpages do not; alias routes point to primary canonical)
    const targetCanonical = page.canonicalPath || page.path;
    const canonicalUrl = `${DOMAIN}${targetCanonical === '/' ? '/' : targetCanonical.replace(/\/+$/, '')}`;
    html = html.replace(
      /<link rel="canonical" href="[^"]*" id="canonical-url" \/>/g,
      () => `<link rel="canonical" href="${escapeAttr(canonicalUrl)}" id="canonical-url" />`
    );

    // Replace Open Graph title, description, url
    html = html.replace(
      /<meta property="og:title" id="og-title" content="[^"]*" \/>/g,
      () => `<meta property="og:title" id="og-title" content="${escapeAttr(page.title)}" />`
    );
    html = html.replace(
      /<meta property="og:description" id="og-desc" content="[^"]*" \/>/g,
      () => `<meta property="og:description" id="og-desc" content="${escapeAttr(page.desc)}" />`
    );
    html = html.replace(
      /<meta property="og:url" id="og-url" content="[^"]*" \/>/g,
      () => `<meta property="og:url" id="og-url" content="${escapeAttr(canonicalUrl)}" />`
    );

    // Replace Twitter Card title, description
    html = html.replace(
      /<meta name="twitter:title" id="twitter-title" content="[^"]*" \/>/g,
      () => `<meta name="twitter:title" id="twitter-title" content="${escapeAttr(page.title)}" />`
    );
    html = html.replace(
      /<meta name="twitter:description" id="twitter-desc" content="[^"]*" \/>/g,
      () => `<meta name="twitter:description" id="twitter-desc" content="${escapeAttr(page.desc)}" />`
    );

    // Update robots meta tag for noindex pages
    if (page.noindex) {
      html = html.replace(
        /<meta id="robots-meta" name="robots" content="index, follow" \/>/g,
        '<meta id="robots-meta" name="robots" content="noindex, nofollow" />'
      );
    } else {
      html = html.replace(
        /<meta id="robots-meta" name="robots" content="index, follow" \/>/g,
        '<meta id="robots-meta" name="robots" content="index, follow" />'
      );
    }

    // Inject dynamic schemas
    const schemaStr = JSON.stringify(page.schemas);
    html = html.replace(
      /<script type="application\/ld\+json" id="dynamic-schema">{}<\/script>/g,
      () => `<script type="application/ld+json" id="dynamic-schema">${schemaStr}</script>`
    );

    // Save output file
    if (page.path === '/') {
      // Homepage directly overwrites dist/index.html
      fs.writeFileSync(indexHtmlPath, html, 'utf8');
    } else {
      const relativeDestPath = `${page.path.replace(/^\//, '')}.html`;
      const destFilePath = path.join(distDir, relativeDestPath);
      
      fs.mkdirSync(path.dirname(destFilePath), { recursive: true });
      fs.writeFileSync(destFilePath, html, 'utf8');

      // Also save as directory index.html for Vercel static routing compatibility
      const dirDestPath = path.join(distDir, page.path.replace(/^\//, ''), 'index.html');
      fs.mkdirSync(path.dirname(dirDestPath), { recursive: true });
      fs.writeFileSync(dirDestPath, html, 'utf8');
    }
  });

  console.log('Static prerendering complete!');
}

prerender();
