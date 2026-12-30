const fs = require('fs');
const path = require('path');

const domain = 'https://alltoolmaster.me';
const dateStr = new Date().toISOString().split('T')[0];

async function getSubstantiveBlogSlugs() {
  try {
    const mod = await import('./src/blogData.js');
    const posts = mod.BLOG_POSTS || [];
    return posts
      .filter(p => (p.content || '').trim().split(/\s+/).length >= 250 && !p.slug.includes('namecheap-review-domain-hosting-deals'))
      .map(p => p.slug);
  } catch (e) {
    console.warn('Fallback blog slug parse:', e.message);
    return [];
  }
}

function getToolRoutes() {
  const toolGridPath = path.join(__dirname, 'src', 'components', 'ToolGrid.jsx');
  if (!fs.existsSync(toolGridPath)) return [];
  
  const content = fs.readFileSync(toolGridPath, 'utf8');
  const routes = [];
  const regex = /routes:\s*\[([^\]]+)\]/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const routeStrings = match[1].split(',').map(s => s.trim().replace(/['"]/g, '')).filter(Boolean);
    // Include ONLY primary canonical route (routes[0]) + differentiated /url-to-mp4-converter
    if (routeStrings[0] && !routes.includes(routeStrings[0])) {
      routes.push(routeStrings[0]);
    }
    if (routeStrings.includes('/url-to-mp4-converter') && !routes.includes('/url-to-mp4-converter')) {
      routes.push('/url-to-mp4-converter');
    }
  }
  return routes;
}

const generateSitemap = async () => {
  const slugs = await getSubstantiveBlogSlugs();
  const toolRoutes = getToolRoutes();
  
  const staticRoutes = [
    '/',
    '/portfolio',
    '/about',
    '/contact',
    '/faqs',
    '/editorial-policy',
    '/cookie-policy',
    '/accessibility',
    '/affiliate-disclosure',
    '/author/vansh-shah'
  ];
  
  const hubRoutes = [
    '/converter',
    '/downloader',
    '/ai-notes',
    '/blog',
    '/utility'
  ];
  
  const excludeRoutes = [
    '/deals',
    '/privacy',
    '/terms',
    '/dmca',
    '/disclaimer'
  ];
  
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  
  const processedRoutes = new Set();
  
  function addRoute(route, priority, freq) {
    // Check if route is excluded or already processed
    if (processedRoutes.has(route)) return;
    
    // Explicitly exclude requested pages and any deals/hosting routes
    if (excludeRoutes.includes(route) || route.startsWith('/deals') || route.startsWith('/hosting')) {
      return;
    }
    
    processedRoutes.add(route);
    
    xml += '  <url>\n';
    xml += `    <loc>${route === '/' ? `${domain}/` : `${domain}${route.replace(/\/+$/, '')}`}</loc>\n`;
    xml += `    <lastmod>${dateStr}</lastmod>\n`;
    xml += `    <changefreq>${freq}</changefreq>\n`;
    xml += `    <priority>${priority}</priority>\n`;
    xml += '  </url>\n';
  }
  
  // 1. Homepage
  addRoute('/', '1.0', 'daily');
  
  // 2. Hub pages
  hubRoutes.forEach(r => addRoute(r, '0.9', 'weekly'));
  
  // 3. Tool pages
  toolRoutes.forEach(r => addRoute(r, '0.8', 'monthly'));
  
  // 4. Blog posts
  slugs.forEach(slug => addRoute(`/blog/${slug}`, '0.7', 'monthly'));
  
  // 5. Info pages
  staticRoutes.forEach(r => addRoute(r, '0.5', 'monthly'));
  
  xml += '</urlset>\n';
  
  const destDir = path.join(__dirname, 'public');
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }
  
  const destPath = path.join(destDir, 'sitemap.xml');
  fs.writeFileSync(destPath, xml, 'utf8');
  console.log(`Successfully generated sitemap.xml with ${processedRoutes.size} pages at ${destPath}`);
};

generateSitemap();
