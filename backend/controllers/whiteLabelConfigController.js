const mongoose = require('mongoose');
const WhiteLabelConfig = require('../models/WhiteLabelConfig');
const WhiteLabelAuditLog = require('../models/WhiteLabelAuditLog');
const cheerio = require('cheerio');
const { configCache } = require('../middleware/reverseProxyMiddleware');
const { parsePublicWebUrl } = require('../utils/publicWebUrl');

function normalizeWhiteLabelDomain(value) {
  const raw = String(value || '').trim().replace(/^https?:\/\//i, '').toLowerCase();
  if (!raw || /[\s/?#@]/.test(raw)) throw new Error('Enter a valid custom domain or local test hostname.');
  let parsed;
  try { parsed = new URL(`http://${raw}`); } catch (_) { throw new Error('Enter a valid custom domain or local test hostname.'); }
  if (parsed.pathname !== '/' || parsed.username || parsed.password || !parsed.hostname.includes('.')) {
    throw new Error('Enter a valid custom domain or local test hostname.');
  }
  return parsed.host;
}

/**
 * 1. Get All White Label Configurations
 */
exports.getAllConfigs = async (req, res) => {
  try {
    const configs = await WhiteLabelConfig.find().sort({ createdAt: -1 }).lean();

    const { status, search } = req.query;
    let filtered = configs;

    if (status && status !== 'ALL') {
      filtered = filtered.filter((c) => c.status === status);
    }

    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      filtered = filtered.filter(
        (c) =>
          (c.projectName && c.projectName.toLowerCase().includes(q)) ||
          (c.whiteLabelDomain && c.whiteLabelDomain.toLowerCase().includes(q)) ||
          (c.targetSourceUrl && c.targetSourceUrl.toLowerCase().includes(q)) ||
          (c.clientName && c.clientName.toLowerCase().includes(q)) ||
          (c.clientEmail && c.clientEmail.toLowerCase().includes(q)) ||
          (c.branding?.brandName && c.branding.brandName.toLowerCase().includes(q))
      );
    }

    res.json({
      success: true,
      total: filtered.length,
      configs: filtered,
    });
  } catch (err) {
    console.error('Error fetching WhiteLabelConfigs:', err);
    res.status(500).json({ success: false, message: err.message, configs: [] });
  }
};

/**
 * 2. Get Single Config by ID
 */
exports.getConfigById = async (req, res) => {
  try {
    const config = await WhiteLabelConfig.findById(req.params.id).lean();
    if (!config) {
      return res.status(404).json({ success: false, message: 'Configuration not found' });
    }
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * 3. Create White Label Configuration
 */
exports.createConfig = async (req, res) => {
  try {
    const {
      clientId,
      clientName,
      clientEmail,
      projectName,
      targetSourceUrl,
      whiteLabelDomain,
      branding,
      findAndReplace,
      status,
    } = req.body;

    if (!targetSourceUrl || !whiteLabelDomain || !projectName) {
      return res.status(400).json({
        success: false,
        message: 'targetSourceUrl, whiteLabelDomain, and projectName are required.',
      });
    }

    // Clean domain
    const cleanDomain = normalizeWhiteLabelDomain(whiteLabelDomain);
    const cleanTargetUrl = (await parsePublicWebUrl(targetSourceUrl)).href;

    // Check duplicate or upsert if existing
    const existing = await WhiteLabelConfig.findOne({ whiteLabelDomain: cleanDomain });
    if (existing) {
      const updated = await WhiteLabelConfig.findByIdAndUpdate(
        existing._id,
        {
          clientId: clientId || existing.clientId,
          clientName: clientName || existing.clientName,
          clientEmail: clientEmail || existing.clientEmail,
          projectName: projectName.trim(),
          targetSourceUrl: cleanTargetUrl,
          branding: {
            brandName: branding?.brandName !== undefined ? branding.brandName : existing.branding?.brandName,
            logoUrl: branding?.logoUrl !== undefined ? branding.logoUrl : existing.branding?.logoUrl,
            faviconUrl: branding?.faviconUrl !== undefined ? branding.faviconUrl : existing.branding?.faviconUrl,
            primaryColor: branding?.primaryColor || existing.branding?.primaryColor || '#2563EB',
            secondaryColor: branding?.secondaryColor || existing.branding?.secondaryColor || '#1E40AF',
            customCss: branding?.customCss !== undefined ? branding.customCss : existing.branding?.customCss,
            customJs: branding?.customJs !== undefined ? branding.customJs : existing.branding?.customJs,
            autoThemeColors: branding?.autoThemeColors !== undefined ? branding.autoThemeColors : existing.branding?.autoThemeColors,
            hideFooter: branding?.hideFooter !== undefined ? Boolean(branding.hideFooter) : existing.branding?.hideFooter,
            hideHeader: branding?.hideHeader !== undefined ? Boolean(branding.hideHeader) : existing.branding?.hideHeader,
          },
          findAndReplace: Array.isArray(findAndReplace) ? findAndReplace : existing.findAndReplace,
          status: status || existing.status,
          deployedAt: status === 'Active' ? new Date() : existing.deployedAt,
        },
        { returnDocument: 'after', runValidators: true }
      ).lean();

      configCache.clear();

      return res.status(200).json({
        success: true,
        message: 'White-Label configuration updated successfully!',
        config: updated,
        project: updated,
        previewUrl: `/api/whitelabel/proxy/view/${updated._id}`,
      });
    }

    const config = await WhiteLabelConfig.create({
      clientId: clientId || null,
      clientName: clientName || 'Client',
      clientEmail: clientEmail || '',
      projectName: projectName.trim(),
      targetSourceUrl: cleanTargetUrl,
      whiteLabelDomain: cleanDomain,
      branding: {
        brandName: branding?.brandName || '',
        logoUrl: branding?.logoUrl || '',
        faviconUrl: branding?.faviconUrl || '',
        primaryColor: branding?.primaryColor || '#2563EB',
        secondaryColor: branding?.secondaryColor || '#1E40AF',
        customCss: branding?.customCss || '',
        customJs: branding?.customJs || '',
        autoThemeColors: branding?.autoThemeColors !== false,
        hideFooter: Boolean(branding?.hideFooter),
        hideHeader: Boolean(branding?.hideHeader),
      },
      findAndReplace: Array.isArray(findAndReplace) ? findAndReplace : [],
      status: status || 'Pending DNS',
      cnameTarget: 'proxy.macenza.io',
      dnsTxtRecord: 'macenza-verify=wl-' + Math.random().toString(36).substring(2, 10),
      deployedAt: status === 'Active' ? new Date() : null,
    });

    // Invalidate cache
    configCache.clear();

    // Log Activity
    try {
      await WhiteLabelAuditLog.create({
        actorEmail: req.body.adminEmail || 'admin@macenza.io',
        actorRole: 'Super Admin',
        action: 'whitelabel_proxy_created',
        targetType: 'WhiteLabelConfig',
        targetId: config._id.toString(),
        targetName: `${config.projectName} (${config.whiteLabelDomain})`,
        details: {
          targetSourceUrl: config.targetSourceUrl,
          whiteLabelDomain: config.whiteLabelDomain,
          brandName: config.branding?.brandName,
        },
        status: 'Success',
      });
    } catch (_) {}

    res.status(201).json({
      success: true,
      message: 'White-Label Proxy Engine configuration created successfully!',
      config,
    });
  } catch (err) {
    console.error('Error creating WhiteLabelConfig:', err);
    res.status(err.code === 11000 ? 409 : 400).json({ success: false, message: err.message });
  }
};

/**
 * 4. Update White Label Configuration
 */
exports.updateConfig = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = { ...req.body };

    if (updateData.whiteLabelDomain) {
      updateData.whiteLabelDomain = normalizeWhiteLabelDomain(updateData.whiteLabelDomain);
    }
    if (updateData.targetSourceUrl) updateData.targetSourceUrl = (await parsePublicWebUrl(updateData.targetSourceUrl)).href;

    const updated = await WhiteLabelConfig.findByIdAndUpdate(id, updateData, {
      returnDocument: 'after',
      runValidators: true,
    }).lean();

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Configuration not found' });
    }

    // Invalidate cache
    configCache.clear();

    // Log Activity
    try {
      await WhiteLabelAuditLog.create({
        actorEmail: req.body.adminEmail || 'admin@macenza.io',
        actorRole: 'Super Admin',
        action: 'whitelabel_proxy_updated',
        targetType: 'WhiteLabelConfig',
        targetId: id,
        targetName: `${updated.projectName} (${updated.whiteLabelDomain})`,
        details: updateData,
        status: 'Success',
      });
    } catch (_) {}

    res.json({
      success: true,
      message: 'Configuration updated successfully.',
      config: updated,
    });
  } catch (err) {
    res.status(err.code === 11000 ? 409 : 400).json({ success: false, message: err.message });
  }
};

/**
 * 5. Delete Configuration
 */
exports.deleteConfig = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await WhiteLabelConfig.findByIdAndDelete(id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Configuration not found' });
    }

    configCache.clear();

    try {
      await WhiteLabelAuditLog.create({
        actorEmail: 'admin@macenza.io',
        actorRole: 'Super Admin',
        action: 'whitelabel_proxy_deleted',
        targetType: 'WhiteLabelConfig',
        targetId: id,
        targetName: deleted.whiteLabelDomain,
        status: 'Success',
      });
    } catch (_) {}

    res.json({ success: true, message: 'Configuration deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Unified Deploy & Upsert endpoint (POST /deploy, POST /projects, PUT /:id, POST /configs/deploy)
 * Accepts Step 1 & Step 2 fields from both legacy and modern formats:
 * clientId, clientName, brandName, targetUrl/targetSourceUrl, subdomain/whiteLabelDomain,
 * logoUrl, faviconUrl, primaryColor, secondaryColor, toggles, findReplaceRules, customCss, customJs.
 * Upserts by subdomain or id, completely eliminating duplicate key errors!
 */
exports.deployOrUpsertConfig = async (req, res) => {
  try {
    const body = req.body || {};
    const id = req.params.id || body.id || body._id || body.configId || body.projectId;

    const rawDomain = body.subdomain || body.whiteLabelDomain || body.domain;
    const rawTargetUrl = body.targetUrl || body.targetSourceUrl || body.target;

    if (!rawDomain && !id) {
      return res.status(400).json({
        success: false,
        message: 'subdomain (or whiteLabelDomain) is required.',
      });
    }

    let cleanDomain = '';
    if (rawDomain) {
      cleanDomain = normalizeWhiteLabelDomain(rawDomain);
    }

    let cleanTargetUrl = '';
    if (rawTargetUrl) {
      cleanTargetUrl = (await parsePublicWebUrl(rawTargetUrl)).href;
    }

    // Extract branding fields
    const branding = body.branding || {};
    const brandName = (body.clientBrandName !== undefined ? body.clientBrandName : (body.brandName !== undefined ? body.brandName : branding.brandName)) || '';
    const logoUrl = (body.logoUrl !== undefined ? body.logoUrl : branding.logoUrl) || '';
    const faviconUrl = (body.faviconUrl !== undefined ? body.faviconUrl : branding.faviconUrl) || '';
    const primaryColor = (body.primaryColor !== undefined ? body.primaryColor : branding.primaryColor) || '#2563EB';
    const secondaryColor = (body.secondaryColor !== undefined ? body.secondaryColor : branding.secondaryColor) || '#1E40AF';
    const customCss = (body.customCss !== undefined ? body.customCss : branding.customCss) || '';
    const customJs = (body.customJs !== undefined ? body.customJs : branding.customJs) || '';

    // Toggles object or direct boolean fields
    const toggles = body.toggles || {};
    const autoThemeColors = toggles.autoThemeColors !== undefined
      ? Boolean(toggles.autoThemeColors)
      : (body.autoThemeColors !== undefined ? Boolean(body.autoThemeColors) : (branding.autoThemeColors !== false));
    const hideFooter = toggles.hideFooter !== undefined
      ? Boolean(toggles.hideFooter)
      : (body.hideFooter !== undefined ? Boolean(body.hideFooter) : Boolean(branding.hideFooter));
    const hideHeader = toggles.hideHeader !== undefined
      ? Boolean(toggles.hideHeader)
      : (body.hideHeader !== undefined ? Boolean(body.hideHeader) : Boolean(branding.hideHeader));

    // Find & replace rules
    const rawRules = body.findReplaceRules || body.findAndReplace || [];
    const findAndReplace = Array.isArray(rawRules)
      ? rawRules.map((r) => ({
          findText: (r.findText || r.find || '').trim(),
          replaceWith: r.replaceWith !== undefined ? r.replaceWith : (r.replace !== undefined ? r.replace : ''),
          description: r.description || '',
        })).filter((r) => r.findText)
      : [];

    const isDeployEndpoint = req.path.includes('deploy') || body.status === 'Active';
    const finalStatus = body.status ? body.status : (isDeployEndpoint ? 'Active' : 'Pending DNS');

    const updateFields = {
      clientName: body.clientName || 'Client',
      clientEmail: body.clientEmail || '',
      projectName: (body.projectName || 'HRMS Project').trim(),
      branding: {
        brandName,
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
      status: finalStatus,
    };

    if (body.clientId !== undefined) updateFields.clientId = body.clientId;
    if (cleanTargetUrl) updateFields.targetSourceUrl = cleanTargetUrl;
    if (cleanDomain) updateFields.whiteLabelDomain = cleanDomain;
    if (finalStatus === 'Active') updateFields.deployedAt = new Date();

    // Find existing by ID or domain to upsert
    let query = {};
    if (id && mongoose.isValidObjectId(id)) {
      query = { _id: id };
    } else if (cleanDomain) {
      query = { whiteLabelDomain: cleanDomain };
    } else {
      return res.status(400).json({ success: false, message: 'Valid id or subdomain is required.' });
    }

    const config = await WhiteLabelConfig.findOneAndUpdate(
      query,
      {
        $set: updateFields,
        $setOnInsert: {
          cnameTarget: 'proxy.macenza.io',
          dnsTxtRecord: 'macenza-verify=wl-' + Math.random().toString(36).substring(2, 10),
          stats: { totalVisits: 0, lastVisitedAt: null },
        },
      },
      {
        returnDocument: 'after',
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    ).lean();

    configCache.clear();

    // Log Activity into Audit Log
    try {
      await WhiteLabelAuditLog.create({
        actorEmail: body.adminEmail || 'admin@macenza.io',
        actorRole: 'Super Admin',
        action: finalStatus === 'Active' ? 'whitelabel_proxy_deployed' : 'whitelabel_proxy_updated',
        targetType: 'WhiteLabelConfig',
        targetId: config._id.toString(),
        targetName: `${config.projectName} (${config.whiteLabelDomain})`,
        details: {
          targetSourceUrl: config.targetSourceUrl,
          whiteLabelDomain: config.whiteLabelDomain,
          status: config.status,
        },
        status: 'Success',
      });
    } catch (_) {}

    const previewUrl = `/api/whitelabel/proxy/view/${config._id}`;

    return res.status(200).json({
      success: true,
      message: finalStatus === 'Active'
        ? `🎉 White-Label proxy for ${config.whiteLabelDomain} is deployed & active!`
        : `White-Label configuration saved successfully.`,
      project: config,
      config,
      previewUrl,
    });
  } catch (err) {
    console.error('Error in deployOrUpsertConfig:', err);
    return res.status(400).json({
      success: false,
      message: err.message || 'Failed to deploy or save white-label proxy.',
    });
  }
};

/**
 * 6. Deploy Live
 */
exports.deployConfig = async (req, res) => {
  try {
    const { id } = req.params;
    const config = await WhiteLabelConfig.findById(id);

    if (!config) {
      return res.status(404).json({ success: false, message: 'Configuration not found' });
    }

    config.status = 'Active';
    config.deployedAt = new Date();
    await config.save();

    configCache.clear();

    // Log Activity into WhiteLabelAuditLog
    try {
      await WhiteLabelAuditLog.create({
        actorEmail: req.body.adminEmail || 'superadmin@system.io',
        actorRole: 'Super Admin',
        action: 'whitelabel_proxy_deployed',
        targetType: 'WhiteLabelProxy',
        targetId: config._id.toString(),
        targetName: `${config.projectName} → ${config.whiteLabelDomain}`,
        details: {
          clientName: config.clientName,
          clientEmail: config.clientEmail,
          targetSourceUrl: config.targetSourceUrl,
          whiteLabelDomain: config.whiteLabelDomain,
          deployedAt: config.deployedAt,
        },
        status: 'Success',
      });
    } catch (_) {}

    res.json({
      success: true,
      message: `🎉 White Label Proxy for ${config.whiteLabelDomain} is now LIVE!`,
      config,
    });
  } catch (err) {
    console.error('Error deploying WhiteLabelConfig:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * 7. Test Target Source Website URL & Auto-Extract Metadata (/inspect & /configs/test-source)
 */
exports.testSourceUrl = async (req, res) => {
  try {
    const { url } = req.body;
    if (!url) {
      return res.status(400).json({ success: false, message: 'URL is required.' });
    }

    let target = url.trim();
    if (!target.startsWith('http://') && !target.startsWith('https://')) {
      target = 'https://' + target;
    }

    target = (await parsePublicWebUrl(target)).href;
    const startTime = Date.now();
    const fetchRes = await fetch(target, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Macenza-PRO-Inspector/1.0',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'manual',
    });

    const latencyMs = Date.now() - startTime;
    const contentType = fetchRes.headers.get('content-type') || '';
    const htmlText = await fetchRes.text();

    const $ = cheerio.load(htmlText);

    // 1. Title & Description
    const rawTitle = $('title').text().trim() || $('meta[property="og:title"]').attr('content') || '';
    const description = $('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '';

    // 2. Detected Brand Name from title, og:site_name, or host
    let detectedBrand = $('meta[property="og:site_name"]').attr('content') || '';
    if (!detectedBrand && rawTitle) {
      // Split by common delimiters: " | ", " - ", " : ", " · ", " — "
      const parts = rawTitle.split(/\s*[-|:·—]\s*/);
      if (parts.length > 0 && parts[0].trim().length > 0 && parts[0].trim().length < 40) {
        detectedBrand = parts[0].trim();
      } else {
        detectedBrand = rawTitle.slice(0, 35).trim();
      }
    }
    if (!detectedBrand) {
      try {
        const u = new URL(target);
        detectedBrand = u.hostname.replace(/^www\./i, '').split('.')[0];
        detectedBrand = detectedBrand.charAt(0).toUpperCase() + detectedBrand.slice(1);
      } catch (_) {
        detectedBrand = 'Original Brand';
      }
    }

    // 3. Extract Favicon
    let favicon = $('link[rel*="icon"]').first().attr('href') || $('link[rel="shortcut icon"]').attr('href') || '/favicon.ico';
    if (favicon && !favicon.startsWith('http://') && !favicon.startsWith('https://')) {
      try {
        const u = new URL(target);
        favicon = new URL(favicon, u.origin).href;
      } catch (_) {}
    }

    // 4. Primary Logo Detection (Selector, Type, and Element Candidate)
    let primaryLogo = null;
    const logoCandidates = [];

    // Check high-priority complex logo containers first (Amazon #nav-logo, etc.)
    const complexLogoContainers = [
      { sel: '#nav-logo', desc: 'Amazon Navigation Logo Bar' },
      { sel: '#nav-logo-sprites', desc: 'Amazon Logo Sprite' },
      { sel: 'header a[class*="brand" i]', desc: 'Header Brand Link' },
      { sel: '.navbar-brand', desc: 'Navbar Brand Container' },
      { sel: '[id*="logo" i]', desc: 'Element with Logo ID' },
      { sel: '[class*="logo" i]', desc: 'Element with Logo Class' },
    ];

    for (const c of complexLogoContainers) {
      const match = $(c.sel).first();
      if (match.length > 0) {
        const hasSvg = match.find('svg').length > 0 || match.is('svg');
        const hasImg = match.find('img').length > 0 || match.is('img');
        const isSprite = (match.attr('class') || '').toLowerCase().includes('sprite');
        
        let imgSrc = '';
        if (hasImg) {
          imgSrc = (match.is('img') ? match.attr('src') : match.find('img').first().attr('src')) || '';
          if (imgSrc && !imgSrc.startsWith('http://') && !imgSrc.startsWith('https://') && !imgSrc.startsWith('data:')) {
            try { imgSrc = new URL(imgSrc, new URL(target).origin).href; } catch (_) {}
          }
        }

        primaryLogo = {
          selector: c.sel,
          type: isSprite ? 'css-sprite' : (hasSvg ? 'svg' : (hasImg ? 'image' : 'container')),
          src: imgSrc || '',
          description: c.desc,
        };
        break;
      }
    }

    // Scan standard image tags
    $('header img, nav img, .navbar img, .logo img, #logo img, img[src*="logo" i], img[alt*="logo" i]').each((_, el) => {
      let src = $(el).attr('src');
      if (src && !src.startsWith('data:')) {
        if (!src.startsWith('http://') && !src.startsWith('https://')) {
          try {
            const u = new URL(target);
            src = new URL(src, u.origin).href;
          } catch (_) {}
        }
        if (!logoCandidates.includes(src)) {
          logoCandidates.push(src);
        }
      }
    });

    if (!primaryLogo && logoCandidates.length > 0) {
      primaryLogo = {
        selector: 'header img, nav img, img[src*="logo" i]',
        type: 'image',
        src: logoCandidates[0],
        description: 'Primary Navbar Logo Image',
      };
    }

    // 5. Suggested text replacement rules based on inspection
    const suggestedReplacements = [];
    if (detectedBrand && detectedBrand.length > 1) {
      suggestedReplacements.push({
        findText: detectedBrand,
        replaceWith: '',
        description: `Replace original brand name "${detectedBrand}"`,
      });
    }

    res.json({
      success: true,
      statusCode: fetchRes.status,
      statusText: fetchRes.statusText,
      latencyMs,
      contentType,
      title: rawTitle,
      description,
      favicon,
      detectedBrand,
      primaryLogo,
      logoCandidates: logoCandidates.slice(0, 5),
      suggestedReplacements,
    });
  } catch (err) {
    const isNetwork = err.name === 'TimeoutError' || err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || err.code === 'ETIMEDOUT';
    res.status(isNetwork ? 502 : 400).json({
      success: false,
      error: err.message,
      message: `Failed to connect to target URL: ${err.message}`,
    });
  }
};

/**
 * 8. Stats & Summary
 */
exports.getSummaryStats = async (req, res) => {
  try {
    const total = await WhiteLabelConfig.countDocuments();
    const active = await WhiteLabelConfig.countDocuments({ status: 'Active' });
    const pendingDns = await WhiteLabelConfig.countDocuments({ status: 'Pending DNS' });
    const paused = await WhiteLabelConfig.countDocuments({ status: 'Paused' });

    res.json({
      success: true,
      total,
      active,
      pendingDns,
      paused,
      completedWlCount: 12 + active,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message, completedWlCount: 12 });
  }
};
