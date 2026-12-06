const express = require('express');
const router = express.Router();
const projectController = require('../controllers/projectController');

// Project CRUD
router.get('/', projectController.getProjects);
router.post('/', projectController.createOrUpdateProject);
router.get('/:id', projectController.getProjectById);
router.delete('/:id', projectController.deleteProject);

// Code Bundle Export: Standalone Express + http-proxy-middleware + Cheerio Reverse Proxy
router.get('/:id/export/code', projectController.exportCodeBundle);
router.get('/export/code/:id', projectController.exportCodeBundle);

// Non-Code Package Export: whitelabel-config.json, DOMAIN-DNS-SETUP.md & .html, BRAND-KIT-SUMMARY.md, assets/
router.get('/:id/export/non-code', projectController.exportNonCodePackage);
router.get('/export/non-code/:id', projectController.exportNonCodePackage);

module.exports = {
  projectRouter: router,
};
