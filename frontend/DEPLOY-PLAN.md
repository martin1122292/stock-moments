# Stock Moments frontend — public deployment plan

Status: PREP ONLY (30 Nov 2026). Nothing deployed, no accounts created,
no commits, no pushes. Awaiting Brown's approval to deploy.

## 1. Readiness snapshot (verified 30/11 ~21:15 +07)

- **Production build: PASSES clean.** `npm run build` in `build/frontend/`
  (Next.js 16.4.6 Turbopack, React 19.3, wagmi 2.19.5, viem 2.58.7):
  compiled in 31s, TypeScript clean in 11.2s, 4 static pages, routes `/`
  and `/_not-found` (both static prerendered). No fix needed, no
  `npm install` needed — existing `node_modules` worked.
  Build ID: `xeMT7w1akvZnnA7iqqwvH`.
- **Localhost audit: CLEAN.** Grep over all source (excluding
  `node_modules`, `.next`) for `localhost`, `127.0.0.1`, `3000`, `3001`:
  zero real hits (only `caniuse-lite` version strings in
  `package-lock.json`). No `http://` URLs in app source. The `localhost:3001`
  Brown uses is only his local dev port — nothing in the code depends on it.
- **No server side at all.** No API routes, no server actions. The page is
  fully static + client-side wagmi reads/writes. It can deploy as a plain
  Next.js app anywhere; no backend, database, or cron is needed.
- **Env vars in `.env.local` (names only — values never leave that file):**
  `NEXT_PUBLIC_MOMENT_NFT_ADDRESS` and `NEXT_PUBLIC_ZORA_COIN_ADDRESS`
  — both verified to point at the correct addresses (v4 MomentNFT +
  Zora NVM). These are `NEXT_PUBLIC_*`, i.e. baked into the client bundle
  at build time, so they must be set in the host **before** the build runs.
  `.env.local` is gitignored (`.env*` in `.gitignore`), so the values must
  be re-entered on the host — they will NOT travel with a git push.
  Optional: `NEXT_PUBLIC_CHAINLINK_NVDA_FEED_ADDRESS` — the code already
  defaults to the correct feed address, so it is not required.
- **Runtime needs on a public host:** none beyond the env vars above.
  Wallet = wagmi injected connector, Base chain only. RPC = wagmi default
  public Base endpoint (`https://mainnet.base.org`, no key). Mint/x402 flow
  reads the Chainlink feed and the v4 contract directly from the visitor's
  browser — nothing in it depends on localhost or on Brown's laptop.
  USDC + TREASURY addresses are hardcoded public onchain facts
  (`app/lib/momentNft.ts`); no secrets exist in this frontend.
- **Git/GitHub status: NO repo.** `build/frontend/`, `build/`, and the goal
  folder are all *not* git repositories (`git remote -v` → fatal). Nothing
  is committed anywhere. Deploying via GitHub import therefore needs a new
  repo created first (see Path B below).
- **Vercel CLI is installed** on this machine (`/opt/hatch/bin/vercel`).
  `git` 2.43.0 is available. Node v24.22.1 / npm 10.9.4.

## 2. Recommended host: Vercel (fallback: Netlify)

Vercel is the natural fit: it is made by the Next.js team, auto-detects
Next.js (framework preset, build command `next build`, no config needed),
free Hobby plan covers this app, env vars are set in the dashboard, and it
gives preview deployments per push. Fallback is Netlify (also supports
Next.js, but needs its Next.js adapter and is a second choice here —
only use it if Vercel is unavailable). Cloudflare Pages is NOT
recommended for this app (needs the `@cloudflare/next-on-pages` adapter
and extra config for zero benefit).

## 3. Deployment steps (in order)

### Path A — Vercel CLI (fastest, no GitHub needed; recommended first deploy)

1. Brown creates a Vercel account (free Hobby) at vercel.com — sign up
   with GitHub, Google, or email. (Muse must NOT create the account.)
