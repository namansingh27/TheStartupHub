# 🚀 StartupHub

**AI-Powered Startup Job Discovery Platform**

> Where the next generation of tech talent meets the world's most ambitious startups.

StartupHub is a GenAI-powered job board exclusively dedicated to startup companies. It combines a real-time job aggregation pipeline with five distinct AI features powered by Claude (Anthropic) — giving job seekers an intelligent, end-to-end experience for finding and applying to startup roles.

---

## 1. What the Code Does

StartupHub solves a real problem: finding a startup job is fundamentally different from finding a corporate job, but no existing platform treats it that way. StartupHub fixes this by:

- **Aggregating 4,500+ real startup job listings** from Greenhouse ATS, Ashby ATS, and YC's public company API — all through official, permission-based APIs (no scraping)
- **Generating AI-predicted job listings** for early-stage YC companies that haven't posted jobs publicly, using Claude to infer likely roles from company descriptions
- **Providing five AI-powered features** that assist candidates through the entire job search journey:

| Feature | What it does |
|---|---|
| 🤖 AI Job Matching | Upload your resume — Claude finds your top 5 matches with scored reasoning |
| ✉️ Cover Letter Generator | Claude writes a personalised cover letter for any job, downloadable as .docx |
| 🔍 Contact Discovery | Finds hiring managers at any startup via SERP API + Claude extraction |
| 📧 Contact Finder | Standalone tool to find contacts at ANY company, not just startups |
| ✨ AI Job Generator | Claude predicts likely roles at YC companies with no public listings |

### Key Differentiators
- Only job board with **funding stage filter** (Pre-seed, Seed, Series A, Series B)
- **AI-predicted jobs** for stealth startups — unique to StartupHub
- **Fully API-driven** — no scraping, no ToS violations, no IP blocking
- **Honest AI scoring** — Claude explains why roles are poor fits, not just good ones
- **Contact discovery with cold outreach** — find hiring managers and get personalised emails written

---

## 2. Code Structure

```
startuphub/
│
├── app/                          # Next.js App Router
│   ├── page.js                   # Main job board — listings, search, filters
│   ├── layout.js                 # Root layout
│   ├── globals.css               # Global styles
│   │
│   ├── ai-match/
│   │   └── page.js               # AI Job Matching page (resume upload + matching)
│   │
│   ├── contact-finder/
│   │   └── page.js               # Standalone Contact Finder page
│   │
│   ├── components/
│   │   ├── JobBoard.js           # Main client component — filters, cards, pagination
│   │   ├── CoverLetterModal.js   # Cover letter generation modal
│   │   └── FindContactModal.js   # Contact discovery modal (per job card)
│   │
│   └── api/                      # Next.js API routes (serverless functions)
│       ├── ai-match/
│       │   └── route.js          # AI job matching endpoint — 2-step Claude process
│       ├── cover-letter/
│       │   └── route.js          # Cover letter generation endpoint
│       ├── find-contact/
│       │   └── route.js          # Per-job contact discovery (SERP API + Claude)
│       └── contact-finder/
│           └── route.js          # Standalone contact finder endpoint
│
├── pipeline/                     # Node.js data ingestion scripts
│   ├── yc.js                     # Fetches YC companies from YC public API
│   ├── greenhouse.js             # Fetches jobs from Greenhouse + Ashby ATS APIs
│   └── ai-jobs-generator.js      # Claude generates predicted jobs for YC companies
│
├── lib/
│   ├── supabase.js               # Supabase client (frontend — uses public key)
│   └── supabase-server.js        # Supabase client (backend — uses secret key)
│
├── .env                          # Environment variables (NOT committed to git)
├── .gitignore                    # Excludes .env, node_modules, .next
├── package.json                  # Dependencies and scripts
└── README.md                     # This file
```

### Database Schema (Supabase PostgreSQL)

