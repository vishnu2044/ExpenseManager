# ExpenseTracker – Fixed Bug Analyzer

> **Status Legend:** `Fixed` · `Fixed (Pending Push)` *(fixed in local repo, needs `git push` to deploy to Vercel)* · `Open`

---

## Summary

| Total Tracked | Fixed Locally | Pending Push to Vercel | Open |
|---|---|---|---|
| **16** | **13** | **2** | **1** |

---

## Bug Registry

### 1. Android / Mobile UI & Keyboard Bugs

| ID | Bug | Root Cause | Fix Applied | Status |
|---|---|---|---|---|
| **BUG-01** | **Header overlaps phone status bar & bottom nav bar** | Android 15/16 (`targetSdkVersion = 36`) enforces edge-to-edge layout while `MainActivity.java` had no `WindowInsetsCompat` padding and `.page-content` lacked `env(safe-area-inset-top)`. | Added `ViewCompat.setOnApplyWindowInsetsListener` in `MainActivity.java` with light status/nav bar colors (`#f8fafc` / `#ffffff`) and added `env(safe-area-inset-top)` in `src/index.css`. | `Fixed` |
| **BUG-02** | **Blank white gap above keyboard on Sign In, Create Profile & Quick Add** | Capacitor 8's `SystemBars.java` already applies `imeInsets.bottom` padding on `DecorView`. Adding `ime.bottom` again in `MainActivity.java` doubled the keyboard padding, while `100dvh`/`92dvh` and `justify-content: center` pushed inputs off-screen. | Updated `MainActivity.java` to pad only `systemBars \| displayCutout` (with `bottomPad = 0` when keyboard is visible) and return consumed `systemBars` insets; switched `.app-shell`/`.auth-shell`/`.sheet-panel` to `%` heights, top-aligned `.auth-shell`, and added `scrollIntoView` on input focus. | `Fixed` |
| **BUG-03** | **Form validation errors are generic instead of field-specific** | Forms displayed a single generic error string or leaked raw server messages. | Added per-field inline validation + `.input-error` borders and `.field-error` messages in `AuthScreen.tsx`, `ProfileSheet.tsx`, and `QuickAddSheet.tsx`, and hid raw 500 error details in `server/index.js`. | `Fixed` |
| **BUG-04** | **Android hardware Back button closes app while bottom sheet is open** | `@capacitor/app` is not installed, so pressing the physical/gesture Back button while `QuickAddSheet` or `ProfileSheet` is open does not intercept and close the modal first. | Not yet wired (`@capacitor/app` or WebView history popstate listener needed). | `Open` |

---

### 2. Backend, Database & Deployment Bugs

| ID | Bug | Root Cause | Fix Applied | Status |
|---|---|---|---|---|
| **BUG-05** | **Local server timed out connecting to Neon PostgreSQL** | Node.js v26 resolved Neon's hostname to IPv6 first, causing `pg` pool connections to hang/time out. | Added `dns.setDefaultResultOrder('ipv4first')` in `server/db.js`. | `Fixed` |
| **BUG-06** | **Vercel `/api/*` endpoints returned `404 NOT_FOUND`** | Repository lacked `api/index.js`, `vercel.json`, and `export default app` in `server/index.js` (and `1871bcf` was pushed before the latest `server/` commits). | Added `api/index.js`, `vercel.json`, and lazy `initDb()` + `export default app` in `server/index.js`. | `Fixed (Pending Push)` |
| **BUG-07** | **`there is no unique or exclusion constraint matching the ON CONFLICT specification` on Vercel** | Local `server/db.js` migrated `categories` from `UNIQUE (name, type)` to per-user `idx_categories_user_name_type`, while Vercel is still running older commit `1871bcf` which executes `ON CONFLICT (name, type) DO NOTHING` against the shared Neon DB. | Updated `server/db.js` with `seedDefaultCategoriesForUser` and `idx_categories_user_name_type`, and masked raw 500 SQL messages in `server/index.js`. Needs `git push origin main` so Vercel runs the matching `server/db.js`. | `Fixed (Pending Push)` |
| **BUG-08** | **Amount search (`q="0000"`) falsely matched `₹250.50`** | `(t.amount_paise / 100.0)::text ILIKE $pIdx` produced 16 trailing decimal zeros in PostgreSQL (`250.5000000000000000`). | Replaced with exact integer-rupee / `TO_CHAR(..., 'FM999999999999990.00')` matching in `server/index.js`. | `Fixed` |
| **BUG-09** | **Transactions allowed mismatched category types (e.g. `expense` with `Salary`)** | `POST /api/transactions` and `PATCH /api/transactions/:id` never verified `category.type === tx.type`. | Added `validateCategoryForType(userId, categoryId, type)` in `server/index.js` returning `400` on mismatch and `404` when missing. | `Fixed` |
| **BUG-10** | **Invalid `categoryId` or invalid calendar date (`2026-02-31`) returned HTTP `500`** | Regex `/^\d{4}-\d{2}-\d{2}$/` accepted `2026-02-31`, and missing FK checks threw unhandled PostgreSQL `23503`/`22008` errors. | Added `isValidIsoDate` calendar verification and explicit category existence checks in `server/index.js` (`400`/`404`). | `Fixed` |
| **BUG-11** | **`DELETE /api/categories/:id?reassignToId=...` allowed cross-type or archived reassignment** | Reassignment query did not validate target category existence, `type`, or `is_archived`. | Added validation in `DELETE /api/categories/:id` rejecting missing (`404`), cross-type (`400`), or archived (`400`) targets. | `Fixed` |

---

### 3. Frontend Logic & Edge-Case Bugs

| ID | Bug | Root Cause | Fix Applied | Status |
|---|---|---|---|---|
| **BUG-12** | **Editing a transaction with an archived category silently changed its category** | `filteredCategories` in `QuickAddSheet.tsx` excluded archived categories, causing `useEffect` to reset `categoryId` to `filteredCategories[0].id`. | Kept the edited transaction's current category selectable (labeled `(Archived)`) in `QuickAddSheet.tsx`. | `Fixed` |
| **BUG-13** | **Archive / Reassign-Delete had unhandled promise rejections** | `handleArchive` and `handleReassignAndDelete` in `CategoriesScreen.tsx` lacked `try/catch` and loading state. | Added `actionBusy`, `actionError`, and `try/catch/finally` with inline error feedback in `CategoriesScreen.tsx`. | `Fixed` |
| **BUG-14** | **Transactions filter hid archived categories & ignored reversed custom dates** | `TransactionsScreen.tsx` filtered `!c.isArchived` in the filter drawer and silently returned 0 rows when `customStart > customEnd`. | Included archived categories in filter chips and added `isInvalidCustomRange` validation message + `Clear All Filters` visibility on active search text. | `Fixed` |
| **BUG-15** | **`formatDateGroupLabel('')` threw uncaught `RangeError: Invalid time value`** | `parseISO` + `format` in `src/utils/format.ts` ran without `isValid()` guards. | Added `isValid()` guards in `formatDateGroupLabel` and `formatMonthLabel` in `src/utils/format.ts`. | `Fixed` |
| **BUG-16** | **Marking an EMI as paid did not add an expense transaction & couldn't be undone/dated** | `PATCH /api/emis/:id` (`mark_paid`) only incremented `paid_months` and `last_paid_month` without inserting into `transactions`, and had no undo or payment date/mode option. | Linked `transactions.emi_id` + `emi_month`, auto-inserted expense transactions inside `mark_paid`, added `unmark_paid` undo, and added "+ Add to Expenses" + payment date/mode confirmation sheet in `EmisScreen.tsx`. | `Fixed` |
