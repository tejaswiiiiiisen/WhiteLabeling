const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns').promises;
const axios = require('axios');
const cheerio = require('cheerio');
const mongoose = require('mongoose');
const followRedirects = require('follow-redirects');
const { createProxyMiddleware, fixRequestBody, responseInterceptor } = require('http-proxy-middleware');
const WhiteLabelConfig = require('../models/WhiteLabelConfig');
const SavedWhiteLabelProject = require('../models/SavedWhiteLabelProject');
const { parsePublicWebUrl, isPublicAddress } = require('../utils/publicWebUrl');

// Max HTTP Header Size (128 KB) to prevent HPE_HEADER_OVERFLOW on heavy upstream response headers (Gemini, Google, YouTube)
const MAX_HEADER_SIZE = 131072;

http.globalAgent.maxHeaderSize = MAX_HEADER_SIZE;
https.globalAgent.maxHeaderSize = MAX_HEADER_SIZE;

const sharedHttpAgent = new http.Agent({
  keepAlive: true,
  maxHeaderSize: MAX_HEADER_SIZE,
});

const sharedHttpsAgent = new https.Agent({
  keepAlive: true,
  maxHeaderSize: MAX_HEADER_SIZE,
});

// Custom transport wrapper ensuring follow-redirects always inherits maxHeaderSize: 131072
const customHttpTransport = {
  request: (options, callback) => {
    options.maxHeaderSize = MAX_HEADER_SIZE;
    if (!options.beforeRedirect) {
      options.beforeRedirect = (opts) => { opts.maxHeaderSize = MAX_HEADER_SIZE; };
    }
    return followRedirects.http.request(options, callback);
  },
};

const customHttpsTransport = {
  request: (options, callback) => {
    options.maxHeaderSize = MAX_HEADER_SIZE;
    if (!options.beforeRedirect) {
      options.beforeRedirect = (opts) => { opts.maxHeaderSize = MAX_HEADER_SIZE; };
    }
    return followRedirects.https.request(options, callback);
  },
};

// Restrictive or bloated headers that break iframes or exceed limits
const RESTRICTIVE_OR_BLOATED_HEADERS = [
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
  'cross-origin-embedder-policy',
  'cross-origin-opener-policy',
  'cross-origin-resource-policy',
  'clear-site-data',
  'permissions-policy',
  'feature-policy',
  'strict-transport-security',
  'report-to',
  'nel',
  'expect-ct',
  'server-timing',
  'content-security-policy-report-to',
  'x-content-security-policy',
  'x-webkit-csp',
];

/**
 * Strips restrictive anti-iframe and bloated security headers from response
 */
function stripRestrictiveHeaders(res, upstreamHeaders = {}) {
  for (const h of RESTRICTIVE_OR_BLOATED_HEADERS) {
    res.removeHeader(h);
    res.removeHeader(h.toLowerCase());
    if (upstreamHeaders && typeof upstreamHeaders === 'object') {
      delete upstreamHeaders[h];
      delete upstreamHeaders[h.toLowerCase()];
    }
  }
}

const configCache = new Map();
const CACHE_TTL_MS = 15000;
const proxyAgents = new Map();

// Global Active Target Origin tracker for dynamic unmatched asset routing
let activeTargetOrigin = 'https://www.youtube.com';

/**
 * Escapes regex special characters
 */
