# Query Guide & Provider Search Specificities

How search queries work across each scraper provider in `job-search`, why they differ from Google boolean search, and how to tune them using **Settings → Search Queries → Test Query**.

---

## 1. Why This Differs from Google Boolean Search

The legacy `how_to_query.md` workflow was designed for **Google / DuckDuckGo web search** (`site:linkedin.com/posts` and `site:linkedin.com/jobs`), which supports boolean operators (`AND`, `OR`, `-exclude`, parentheses, and quoted phrases).

In `job-search`, providers query **native job-board APIs directly**—not a search engine index:
- **No boolean operators:** `AND`, `OR`, `-Staff`, and `("A" OR "B")` are treated as literal words or ignored, often collapsing results to `0`.
- **No slash (`/`) normalization needed per query:** Put each variant on its own line in **Settings → Search Queries** instead of combining them with `OR`.
- **Two-stage filtering:** Queries only control **recall** (fetching candidates). **Precision** is handled downstream by Layer 0 (`avaliar_titulo_flexivel_ti`), Layer 1 (`primary_skill`, `skills_map`, `regras_pontuacao`, `blacklisted_companies`), and Layer 2 (LLM Judge).

---

## 2. Provider Specificities

| Config Field | Providers | Matching Mechanism | What Works Best | What Fails / Returns 0 |
| :--- | :--- | :--- | :--- | :--- |
| **`queries_jobs`** | **LinkedIn** (`LinkedInProvider`) | LinkedIn Guest Search API (`keywords` + `location` in `["Brazil", "Remote"]`, `f_WT=2` remote, `f_TPR=r604800` 7d; seniority filtered in Layer 1/2) | Role-anchored phrases (`Python Developer`, `Full Stack Python React`, `Desenvolvedor Full Stack Python`, `Full Stack Developer`) | Bare 2-tech pairs without a role noun (`Python React`, `React Python`) or over-constrained titles (`Software Engineer Python React`) |
| **`queries_ats`** | **Gupy** (`GupyProvider`), **GeekHunter** (`GeekHunterProvider`) | Gupy Portal API (`termo_busca` + `apenas_remoto`); GeekHunter public search (`searchTerm`) with JSON-LD `ItemList` + `JobPosting` enrichment | Broad stack or role terms (`Fullstack`, `Full Stack`, `React`, `Python`, `TypeScript`) | Multi-tech combos (`Python React`), seniority suffixes (`Python Junior`), dotted names (`React.js`), or niche backend frameworks (`FastAPI`, `Django`) |
| **`termos_cargo_inhire`** | **InHire**, **FullStack** | Case-insensitive **substring match on the job title only** (`termo in titulo.lower()`) | Broad role & title words (`desenvolvedor`, `fullstack`, `full stack`, `react`, `backend`, `software engineer`) | Stack names that rarely appear in job titles (`python`, `typescript`, `postgresql`, `docker`) |

### Key Gotchas
1. **`Fullstack` vs `Full Stack`:** Gupy and InHire treat `fullstack` (one word) and `full stack` (two words) as separate matches. Include both.
2. **PT-BR vs EN titles:** Brazilian companies frequently post titles like `Desenvolvedor(a) Full Stack` without listing Python or React in the title. Including `desenvolvedor` in `termos_cargo_inhire` and `Desenvolvedor Full Stack Python` in `queries_jobs` captures these roles so Layer 1/2 can inspect the full job description.
3. **Keep `primary_skill` & `skills_map` strict:** Because broad queries (`Fullstack`, `desenvolvedor`) pull in Java/.NET/Node roles, rely on `primary_skill` (e.g., `Python`), `skills_map`, and `threshold_minimo_match` in **Settings → Skills & Aliases** and **Filters & Blacklist** to discard irrelevant stacks automatically.

---

## 3. Testing Queries Safely (Query Probe)

Use **Settings → Search Queries → Test Query** (`POST /api/config/probe-query`) before adding new queries:
- Fetches **page 1 only** (`max_paginas=1` on LinkedIn/Gupy) with **zero SQLite or LLM writes**.
- Enforces a **10-second cooldown** per target (`jobs`, `ats`, `inhire`) and defaults to **Use Proxy** on LinkedIn to reduce HTTP `429` / IP-block risk.
- **Avoid rapid repeated probes** against LinkedIn; test 1–2 candidate phrasings, inspect the sample titles, and click **Add to list** + **Save Settings**.
