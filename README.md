# Flicksy

> **Tell Flicksy what you’re in the mood for. Get real movies and shows that fit.**

Flicksy is a mood-first movie and TV series discovery web app built with semantic HTML, modern CSS, vanilla ES modules, and Node.js Vercel Serverless Functions backed by **TMDB** and the **Groq API** for fast schema-constrained intent parsing.

---

## Key Features

- **Discover**: Editorial hero spotlight with quick mood routing, horizontal keyboard-accessible TMDB shelves (*Trending Today*, *Popular Movies*, *Popular TV Series*, *Critically Acclaimed*, *In Theaters & On Air*), and a URL-synced filter workbench (type, genre, era, language, rating, runtime, sort).
- **AI Picks**: Natural-language mood/constraint prompt parsed server-side into strict schema-validated criteria. Results are **always fetched from TMDB** (never hallucinated), deterministically ranked, and annotated with grounded *"why it fits"* tags. Criteria are editable so you can tweak constraints without another LLM call.
- **Search & Details**: Debounced multi/movie/TV search with `AbortController` request cancellation and sequence guards. Accessible `<dialog>` modal with poster, backdrop, overview, runtime, TMDB score, cast, trailer link, and TMDB source link.
- **My List & Local Taste**: Versioned `localStorage` (`flicksy.library.v1`) watchlist, like/dislike reactions with undo, offline snapshot resilience during TMDB outages, and a transparent *"Picked for Your Browser Taste"* heuristic shelf.

---

## Project Layout

```text
├── api/                  # Vercel Serverless Functions (/api/health, catalog, search, details, recommend)
├── lib/                  # Server logic: config, http/rate-limit, genres, normalize, intent, ranking, tmdb, llm
├── public/               # Static root deployed to Vercel
│   ├── index.html
│   ├── styles/main.css
│   ├── assets/           # Brand mark, TMDB attribution SVG, poster fallback SVG
│   └── src/              # Vanilla ES modules (app, components, pages, services, utils)
├── server/               # Local Node dev server & static security check
├── tests/                # Unit, integration tests, and TMDB fixtures
├── .env.example
├── vercel.json
└── package.json
```

---

## Local Setup

1. **Prerequisites**: Node.js `>= 20.0.0` (no `npm install` needed — zero third-party runtime dependencies).
2. **Environment variables**: Copy `.env.example` to `.env.local` and fill in your server keys:
   ```bash
   cp .env.example .env.local
   ```
   - `TMDB_READ_ACCESS_TOKEN` (recommended TMDB v4 Bearer token) or `TMDB_API_KEY`
   - `GROQ_API_KEY` (and optional `GROQ_MODEL`, default `openai/gpt-oss-120b`)
3. **Run static checks & tests**:
   ```bash
   npm run check
   npm test
   ```
4. **Start local dev server**:
   ```bash
   npm run dev
   ```
   Open `http://127.0.0.1:3000`. (Do not open `public/index.html` over `file://`.)

---

## Vercel Deployment Guide

1. Push this repository to GitHub (`main` branch).
2. Import the repository in the **Vercel Dashboard** (Framework Preset: **Other**; Build Command: *empty*; Output Directory: `public`).
3. Add your secrets in **Project Settings → Environment Variables** across **Development**, **Preview**, and **Production**:
   - `TMDB_READ_ACCESS_TOKEN` (or `TMDB_API_KEY`)
   - `GROQ_API_KEY`
   - `GROQ_MODEL` (default `openai/gpt-oss-120b`)
   - `FLICKSY_DEFAULT_REGION` (e.g. `US`)
   - `FLICKSY_DEFAULT_LANGUAGE` (e.g. `en-US`)
4. Redeploy after adding or updating environment variables.
5. Verify `/api/health`, Discover shelves, Search, AI Picks, and My List persistence on the preview/production URL.

---

## TMDB Attribution & Usage Notice

This product uses the TMDB API but is not endorsed or certified by TMDB.
Intended for non-commercial / educational classroom demonstration; confirm TMDB licensing before any commercial use.
