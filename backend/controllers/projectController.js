const path = require('path');
const fs = require('fs');
const axios = require('axios');
const mongoose = require('mongoose');
const SavedWhiteLabelProject = require('../models/SavedWhiteLabelProject');
const WhiteLabelConfig = require('../models/WhiteLabelConfig');

function createZipArchive(options = { zlib: { level: 9 } }) {
  const archiverPkg = require('archiver');
  if (typeof archiverPkg === 'function') {
    return archiverPkg('zip', options);
  } else if (archiverPkg && archiverPkg.ZipArchive) {
    return new archiverPkg.ZipArchive(options);
  } else if (archiverPkg && typeof archiverPkg.create === 'function') {
    return archiverPkg.create('zip', options);
  }
  throw new Error('Unsupported archiver module format');
}

const DATA_FILE = path.join(__dirname, '..', 'data', 'projects.json');

function ensureDataFile() {
  const dir = path.dirname(DATA_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    // Seed initial default projects if empty
    const seedProjects = [
      {
        id: 'proj-hrms-suite',
        projectName: 'HRMS Enterprise Platform',
        targetUrl: 'http://localhost:3000',
        customDomain: 'apex.localhost:3001',
        branding: {
          primaryColor: '#2563EB',
          secondaryColor: '#1E40AF',
          logoUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=120&auto=format&fit=crop&q=80',
          brandName: 'HRMS Enterprise Suite',
          faviconUrl: '',
        },
        cssOverrides: ':root { --wl-primary: #2563EB; --wl-secondary: #1E40AF; }',
        findReplaceRules: [
          { find: 'Default HRMS', replace: 'Apex People Operations' },
        ],
        status: 'Active',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'proj-hotel-pms',
        projectName: 'Hotel Management System (PMS)',
        targetUrl: 'http://localhost:5173',
        customDomain: 'stay.grandhorizonresorts.com',
        branding: {
          primaryColor: '#F59E0B',
          secondaryColor: '#D97706',
          logoUrl: '',
          brandName: 'Grand Horizon Hospitality',
          faviconUrl: '',
        },
        cssOverrides: ':root { --wl-primary: #F59E0B; --wl-secondary: #D97706; }',
        findReplaceRules: [
          { find: 'Hotel PMS', replace: 'Grand Horizon Luxury Suite' },
        ],
        status: 'Active',
        createdAt: new Date().toISOString(),
      },
    ];
    fs.writeFileSync(DATA_FILE, JSON.stringify(seedProjects, null, 2), 'utf8');
  }
}

function readLocalProjects() {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.error('Error reading projects.json:', e);
    return [];
  }
}

function writeLocalProjects(projects) {
  ensureDataFile();
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(projects, null, 2), 'utf8');
  } catch (e) {
    console.error('Error writing projects.json:', e);
  }
}

const slugify = (str) =>
  String(str || 'whitelabel-project')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'whitelabel-project';

/**
 * GET /api/projects - List all whitelabeled projects
 */
exports.getProjects = async (req, res) => {
  try {
    let projects = [];
    if (mongoose.connection.readyState === 1) {
      try {
        const dbProjects = await SavedWhiteLabelProject.find().sort({ createdAt: -1 }).lean();
        if (dbProjects && dbProjects.length > 0) {
          projects = dbProjects.map((p) => ({
            id: p.id || String(p._id),
            _id: String(p._id),
            projectName: p.projectName || p.brandName || p.clientName || 'WhiteLabel Project',
            targetUrl: p.targetUrl,
            customDomain: p.customDomain || p.subdomain || 'proxy.macenza.io',
            branding: {
              primaryColor: p.branding?.primaryColor || p.primaryColor || '#2563EB',
              secondaryColor: p.branding?.secondaryColor || p.secondaryColor || '#1E40AF',
              logoUrl: p.branding?.logoUrl || p.logoUrl || '',
              brandName: p.branding?.brandName || p.brandName || p.projectName || '',
              faviconUrl: p.branding?.faviconUrl || p.faviconUrl || '',
            },
            cssOverrides: p.cssOverrides || p.customCss || '',
            findReplaceRules: (p.findReplaceRules || []).map((r) => ({
              find: r.find || '',
              replace: r.replace || '',
            })),
            status: p.status === 'Draft' ? 'Draft' : 'Active',
            createdAt: p.createdAt ? new Date(p.createdAt).toISOString() : new Date().toISOString(),
          }));
        }
      } catch (dbErr) {
        console.warn('DB query failed, using projects.json fallback:', dbErr.message);
      }
    }

    if (projects.length === 0) {
      projects = readLocalProjects();
    }

    res.json({
      success: true,
      total: projects.length,
      projects,
    });
  } catch (err) {
    console.error('getProjects error:', err);
    res.status(500).json({ success: false, message: err.message, projects: readLocalProjects() });
  }
};

