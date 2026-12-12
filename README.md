# VenusCRM

A mobile-oriented CRM for a study-abroad team to manage students, reusable application workflows, deadline-driven subtasks, and staff work queues.

> **Status:** Source is public, but no GitHub Pages site or GitHub deployment record was found. Treat this repository as an undeployed application until a Cloudflare Pages environment is verified.

## Capabilities

- Student records with academic year and assigned workflow template
- Reusable templates composed of ordered stages and subtasks
- Per-student timelines and standalone tasks
- Priority, dependency, opening-date, deadline, assignee, and completion tracking
- Dashboard ordering based on open work and due dates
- Admin and member roles with authenticated API routes
- Instant tasks for staff work that is not attached to a student

## Architecture

- **Frontend:** React 18, React Router, TanStack Query, Vite, and Tailwind CSS
- **API:** Cloudflare Pages Functions under `functions/api/`
- **Database:** Cloudflare D1 binding named `DB`
- **Authentication:** PBKDF2 password verification and HMAC-SHA256 JWT cookies; `JWT_SECRET` is required by the server code
- **Timezone:** deadline calculations default to `Europe/Rome`

## Setup

Install dependencies and build the frontend:

```sh
npm install
npm run build
```

Configure `JWT_SECRET` in the Cloudflare Pages environment. The checked-in `wrangler.toml` binds `DB` to a D1 database named `venus-crm`.

Apply the schema to the configured remote database:

```sh
wrangler d1 execute venus-crm --remote --file=schema.sql
```

`seed.sql` contains development seed data. Review and replace all users and credentials before deciding whether to apply it:

```sh
wrangler d1 execute venus-crm --remote --file=seed.sql
```

Serve the built application and Pages Functions with Wrangler:

```sh
npm run pages:dev
```

## Verification commands

```sh
npm run build
npm test
```

The test script runs the checked-in Node test programs for cache headers, student uniqueness, instant tasks, and workflow locking.

## Project layout

- `src/`: React application, pages, components, and API client
- `functions/_shared/`: authentication, database, and ID helpers
- `functions/api/`: Pages Function handlers for auth, dashboard, students, subtasks, templates, users, and instant tasks
- `schema.sql`: D1 schema
- `seed.sql`: development seed data
- `wrangler.toml`: Pages output, D1 binding, and agency timezone

## Deployment

The application is configured for Cloudflare Pages with build command `npm run build` and output directory `dist`. Bind the production D1 database as `DB`, set `JWT_SECRET` as a secret, apply the schema, and verify authentication and role boundaries before enabling access.

Do not deploy the checked-in seed accounts unchanged or publish credentials in this README.