function escapeRegExp(string) {
  return String(string || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeColor(value, fallback) {
  const color = String(value || '').trim();
  return /^(#[\da-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,20})$/i.test(color) ? color : fallback;
}

/**
 * Normalizes project document or JSON object into a consistent configuration format
 */
function normalizeConfig(doc) {
  if (!doc) return null;
  const b = doc.branding || {};
  const toggles = doc.toggles || {};
  const targetSourceUrl = doc.targetSourceUrl || doc.targetUrl || doc.target || 'http://localhost:3000';
  const whiteLabelDomain = doc.whiteLabelDomain || doc.customDomain || doc.subdomain || 'proxy.macenza.io';
  const brandName = b.brandName || b.clientBrandName || doc.brandName || doc.clientBrandName || doc.projectName || 'White-Label Project';
  const logoUrl = b.logoUrl || doc.logoUrl || '';
  const faviconUrl = b.faviconUrl || doc.faviconUrl || '';
  const primaryColor = safeColor(b.primaryColor || doc.primaryColor, '#2563EB');
  const secondaryColor = safeColor(b.secondaryColor || doc.secondaryColor, '#1E40AF');
  const customCss = doc.cssOverrides || b.customCss || doc.customCss || '';
  const customJs = b.customJs || doc.customJs || '';
  const autoThemeColors = b.autoThemeColors ?? doc.autoThemeColors ?? toggles.autoTheme ?? true;
  const hideFooter = Boolean(b.hideFooter ?? doc.hideFooter ?? toggles.hideFooter ?? false);
  const hideHeader = Boolean(b.hideHeader ?? doc.hideHeader ?? toggles.hideHeader ?? false);
  const findAndReplace = (doc.findReplaceRules || doc.findAndReplace || [])
    .map((r) => ({
      findText: r.findText || r.find || '',
      replaceWith: r.replaceWith ?? r.replace ?? '',
    }))
    .filter((r) => r.findText);

  const id = doc.id || (doc._id ? String(doc._id) : 'proj-preview');

  return {
    _id: id,
    id,
    projectName: doc.projectName || brandName,
    targetSourceUrl,
    whiteLabelDomain,
    branding: {
      brandName,
      clientBrandName: brandName,
      logoUrl,
      faviconUrl,
      primaryColor,
      secondaryColor,
      autoThemeColors,
      hideFooter,
      hideHeader,
      customCss,
      customJs,
    },
    findAndReplace,
    findReplaceRules: findAndReplace,
  };
}

/**
 * Resolves a project configuration from MongoDB (WhiteLabelConfig or SavedWhiteLabelProject)
 * or local backend/data/projects.json
 */
async function findProjectOrConfig(projectId) {
  if (!projectId) return null;
  const idStr = String(projectId).trim();

  // Cache check
  const cached = configCache.get(`proj:${idStr}`);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.config;
  }

  // 1. Try WhiteLabelConfig in MongoDB
  if (mongoose.connection.readyState === 1) {
    try {
      if (mongoose.Types.ObjectId.isValid(idStr)) {
        const doc = await WhiteLabelConfig.findById(idStr).lean();
        if (doc) {
          const cfg = normalizeConfig(doc);
          configCache.set(`proj:${idStr}`, { config: cfg, timestamp: Date.now() });
          return cfg;
        }
      }
      const docByDomain = await WhiteLabelConfig.findOne({
        $or: [{ whiteLabelDomain: idStr }, { projectName: idStr }],
      }).lean();
      if (docByDomain) {
        const cfg = normalizeConfig(docByDomain);
        configCache.set(`proj:${idStr}`, { config: cfg, timestamp: Date.now() });
        return cfg;
      }
    } catch (_) {}
  }

  // 2. Try SavedWhiteLabelProject in MongoDB
  if (mongoose.connection.readyState === 1) {
    try {
      if (mongoose.Types.ObjectId.isValid(idStr)) {
        const doc = await SavedWhiteLabelProject.findById(idStr).lean();
        if (doc) {
          const cfg = normalizeConfig(doc);
          configCache.set(`proj:${idStr}`, { config: cfg, timestamp: Date.now() });
          return cfg;
        }
      }
      const docBySub = await SavedWhiteLabelProject.findOne({
        $or: [{ customDomain: idStr }, { subdomain: idStr }, { projectName: idStr }],
      }).lean();
      if (docBySub) {
        const cfg = normalizeConfig(docBySub);
        configCache.set(`proj:${idStr}`, { config: cfg, timestamp: Date.now() });
        return cfg;
      }
    } catch (_) {}
  }

  // 3. Try reading from backend/data/projects.json
  try {
    const dataFilePath = path.join(__dirname, '..', 'data', 'projects.json');
    if (fs.existsSync(dataFilePath)) {
      const raw = fs.readFileSync(dataFilePath, 'utf8');
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const matched = list.find(
          (p) =>
            p.id === idStr ||
            p._id === idStr ||
            p.customDomain === idStr ||
            p.subdomain === idStr ||
            (p.projectName && p.projectName.toLowerCase() === idStr.toLowerCase())
        );
        if (matched) {
          const cfg = normalizeConfig(matched);
          configCache.set(`proj:${idStr}`, { config: cfg, timestamp: Date.now() });
          return cfg;
        }
      }
    }
  } catch (_) {}

  return null;
}

/**
 * Deep Cheerio HTML/CSS/Branding Transformation & SPA Script Injection
 */
function transformHtmlWithBranding(htmlString, config, resolvedFinalTargetUrl, projectId) {
  if (!htmlString || typeof htmlString !== 'string') return htmlString;

  const $ = cheerio.load(htmlString, {
    decodeEntities: false,
    xmlMode: false,
  });

  const branding = config.branding || {};
  const rules = Array.isArray(config.findAndReplace) ? config.findAndReplace : [];
  const clientBrandName = String(branding.brandName || branding.clientBrandName || config.projectName || '').trim();
  const primaryColor = safeColor(branding.primaryColor, '#2563EB');
  const secondaryColor = safeColor(branding.secondaryColor, '#1E40AF');
  const customCss = branding.customCss || '';
  const customJs = branding.customJs || '';
  const autoThemeColors = branding.autoThemeColors !== false;
  const hideFooter = Boolean(branding.hideFooter);
  const hideHeader = Boolean(branding.hideHeader);
  const logoUrl = branding.logoUrl ? branding.logoUrl.trim() : '';
  const faviconUrl = branding.faviconUrl ? branding.faviconUrl.trim() : '';

  // 1. Strip all anti-iframe, CSP, and Cross-Origin meta tags from the HTML
  $('meta[http-equiv*="content-security-policy" i]').remove();
  $('meta[http-equiv*="x-frame-options" i]').remove();
  $('meta[http-equiv*="cross-origin" i]').remove();

  // 2. Title & Meta tags replacement
  if (clientBrandName) {
    if ($('title').length > 0) {
      $('title').text(clientBrandName);
    } else {
      $('head').append(`<title>${clientBrandName}</title>`);
    }

    $('meta[property="og:title"]').attr('content', clientBrandName);
    $('meta[name="twitter:title"]').attr('content', clientBrandName);
    $('meta[property="og:site_name"]').attr('content', clientBrandName);
  }

  // 3. Favicon replacement
  if (faviconUrl) {
    $('link[rel*="icon"]').remove();
    $('link[rel="apple-touch-icon"]').remove();
    $('head').append(
      `<link rel="icon" type="image/x-icon" href="${faviconUrl}" data-wl-injected="true">\n` +
      `<link rel="apple-touch-icon" href="${faviconUrl}" data-wl-injected="true">\n`
    );
  }

  // 4. Logo replacement (Images and SVG containers)
  if (logoUrl) {
    const brandAlt = clientBrandName || 'Brand Logo';

    // A. Direct img tag selectors
    const logoImgSelectors = [
      'header img',
      'nav img',
      '.navbar img',
      '.logo img',
      '#logo img',
      'img[src*="logo" i]',
      'img[alt*="logo" i]',
      'img[class*="logo" i]',
      'img[id*="logo" i]',
      'a[class*="brand" i] img',
      'a[class*="navbar-brand" i] img',
    ];

    logoImgSelectors.forEach((sel) => {
      $(sel).each((_, el) => {
        $(el).attr('src', logoUrl);
        if ($(el).attr('srcset')) {
          $(el).attr('srcset', logoUrl);
        }
        $(el).attr('data-wl-logo-replaced', 'true');
        $(el).attr('data-wl-injected', 'true');
      });
    });

    // B. Complex logo containers (Amazon, SVG sprite containers, etc.)
    const logoContainerSelectors = [
      '#nav-logo',
      '#nav-logo-sprites',
      '.nav-logo-base',
      'a#nav-logo',
      'a.nav-logo-link',
      'a[class*="brand" i]',
      'a.navbar-brand',
      'header [id*="logo" i]',
      'header [class*="logo" i]',
      'nav [id*="logo" i]',
      'nav [class*="logo" i]',
      '.site-logo',
      '#site-logo',
    ];

    logoContainerSelectors.forEach((sel) => {
      $(sel).each((_, el) => {
        if ($(el).is('img') || $(el).find('img[data-wl-logo-injected="true"]').length > 0) return;
        $(el).find('svg, span[class*="sprite" i], span[class*="logo" i]').attr('style', 'display: none !important;');
        const curStyle = $(el).attr('style') || '';
        $(el).attr('style', `${curStyle}; background-image: none !important; text-indent: 0 !important; display: inline-flex !important; align-items: center !important; text-decoration: none !important;`);
        $(el).prepend(
          `<img src="${logoUrl}" alt="${brandAlt}" data-wl-logo-injected="true" style="display:inline-block !important; max-height:42px !important; max-width:200px !important; width:auto !important; height:auto !important; object-fit:contain !important; vertical-align:middle !important;" />`
        );
      });
    });
  }

  // 5. Server-side text replacement (visible text nodes only, skipping script/style/code/pre/textarea)
  if (rules.length > 0) {
    const textWalker = $('body').length ? $('body') : $.root();
    textWalker.contents().each(function walkText() {
      if (this.type === 'text') {
        let text = this.data;
        if (!text || !text.trim()) return;
        for (const rule of rules) {
          if (rule.findText) {
            const regex = new RegExp(escapeRegExp(rule.findText), 'gi');
            text = text.replace(regex, rule.replaceWith || '');
          }
        }
        this.data = text;
        return;
      }
      if (this.type !== 'tag' || ['script', 'style', 'code', 'pre', 'textarea', 'noscript'].includes(this.name)) return;
      const node = $(this);
      for (const attr of ['alt', 'title', 'placeholder', 'aria-label']) {
        let value = node.attr(attr);
        if (!value) continue;
        for (const rule of rules) {
          if (rule.findText) {
            const regex = new RegExp(escapeRegExp(rule.findText), 'gi');
            value = value.replace(regex, rule.replaceWith || '');
          }
        }
        node.attr(attr, value);
      }
      node.contents().each(walkText);
    });
  }

  // 6. Rewrite internal navigation links to stay inside the preview proxy
  let targetOrigin = '';
  try { targetOrigin = new URL(resolvedFinalTargetUrl || config.targetSourceUrl).origin; } catch (_) {}
  const proxyPrefix = `/api/whitelabel/proxy/view/${projectId}`;

  $('a[href], form[action]').each((_, el) => {
    const attr = el.tagName === 'form' ? 'action' : 'href';
    const val = $(el).attr(attr);
    if (!val || /^(#|data:|javascript:|mailto:|tel:)/i.test(val)) return;

    try {
      if (val.startsWith('http://') || val.startsWith('https://')) {
        const parsed = new URL(val);
        if (targetOrigin && parsed.origin === targetOrigin) {
          $(el).attr(attr, `${proxyPrefix}${parsed.pathname}${parsed.search}${parsed.hash}`);
        }
      } else if (val.startsWith('/')) {
        $(el).attr(attr, `${proxyPrefix}${val}`);
      }
    } catch (_) {}
  });

  // 7. Inject <base href="..."> inside <head> right after rewriting relative paths
  // Ensures unrewritten relative assets (CSS, JS, images, fonts) resolve cleanly against the upstream origin
  const baseHref = targetOrigin ? `${targetOrigin}/` : (resolvedFinalTargetUrl || 'https://www.youtube.com/');
  $('base').remove();
  if ($('head').length > 0) {
    $('head').prepend(`<base href="${baseHref}">\n`);
  } else {
    $('html').prepend(`<head><base href="${baseHref}"></head>`);
  }

  // 8. Inject theme CSS variables, auto-theming, and layout toggles
  const injectedStyleBlock = `
    <!-- Macenza White-Label Injected Styles -->
    <style id="wl-brand-theme">
      :root {
        --wl-primary: ${primaryColor} !important;
        --wl-secondary: ${secondaryColor} !important;
        --primary: ${primaryColor} !important;
      }

      /* Logo sprite overrides */
      #nav-logo, #nav-logo-sprites, .nav-logo-base, [id*="nav-logo"] {
        background-image: none !important;
        background-position: 0 0 !important;
        text-indent: 0 !important;
      }
      #nav-logo-sprites span, #nav-logo .nav-logo-locale {
        display: none !important;
      }

      ${autoThemeColors ? `
      /* Auto-Theme Brand Primary & Secondary Colors */
      button, .btn, .btn-primary, [type="submit"], a[class*="btn"],
      [class*="bg-blue-"], [class*="bg-indigo-"] {
        background-color: ${primaryColor} !important;
        border-color: ${primaryColor} !important;
        color: #ffffff !important;
      }
      header, nav, .navbar { border-bottom: 2px solid ${primaryColor} !important; }
      a:hover, .text-primary, [class*="text-blue-"] { color: ${primaryColor} !important; }
      button:not([data-wl-no-theme]):hover,
      input[type="submit"]:hover,
      .btn-primary:hover {
        background-color: var(--wl-secondary) !important;
        border-color: var(--wl-secondary) !important;
      }
      ` : ''}

      ${hideFooter ? `
      /* Hide Original Footer */
      footer, #footer, #navFooter, .navFooter, [class*="footer" i], [id*="footer" i] {
        display: none !important;
      }
      ` : ''}

      ${hideHeader ? `
      /* Hide Original Header */
      header, #header, #navbar, #nav-main, [class*="header" i], [class*="navbar" i], [id*="header" i] {
        display: none !important;
      }
      ` : ''}

      /* Custom Overrides */
      ${customCss}
    </style>
  `;

  if ($('head').length > 0) {
    $('head').append(injectedStyleBlock);
  } else {
    $('body').prepend(injectedStyleBlock);
  }

  // 8. Client-side SPA MutationObserver Engine & Navigation Interceptor
  const clientSpaEngine = `
    <!-- Macenza Dynamic SPA & MutationObserver Replacement Engine -->
    <script id="macenza-wl-spa-engine">
      (function() {
        var rules = ${JSON.stringify(rules)};
        var brandLogo = ${JSON.stringify(logoUrl)};
        var brandName = ${JSON.stringify(clientBrandName)};
        var proxyPrefix = ${JSON.stringify(proxyPrefix)};
        var shouldHideFooter = ${JSON.stringify(hideFooter)};
        var shouldHideHeader = ${JSON.stringify(hideHeader)};

        function escapeReg(str) {
          return str.replace(/[.*+?^$\\{\\}()|[\\]\\\\\\/]/g, '\\\\$&');
        }

        // Apply text replacement rules to string
        function replaceText(txt) {
          if (!txt || typeof txt !== 'string' || !rules || rules.length === 0) return txt;
          for (var i = 0; i < rules.length; i++) {
            var r = rules[i];
            var f = r.findText || r.find;
            if (f) {
              var rep = r.replaceWith !== undefined ? r.replaceWith : (r.replace !== undefined ? r.replace : '');
              var rx = new RegExp(escapeReg(f), 'gi');
              txt = txt.replace(rx, rep);
            }
          }
          return txt;
        }

        function applyReplacements(root) {
          if (!root) return;

          // A. Replace visible text nodes (video titles, headings, spans, labels)
          if (rules.length > 0) {
            try {
              var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
              var node;
              while ((node = walker.nextNode())) {
                var parent = node.parentElement;
                if (!parent) continue;
                var tag = parent.tagName;
                if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'CODE' || parent.closest('#wl-brand-theme, #macenza-wl-spa-engine')) {
                  continue;
                }
                var cur = node.nodeValue;
                if (cur && cur.trim()) {
                  var updated = replaceText(cur);
                  if (updated !== cur) {
                    node.nodeValue = updated;
                  }
                }
              }
            } catch (_) {}

            // Specific targeting for YouTube / Web Component video titles, links, and badges
            if (root.querySelectorAll) {
              try {
                var titleEls = root.querySelectorAll('#video-title, yt-formatted-string, ytd-rich-grid-media h3, [id*="title"], h1, h2, h3, a');
                for (var t = 0; t < titleEls.length; t++) {
                  var el = titleEls[t];
                  if (el.title) {
                    var newT = replaceText(el.title);
                    if (newT !== el.title) el.title = newT;
                  }
                  var aria = el.getAttribute('aria-label');
                  if (aria) {
                    var newAria = replaceText(aria);
                    if (newAria !== aria) el.setAttribute('aria-label', newAria);
                  }
                }
              } catch (_) {}
            }
          }

          // B. Brand Logo Replacement (YouTube topbar logo and standard logos)
          if ((brandLogo || brandName) && root.querySelectorAll) {
            try {
              // YouTube-specific Topbar Logo Elements (ytd-topbar-logo-renderer, a#logo, #logo-icon)
              var ytLogos = root.querySelectorAll('ytd-topbar-logo-renderer, a#logo, ytd-logo, #logo-icon');
              for (var y = 0; y < ytLogos.length; y++) {
                var ytl = ytLogos[y];
                if (ytl.getAttribute('data-wl-yt-branded') !== 'true') {
                  ytl.setAttribute('data-wl-yt-branded', 'true');
                  var svgs = ytl.querySelectorAll('svg, #logo-icon, yt-icon');
                  for (var s = 0; s < svgs.length; s++) svgs[s].style.setProperty('display', 'none', 'important');

                  var container = ytl.querySelector('a') || ytl;
                  if (brandLogo) {
                    var newImg = document.createElement('img');
                    newImg.src = brandLogo;
                    newImg.alt = brandName || 'Brand Logo';
                    newImg.setAttribute('data-wl-injected', 'true');
                    newImg.style.cssText = 'max-height: 28px !important; width: auto !important; object-fit: contain !important; vertical-align: middle !important; margin-right: 8px !important; display: inline-block !important;';
                    container.prepend(newImg);
                  }
                  if (brandName) {
                    var brandSpan = document.createElement('span');
                    brandSpan.textContent = brandName;
                    brandSpan.setAttribute('data-wl-brand-name', 'true');
                    brandSpan.style.cssText = 'font-weight: 800 !important; font-size: 16px !important; letter-spacing: -0.02em !important; color: inherit !important; vertical-align: middle !important;';
                    container.appendChild(brandSpan);
                  }
                }
              }

              // Standard header / nav / brand images
              if (brandLogo) {
                var stdLogos = root.querySelectorAll('header img, nav img, .navbar img, .logo img, #logo img, img[src*="logo" i]');
                for (var j = 0; j < stdLogos.length; j++) {
                  var img = stdLogos[j];
                  if (img.getAttribute('data-wl-replaced') !== 'true') {
                    img.src = brandLogo;
                    if (img.srcset) img.srcset = brandLogo;
                    img.setAttribute('data-wl-replaced', 'true');
                  }
                }
              }
            } catch (_) {}
          }

          // C. Document Title Sync
          if (brandName && document.title) {
            var updatedDocTitle = replaceText(document.title);
            if (updatedDocTitle !== document.title) document.title = updatedDocTitle;
          }

          // D. Hide Header / Footer if enabled
          if (root.querySelectorAll) {
            try {
              if (shouldHideFooter) {
                var footers = root.querySelectorAll('footer, #footer, #navFooter, .navFooter, [class*="footer" i]');
                for (var f = 0; f < footers.length; f++) footers[f].style.setProperty('display', 'none', 'important');
              }
              if (shouldHideHeader) {
                var headers = root.querySelectorAll('header, #header, #navbar, #nav-main, [class*="header" i], [class*="navbar" i]');
                for (var h = 0; h < headers.length; h++) headers[h].style.setProperty('display', 'none', 'important');
              }
            } catch (_) {}
          }
        }

        // Run on DOM ready
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', function() { applyReplacements(document.documentElement); });
        } else {
          applyReplacements(document.documentElement);
        }

        // Active MutationObserver for asynchronous Polymer/React updates
        var rafPending = null;
        var observer = new MutationObserver(function() {
          if (rafPending) cancelAnimationFrame(rafPending);
          rafPending = requestAnimationFrame(function() {
            applyReplacements(document.documentElement);
          });
        });
        observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

        // Polling loop for delayed client hydration (first 5 seconds)
        var pollCount = 0;
        var pollTimer = setInterval(function() {
          applyReplacements(document.documentElement);
          pollCount++;
          if (pollCount > 15) clearInterval(pollTimer);
        }, 350);

        // SPA Navigation Interception
        var origPush = history.pushState;
        history.pushState = function() {
          origPush.apply(this, arguments);
          setTimeout(function() { applyReplacements(document.documentElement); }, 60);
        };
        var origReplace = history.replaceState;
        history.replaceState = function() {
          origReplace.apply(this, arguments);
          setTimeout(function() { applyReplacements(document.documentElement); }, 60);
        };
        window.addEventListener('popstate', function() {
          setTimeout(function() { applyReplacements(document.documentElement); }, 60);
        });
        window.addEventListener('yt-navigate-finish', function() {
          setTimeout(function() { applyReplacements(document.documentElement); }, 60);
        });
        window.addEventListener('yt-page-data-updated', function() {
          setTimeout(function() { applyReplacements(document.documentElement); }, 60);
        });

        ${customJs ? `try { (function() { ${customJs} })(); } catch(err) { console.warn('Custom JS error:', err); }` : ''}
      })();
    </script>
  `;

  if ($('body').length > 0) {
    $('body').append(clientSpaEngine);
  } else {
    $.root().append(clientSpaEngine);
  }

  return $.html();
}

/**
 * Renders a diagnostic fallback HTML card inside the iframe on upstream network or status errors
 */
function renderDiagnosticFallback({ statusCode = 502, title = 'Gateway Diagnostic Error', message = '', targetUrl = '', projectId = '' }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0B0E14; color: #F8FAFC; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
    .card { background: #111622; border: 1px solid #1E293B; border-radius: 20px; padding: 36px; max-width: 540px; width: 100%; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.7); text-align: center; }
    .status-badge { display: inline-flex; align-items: center; gap: 6px; background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.3); color: #F87171; font-size: 11px; font-weight: 800; padding: 4px 12px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 16px; }
    h2 { font-size: 20px; font-weight: 800; margin: 0 0 10px 0; color: #FFFFFF; }
    p { font-size: 13px; color: #94A3B8; line-height: 1.6; margin: 0 0 16px 0; }
    .target-box { background: #07090E; border: 1px solid #1E2538; border-radius: 12px; padding: 12px 16px; font-family: monospace; font-size: 12px; color: #38BDF8; word-break: break-all; margin-bottom: 20px; text-align: left; }
    .tips { text-align: left; background: #161D2E; border-radius: 12px; padding: 14px 16px; font-size: 12px; color: #CBD5E1; margin-bottom: 20px; }
    .tips ul { margin: 6px 0 0 0; padding-left: 20px; }
    .tips li { margin-bottom: 4px; }
    .footer { font-size: 11px; color: #64748B; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <div class="status-badge">HTTP ${statusCode} • Reverse Proxy Warning</div>
    <h2>${title}</h2>
    <p>${message || 'Upstream server did not respond or blocked the server proxy request.'}</p>
    <div class="target-box">
      <strong>Target:</strong> ${targetUrl || 'Not configured'}
    </div>
    <div class="tips">
      <strong>Troubleshooting Tips:</strong>
      <ul>
        <li>Verify that the target website is publicly accessible.</li>
        <li>Ensure local services (e.g. localhost:3000) are currently running.</li>
        <li>For cloud apps like Amazon or YouTube, anti-bot security might challenge automated IP requests.</li>
      </ul>
    </div>
    <div class="footer">Macenza PRO Reverse Proxy & Preview Engine</div>
  </div>
</body>
</html>`;
}

/**
 * Controller handler for GET /api/whitelabel/proxy/view/:projectId and ALL wildcard subpaths
 */
async function handleProxyView(req, res) {
  try {
    const rawPath = req.path || '';
    const parts = rawPath.split('/').filter(Boolean);
    // Typical path: ['api', 'whitelabel', 'proxy', 'view', ':projectId', ...]
    const viewIndex = parts.indexOf('view');
    let projectId = req.params.projectId;
    if (!projectId && viewIndex !== -1 && parts[viewIndex + 1]) {
      projectId = parts[viewIndex + 1];
    }

    if (!projectId) {
      return res.status(400).send(renderDiagnosticFallback({
        statusCode: 400,
        title: 'Project ID Missing',
        message: 'No project or configuration ID was specified in the preview route.',
      }));
    }

    // 1. Resolve project from DB or JSON
    const config = await findProjectOrConfig(projectId);
    if (!config || !config.targetSourceUrl) {
      return res.status(404).send(renderDiagnosticFallback({
        statusCode: 404,
        title: 'White-Label Project Not Found',
        message: `Could not find a project with ID "${projectId}" in MongoDB or local storage.`,
        projectId,
      }));
    }

    // 2. Parse target URL and resolve subpath
    let parsedTarget;
    try {
      parsedTarget = await parsePublicWebUrl(config.targetSourceUrl);
      if (parsedTarget && parsedTarget.origin) {
        activeTargetOrigin = parsedTarget.origin;
      }
    } catch (urlErr) {
      return res.status(400).send(renderDiagnosticFallback({
        statusCode: 400,
        title: 'Invalid Target URL',
        message: `The target URL "${config.targetSourceUrl}" is not valid: ${urlErr.message}`,
        targetUrl: config.targetSourceUrl,
        projectId,
      }));
    }

    // Calculate subpath after /:projectId
    const prefix = `/proxy/view/${projectId}`;
    let subpath = '';
    const pos = rawPath.indexOf(prefix);
    if (pos !== -1) {
      subpath = rawPath.slice(pos + prefix.length);
    } else if (req.params[0]) {
      subpath = req.params[0].startsWith('/') ? req.params[0] : `/${req.params[0]}`;
    }

    let upstreamUrl;
    try {
      const combinedPath = subpath
        ? `${parsedTarget.pathname.replace(/\/$/, '')}${subpath.startsWith('/') ? subpath : '/' + subpath}`
        : parsedTarget.pathname;
      upstreamUrl = new URL(combinedPath, parsedTarget.origin);

      for (const [k, v] of Object.entries(req.query || {})) {
        if (k !== '__wl_preview') {
          upstreamUrl.searchParams.set(k, v);
        }
      }
    } catch (_) {
      upstreamUrl = parsedTarget;
    }

    // 3. Upstream request headers
    const reqHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept-Encoding': 'gzip, deflate, br',
      'Referer': parsedTarget.href,
    };
    if (req.headers.cookie) {
      reqHeaders['Cookie'] = req.headers.cookie;
    }

    const isHttps = upstreamUrl.protocol === 'https:';
    let upstreamResponse;
    try {
      upstreamResponse = await axios({
        method: req.method || 'GET',
        url: upstreamUrl.href,
        headers: reqHeaders,
        data: ['POST', 'PUT', 'PATCH'].includes(req.method) ? req.body : undefined,
        maxRedirects: 10,
        responseType: 'arraybuffer',
        validateStatus: () => true,
        timeout: 20000,
        maxHeaderSize: MAX_HEADER_SIZE,
        httpAgent: sharedHttpAgent,
        httpsAgent: sharedHttpsAgent,
        transport: isHttps ? customHttpsTransport : customHttpTransport,
        beforeRedirect: (options) => {
          options.maxHeaderSize = MAX_HEADER_SIZE;
        },
      });
    } catch (netErr) {
      console.error('[Proxy View] Upstream fetch error:', netErr.message, netErr.code);
      return res.status(502).send(renderDiagnosticFallback({
        statusCode: 502,
        title: 'Upstream Website Unreachable',
        message: netErr.message || 'Connection refused or timed out while contacting upstream server.',
        targetUrl: upstreamUrl.href,
        projectId,
      }));
    }

    // 4. Set permissive CORS and strip restrictive anti-iframe & CSP headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');

    stripRestrictiveHeaders(res, upstreamResponse.headers);

    // Rewrite Set-Cookie so cookies stick to localhost/proxy
    const setCookieHeaders = upstreamResponse.headers['set-cookie'];
    if (setCookieHeaders) {
      const rewritten = (Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders]).map((c) => {
        let cookie = c.replace(/;?\s*Domain=[^;]+/gi, '');
        cookie = cookie.replace(/;?\s*SameSite=(Strict|Lax|None)/gi, '');
        if (!/;\s*SameSite=/i.test(cookie)) cookie += '; SameSite=Lax';
        return cookie;
      });
      res.setHeader('Set-Cookie', rewritten);
    }

    const contentType = (upstreamResponse.headers['content-type'] || '').toLowerCase();
    const resolvedFinalTargetUrl = upstreamResponse.request?.res?.responseUrl || upstreamUrl.href;

    // 5. If HTML, transform with Cheerio & inject branding
    if (contentType.includes('text/html')) {
      const rawHtml = upstreamResponse.data.toString('utf8');
      const transformedHtml = transformHtmlWithBranding(rawHtml, config, resolvedFinalTargetUrl, projectId);

      res.status(upstreamResponse.status || 200);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.removeHeader('Content-Encoding');
      return res.send(transformedHtml);
    }

    // 6. Non-HTML asset (CSS, JS, image, font, JSON): stream/pipe directly
    res.status(upstreamResponse.status || 200);
    if (upstreamResponse.headers['content-type']) {
      res.setHeader('Content-Type', upstreamResponse.headers['content-type']);
    }
    return res.send(upstreamResponse.data);
  } catch (err) {
    console.error('[Proxy View] Handler error:', err);
    return res.status(500).send(renderDiagnosticFallback({
      statusCode: 500,
      title: 'Proxy Execution Error',
      message: err.message,
    }));
  }
}

/**
 * Host-based reverse proxy middleware (for *.localhost:5001 or custom domains)
 */
function createReverseProxyMiddleware() {
  return async function reverseProxyHandler(req, res, next) {
    // If it is the view route, let handleProxyView handle it
    if (req.path.startsWith('/api/whitelabel/proxy/view/') || req.path.startsWith('/whitelabel/proxy/view/')) {
      return handleProxyView(req, res);
    }

    // Skip standard internal APIs and uploads
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      return next();
    }

    // Host-based routing for custom domains or subdomains (e.g. apex.localhost:5001)
    const rawHost = (req.headers.host || '').toLowerCase().trim();
    let hostWithoutPort = rawHost;
    try { hostWithoutPort = new URL(`http://${rawHost}`).hostname; } catch (_) {}

    // Skip root localhost:5001 unless subdomain is attached
    if (rawHost === 'localhost:5001' || rawHost === '127.0.0.1:5001' || rawHost === 'localhost:3001' || rawHost === '127.0.0.1:3001') {
      return next();
    }

    // Extract subdomain if host is e.g. apex.localhost:5001
    const parts = hostWithoutPort.split('.');
    const subdomain = parts.length > 1 ? parts[0] : '';

    let config = null;
    if (subdomain) {
      config = await findProjectOrConfig(subdomain);
    }
    if (!config) {
      config = await findProjectOrConfig(rawHost);
    }
    if (!config) {
      config = await findProjectOrConfig(hostWithoutPort);
    }

    if (!config || !config.targetSourceUrl) {
      return next();
    }

    // Forward through handleProxyView using resolved config id
    req.params.projectId = config.id || config._id;
    return handleProxyView(req, res);
  };
}

/**
 * Catch-all proxy forwarder for unmatched upstream asset/API requests
 * (like /youtubei/*, /s/*, /generate_204, /api/stats/*, etc.)
 */
async function catchAllAssetProxyHandler(req, res, next) {
  // 1. Handle OPTIONS preflight immediately with permissive CORS
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    return res.status(204).end();
  }

  const p = req.path || '';

  // 2. Skip internal registered APIs and static uploads
  if (
    p.startsWith('/api/whitelabel/') ||
    p.startsWith('/whitelabel/') ||
    p.startsWith('/api/projects') ||
    p.startsWith('/projects') ||
    p.startsWith('/api/payments') ||
    p.startsWith('/api/payment') ||
    p.startsWith('/api/tenant-plans') ||
    p.startsWith('/api/webhooks/') ||
    p.startsWith('/uploads/') ||
    p === '/' ||
    p === '/favicon.ico'
  ) {
    return next();
  }

  const rawReferer = req.headers.referer || '';
  const isUpstreamAsset =
    p.startsWith('/youtubei/') ||
    p.startsWith('/s/') ||
    p.startsWith('/generate_204') ||
    p.startsWith('/api/stats/') ||
    p.startsWith('/videoplayback') ||
    rawReferer.includes('/proxy/view/');

  if (!isUpstreamAsset) {
    return next();
  }

  try {
    let targetOrigin = activeTargetOrigin || 'https://www.youtube.com';
    const viewMatch = rawReferer.match(/\/proxy\/view\/([^/?#]+)/);
    if (viewMatch && viewMatch[1]) {
      const refConfig = await findProjectOrConfig(viewMatch[1]);
      if (refConfig && refConfig.targetSourceUrl) {
        try { targetOrigin = new URL(refConfig.targetSourceUrl).origin; } catch (_) {}
      }
    }

    const forwardUrl = `${targetOrigin}${req.originalUrl}`;
    const reqHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
      'Accept': req.headers.accept || '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'Referer': targetOrigin,
      'Origin': targetOrigin,
    };
    if (req.headers.cookie) reqHeaders['Cookie'] = req.headers.cookie;
    if (req.headers['content-type']) reqHeaders['Content-Type'] = req.headers['content-type'];

    const isHttps = forwardUrl.startsWith('https:');
    const upstreamRes = await axios({
      method: req.method,
      url: forwardUrl,
      headers: reqHeaders,
      data: ['POST', 'PUT', 'PATCH'].includes(req.method) ? req.body : undefined,
      maxRedirects: 5,
      responseType: 'arraybuffer',
      validateStatus: () => true,
      timeout: 15000,
      maxHeaderSize: MAX_HEADER_SIZE,
      httpAgent: sharedHttpAgent,
      httpsAgent: sharedHttpsAgent,
      transport: isHttps ? customHttpsTransport : customHttpTransport,
      beforeRedirect: (options) => {
        options.maxHeaderSize = MAX_HEADER_SIZE;
      },
    });

    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');

    // Strip restrictive anti-iframe & CSP headers
    stripRestrictiveHeaders(res, upstreamRes.headers);

    res.status(upstreamRes.status || 200);
    if (upstreamRes.headers['content-type']) {
      res.setHeader('Content-Type', upstreamRes.headers['content-type']);
    }
    return res.send(upstreamRes.data);
  } catch (err) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    return res.status(502).json({ error: err.message });
  }
}

module.exports = {
  createReverseProxyMiddleware,
  handleProxyView,
  catchAllAssetProxyHandler,
  findProjectOrConfig,
  transformHtmlWithBranding,
  configCache,
  getActiveTargetOrigin: () => activeTargetOrigin,
  setActiveTargetOrigin: (orig) => { if (orig) activeTargetOrigin = orig; },
};
