import React from 'react';

export default function PrivacyPage() {
  return (
    <div style={{ padding: '60px 0' }} className="animate-fade-in">
      <div className="container" style={{ maxWidth: '800px' }}>
        <div className="glass-panel" style={{ padding: '40px', borderRadius: '24px' }}>
          
          <h1 style={{ fontSize: '32px', fontWeight: '800', marginBottom: '24px' }}>
            Privacy <span className="text-gradient">Policy</span>
          </h1>
          
          <p style={{ color: 'var(--text-muted)', fontSize: '12px', marginBottom: '30px' }}>
            Effective Date: May 20, 2026
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', fontSize: '14px', lineHeight: '1.7', color: 'var(--text-muted)' }}>
            
            <section>
              <h3 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-main)', marginBottom: '10px' }}>
                1. Data Collection and Usage
              </h3>
              <p>
                At All Tool Master, we respect your privacy. We do not require account registration or collection of personal details (names, physical addresses, etc.) to use our digital utility suite. We only collect the technical parameters, URLs, or files you submit to perform your requested conversions and AI tasks.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-main)', marginBottom: '10px' }}>
                2. File Safety and Zero-Storage Guarantee
              </h3>
              <p>
                All media files, images, PDFs, or text logs you upload are stored in isolated RAM pools on our servers during the conversion process. Once the converter or AI processing completes, the output file is generated, sent back to your browser, and <strong>immediately deleted</strong>. We do not retain, copy, or read your private files.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-main)', marginBottom: '10px' }}>
                3. Third-Party API Integrations
              </h3>
              <p>
                Our AI productivity suite triggers the Google Gemini API and compatible speech/language endpoints to analyze files, generate transcripts, or translate documents. When using these AI tools, your uploaded input is transmitted securely solely for generating your requested output. We do not sell your uploaded files to data brokers or advertising networks.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-main)', marginBottom: '10px' }}>
                4. Cookies, Web Analytics &amp; Google AdSense Advertising
              </h3>
              <p style={{ marginBottom: '10px' }}>
                We use basic cookies and browser local storage to remember essential interface settings (such as light/dark theme preferences and your local conversion history).
              </p>
              <p>
                Third-party vendors, including Google, use cookies to serve ads based on a user&apos;s prior visits to All Tool Master or other websites. Google&apos;s use of advertising cookies enables it and its partners to serve ads based on your visit to this site and/or other sites on the Internet. Users may opt out of personalized advertising by visiting <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-color)', textDecoration: 'underline' }}>Google Ads Settings</a> or <a href="https://www.aboutads.info/choices/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-color)', textDecoration: 'underline' }}>aboutads.info</a>.
              </p>
            </section>

            <section>
              <h3 style={{ fontSize: '18px', fontWeight: '800', color: 'var(--text-main)', marginBottom: '10px' }}>
                5. Contact Us
              </h3>
              <p>
                If you have questions regarding this Privacy Policy or your data rights, please contact our privacy compliance desk at <a href="mailto:vhshah1711@gmail.com" style={{ color: 'var(--accent-color)', textDecoration: 'none' }}>vhshah1711@gmail.com</a>.
              </p>
            </section>

          </div>

        </div>
      </div>
    </div>
  );
}