**`companies` table**
| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| name | TEXT | Company name (unique) |
| website | TEXT | Company homepage |
| slug | TEXT | YC URL slug |
| stage | TEXT | pre_seed / seed / series_a / series_b / series_c |
| description | TEXT | Company one-liner |
| logo_url | TEXT | Company logo from YC API |
| is_yc | BOOLEAN | True if YC-backed |
| batch | TEXT | YC batch e.g. W24, S23 |
| yc_url | TEXT | Full YC profile URL |
| startup_score | INTEGER | Confidence score 0-100 |

**`jobs` table**
| Column | Type | Description |
|---|---|---|
| id | UUID | Primary key |
| company_id | UUID | Foreign key to companies |
| company_name | TEXT | Denormalised for fast display |
| title | TEXT | Job title |
| description | TEXT | Full job description |
| location | TEXT | Location string |
| remote | BOOLEAN | True if remote |
| category | TEXT | engineering / design / product / sales / etc. |
| job_type | TEXT | full_time / internship / contract / part_time |
| apply_url | TEXT | Direct application URL |
| source | TEXT | greenhouse / ashby / yc / ai_generated |
| source_id | TEXT | Original ID (prevents duplicates) |
| posted_at | TIMESTAMP | Original posting date |

---

## 3. How to Prepare to Run

