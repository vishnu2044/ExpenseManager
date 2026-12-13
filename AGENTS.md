# ExpenseTracker — Project Reference (`AGENTS.md`)

## Stack & Architecture
- **Frontend:** React 19 + TypeScript + Vite (`src/`)
- **Backend:** Express REST API (`server/index.js`) + Neon PostgreSQL (`server/db.js`)
- **AI Providers:** Gemini Free API (`server/gemini.js`) & Groq Free API (`server/groq.js`)
- **Deployment:** Vercel Serverless (`api/index.js`, `vercel.json`)
- **Mobile:** Capacitor 8 Android (`android/`)

## Key Directories & Files
- `src/App.tsx`: Root auth gate, `AiChatProvider`, global `SideNavDrawer`, conditional Quick-Add FAB (`/` & `/transactions`), floating AI Chat FAB, and 3-tab floating bottom navbar (`Home`, `Reports`, `EMIs`).
- `src/screens/`:
  - `DashboardScreen.tsx` (`/`) — Safe-to-Spend, monthly summary, comparison & pace charts, recent activity
  - `TransactionsScreen.tsx` (`/transactions`) — Searchable, filterable ledger
  - `CategoriesScreen.tsx` (`/categories`) — Expense/Income category manager with archive & safe reassign-delete
  - `ReportsScreen.tsx` (`/reports`) — Monthly/Quarterly/Yearly reports + CSV export
  - `EmisScreen.tsx` (`/emis`) — Loan/EMI tracker with monthly mark-paid & reminders
  - `SavingsScreen.tsx` (`/savings`) — Savings goals (e.g., Tour Fund) & Mutual Funds/SIPs
  - `AiChatScreen.tsx` (`/ai`) — Multi-provider (`Gemini` / `Groq`) ExpenseTracker-only AI chat with filtered context
  - `SettingsScreen.tsx` (`/settings`) — Profile, mobile number, PIN/password, monthly limit, auto-salary, biometrics, language (`en` / `ml`), and preferences
- `src/components/`: `AuthScreen.tsx`, `QuickAddSheet.tsx`, `SideNavDrawer.tsx`, `TransactionRow.tsx`, `Skeleton.tsx`
- `src/context/AiChatContext.tsx`: Persistent background AI chat state & unread reply indicator
- `src/i18n.tsx`: English & Malayalam (`ml`) translations and `lang-ml` styling hook

## Coding & Data Conventions
- **Money:** Always store amounts as integer paise (`amount_paise BIGINT`) and format in Indian Rupees (`₹`, `en-IN`).
- **Security:** Never commit `server/.env` or expose `GEMINI_API_KEY`, `GROQ_API_KEY`, or `DATABASE_URL` to the frontend.
- **UI:** Maintain the floating rounded bottom navbar, shimmer skeleton loaders, and `lang-ml` responsive text wrapping when Malayalam is active.

## Windows Build & Verification Commands
- **Frontend typecheck + build:**
  ```powershell
  $env:PATH = "C:\Program Files\nodejs;" + $env:PATH; npm.cmd run build
  ```
- **Server syntax check:**
  ```powershell
  $env:PATH = "C:\Program Files\nodejs;" + $env:PATH; node --check server/index.js
  ```
- **Android APK build:**
  ```powershell
  $env:PATH = "C:\Program Files\nodejs;" + $env:PATH; npm.cmd run cap:build
  $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"; $env:PATH = "$env:JAVA_HOME\bin;" + $env:PATH; Set-Location android; .\gradlew.bat assembleDebug
  ```
  Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`
