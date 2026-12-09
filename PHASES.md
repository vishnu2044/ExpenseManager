# ExpenseTracker – Phases & Progress Tracker

> **Status Legend:** `[x]` Completed · `[-]` In Progress · `[ ]` Planned / Not Started  
> **Stack:** React `19` + TypeScript + Vite · Express + Neon PostgreSQL (`server/`) · Capacitor `8` Android (`android/`) · Vercel Serverless (`api/`)

---

## Phase Overview

| Phase | Scope | Difficulty | Status |
|---|---|---|---|
| **Foundation** | Project Setup, Postgres Schema, Vercel Serverless & Android APK | `Low` | `In Progress` *(pending git push to Vercel)* |
| **Phase 1** | Core MVP + Safe-to-Spend & Smart Monthly Dashboard | `Low` | `Completed` |
| **Phase 2** | Savings Goals, Mutual Funds/SIPs, Auto-Salary, Budgets, Analytics & Reports | `Medium` | `In Progress` *(Savings, Mutual Funds & Reports done)* |
| **Phase 3** | Auth (Phone + Fingerprint), Recurring & Reminders, EMI & Investment Trackers | `High` | `In Progress` *(Auth/PIN/Fingerprint done)* |
| **Phase 4** | Wallets/Transfers, Natural Language Entry, Receipt OCR, Splits & Offline Sync | `Very High` | `Not Started` |

---

## Foundation – Setup, Deployment & Mobile Packaging (`In Progress`)
- [x] Vite + React 19 + TypeScript client (`src/`)
- [x] Express REST API (`server/index.js`) + Neon PostgreSQL pool & schema initialization (`server/db.js`)
- [x] Integer paise money storage (`amount_paise BIGINT`) & Indian currency formatting (`₹`, `en-IN`)
- [x] IPv4-first DNS resolution fix for Neon PostgreSQL (`dns.setDefaultResultOrder('ipv4first')`)
- [x] Capacitor 8 Android project (`android/`) & debug APK build (`app-debug.apk`)
- [x] Production API URL configuration (`VITE_API_URL` in `.env.production` + `src/services/api.ts`)
- [x] Android `WindowInsets` edge-to-edge safe-area fix (`MainActivity.java` + `src/index.css`)
- [-] Vercel serverless deployment (`api/index.js`, `vercel.json`, serverless `server/index.js` — created locally, pending `git push` + `DATABASE_URL` env verification)

---

## Phase 1 – Core MVP & Smart Monthly Dashboard (`Completed` · *Difficulty: Low*)
**Goal:** Sub-5-second daily expense/income logging plus an instant, high-clarity monthly financial snapshot.

### 1.1 Completed Core MVP
- [x] **Seeded Categories & Manager (`src/screens/CategoriesScreen.tsx`):**
  - [x] 9 default Expense categories + 5 default Income categories seeded in `server/db.js`
  - [x] Create, edit (name, icon, color), archive, and restore categories
  - [x] Safe deletion flow (`409 CATEGORY_IN_USE`): archive or reassign transactions to another category
- [x] **Quick-Add / Edit Sheet (`src/components/QuickAddSheet.tsx`):**
  - [x] Expense / Income toggle with auto-focused `₹` decimal input
  - [x] Quick date chips (`Today`, `Yesterday`) + calendar picker
  - [x] Remembers most recently used payment mode (`UPI`, `Cash`, `Card`, `Net Banking`) in `localStorage`
  - [x] `Save` and `Save & Add` rapid batch entry + Edit & Delete for existing entries
- [x] **Basic Dashboard & Month Switcher (`src/screens/DashboardScreen.tsx`):**
  - [x] Month switcher (`< Month YYYY >`) updating Income, Expenses, and Net Balance
  - [x] Recent Activity feed (latest 8 entries) with `"View all"` shortcut
- [x] **Transactions Ledger (`src/screens/TransactionsScreen.tsx`):**
  - [x] Chronological date grouping (`Today`, `Yesterday`, `EEE, dd MMM yyyy`)
  - [x] Live keyword search (`note`, `category`, `amount`) with 150ms debounce
  - [x] Multi-filter drawer: Date Range (`This Month`, `Last Month`, `This Week`, `All Time`, `Custom`), Type, Payment Mode, and Categories + filtered summary bar

### 1.2 Completed Smart Dashboard & Safe-to-Spend
- [x] **Safe-to-Spend Daily & Monthly Number (`src/screens/DashboardScreen.tsx` + `GET /api/dashboard`):**
  - [x] Bold hero metric showing **remaining Safe-to-Spend for the month** and **Safe-to-Spend per day** (`remaining ÷ remaining days in month`), plus configurable Monthly Spending Limit
- [x] **Smart Monthly Dashboard & Previous-Month Comparison Graph:**
  - [x] Unified summary showing **Total Income**, **Total Expenses**, **Remaining Balance**, **Savings** (with rate %), and **Upcoming Payments** (ready for Phase 3 Recurring Rules)
  - [x] Interactive SVG **this-month vs. previous-month comparison bar chart** + **Daily Spend Pace** chart toggle directly in the Dashboard UI

---

## Phase 2 – Goals, Budgets, Analytics & Reports (`In Progress` · *Difficulty: Medium*)
**Goal:** Turn raw transaction logs into actionable insights, savings milestones, and period reports.