### Prerequisites
- **Node.js v18+** (tested on v24) — download from [nodejs.org](https://nodejs.org)
- **Git** — for cloning the repository
- A modern web browser

### Step 1 — Clone the repository
```bash
git clone https://github.com/namansingh27/TheStartupHub.git
cd TheStartupHub
```

### Step 2 — Install dependencies
```bash
npm install
```

### Step 3 — Set up API keys

You need four services. All have free tiers sufficient for running the project:

| Service | Purpose | Free tier | Sign up |
|---|---|---|---|
| **Anthropic** | Claude AI for all 5 AI features | ~$5 credit | [console.anthropic.com](https://console.anthropic.com) |
| **SerpApi** | Google search for contact discovery | 100 searches/month | [serpapi.com](https://serpapi.com) |
| **Supabase** | PostgreSQL database | Free tier | [supabase.com](https://supabase.com) |

#### Anthropic (Claude API)
1. Go to [console.anthropic.com](https://console.anthropic.com)
2. Create an account and add $5 credit
3. Go to **API Keys** → **Create Key**
4. Copy the key starting with `sk-ant-...`

#### SerpApi
1. Go to [serpapi.com](https://serpapi.com) and sign up
2. Your API key is on the Dashboard immediately after signup

#### Supabase
1. Go to [supabase.com](https://supabase.com) and create a project
2. Go to **Settings → API Keys** and copy:
   - **Publishable key** (`sb_publishable_...`)
   - **Secret key** (`sb_secret_...`)
3. Your Project URL is visible on the dashboard (`https://xxxx.supabase.co`)

### Step 4 — Create your .env file

Create a file called `.env` in the project root:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
SUPABASE_SECRET_KEY=sb_secret_your_key_here
ANTHROPIC_API_KEY=sk-ant-your_key_here
SERPAPI_KEY=your_serpapi_key_here
```

> ⚠️ Never commit this file. It is already excluded by `.gitignore`.

### Step 5 — Set up the database

1. Go to your Supabase project → **SQL Editor** → **New query**
2. Paste and run this SQL:

```sql
-- Companies table
CREATE TABLE companies (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  website TEXT,
  slug TEXT,
  stage TEXT,
  employee_count TEXT,
  founded_year INTEGER,
  description TEXT,
  logo_url TEXT,
  location TEXT,
  is_yc BOOLEAN DEFAULT FALSE,
  batch TEXT,
  yc_url TEXT,
  startup_score INTEGER DEFAULT 0,
  verified BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Jobs table
CREATE TABLE jobs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  company_id UUID REFERENCES companies(id) ON DELETE CASCADE,
  company_name TEXT,
  title TEXT NOT NULL,
  description TEXT,
  location TEXT,
  remote BOOLEAN DEFAULT FALSE,
  salary_min INTEGER,
  salary_max INTEGER,
  category TEXT,
  job_type TEXT DEFAULT 'full_time',
  tags TEXT[],
  apply_url TEXT,
  source TEXT,
  source_id TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  posted_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(source, source_id)
);

-- Add unique constraint on company name
ALTER TABLE companies ADD CONSTRAINT companies_name_unique UNIQUE (name);

-- Indexes for fast filtering
CREATE INDEX idx_jobs_category ON jobs(category);
CREATE INDEX idx_jobs_remote ON jobs(remote);
CREATE INDEX idx_jobs_is_active ON jobs(is_active);
CREATE INDEX idx_companies_stage ON companies(stage);
CREATE INDEX idx_companies_is_yc ON companies(is_yc);
```

### Step 6 — Install dotenv (for pipeline scripts)
```bash
npm install dotenv
```

---

## 4. How to Run

### Step 1 — Populate the database (run pipelines)

Run the three pipeline scripts in order. Each one populates the database from a different source:

**Fetch YC companies:**
```bash
node pipeline/yc.js
```
Expected output: `YC pipeline complete! Saved 125 companies.`

**Fetch Greenhouse + Ashby jobs:**
```bash
node pipeline/greenhouse.js
```
Expected output: `Greenhouse pipeline complete! Saved ~3,972 jobs`
*(takes 2-3 minutes)*

**Generate AI-predicted jobs for YC companies:**
```bash
node pipeline/ai-jobs-generator.js
```
Expected output: `AI Job Generator complete! Generated 552 jobs for 140 companies`
*(takes 3-5 minutes — calls Claude API for each company)*

> 💡 You only need to run the pipelines once to populate the database. After that, just run the dev server. Re-run pipelines whenever you want fresh job listings.

### Step 2 — Start the development server
```bash
npm run dev
```

### Step 3 — Open in browser
```
http://localhost:3000
```

---

### Available pages

| URL | Description |
|---|---|
| `http://localhost:3000` | Main job board with search and filters |
| `http://localhost:3000/ai-match` | AI Job Matching — upload resume, get top 5 matches |
| `http://localhost:3000/contact-finder` | Standalone Contact Finder — find anyone at any company |

---

### AI Features walkthrough

**AI Job Matching** (`/ai-match`)
1. Upload a PDF resume or type your background
2. Click "Find My Matches"
3. Claude extracts your profile then matches against 200 jobs
4. Returns top 5 matches with match score and reasoning

**Cover Letter Generator** (on any job card)
1. Click "Cover Letter" on any job card
2. Upload resume or describe yourself
3. Click "Generate Cover Letter"
4. Download the result as a .docx file

**Contact Discovery** (on any job card)
1. Click "Find Contact" on any job card
2. SERP API searches Google for hiring managers
3. Claude extracts contacts and writes personalised cold email + LinkedIn message

**Contact Finder** (`/contact-finder`)
1. Enter any company name or website URL
2. Optionally enter the role you want and your background
3. Get contacts, predicted emails, and personalised outreach messages

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), Tailwind CSS |
| Database | Supabase (PostgreSQL) |
| AI | Claude API — claude-sonnet-4-20250514 |
| Data sources | Greenhouse ATS API, Ashby ATS API, YC Public API |
| Contact search | SerpApi (Google search API) |
| HTTP client | Axios |
| Document export | docx npm package |

---

## Environment Variables Reference

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes | Supabase public key (safe for frontend) |
| `SUPABASE_SECRET_KEY` | Yes | Supabase secret key (backend only) |
| `ANTHROPIC_API_KEY` | Yes | Claude API key for all AI features |
| `SERPAPI_KEY` | Yes | SerpApi key for contact discovery |

---

## Notes

- The `.env` file is excluded from git via `.gitignore` — never commit API keys
- Pipeline scripts use `dotenv` to load environment variables
- All AI features use `claude-sonnet-4-20250514` — Anthropic's Claude Sonnet 4 model
- The contact discovery feature uses 2 SERP API searches per request (free tier: 100/month)
- International jobs are automatically filtered out — the platform focuses on US and Remote roles
- Jobs marked with a purple ✨ AI badge are AI-predicted roles, not officially posted listings

---

*StartupHub — GenAI Final Project*
