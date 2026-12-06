// Global Process Crash Prevention (Uncaught Exceptions & Unhandled Rejections)
process.on('uncaughtException', (err) => {
  console.error('⚠️ Uncaught Exception caught by global process handler:', err);
});
process.on('unhandledRejection', (err) => {
  console.error('⚠️ Unhandled Rejection caught by global process handler:', err);
});

// Global Max HTTP Header Size configuration to prevent HPE_HEADER_OVERFLOW on heavy upstream responses (Google/Gemini)
const http = require('node:http');
const https = require('node:https');
http.globalAgent.maxHeaderSize = 131072;
https.globalAgent.maxHeaderSize = 131072;

// DNS fix for Windows Atlas SRV resolution
const dns = require('node:dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const path = require('path');
const dotenv = require('dotenv');

// Load environment variables (.env from backend, parent whitelabelling, or hrms-back)
dotenv.config();
if (!process.env.MONGO_URI) {
  dotenv.config({ path: path.join(__dirname, '..', '.env') });
}
if (!process.env.MONGO_URI) {
  dotenv.config({ path: path.join(__dirname, '..', '..', 'hrms', 'hrms-back', '.env') });
}

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const multer = require('multer');

const {
  tenantResolver,
  whitelabelRouter,
  projectAccessRouter,
  paymentRouter,
  tenantPlanRouter,
  websiteCloneRouter,
  whiteLabelConfigRouter,
  createReverseProxyMiddleware,
  projectRouter,
} = require('./index');
const { handleProxyView, catchAllAssetProxyHandler } = require('./middleware/reverseProxyMiddleware');

const app = express();

app.use(cors({ origin: true, credentials: true }));

// 1. Explicitly mount Live Preview route BEFORE wildcard / host-based reverse proxy middleware
// Fetches saved project by :projectId from MongoDB/fallback, proxies targetUrl, injects branding & returns HTML cleanly
app.get('/api/whitelabel/proxy/view/:projectId', handleProxyView);
app.all('/api/whitelabel/proxy/view/:projectId/*', handleProxyView);
app.get('/whitelabel/proxy/view/:projectId', handleProxyView);
app.all('/whitelabel/proxy/view/:projectId/*', handleProxyView);

// 2. Mount Host-Based / Subdomain Reverse Proxy Middleware for *.localhost:5001 & custom CNAME domains
app.use(createReverseProxyMiddleware());

app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ limit: '25mb', extended: true }));

// Silence favicon 404 in dev
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Serve uploaded logos & favicons statically
app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

// Mount tenant resolver middleware
app.use(tenantResolver);

// Mount whitelabel routes
app.use('/api/whitelabel', whitelabelRouter);
app.use('/whitelabel', whitelabelRouter);
app.use('/api/whitelabel', whiteLabelConfigRouter);
app.use('/whitelabel', whiteLabelConfigRouter);

// Mount Complete White-Label Project & Access Management System Routes
app.use('/api/whitelabel/project-access', projectAccessRouter);
app.use('/whitelabel/project-access', projectAccessRouter);

// Mount Multi-Tenant SaaS Payments & Client-Owned Razorpay Engine
app.use('/api/payments', paymentRouter);
app.use('/api/payment', paymentRouter);
app.use('/api/whitelabel/payments', paymentRouter);
app.use('/api/webhooks/razorpay', paymentRouter);

// Mount Multi-Tenant Custom Subscription Plans
app.use('/api/tenant-plans', tenantPlanRouter);
app.use('/api/whitelabel/tenant-plans', tenantPlanRouter);

// Mount Whitelabeled Projects Persistence & Code/Non-Code Exporters
app.use('/api/projects', projectRouter);
app.use('/projects', projectRouter);
app.use('/api/whitelabel/projects', projectRouter);

// Mount Universal Website Cloning & Visual Editing Engine
app.use('/api/whitelabel/clone', websiteCloneRouter);
app.use('/whitelabel/clone', websiteCloneRouter);

// Mount Catch-All Upstream Asset Proxy Forwarder for unmatched asset/API requests
// (like /youtubei/*, /s/*, /generate_204, /api/stats/*) with CORS & desktop User-Agent
app.use(catchAllAssetProxyHandler);

// Health check endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'Whitelabelling Standalone Engine',
    status: 'online',
    endpoints: {
      publicBranding: '/api/whitelabel/public-branding',
      config: '/api/whitelabel/config',
      uploadAsset: '/api/whitelabel/upload-asset',
    },
  });
});

// Global Error Handler returning descriptive JSON (including clean Multer error handling)
app.use((err, req, res, next) => {
  console.error('Unhandled Application Error:', err);

  if (err instanceof multer.MulterError || err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'Logo file is too large. Please upload an image under 15MB.',
      });
    }
    return res.status(400).json({
      success: false,
      message: `File upload error: ${err.message}`,
    });
  }

  const statusCode = err.status || err.statusCode || (err.name === 'ValidationError' ? 400 : 500);
  res.status(statusCode).json({
    success: false,
    message: err.message || 'An unexpected server error occurred.',
    error: process.env.NODE_ENV === 'production' ? undefined : err.stack,
  });
});

const { execSync } = require('child_process');

function killPortProcess(port) {
  try {
    if (process.platform === 'win32') {
      const output = execSync(`netstat -ano | findstr :${port}`, { stdio: ['pipe', 'pipe', 'ignore'] }).toString();
      const lines = output.trim().split('\n');
      for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        const state = parts[3];
        const pid = parts[parts.length - 1];
        if (state === 'LISTENING' && pid && pid !== '0' && Number(pid) !== process.pid) {
          try {
            execSync(`taskkill /F /PID ${pid}`, { stdio: 'ignore' });
            console.log(`🧹 Freed port ${port} by terminating lingering process (PID ${pid})`);
          } catch (_) {}
        }
      }
    }
  } catch (_) {}
}

const PORT = process.env.WHITELABEL_PORT || 5001;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/hrms';

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('✅ Whitelabelling Engine connected to MongoDB');
  })
  .catch((err) => {
    console.warn('⚠️ MongoDB connection warning (standalone mode):', err.message);
  });

function startServer(retries = 2) {
  killPortProcess(PORT);
  const server = app.listen(PORT, () => {
    console.log(`🚀 Whitelabelling Standalone Server is running on http://localhost:${PORT}`);
    console.log(`👉 Public Branding API: http://localhost:${PORT}/api/whitelabel/public-branding`);
  });
  server.maxHeadersCount = 2000;
  server.maxHeaderSize = 131072;

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && retries > 0) {
      console.warn(`⚠️ Port ${PORT} busy, cleaning up and retrying...`);
      killPortProcess(PORT);
      setTimeout(() => startServer(retries - 1), 700);
    } else {
      console.error('Server error:', err);
    }
  });
}

startServer();
