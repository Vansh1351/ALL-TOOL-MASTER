import React, { useState } from 'react';
import { FiLayers, FiYoutube, FiLinkedin, FiSend, FiMail, FiPhone, FiBriefcase } from 'react-icons/fi';
import { TOOLS_DATA } from './ToolGrid';

export default function Footer({ setView, navigate }) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (!email) return;
    setSubmitting(true);
    setStatusMsg('');

    const accessKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY || 'YOUR_ACCESS_KEY_HERE';

    if (!accessKey || accessKey === 'YOUR_ACCESS_KEY_HERE') {
      console.warn("Web3Forms access key is not set. Please set VITE_WEB3FORMS_ACCESS_KEY in .env");
      alert(`Thank you for subscribing with: ${email}`);
      setEmail('');
      setSubmitting(false);
      return;
    }

    try {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          access_key: accessKey,
          email: email,
          subject: 'New Newsletter Subscription',
          message: `Email ${email} has subscribed to the newsletter.`,
          from_name: 'All Tool Master Newsletter'
        })
      });

      const result = await response.json();
      if (result.success) {
        setStatusMsg('Subscribed successfully!');
        setEmail('');
      } else {
        setStatusMsg(result.message || 'Failed to subscribe. Please try again.');
      }
    } catch (err) {
      setStatusMsg('Failed to subscribe. Check your connection.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLinkClick = (viewId) => {
    navigate(viewId);
  };

  const handleToolClick = (toolId) => {
    const tool = TOOLS_DATA.find(t => t.id === toolId);
    if (tool) {
      navigate('tool-page', tool);
    }
  };

  const downloaders = TOOLS_DATA.filter(t => t.category === 'Downloader');
  const convertersAndUtils = TOOLS_DATA.filter(t => t.category === 'Converter' || t.category === 'Utility');
  const aiTools = TOOLS_DATA.filter(t => t.category === 'AI Tool');
  const aiMid = Math.ceil(aiTools.length / 2);
  const aiGroup1 = aiTools.slice(0, aiMid);
  const aiGroup2 = aiTools.slice(aiMid);

  const linkStyle = {
    color: 'var(--text-muted)',
    cursor: 'pointer',
    textDecoration: 'none',
    transition: 'color 0.15s ease',
    lineHeight: '1.4'
  };

  return (
    <footer className="glass-panel" style={{
      borderRadius: '16px 16px 0 0',
      borderBottom: 'none',
      borderLeft: 'none',
      borderRight: 'none',
      padding: '48px 0 28px 0',
      marginTop: '40px',
      background: 'var(--bg-navbar)'
    }}>
      <div className="container">
        
        {/* Top Row: Brand, Resources, Legal, Subscribe */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.3fr 0.85fr 0.85fr 1.15fr',
          gap: '32px',
          paddingBottom: '36px',
          borderBottom: '1px solid var(--border-color)'
        }} className="footer-grid">
          
          {/* Column 1: About */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => handleLinkClick('dashboard')}>
              <img 
                src="/logo.png" 
                alt="All Tool Master Logo" 
                style={{ 
                  height: '28px', 
                  width: '28px',
                  borderRadius: '6px',
                  objectFit: 'cover'
                }} 
              />
              <span style={{ fontSize: '18px', fontWeight: '800' }}>AllTool<span className="text-gradient">Master</span></span>
            </div>
            
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', lineHeight: '1.6', margin: 0 }}>
              All Tool Master is an AI-powered File Converter, URL Downloader, and Productivity Hub built by <strong>Vansh Shah</strong> from Mumbai, India. Free, fast, and secure — no signup required.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px', color: 'var(--text-muted)' }}>
              <a href="mailto:vhshah1711@gmail.com" style={{ ...linkStyle, display: 'flex', alignItems: 'center', gap: '6px' }}><FiMail size={13} /> vhshah1711@gmail.com</a>
              <a href="tel:+919820901789" style={{ ...linkStyle, display: 'flex', alignItems: 'center', gap: '6px' }}><FiPhone size={13} /> +91 98209 01789</a>
              <a href="/portfolio" onClick={(e) => { e.preventDefault(); handleLinkClick('portfolio'); }} style={{ color: 'var(--accent-color)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '6px', opacity: 0.95, marginTop: '2px', fontWeight: 600 }}><FiBriefcase size={13} /> Portfolio</a>
            </div>
          </div>

          {/* Column 2: Resources & Hubs */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>Resources</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', fontSize: '13px' }}>
              <a href="/converter" onClick={(e) => { e.preventDefault(); handleLinkClick('converter'); }} style={{ ...linkStyle, fontWeight: '700' }}>File Converters</a>
              <a href="/downloader" onClick={(e) => { e.preventDefault(); handleLinkClick('downloader'); }} style={{ ...linkStyle, fontWeight: '700' }}>Video Downloaders</a>
              <a href="/ai-notes" onClick={(e) => { e.preventDefault(); handleLinkClick('ai-notes'); }} style={{ ...linkStyle, fontWeight: '700' }}>AI Notes &amp; Subtitles</a>
              <a href="/utility" onClick={(e) => { e.preventDefault(); handleLinkClick('utility'); }} style={{ ...linkStyle, fontWeight: '700' }}>Digital Utilities</a>
              <a href="/url-to-mp4-converter" onClick={(e) => { e.preventDefault(); if (typeof window !== 'undefined') window.history.pushState({}, '', '/url-to-mp4-converter'); handleToolClick('url-to-mp4'); }} style={linkStyle}>URL to MP4 Converter</a>
              <a href="/convert/mp4-to-mp3" onClick={(e) => { e.preventDefault(); if (typeof window !== 'undefined') window.history.pushState({}, '', '/convert/mp4-to-mp3'); handleToolClick('mp4-to-mp3'); }} style={linkStyle}>MP4 to MP3 Converter</a>
              <a href="/gemini-watermark-remover" onClick={(e) => { e.preventDefault(); if (typeof window !== 'undefined') window.history.pushState({}, '', '/gemini-watermark-remover'); handleToolClick('gemini-watermark-remover'); }} style={linkStyle}>Gemini Watermark Remover</a>
              <a href="/blog" onClick={(e) => { e.preventDefault(); handleLinkClick('blog-list'); }} style={{ ...linkStyle, fontWeight: '700' }}>Blog Articles</a>
              <a href="/about" onClick={(e) => { e.preventDefault(); handleLinkClick('about'); }} style={linkStyle}>About Us</a>
              <a href="/author/vansh-shah" onClick={(e) => { e.preventDefault(); handleLinkClick('author'); }} style={linkStyle}>About the Author</a>
              <a href="/faqs" onClick={(e) => { e.preventDefault(); handleLinkClick('faqs'); }} style={linkStyle}>FAQs</a>
              <a href="/contact" onClick={(e) => { e.preventDefault(); handleLinkClick('contact'); }} style={linkStyle}>Contact Us</a>
            </div>
          </div>

          {/* Column 3: Legal & Policies */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>Legal & Trust</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '9px', fontSize: '13px' }}>
              <a href="/privacy" onClick={(e) => { e.preventDefault(); handleLinkClick('privacy'); }} style={linkStyle}>Privacy Policy</a>
              <a href="/terms" onClick={(e) => { e.preventDefault(); handleLinkClick('terms'); }} style={linkStyle}>Terms of Service</a>
              <a href="/disclaimer" onClick={(e) => { e.preventDefault(); handleLinkClick('disclaimer'); }} style={linkStyle}>Disclaimer</a>
              <a href="/dmca" onClick={(e) => { e.preventDefault(); handleLinkClick('dmca'); }} style={linkStyle}>DMCA Notice</a>
              <a href="/editorial-policy" onClick={(e) => { e.preventDefault(); handleLinkClick('editorial-policy'); }} style={linkStyle}>Editorial Policy</a>
              <a href="/cookie-policy" onClick={(e) => { e.preventDefault(); handleLinkClick('cookie-policy'); }} style={linkStyle}>Cookie Policy</a>
              <a href="/accessibility" onClick={(e) => { e.preventDefault(); handleLinkClick('accessibility'); }} style={linkStyle}>Accessibility</a>
              <a href="/affiliate-disclosure" onClick={(e) => { e.preventDefault(); handleLinkClick('affiliate-disclosure'); }} style={linkStyle}>Affiliate Disclosure</a>
            </div>
          </div>

          {/* Column 4: Newsletter & Social */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h4 style={{ fontSize: '13px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>Subscribe</h4>
            <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0, lineHeight: '1.5' }}>Get notified when we add new utilities and AI tools.</p>
            
            <form onSubmit={handleSubscribe} style={{ display: 'flex', gap: '8px' }}>
              <input
                type="email"
                placeholder="Enter email..."
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                style={{ padding: '8px 12px', fontSize: '13px', height: '40px', flex: 1 }}
                required
                disabled={submitting}
              />
              <button type="submit" className="btn btn-primary" style={{ padding: '0 16px', height: '40px' }} disabled={submitting}>
                {submitting ? '...' : <FiSend />}
              </button>
            </form>
            {statusMsg && (
              <span style={{ fontSize: '11px', color: statusMsg.includes('successfully') ? '#10b981' : '#ef4444', marginTop: '-6px', display: 'block', fontWeight: '600' }}>
                {statusMsg}
              </span>
            )}

            <div style={{ display: 'flex', gap: '14px', marginTop: '4px' }}>
              <a href="https://www.linkedin.com/in/vansh-shah-824926291/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', fontSize: '18px' }} title="LinkedIn"><FiLinkedin /></a>
              <a href="https://www.youtube.com/@VANSHSHAH-india" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', fontSize: '18px' }} title="YouTube"><FiYoutube /></a>
              <a href="mailto:vhshah1711@gmail.com" style={{ color: 'var(--text-muted)', fontSize: '18px' }} title="Email"><FiMail /></a>
            </div>
          </div>

        </div>

        {/* Tools Directory Row: 4 Balanced Equal-Height Columns */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: '28px',
          padding: '32px 0'
        }} className="footer-tools-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h4 style={{ fontSize: '12.5px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 4px 0', color: 'var(--accent-color)' }}>1. Downloaders</h4>
            {downloaders.map(t => (
              <a key={t.id} href={t.routes[0]} onClick={(e) => { e.preventDefault(); handleToolClick(t.id); }} className="footer-tool-link" style={{ ...linkStyle, fontSize: '12.5px' }}>
                {t.title}
              </a>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h4 style={{ fontSize: '12.5px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 4px 0', color: 'var(--accent-color)' }}>2. Converters & Utilities</h4>
            {convertersAndUtils.map(t => (
              <a key={t.id} href={t.routes[0]} onClick={(e) => { e.preventDefault(); handleToolClick(t.id); }} className="footer-tool-link" style={{ ...linkStyle, fontSize: '12.5px' }}>
                {t.title}
              </a>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h4 style={{ fontSize: '12.5px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 4px 0', color: 'var(--accent-color)' }}>3. AI Productivity</h4>
            {aiGroup1.map(t => (
              <a key={t.id} href={t.routes[0]} onClick={(e) => { e.preventDefault(); handleToolClick(t.id); }} className="footer-tool-link" style={{ ...linkStyle, fontSize: '12.5px' }}>
                {t.title}
              </a>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h4 style={{ fontSize: '12.5px', fontWeight: '800', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '0 0 4px 0', color: 'var(--accent-color)' }}>4. AI Writing & Studio</h4>
            {aiGroup2.map(t => (
              <a key={t.id} href={t.routes[0]} onClick={(e) => { e.preventDefault(); handleToolClick(t.id); }} className="footer-tool-link" style={{ ...linkStyle, fontSize: '12.5px' }}>
                {t.title}
              </a>
            ))}
          </div>
        </div>

        {/* Bottom copyright */}
        <div style={{
          borderTop: '1px solid var(--border-color)',
          paddingTop: '20px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '12px',
          color: 'var(--text-muted)',
          flexWrap: 'wrap',
          gap: '12px'
        }} className="footer-bottom">
          <span>&copy; {new Date().getFullYear()} All Tool Master by Vansh Shah. All rights reserved.</span>
          <div style={{ display: 'flex', gap: '18px' }}>
            <a href="/about" onClick={(e) => { e.preventDefault(); handleLinkClick('about'); }} style={linkStyle}>About Us</a>
            <a href="/contact" onClick={(e) => { e.preventDefault(); handleLinkClick('contact'); }} style={linkStyle}>Contact</a>
            <a href="/faqs" onClick={(e) => { e.preventDefault(); handleLinkClick('faqs'); }} style={linkStyle}>FAQs</a>
          </div>
        </div>

      </div>

      <style>{`
        .footer-tool-link:hover {
          color: var(--accent-color) !important;
        }
        @media (max-width: 960px) {
          .footer-grid, .footer-tools-grid {
            grid-template-columns: 1fr 1fr !important;
          }
        }
        @media (max-width: 600px) {
          .footer-grid, .footer-tools-grid {
            grid-template-columns: 1fr !important;
            gap: 28px !important;
          }
          .footer-bottom {
            flex-direction: column !important;
            text-align: center;
          }
        }
      `}</style>
    </footer>
  );
}
