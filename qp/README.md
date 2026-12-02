# Quality Packaging module (Phase 1: foundation)

Calculation engine, masters, server-side permissions and audit log for the
corrugated box factory.

- `calc/`        pure calculation functions (blank size, board GSM, weight, reel fit, cost, price). No database.
- `calc/calc.test.js`, `api.test.js`   automated tests. Run `npm test`.
- API under `/api/qp/*` (see `routes/qp.routes.js`); every route needs a login token and a role permission (`middleware/qpPermissions.js`).

All factory constants (joint width, wastage %, overhead %, margin %, flute allowances,
take-up factors, reel widths) live in the database (Settings and Flute masters) and are
placeholders until confirmed with the factory. The calculator lists the assumptions it used
in every result.

No new environment variables are needed.
