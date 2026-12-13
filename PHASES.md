# ExpenseTracker – Phases & Progress Tracker

> **Status Legend:** `✅ Completed` · `🚧 In Progress` · `⏳ Pending`  
> **Stack:** React `19` + TypeScript + Vite · Express + Neon PostgreSQL (`server/`) · Capacitor `8` Android (`android/`) · Vercel Serverless (`api/`)

---

## Phase Overview

| Phase | Scope | Difficulty | Status | Remarks |
|---|---|---|---|---|
| **Foundation** | Project Setup, Postgres Schema, Vercel Serverless & Android APK | `Low` | `🚧 In Progress` | Local & APK working; pending Vercel `git push` + env check |
| **Phase 1** | Core MVP + Safe-to-Spend & Smart Monthly Dashboard | `Low` | `✅ Completed` | All core logging, filtering & dashboard charts live |
| **Phase 2** | Goals, Mutual Funds, Category Budgets, Analytics, Reports, Auto-Salary & AI Insights | `Medium` | `✅ Completed` | All Phase 2 features, widgets & alerts implemented |
| **Phase 3** | Auth (Phone + Fingerprint), Recurring Rules, Daily/SIP Reminders & EMI Tracker | `High` | `🚧 In Progress` | Auth/PIN/Bio, EMI tracker & custom sound done; recurring rules pending |
| **Phase 4** | Wallets/Transfers, NL Quick-Entry, Groq Whisper Voice, Receipt OCR, Splits & Offline Sync | `Very High` | `⏳ Pending` | Planned next |

---

## Foundation – Setup, Deployment & Mobile Packaging (`🚧 In Progress`)

| Feature | Difficulty | Status | Remarks |
|---|---|---|---|
| Vite + React 19 + TypeScript client (`src/`) | `Low` | `✅ Completed` | Multi-color UI, shimmer skeletons, Malayalam (`ml`) i18n |
| Express REST API (`server/index.js`) + Neon PostgreSQL (`server/db.js`) | `Low` | `✅ Completed` | IPv4-first DNS fix & integer `amount_paise BIGINT` (`₹`, `en-IN`) |
| Capacitor 8 Android project (`android/`) & Debug APK | `Low` | `✅ Completed` | `WindowInsets` edge-to-edge fix + custom `notify_sound.wav` |
| Production API URL (`VITE_API_URL`) & Vercel serverless (`api/index.js`) | `Low` | `🚧 In Progress` | Files ready locally; pending final `git push` + Vercel env check |

---

## Phase 1 – Core MVP & Smart Monthly Dashboard (`✅ Completed`)
**Goal:** Sub-5-second daily expense/income logging plus an instant, high-clarity monthly financial snapshot.

| Feature | Difficulty | Status | Remarks |
|---|---|---|---|
| Seeded Categories & Manager (`CategoriesScreen.tsx`) | `Low` | `✅ Completed` | 9 Expense + 5 Income defaults, archive/restore & safe reassign-delete |
| Quick-Add / Edit Sheet (`QuickAddSheet.tsx`) | `Low` | `✅ Completed` | Auto-focused `₹`, `Today`/`Yesterday`, last payment mode memory, `Save & Add` |
| AI Auto-Categorization & One-Click New Category (`QuickAddSheet.tsx`) | `Low` | `✅ Completed` | Gemini + Groq with offline fallback & `+ Add & Select` banner |
| Smart Dashboard & Safe-to-Spend (`DashboardScreen.tsx`) | `Low` | `✅ Completed` | Remaining monthly & daily allowance, hide-balance toggle, comparison & pace SVG charts |
| Transactions Ledger & Search (`TransactionsScreen.tsx`) | `Low` | `✅ Completed` | Date grouping, 150ms debounced search, date/type/mode/category filters |

---

## Phase 2 – Goals, Budgets, Analytics, Reports & Smart Insights (`✅ Completed`)
**Goal:** Turn raw transaction logs into actionable insights, savings milestones, budget alerts, and period reports.

