const express = require('express');
const router = express.Router();
const controller = require('../controllers/whiteLabelConfigController');

// Summary statistics for Dashboard
router.get('/configs/stats/summary', controller.getSummaryStats);

// Target Website Reachability & Metadata Inspection
router.post('/configs/test-source', controller.testSourceUrl);
router.post('/configs/inspect', controller.testSourceUrl);

// Deploy Live & Unified Project Upsert (Step 1 & Step 2)
router.post('/deploy', controller.deployOrUpsertConfig);
router.post('/projects', controller.deployOrUpsertConfig);
router.put('/projects/:id', controller.deployOrUpsertConfig);
router.put('/:id', controller.deployOrUpsertConfig);
router.post('/configs/deploy', controller.deployOrUpsertConfig);
router.post('/configs/:id/deploy', controller.deployConfig);

// CRUD
router.get('/configs', controller.getAllConfigs);
router.get('/configs/:id', controller.getConfigById);
router.post('/configs', controller.createConfig);
router.put('/configs/:id', controller.updateConfig);
router.delete('/configs/:id', controller.deleteConfig);

module.exports = {
  whiteLabelConfigRouter: router,
};
