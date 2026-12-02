# TapMind CRM API — Phase 2

Node.js (Express) middleware + MySQL database.

## Prerequisites

- Node.js 18+
- MySQL 8+ running locally (or remote)

## Setup

```bash
cd server
cp .env.example .env
# edit DB_PASSWORD, JWT_SECRET, CORS_ORIGIN
npm install
npm run db:init
npm run db:seed
npm run dev
```

API base: `http://localhost:4000/api`

## Demo password

All seeded users: `tapmind123`

## Key endpoints

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | public | DB ping |
| POST | `/auth/login` | public | `{ email, password }` → JWT |
| GET | `/auth/demo-users` | public | Login helper list |
| GET | `/auth/me` | auth | Current user + privileges |
| GET | `/dashboard/ba` | BA/Root | Upload / Sourced / Accounts / Deals metrics |
| GET | `/leads` | auth | Scoped lead list (column set by team) |
| GET | `/leads/:id` | auth | Lead + contacts + activity |
| POST | `/leads/bulk-upload` | BA/Root | Multipart `file` Excel A–AA → Master Data leads |
| POST | `/leads/distribute` | BA/Root | Daily 100/POC (oldest first) |
| POST | `/leads/:id/mark-sourced` | POC | After contacts added |
| POST | `/leads/:id/assign-sd` | Outreach | Body `{ sdmUserId, sdaUserId }` (same pod) |
| POST | `/leads/:leadId/contacts` | POC | Multi-contact; NA allowed on contact fields |
| GET | `/users` | auth | Directory / Access |
| GET | `/roles` | Root | Access roles |
| GET | `/sd-pods` | auth | SD1–SD4 SDM+SDA pairs |

## Org teams (seeded)

- **Root:** Naveen Chennala (MD), Raja Chakraborthy (CEO), John Britto (PM), Prashant Ilager (PD)
- **BA:** Neha Sinha, Krishna Sriya
- **POC:** Kadirappa, Hemalatha
- **Outreach T1:** Archana (TL), Fenisha, Soumya, Prajitha
- **Outreach T2:** Venkatesh (TL), Shruthi, Najma, Jyothi
- **Calling:** Jyothika
- **SD1–4:** Deepika/EMP1, Preetham/EMP2, Rahul/EMP3, Pradeep/EMP4
- **AM:** Akshay V, Shiva S

## Flow covered in API so far

1. BA bulk upload → unique Lead IDs = Master Data  
2. Daily POC distribution (100 each, date order)  
3. POC multi-contact + Mark Sourced  
4. Assign to SD requires 1 SDM + 1 SDA same pod  

Frontend wiring and Outreach/Calling engagement UI are next after MySQL is connected.
