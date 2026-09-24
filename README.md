# VenusCRM

A mobile-first study-abroad agency CRM that ranks students by task urgency, manages deadline-driven workflows through reusable templates, and visualizes student progression on a top-to-bottom historical timeline.

**Stack**: React 18 + Vite + Tailwind CSS on Cloudflare Pages, with a Cloudflare D1 SQLite backend via Pages Functions.

## Setup

### Prerequisites
- Node.js 18+
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/) (`npm i -g wrangler`)

### Install dependencies
```bash
npm install
```

### Local development
```bash
npm run build
npm run pages:dev
```

### Database (Cloudflare D1)
```bash
# Apply schema
wrangler d1 execute venus-crm --remote --file=schema.sql

# Apply seed data
wrangler d1 execute venus-crm --remote --file=seed.sql
```

## Deployment

Deploy via Cloudflare Pages. Connect this repository in the Cloudflare Dashboard:
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **D1 binding**: `DB` → `venus-crm`

## Default Accounts

| Role | Email | Password |
|------|-------|----------|
| Admin (Manager) | musfiq@hermeshousing.com | #l828ovvPaaaa |
| Admin (Manager) | tonmoy@hermeshousing.com | #l828ovvPaaaa |
| Member | nahid@hermeshousing.com | #l828ovvPaaaa |
| Member | tanver@hermeshousing.com | #l828ovvPaaaa |