| Feature | Difficulty | Status | Remarks |
|---|---|---|---|
| Savings Goals & Mutual Funds (`SavingsScreen.tsx` + `/api/savings`) | `Low–Medium` | `✅ Completed` | Tour/Emergency funds + Mutual Funds (`current invested` & `monthly SIP`) + balance-linked contributions |
| Auto-Salary Income (`SettingsScreen.tsx` + `server/index.js`) | `Low` | `✅ Completed` | Configurable monthly salary & payday (`1–31`) auto-credited to Income |
| Salary Credited Sound Alert (`App.tsx` + `LocalNotifyPlugin`) | `Low` | `✅ Completed` | Plays `notify_sound.wav` notification when monthly salary is credited |
| Android Home-Screen Quick-Spend Widget (`QuickSpendWidgetProvider`) | `Medium` | `✅ Completed` | `+ Add Spend`, `₹50`, `₹100`, `₹500` presets launching Quick Add |
| Category Budgets & Copy Last Month (`BudgetsScreen.tsx` + `/api/budgets`) | `Medium` | `✅ Completed` | Monthly cap per category, `<80%` green / `80–99%` amber / `≥100%` red bars |
| 80% & 100% Budget Threshold Sound Alerts (`QuickAddSheet.tsx`) | `Medium` | `✅ Completed` | Sound alert when a spend crosses `80%` or `100%` of a category or Safe-to-Spend cap |
| Spending Analytics (`ReportsScreen.tsx` + `GET /api/reports`) | `Medium` | `✅ Completed` | Interactive tap-to-inspect Category Donut chart, 6-month trend chart & Avg Daily Expense |
| Financial Reports & CSV Export (`ReportsScreen.tsx`) | `Medium` | `✅ Completed` | Monthly, Quarterly & Yearly summaries + sub-period charts + CSV download |
| Goal & SIP Advisor (`AiChatScreen.tsx` + `server/index.js`) | `Medium` | `✅ Completed` | Filtered AI context reads live Savings Goals, Mutual Funds & remaining balance |
| Weekly / Monthly AI Spending Digest (`DashboardScreen.tsx`) | `Medium` | `✅ Completed` | One-tap `Analyze My Month` AI card highlighting spending spikes & tips |

---

## Phase 3 – Security, Automation & Dedicated Trackers (`🚧 In Progress`)
**Goal:** Protect user data with mobile-first authentication, automate recurring cashflows, and separate loans/investments from daily spending.

| Feature | Difficulty | Status | Remarks |
|---|---|---|---|
| Mobile Number, PIN & Fingerprint Auth (`AuthScreen.tsx`, `BiometricAuthPlugin.java`) | `Medium–High` | `✅ Completed` | Instant cached biometric unlock + PIN keypad + `Profile Settings` popups |
| Gemini & Groq AI Chat + Background Jobs (`AiChatScreen.tsx`, `LocalNotifyPlugin.java`) | `Medium–High` | `✅ Completed` | Strict ExpenseTracker-only guardrail, quota bars, Malayalam support & background notifications |
| EMI Tracker & Monthly Reminders (`EmisScreen.tsx` + `/api/emis`) | `High` | `✅ Completed` | Principal, tenure, outstanding balance, mark-paid & daily due-date sound alerts |
| Recurring Expenses & Rules (Salary, Rent, Subscriptions, SIPs) | `Medium–High` | `⏳ Pending` | Scheduled `daily`/`weekly`/`monthly`/`yearly` rules + `Auto-log` vs `Ask before logging` |
| Daily Spend Log Reminder (9:00 PM) | `Medium` | `⏳ Pending` | Scheduled evening `notify_sound.wav` reminder if no entry logged today |
| Mutual Fund SIP Due Reminder | `Medium` | `⏳ Pending` | Scheduled sound alert on monthly SIP date to confirm/log investment |
| Weekly Summary Notification (Sunday Evening) | `Medium–High` | `⏳ Pending` | Scheduled Sunday evening summary of weekly spend & Safe-to-Spend left |
| Dedicated Investment Portfolio Ledger (PPF, Stocks, FDs) | `High` | `⏳ Pending` | Expanded investment analytics separated from daily spending |

---

## Phase 4 – Standout & Offline-First Capabilities (`⏳ Pending`)
**Goal:** Near-zero manual logging effort, multi-account tracking, shared expenses, and full offline-first reliability.

| Feature | Difficulty | Status | Remarks |
|---|---|---|---|
| Multiple Accounts / Wallets & Transfers | `High` | `⏳ Pending` | `Cash`, `Bank Account`, `Credit Card` live balances + `Transfer` tab |
| Natural Language Quick-Entry (`"250 lunch UPI"`) | `High` | `⏳ Pending` | Type or speak in one box to auto-fill Amount, Category, Payment Mode & Date |
| Voice Expense Logging (Groq Whisper) | `High–Very High` | `⏳ Pending` | Hold mic button (`28.8K` free audio sec/day) to log by voice |
| Receipt OCR / Bill Scanner | `Very High` | `⏳ Pending` | Camera/gallery/PDF capture with on-device OCR extraction |
| Split Expenses & IOUs | `High` | `⏳ Pending` | Equal/exact/percentage splits, `Who Paid` & settlement ledger |
| Offline-First Storage & Background Sync | `Very High` | `⏳ Pending` | Local SQLite / IndexedDB with `updated_at` conflict resolution |