2. On this machine (or Brown's laptop), in `build/frontend/`:
   `vercel login` — interactive, opens the browser for Brown to approve.
3. `vercel` (first run: link the folder to a new Vercel project, accept
   the detected Next.js defaults). This creates a preview URL.
4. Set env vars **before the production build** — either in the Vercel
   dashboard (Project → Settings → Environment Variables) or via
   `vercel env add NEXT_PUBLIC_MOMENT_NFT_ADDRESS production` (repeat for
   `NEXT_PUBLIC_ZORA_COIN_ADDRESS`). Values: copy from `frontend/.env.local`
   (already verified correct). Do NOT paste them into chat.
5. `vercel --prod` — production deploy. Vercel prints the live URL
   (`https://<project>.vercel.app`).
6. Verify (see §5 checklist).

### Path B — GitHub import (better for ongoing updates; do after Path A if wanted)

1. `cd build/frontend && git init && git add -A && git commit -m "Stock Moments frontend"` —
   `.gitignore` already excludes `node_modules`, `.next`, `.env*`, `.vercel`.
2. Brown creates an empty GitHub repo (in his browser) and the folder is
   pushed to it (`git remote add origin <url> && git push -u origin main`).
   Needs Brown's GitHub login.
3. In Vercel dashboard: Add New → Project → Import the GitHub repo.
   Set the same two env vars (Production) during import.
4. Deploy. Every later `git push` redeploys automatically.

Note: only ONE path is needed for the first public URL. Path A gets the
link today; Path B can replace it later without changing the URL if the
same Vercel project is reused.

## 4. Domain options

- **Free (no action from Brown beyond the Vercel account):**
  `https://<project>.vercel.app` — works immediately, shareable anywhere
  (X posts, CoinGecko/CMC website field, demo video). This is enough for
  the 4 Dec quest submission.
- **Custom domain (later, optional):** buy a domain (~$10–15/year, e.g.
  Namecheap / Cloudflare Registrar / Google Domains), then in Vercel
  dashboard Project → Settings → Domains → add it, and set the DNS
  records Vercel shows (CNAME for `www`, A for apex). Needs Brown to own
  the domain and edit its DNS. Not required for the quest.

## 5. Post-deploy verification checklist

1. Open the public URL in a fresh browser (no wallet): live NVDA price
   renders, gallery state correct, NVM section + disclaimer render.
2. Connect a wallet (MetaMask extension on desktop) — confirm the
   connect button works and the address shows.
3. Confirm the page reads the v4 contract (nextMomentId / moments) — the
   gallery must match what Basescan shows for
   `0x57a24380e3a6c0c1c4Afc50Bd6a3E8586Da616CB`.
4. When a real moment is open, test-mint from the public URL (same rules
   as the localhost test: free for regular moments; rare ±5% moments
   $0.50 USDC via x402; check payee is Brown's 0x91b3…D7Ac9 before signing).
5. Share the URL in the submission X post / form (it is also the website
   CoinGecko and CoinMarketCap require for a listing application).

## 6. Known limitations (not blockers)

- **Injected connector only** (MetaMask / Coinbase Wallet extension, or
  the in-app browser of a mobile wallet). There is NO WalletConnect, so
  there is no QR-code connect flow for mobile wallets that don't inject.
  Desktop minting works; mobile minting works inside MetaMask/Coinbase
  Wallet's built-in browser. Adding WalletConnect later needs a
  WalletConnect Cloud project ID — a separate small task, not needed for
  the quest.
- **Public Base RPC** (`mainnet.base.org`) is shared and rate-limited, but
  fine at this traffic level. If it ever throttles, the fix is a free
  Alchemy/Infura RPC URL in the wagmi transport — no code change beyond
  one line.
- **`NEXT_PUBLIC_*` values are public by design** (they are contract
  addresses). No secret ever goes in them.
- The watcher stays on Brown's laptop — deployment does NOT move it.
  The public frontend only *displays* moments and *mints*; the watcher
  still opens moments. Keep the laptop + watcher running.

## 7. What Brown must provide / decide

- A Vercel account (free Hobby) + approving the interactive login.
- Approval to run the deploy (this plan is prep only).
- Domain decision: free `*.vercel.app` now (recommended), custom domain
  later if he wants one.
- (Path B only) A GitHub account + an empty repo, if he wants
  GitHub-connected deploys.
