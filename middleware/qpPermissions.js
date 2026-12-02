// Server-side permissions for the Quality Packaging module.
//
// The existing app only hides screens per role; nothing stops a logged-in
// user calling the API directly. Every /api/qp route goes through
// requirePerm(), which checks the role carried in the signed login token.
//
// Roles are matched by name (case-insensitive) because that is what the
// token holds. A role that is not listed here gets NO access, which is the
// safe default for roles added later.

const ALL = "*";

const ROLE_PERMS = {
  admin: [ALL],
  "super admin": [ALL],
  "account master": ["qp.calc", "qp.cost.view", "qp.masters.read", "qp.paper.write", "qp.spec.read", "qp.spec.write"],
  "sales / party call": ["qp.calc", "qp.price.view", "qp.masters.read", "qp.spec.read", "qp.spec.write"],
  purchase: ["qp.calc", "qp.cost.view", "qp.masters.read", "qp.paper.write", "qp.spec.read"],
  printer: ["qp.calc", "qp.masters.read", "qp.spec.read"],
  "binder / booklet-binder": ["qp.calc", "qp.masters.read", "qp.spec.read"],
  designer: ["qp.calc", "qp.masters.read", "qp.spec.read"],
};

function permsFor(roleName) {
  return ROLE_PERMS[String(roleName || "").trim().toLowerCase()] || [];
}

function can(roleName, perm) {
  const perms = permsFor(roleName);
  return perms.includes(ALL) || perms.includes(perm);
}

function requirePerm(perm) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Login required" });
    }
    if (!can(req.user.role, perm)) {
      return res.status(403).json({ success: false, message: "Access denied: your role cannot do this" });
    }
    next();
  };
}

module.exports = { ROLE_PERMS, permsFor, can, requirePerm };
