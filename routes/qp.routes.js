const express = require("express");
const router = express.Router();
const { requirePerm } = require("../middleware/qpPermissions");
const c = require("../controllers/qp/qp.controller");

// Authentication (valid login token) is applied to every /api route in
// routes/index.js. Each route below adds the permission its action needs.

// Calculator: any logged-in role with calc access. Cost fields are filtered
// by role inside the controller.
router.post("/calc/box", requirePerm("qp.calc"), c.calcBox);

// Settings
router.get("/settings", requirePerm("qp.masters.read"), c.getSettings);
router.put("/settings", requirePerm("qp.settings.write"), c.updateSettings);

// Masters
router.get("/flutes", requirePerm("qp.masters.read"), c.flutes.list);
router.post("/flutes", requirePerm("qp.flute.write"), c.flutes.create);
router.put("/flutes/:id", requirePerm("qp.flute.write"), c.flutes.update);

router.get("/paper-grades", requirePerm("qp.masters.read"), c.paperGrades.list);
router.post("/paper-grades", requirePerm("qp.paper.write"), c.paperGrades.create);
router.put("/paper-grades/:id", requirePerm("qp.paper.write"), c.paperGrades.update);

router.get("/machines", requirePerm("qp.masters.read"), c.machines.list);
router.post("/machines", requirePerm("qp.machine.write"), c.machines.create);
router.put("/machines/:id", requirePerm("qp.machine.write"), c.machines.update);

// Box specs
router.get("/box-specs", requirePerm("qp.spec.read"), c.listSpecs);
router.get("/box-specs/:id", requirePerm("qp.spec.read"), c.getSpec);
router.post("/box-specs", requirePerm("qp.spec.write"), c.createSpec);

// Audit log (read only; there is deliberately no update or delete)
router.get("/audit", requirePerm("qp.audit.read"), c.listAudit);

module.exports = router;