/**
 * GET /api/projects/:id - Get project by ID
 */
exports.getProjectById = async (req, res) => {
  try {
    const { id } = req.params;
    let project = null;

    if (mongoose.connection.readyState === 1) {
      try {
        if (mongoose.Types.ObjectId.isValid(id)) {
          project = await SavedWhiteLabelProject.findById(id).lean();
        } else {
          project = await SavedWhiteLabelProject.findOne({
            $or: [{ customDomain: id }, { subdomain: id }, { projectName: id }],
          }).lean();
        }
      } catch (_) {}
    }

    if (!project) {
      const all = readLocalProjects();
      project = all.find((p) => p.id === id || p._id === id || p.customDomain === id);
    }

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    res.json({ success: true, project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * POST /api/projects - Create or Update whitelabeled project
 */
exports.createOrUpdateProject = async (req, res) => {
  try {
    const body = req.body || {};
    const projectName = (body.projectName || body.brandName || body.clientName || 'WhiteLabel Project').trim();
    const targetUrl = (body.targetUrl || body.targetSourceUrl || 'http://localhost:3000').trim();
    const customDomain = (body.customDomain || body.whiteLabelDomain || body.subdomain || 'proxy.macenza.io').trim().toLowerCase();

    const branding = {
      primaryColor: body.branding?.primaryColor || body.primaryColor || '#2563EB',
      secondaryColor: body.branding?.secondaryColor || body.secondaryColor || '#1E40AF',
      logoUrl: body.branding?.logoUrl || body.logoUrl || '',
      brandName: body.branding?.brandName || body.brandName || projectName,
      faviconUrl: body.branding?.faviconUrl || body.faviconUrl || '',
    };

    const cssOverrides = body.cssOverrides || body.customCss || body.branding?.customCss || '';
    const findReplaceRules = (body.findReplaceRules || body.findAndReplace || [])
      .map((r) => ({
        find: r.find ?? r.findText ?? '',
        replace: r.replace ?? r.replaceWith ?? '',
      }))
      .filter((r) => r.find);

    const status = body.status === 'Draft' ? 'Draft' : 'Active';
    const id = body.id || body._id || `proj-${Date.now()}`;
    const createdAt = body.createdAt || new Date().toISOString();

    const projectData = {
      id,
      projectName,
      targetUrl,
      customDomain,
      branding,
      cssOverrides,
      findReplaceRules,
      status,
      createdAt,
    };

    // 1. Save to local projects.json file fallback
    const localProjects = readLocalProjects();
    const existingIndex = localProjects.findIndex((p) => p.id === id || p.customDomain === customDomain);
    if (existingIndex >= 0) {
      localProjects[existingIndex] = { ...localProjects[existingIndex], ...projectData };
    } else {
      localProjects.unshift(projectData);
    }
    writeLocalProjects(localProjects);

    // 2. Upsert in MongoDB if connected
    let savedDoc = null;
    if (mongoose.connection.readyState === 1) {
      try {
        savedDoc = await SavedWhiteLabelProject.findOneAndUpdate(
          { $or: [{ customDomain }, { subdomain: customDomain }] },
          {
            $set: {
              projectName,
              targetUrl,
              customDomain,
              subdomain: customDomain,
              branding,
              cssOverrides,
              findReplaceRules,
              status,
              brandName: branding.brandName,
              logoUrl: branding.logoUrl,
              faviconUrl: branding.faviconUrl,
              primaryColor: branding.primaryColor,
              secondaryColor: branding.secondaryColor,
              customCss: cssOverrides,
            },
          },
          { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
        );

        // Also sync with WhiteLabelConfig for the live proxy middleware
        try {
          await WhiteLabelConfig.findOneAndUpdate(
            { whiteLabelDomain: customDomain },
            {
              $set: {
                projectName,
                whiteLabelDomain: customDomain,
                targetSourceUrl: targetUrl,
                status: 'Active',
                branding: {
                  brandName: branding.brandName,
                  logoUrl: branding.logoUrl,
                  faviconUrl: branding.faviconUrl,
                  primaryColor: branding.primaryColor,
                  secondaryColor: branding.secondaryColor,
                  customCss: cssOverrides,
                  autoThemeColors: true,
                },
                findAndReplace: findReplaceRules.map((r) => ({
                  findText: r.find,
                  replaceWith: r.replace,
                })),
                deployedAt: new Date(),
              },
            },
            { upsert: true, returnDocument: 'after' }
          );
        } catch (_) {}
      } catch (dbErr) {
        console.warn('MongoDB upsert error (saved to JSON instead):', dbErr.message);
      }
    }

    const finalProject = savedDoc ? { ...projectData, _id: String(savedDoc._id), id: String(savedDoc._id) } : projectData;

    res.status(201).json({
      success: true,
      project: finalProject,
      message: 'Whitelabeled project saved and deployed successfully!',
    });
  } catch (err) {
    console.error('createOrUpdateProject error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * DELETE /api/projects/:id - Delete whitelabeled project
 */
exports.deleteProject = async (req, res) => {
  try {
    const { id } = req.params;

    // Delete from JSON file
    const localProjects = readLocalProjects();
    const filtered = localProjects.filter((p) => p.id !== id && p._id !== id);
    writeLocalProjects(filtered);

    // Delete from MongoDB if connected
    if (mongoose.connection.readyState === 1) {
      try {
        if (mongoose.Types.ObjectId.isValid(id)) {
          await SavedWhiteLabelProject.findByIdAndDelete(id);
        } else {
          await SavedWhiteLabelProject.deleteOne({
            $or: [{ id }, { customDomain: id }, { subdomain: id }],
          });
        }
      } catch (_) {}
    }

    res.json({ success: true, message: 'Project deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * Helper to retrieve project object by ID or domain
 */
async function findProjectRecord(id) {
  let project = null;
  if (mongoose.connection.readyState === 1) {
    try {
      if (mongoose.Types.ObjectId.isValid(id)) {
        project = await SavedWhiteLabelProject.findById(id).lean();
      } else {
        project = await SavedWhiteLabelProject.findOne({
          $or: [{ customDomain: id }, { subdomain: id }, { projectName: id }],
        }).lean();
      }
    } catch (_) {}
  }
  if (!project) {
    const all = readLocalProjects();
    project = all.find((p) => p.id === id || p._id === id || p.customDomain === id);
  }
  return project;
}

/**
 * GET /api/projects/:id/export/code - Generate & stream standalone reverse proxy code bundle ZIP
 */
exports.exportCodeBundle = async (req, res) => {
  try {
    const project = await findProjectRecord(req.params.id);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const projectSlug = slugify(project.projectName || project.brandName || 'project');
    const zipFilename = `${projectSlug}-proxy-code.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);

    const archive = createZipArchive({ zlib: { level: 9 } });
    archive.on('error', (err) => {
      console.error('Archive error:', err);
      if (!res.headersSent) res.status(500).end();
    });
    archive.pipe(res);

    // 1. config.json
    const configData = {
      id: project.id || String(project._id || 'proj-export'),
      projectName: project.projectName || project.brandName || 'WhiteLabel Project',
      targetUrl: project.targetUrl,
      customDomain: project.customDomain || project.subdomain || 'proxy.macenza.io',
      branding: {
        primaryColor: project.branding?.primaryColor || project.primaryColor || '#2563EB',
        secondaryColor: project.branding?.secondaryColor || project.secondaryColor || '#1E40AF',
        logoUrl: project.branding?.logoUrl || project.logoUrl || '',
        brandName: project.branding?.brandName || project.brandName || project.projectName || '',
        faviconUrl: project.branding?.faviconUrl || project.faviconUrl || '',
      },
      cssOverrides: project.cssOverrides || project.customCss || '',
      findReplaceRules: project.findReplaceRules || [],
    };
    archive.append(JSON.stringify(configData, null, 2), { name: 'config.json' });

    // 2. server.js (standalone express + http-proxy-middleware + cheerio)
    const serverJsContent = `// Standalone White-Label Reverse Proxy Engine
// Pre-configured for: ${project.projectName} -> ${project.targetUrl}
const express = require('express');
const { createProxyMiddleware, responseInterceptor } = require('http-proxy-middleware');
const cheerio = require('cheerio');
const dotenv = require('dotenv');
const path = require('path');
const fs = require('fs');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Load dynamic config
const configPath = path.join(__dirname, 'config.json');
let config = {};
try {
  config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
} catch (e) {
  console.error('Failed to load config.json:', e);
}

const TARGET_URL = process.env.TARGET_URL || config.targetUrl || 'http://localhost:3000';

function injectWhitelabel(html) {
  if (!html || typeof html !== 'string') return html;
  try {
    const $ = cheerio.load(html);

    // 1. Title / Brand Name
    const brandTitle = config.branding?.brandName || config.projectName;
    if (brandTitle) {
      if ($('title').length) $('title').text(brandTitle);
      else $('head').append(\`<title>\${brandTitle}</title>\`);
    }

    // 2. Favicon
    if (config.branding?.faviconUrl) {
      $('link[rel*="icon"]').remove();
      $('head').append(\`<link rel="icon" href="\${config.branding.faviconUrl}">\`);
    }

    // 3. Logo Replacement
    if (config.branding?.logoUrl) {
      const img = \`<img src="\${config.branding.logoUrl}" alt="\${brandTitle || 'Logo'}" style="max-height:48px;max-width:200px;object-fit:contain;" />\`;
      const target = $('header img, nav img, [class*="logo"] img').first();
      if (target.length) {
        target.replaceWith(img);
      } else {
        $('header, nav').first().prepend(img);
      }
    }

    // 4. CSS Overrides & Semantic CSS Variables
    const primaryColor = config.branding?.primaryColor || '#2563EB';
    const secondaryColor = config.branding?.secondaryColor || '#1E40AF';
    const cssContent = \`
      :root {
        --wl-primary: \${primaryColor};
        --wl-secondary: \${secondaryColor};
      }
      \${config.cssOverrides || ''}
    \`;
    $('head').append(\`<style id="wl-injected-styles">\${cssContent}</style>\`);

    let finalHtml = $.html();

    // 5. Case-insensitive text and brand find-and-replace rules
    if (Array.isArray(config.findReplaceRules)) {
      for (const rule of config.findReplaceRules) {
        if (rule.find) {
          const escaped = rule.find.replace(/[.*+?^\\$\\{\\}()|[\\]\\\\\\/]/g, '\\\\$&');
          const regex = new RegExp(escaped, 'gi');
          finalHtml = finalHtml.replace(regex, rule.replace || '');
        }
      }
    }

    return finalHtml;
  } catch (err) {
    console.error('HTML transformation error:', err);
    return html;
  }
}

// Health check endpoint
app.get('/__health', (req, res) => {
  res.json({
    status: 'online',
    project: config.projectName,
    target: TARGET_URL,
    customDomain: config.customDomain,
  });
});

// Reverse Proxy with decompression, large header support & cheerio injection
app.use(
  '/',
  createProxyMiddleware({
    target: TARGET_URL,
    changeOrigin: true,
    maxHeaderSize: 131072,
    selfHandleResponse: true,
    on: {
      proxyRes: responseInterceptor(async (responseBuffer, proxyRes, req, res) => {
        // Strip anti-iframe & CSP headers
        delete proxyRes.headers['x-frame-options'];
        delete proxyRes.headers['content-security-policy'];
        delete proxyRes.headers['content-security-policy-report-only'];
        delete proxyRes.headers['cross-origin-embedder-policy'];
        delete proxyRes.headers['cross-origin-opener-policy'];
        delete proxyRes.headers['cross-origin-resource-policy'];
        delete proxyRes.headers['clear-site-data'];

        res.removeHeader('X-Frame-Options');
        res.removeHeader('Content-Security-Policy');
        res.removeHeader('Content-Security-Policy-Report-Only');
        res.removeHeader('Cross-Origin-Embedder-Policy');
        res.removeHeader('Cross-Origin-Opener-Policy');
        res.removeHeader('Cross-Origin-Resource-Policy');

        const contentType = proxyRes.headers['content-type'] || '';
        if (contentType.includes('text/html')) {
          const originalHtml = responseBuffer.toString('utf8');
          return injectWhitelabel(originalHtml);
        }
        return responseBuffer;
      }),
    },
  })
);

const server = app.listen(PORT, () => {
  console.log(\`==================================================\`);
  console.log(\`🚀 Whitelabel Reverse Proxy running on port \${PORT}\`);
  console.log(\`🔗 Target: \${TARGET_URL}\`);
  console.log(\`🌐 Custom Domain: \${config.customDomain || 'proxy.macenza.io'}\`);
  console.log(\`==================================================\`);
});
server.maxHeaderSize = 131072;
server.maxHeadersCount = 2000;
`;
    archive.append(serverJsContent, { name: 'server.js' });

    // 3. package.json
    const packageJsonContent = {
      name: `${projectSlug}-proxy`,
      version: '1.0.0',
      description: `Standalone reverse proxy package for ${project.projectName}`,
      main: 'server.js',
      scripts: {
        start: 'node --max-http-header-size=131072 server.js',
        dev: 'node --max-http-header-size=131072 server.js',
      },
      dependencies: {
        express: '^4.21.2',
        'http-proxy-middleware': '^3.0.3',
        cheerio: '^1.0.0',
        dotenv: '^16.4.7',
      },
      keywords: ['reverse-proxy', 'whitelabel', 'macenza'],
      author: 'Macenza White-Label Engine',
      license: 'MIT',
    };
    archive.append(JSON.stringify(packageJsonContent, null, 2), { name: 'package.json' });

    // 4. Dockerfile
    const dockerfileContent = `FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
`;
    archive.append(dockerfileContent, { name: 'Dockerfile' });

    // 5. .env.example
    const envExampleContent = `PORT=3000
TARGET_URL=${project.targetUrl}
`;
    archive.append(envExampleContent, { name: '.env.example' });

    // 6. README.md
    const readmeContent = `# ${project.projectName} - Self-Hosted Reverse Proxy Engine

This package contains everything needed to self-host your white-labeled reverse proxy for **${project.targetUrl}** with custom branding, dynamic HTML rewriting, and CSS variable injection.

## 🚀 Quick Start (Local Run)

1. **Install dependencies:**
   \`\`\`bash
   npm install
   \`\`\`

2. **Run the proxy server:**
   \`\`\`bash
   npm start
   \`\`\`

3. **Verify:**
   Open \`http://localhost:3000\` in your browser to view your live white-labeled site!

---

## ☁️ Deployment Instructions

### Option 1: Docker
\`\`\`bash
docker build -t ${projectSlug}-proxy .
docker run -p 3000:3000 -e TARGET_URL="${project.targetUrl}" ${projectSlug}-proxy
\`\`\`

### Option 2: Render / Railway / Fly.io / VPS
1. Connect this repository or folder.
2. Build command: \`npm install\`
3. Start command: \`npm start\`
4. Set Environment Variables:
   - \`PORT=3000\`
   - \`TARGET_URL=${project.targetUrl}\`

### Option 3: Custom CNAME DNS Setup
Add a CNAME record at your DNS provider:
- **Type:** \`CNAME\`
- **Name/Host:** \`proxy\` (or custom subdomain)
- **Target:** \`${project.customDomain || 'proxy.macenza.io'}\`
- **TTL:** \`Auto\`
`;
    archive.append(readmeContent, { name: 'README.md' });

    await archive.finalize();
  } catch (err) {
    console.error('exportCodeBundle error:', err);
    if (!res.headersSent) res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * GET /api/projects/:id/export/non-code - Generate & stream client handoff non-code package ZIP
 */
exports.exportNonCodePackage = async (req, res) => {
  try {
    const project = await findProjectRecord(req.params.id);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const projectSlug = slugify(project.projectName || project.brandName || 'project');
    const zipFilename = `${projectSlug}-non-code-pack.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);

    const archive = createZipArchive({ zlib: { level: 9 } });
    archive.on('error', (err) => {
      console.error('Archive error:', err);
      if (!res.headersSent) res.status(500).end();
    });
    archive.pipe(res);

    const primaryColor = project.branding?.primaryColor || project.primaryColor || '#2563EB';
    const secondaryColor = project.branding?.secondaryColor || project.secondaryColor || '#1E40AF';
    const logoUrl = project.branding?.logoUrl || project.logoUrl || '';
    const brandName = project.branding?.brandName || project.brandName || project.projectName || 'Client Brand';
    const customDomain = project.customDomain || project.subdomain || 'proxy.macenza.io';
    const findReplaceRules = project.findReplaceRules || [];

    // 1. whitelabel-config.json (Clean, re-importable backup)
    const whitelabelConfig = {
      projectMetadata: {
        id: project.id || String(project._id || 'backup-id'),
        projectName: project.projectName,
        exportedAt: new Date().toISOString(),
        engineVersion: 'Macenza Reverse Proxy v5.0',
      },
      domainSettings: {
        targetUrl: project.targetUrl,
        customDomain,
        cnameHost: 'proxy',
        cnameTarget: 'proxy.macenza.io',
      },
      branding: {
        brandName,
        primaryColor,
        secondaryColor,
        logoUrl,
        faviconUrl: project.branding?.faviconUrl || '',
      },
      cssOverrides: project.cssOverrides || project.customCss || '',
      findReplaceRules,
      status: project.status || 'Active',
    };
    archive.append(JSON.stringify(whitelabelConfig, null, 2), { name: 'whitelabel-config.json' });

    // 2. DOMAIN-DNS-SETUP.md
    const dnsMarkdown = `# Custom Domain DNS Setup Guide for ${project.projectName}

Follow these instructions to connect your custom domain to the white-labeled application.

---

## 📋 Required DNS Records

| Host / Name | Type | Value / Target | TTL | Status |
|:---|:---|:---|:---|:---|
| \`proxy\` | \`CNAME\` | \`proxy.macenza.io\` | \`Auto\` / \`3600\` | Required |
| \`@\` (or root) | \`ALIAS\` / \`ANAME\` | \`proxy.macenza.io\` | \`Auto\` | Optional (for apex) |

---

## 🔒 SSL & Verification Steps by DNS Provider

### 1. Cloudflare
1. Log into your **Cloudflare Dashboard** and select your domain.
2. Navigate to **DNS** > **Records** > click **Add Record**.
3. Choose **Type:** \`CNAME\`, **Name:** \`proxy\` (or your chosen subdomain), and **Target:** \`proxy.macenza.io\`.
4. Set **Proxy status** to **DNS Only** (Grey Cloud) for initial provisioning, or **Proxied** (Orange Cloud) with **SSL/TLS Encryption Mode** set to **Full (Strict)**.
5. Save changes. SSL certificate issues automatically within 5-15 minutes.

### 2. GoDaddy
1. Go to **My Products** > **DNS Management**.
2. Under **DNS Records**, click **Add New Record**.
3. Select **Type:** \`CNAME\`.
4. **Name:** \`proxy\`
5. **Value:** \`proxy.macenza.io\`
6. **TTL:** \`1 Hour\` or \`Auto\`.
7. Click **Save**.

### 3. Namecheap
1. Go to **Domain List** > click **Manage** next to your domain.
2. Select **Advanced DNS** tab.
3. In the **Host Records** section, click **Add New Record**.
4. Choose **Type:** \`CNAME Record\`.
5. **Host:** \`proxy\`
6. **Target:** \`proxy.macenza.io\`
7. **TTL:** \`Automatic\`.
8. Click the green checkmark to save.

---

## ⏱️ Propagation Time
DNS propagation typically completes within 10 to 30 minutes, but may take up to 24 hours globally. You can verify propagation using \`dig proxy.yourdomain.com CNAME\` or [whatsmydns.net](https://www.whatsmydns.net).
`;
    archive.append(dnsMarkdown, { name: 'DOMAIN-DNS-SETUP.md' });

    // 3. DOMAIN-DNS-SETUP.html (Printable Guide)
    const dnsHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>DNS Setup Guide - ${project.projectName}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #0F172A; max-width: 800px; margin: 40px auto; padding: 0 20px; background: #FFFFFF; }
    h1 { color: #2563EB; border-bottom: 2px solid #E2E8F0; padding-bottom: 12px; }
    h2 { color: #1E293B; margin-top: 30px; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; background: #F8FAFC; border-radius: 8px; overflow: hidden; }
    th, td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #E2E8F0; }
    th { background: #2563EB; color: #FFFFFF; font-weight: 600; }
    code { background: #E2E8F0; padding: 2px 6px; border-radius: 4px; font-family: monospace; font-size: 0.9em; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 0.8em; font-weight: bold; background: #DCFCE7; color: #166534; }
    .footer { margin-top: 50px; font-size: 0.85em; color: #64748B; border-top: 1px solid #E2E8F0; padding-top: 20px; }
  </style>
</head>
<body>
  <h1>DNS Configuration & CNAME Handoff Guide</h1>
  <p><strong>Project:</strong> ${project.projectName}</p>
  <p><strong>Target URL:</strong> <code>${project.targetUrl}</code></p>
  <p><strong>Configured Domain:</strong> <code>${customDomain}</code></p>

  <h2>1. Add CNAME Record</h2>
  <table>
    <tr><th>Host</th><th>Type</th><th>Target</th><th>TTL</th><th>Status</th></tr>
    <tr><td><code>proxy</code></td><td>CNAME</td><td><code>proxy.macenza.io</code></td><td>Auto</td><td><span class="badge">Required</span></td></tr>
  </table>

  <h2>2. SSL Verification Instructions</h2>
  <ul>
    <li><strong>Cloudflare:</strong> Set SSL/TLS mode to <em>Full (Strict)</em>. Create CNAME with target <code>proxy.macenza.io</code>.</li>
    <li><strong>GoDaddy:</strong> In DNS Management, add CNAME host <code>proxy</code> pointing to <code>proxy.macenza.io</code>.</li>
    <li><strong>Namecheap:</strong> In Advanced DNS, add CNAME Record host <code>proxy</code> with value <code>proxy.macenza.io</code>.</li>
  </ul>

  <div class="footer">Generated by Macenza White-Label Engine · ${new Date().toLocaleDateString()}</div>
</body>
</html>`;
    archive.append(dnsHtml, { name: 'DOMAIN-DNS-SETUP.html' });

    // 4. BRAND-KIT-SUMMARY.md
    const rulesList = findReplaceRules.length > 0
      ? findReplaceRules.map((r, i) => `| ${i + 1} | \`${r.find}\` | \`${r.replace}\` |`).join('\n')
      : '| - | *None configured* | *None* |';

    const brandSummaryMarkdown = `# Brand Kit & Styling Summary - ${project.projectName}

This document contains all visual styling, color codes, and content replacement rules configured for this white-labeled deployment.

---

## 🎨 Color Palette

| Token | Hex Value | Preview Swatch |
|:---|:---|:---|
| **Primary Accent** | \`${primaryColor}\` | <span style="background:${primaryColor};width:30px;height:14px;display:inline-block;border-radius:3px;"></span> |
| **Secondary Accent** | \`${secondaryColor}\` | <span style="background:${secondaryColor};width:30px;height:14px;display:inline-block;border-radius:3px;"></span> |

---

## 🖼️ Brand Assets

- **Brand Name:** ${brandName}
- **Logo URL:** ${logoUrl ? `\`${logoUrl}\`` : '*Using default branding*'}
- **Favicon URL:** ${project.branding?.faviconUrl ? `\`${project.branding.faviconUrl}\`` : '*Default*'}
- **Target Source URL:** \`${project.targetUrl}\`
- **Active Custom Domain:** \`${customDomain}\`

---

## 📝 Text & Keyword Replacements

| # | Original Source Text | White-Labeled Replacement |
|:---|:---|:---|
${rulesList}

---

## 💻 Custom CSS Overrides

\`\`\`css
${project.cssOverrides || project.customCss || '/* No custom CSS overrides specified */'}
\`\`\`
`;
    archive.append(brandSummaryMarkdown, { name: 'BRAND-KIT-SUMMARY.md' });

    // 5. assets/ folder (download logo or create placeholder)
    let logoDownloaded = false;
    if (logoUrl && (logoUrl.startsWith('http://') || logoUrl.startsWith('https://'))) {
      try {
        const logoResp = await axios.get(logoUrl, {
          responseType: 'arraybuffer',
          timeout: 6000,
          maxContentLength: 10 * 1024 * 1024,
        });
        const ext = path.extname(new URL(logoUrl).pathname) || '.png';
        archive.append(logoResp.data, { name: `assets/logo${ext}` });
        logoDownloaded = true;
      } catch (assetErr) {
        console.warn('Could not download external logo for ZIP:', assetErr.message);
      }
    } else if (logoUrl && logoUrl.startsWith('/uploads/')) {
      const localLogoPath = path.join(process.cwd(), logoUrl);
      if (fs.existsSync(localLogoPath)) {
        archive.append(fs.createReadStream(localLogoPath), { name: `assets/${path.basename(localLogoPath)}` });
        logoDownloaded = true;
      }
    }

    if (!logoDownloaded) {
      archive.append(
        `Brand Assets Folder\nPlace your custom high-resolution logo (PNG, SVG, WEBP) here as logo.png.\n`,
        { name: 'assets/README.txt' }
      );
    }

    await archive.finalize();
  } catch (err) {
    console.error('exportNonCodePackage error:', err);
    if (!res.headersSent) res.status(500).json({ success: false, message: err.message });
  }
};