- [x] **Savings Goals & Mutual Funds *(Low–Medium)*:**
  - [x] Create goals for **Tour Fund**, **Emergency Fund**, **Vehicle Maintenance**, **Travel**, or a **Major Purchase** (`src/screens/SavingsScreen.tsx` + `/api/savings`)
  - [x] Track **Mutual Funds & SIPs** with **Current Invested Amount** and **Monthly SIP Amount**
  - [x] Track target amount, current saved/invested amount, target date, completion %, **amount still needed**, and allocate directly from **Quick Add**
- [x] **Auto-Salary Income *(Low)*:**
  - [x] Configure **Monthly Salary (`₹`)** and **Salary Date (`1–31`)** in **User Settings** (`src/screens/SettingsScreen.tsx`)
  - [x] Automatically logs monthly Salary income transaction on the scheduled salary date
- [x] **Android Home-Screen Quick-Spend Widget *(Medium)*:**
  - [x] Android `QuickSpendWidgetProvider` (`+ Add Spend`, `₹50`, `₹100`, `₹500`) launching directly into Quick Add
- [ ] **Category Budgets & Alerts *(Medium)*:**
  - [ ] Monthly spending cap per expense category + `"Copy last month's budgets"` shortcut
  - [ ] `< 80%` (Green), `80% – 99%` (Amber), `≥ 100%` (Red) progress bars and first-cross threshold alerts
- [ ] **Spending Analytics *(Medium)*:**
  - [ ] Interactive **Category Breakdown** (Donut/Pie chart with tap-to-drill-down)
  - [ ] **Monthly & Yearly spending charts** and multi-month spending trends
  - [ ] **Average Daily Expense** metric across the selected period
- [x] **Financial Reports *(Medium)*:**
  - [x] Generate **Monthly**, **Quarterly**, and **Yearly** financial summaries (`GET /api/reports` + `src/screens/ReportsScreen.tsx`)
  - [x] Sub-period income vs. expense SVG bar chart, category share breakdown, and **CSV export**

---

## Phase 3 – Security, Automation & Dedicated Trackers (`In Progress` · *Difficulty: High*)
**Goal:** Protect user data with mobile-first authentication, automate recurring cashflows, and separate loans/investments from daily spending.

- [x] **Login, Mobile Number & Fingerprint Auth *(Medium–High)*:**
  - [x] User account system (`users` table + `user_id` scoping across categories & transactions, preserving legacy rows on first registration)
  - [x] **Profile Create, Mobile Number Login & 4-Digit PIN Keypad** (`src/components/AuthScreen.tsx`, `src/components/ProfileSheet.tsx`)
  - [x] **Fingerprint / Biometric login** on Android (`BiometricAuthPlugin.java` using AndroidX `BiometricPrompt` + PIN fallback)
- [ ] **Recurring Expenses & Reminders *(Medium–High)*:**
  - [ ] Scheduled transaction rules for **Salary**, **EMIs**, **Rent**, **Subscriptions**, and **SIPs** (`daily` / `weekly` / `monthly` / `yearly` with month-end clamping)
  - [ ] `Auto-log` vs. `Ask before logging` (Dashboard due-entry confirmation card) + feeds **Upcoming Payments** in Phase 1's Smart Dashboard
  - [ ] Local push reminders before payment due dates (`@capacitor/local-notifications`)
- [ ] **EMI Tracker *(High)*:**
  - [x] Track loans with principal, interest rate, tenure, monthly EMI amount, **outstanding loan balance**, **monthly due day (`1–31`)**, and **repayment progress** (`src/screens/EmisScreen.tsx` + `/api/emis`)
  - [x] Save **monthly due-date reminder preferences** (`reminderEnabled`, `reminderDaysBefore`) and surface due EMIs in **Upcoming EMIs & Payments** on the Dashboard
  - [ ] Trigger local push notifications on the scheduled EMI reminder date (deferred)
- [ ] **Investment Tracker *(High)*:**
  - [ ] Dedicated portfolio ledger for **SIPs**, **Mutual Funds**, **PPF**, and other investments
  - [ ] Strictly **separated from daily expenses** so investments don't distort spending analytics (while optionally feeding net savings/SIP recurring rules)

---

## Phase 4 – Standout & Offline-First Capabilities (`Not Started` · *Difficulty: Very High*)
**Goal:** Near-zero manual logging effort, multi-account tracking, shared expenses, and full offline-first reliability.

- [ ] **Multiple Accounts / Wallets & Transfers:** `Cash`, `Bank Account`, `Credit Card` live balances + Quick-Add `Transfer` tab excluded from Income/Expense totals
- [ ] **Natural Language Quick-Entry:** Offline deterministic parser (e.g., `"250 lunch UPI"`) with live editable preview pills
- [ ] **Receipt OCR / Bill Scanner:** Camera/gallery/PDF capture with on-device OCR extraction (amount, date, merchant) and attachment storage
- [ ] **Split Expenses & IOUs:** Equal / exact / percentage splits, `Who Paid`, and `"Splits & IOUs"` settlement ledger
- [ ] **Offline-First Storage & Background Sync:** Local SQLite (`@capacitor-community/sqlite`) / IndexedDB storage with `updated_at` conflict resolution and soft-delete tombstones
