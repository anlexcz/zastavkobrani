# Backend – BE-01

Node.js 22, PostgreSQL 16, modular monolith. Local API binds 127.0.0.1:3000. No gameplay or authentication yet. Run `npm install`, `npm test` and `npm start` from backend. Set PGPASSWORD in the process environment; never commit secrets. Apache must deny direct access to /backend and proxy /api/ to http://127.0.0.1:3000/api/. GET /api/health checks the database without exposing credentials. SQL migrations follow in BE-02.
