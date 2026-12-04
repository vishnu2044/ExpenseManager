# Expense Tracker — Project Plan

> **Currency & Context:** Designed for Indian personal finance workflows (`₹` INR, UPI, Cash, Card, Net Banking) with a focus on **sub-5-second daily logging**, offline-first reliability, and progressive complexity across three phases.

---

## 0. Tech Stack & Architecture Decisions (To Finalize)

Before writing code, confirm the target platform and stack:

| Layer | Recommended Options | Notes |
| :--- | :--- | :--- |
| **Client Platform** | **Mobile App** (React Native + Expo, or Flutter) | Best fit for daily on-the-go logging, camera OCR, and offline storage. |
| **Local Storage (Offline-First)** | SQLite (`expo-sqlite` / `Drift` / `WatermelonDB`) | All reads/writes happen locally first for instant UI response. |
| **State Management** | Zustand / Redux Toolkit (RN) or Riverpod / Bloc (Flutter) | Keeps UI reactive to local DB changes. |
| **Charts (Phase 2)** | `victory-native` / `react-native-gifted-charts` or `fl_chart` | Needs interactive tap-to-filter support. |
| **Cloud Sync & Auth (Phase 3)** | Supabase (Postgres) or Firebase | Optional until multi-device sync is needed. |

### Core Engineering Principles
1. **Store Money as Integer Paise:** Store all amounts as integers (`₹250.50` → `25050` paise) to avoid floating-point precision bugs. Format with Indian numbering (`₹1,00,000.00`) at the UI layer.
2. **Offline-First by Default:** Every create/update/delete writes directly to local storage immediately. Cloud sync (Phase 3) runs asynchronously in the background.
3. **Soft Deletes / Archiving:** Archiving categories or accounts preserves historical transaction integrity.

---

## 1. Domain & Data Model Evolution

The database schema is designed so Phase 1 stays simple while leaving clean extension points for Phases 2 and 3.

```
[Category] 1 ──── * [Transaction] * ──── 1 [Account] (Phase 2)
                         │
                         ├── * [RecurringRule] (Phase 2)
                         ├── ? [ReceiptAttachment] (Phase 3)
                         └── * [SplitShare] ──── 1 [Person] (Phase 3)
```

### Core Entities
- **`Transaction`**
  - `id`, `type` (`income` | `expense` | `transfer`), `amount_paise`, `date`, `category_id` (nullable for transfers), `payment_mode` (`upi` | `cash` | `card` | `net_banking`), `note`
  - *Phase 2 additions:* `account_id`, `to_account_id` (for transfers), `recurring_rule_id`
  - *Phase 3 additions:* `receipt_uri`, `split_group_id`, `sync_status` (`synced` | `pending` | `conflict`), `updated_at`
- **`Category`**
  - `id`, `name`, `type` (`income` | `expense`), `icon`, `color`, `is_default`, `is_archived`
- **`Budget`** *(Phase 2)*
  - `id`, `category_id`, `month` (`YYYY-MM`), `limit_paise`, `alert_80_triggered`, `alert_100_triggered`
- **`Account` / `Wallet`** *(Phase 2)*
  - `id`, `name`, `type` (`cash` | `bank` | `credit_card`), `opening_balance_paise`, `credit_limit_paise`
- **`RecurringRule`** *(Phase 2)*
  - `id`, `title`, `type`, `amount_paise`, `category_id`, `payment_mode`, `account_id`, `frequency` (`daily` | `weekly` | `monthly` | `yearly`), `day_of_month`, `next_run_date`, `auto_log`, `is_active`
- **`Person` & `SplitShare`** *(Phase 3)*
  - `Person`: `id`, `name`, `phone_or_upi`
  - `SplitShare`: `id`, `transaction_id`, `person_id`, `share_paise`, `is_settled`, `settled_at`

---

## 2. Phase 1: Core MVP (Fast Daily Logging)

**Goal:** Nail basic CRUD and make opening the app and logging an expense take under 5 seconds.

### 2.1 Navigation & Screens
1. **Dashboard (Home):** Monthly overview + recent transactions + primary `+` Quick-Add button.
2. **Transactions Tab:** Full searchable, filterable chronological ledger grouped by date (`Today`, `Yesterday`, `01 Dec`).
3. **Quick-Add Sheet (Modal):** Accessible from any screen via the `+` button.
4. **Categories Manager:** Accessible from Settings or the end of the category picker.

### 2.2 How Quick-Add Works
- Opens a bottom sheet with **Amount (`₹`)** auto-focused and numeric keypad open.
- **Type Toggle:** `Expense` (default) | `Income`. Switching type swaps the displayed category list.
- **Smart Defaults:**
  - Date defaults to `Today` (quick chips for `Today`, `Yesterday`, or calendar picker).
  - Payment mode defaults to the user's most recently used mode (`UPI`, `Cash`, `Card`, `Net Banking`).
- **Category Picker:** Horizontal or grid icon chips for one-tap selection.
- **Note Field:** Optional single-line text input (e.g., `"Swiggy dinner"`).
- **Actions:** `Save` (closes sheet, updates dashboard) and `Save & Add Another` (resets amount/note for rapid batch entry).
- **Edit / Delete:** Tapping any transaction opens the same sheet pre-filled, with a `Delete` action (with undo snackbar or confirmation).

### 2.3 How Dashboard Summary Works
- **Month Switcher:** `< December 2026 >` at the top updates all metrics for the selected calendar month.
- **Summary Card:**
  - **Total Income:** Sum of all `income` transactions in the selected month.
  - **Total Expenses:** Sum of all `expense` transactions in the selected month.
  - **Net Balance:** `Total Income - Total Expenses` (color-coded positive/negative).
- **Recent Activity:** Shows the latest 5–10 transactions with a `"View All"` link to the Transactions tab.

### 2.4 How Custom Categories & Icons Work
- **Seeded Defaults:**
  - *Expense:* Food, Fuel, Groceries, Bills, Shopping, Travel, Health, Entertainment, Other.
  - *Income:* Salary, Freelance, Investment, Gift, Other.
- **Management:** Users can create custom categories by choosing a Name, Type (`Income`/`Expense`), Icon, and Color.
- **Safe Deletion:** If a category has existing transactions, deleting it offers two choices: *Archive* (hides from Quick-Add but keeps history intact) or *Reassign* (moves existing transactions to another category).

### 2.5 How Search & Filters Work
- **Keyword Search:** Live-filters transactions by matching against `note`, `category.name`, or `amount`.
- **Filter Controls:**
  - **Date Range:** Quick presets (`This Week`, `This Month`, `Last Month`) + Custom Start/End date.
  - **Category:** Multi-select chip list.
  - **Payment Mode:** Multi-select (`UPI`, `Cash`, `Card`, `Net Banking`).
  - **Type:** `All` | `Income` | `Expense`.
- **Filtered Summary Bar:** Displays count and net total of the currently filtered results so users can answer questions like *"How much did I spend on Food via UPI last month?"*.

---

## 3. Phase 2: Smart & Visual Upgrades

**Goal:** Turn raw logs into actionable spending insights, automate fixed bills, and mirror real-world wallets.

### 3.1 How Category Budgets & Alerts Work
- **Setup:** Users set a monthly spending cap per expense category (e.g., `Food: ₹5,000`). Provide a `"Copy last month's budgets"` shortcut.
- **Progress Calculation:** For each budgeted category in the current month:
  $$\text{Usage \%} = \frac{\text{Sum of Category Expenses in Month}}{\text{Budget Limit}} \times 100$$
- **Visual States:**
  - `< 80%`: Green progress bar (on track).
  - `80% – 99%`: Yellow/Amber progress bar (`"Approaching limit"`).
  - `≥ 100%`: Red progress bar (`"Exceeded by ₹X"`).
- **Alert Trigger:** Immediately after saving or editing an expense, evaluate the category's updated percentage. If it crosses `80%` or `100%` for the first time this month, show an in-app alert banner (and optional local notification) and mark the alert flag so it doesn't spam on every subsequent transaction.

### 3.2 How Visual Charts Work
- **Category Breakdown (Donut / Pie Chart):**
  - Displays percentage and `₹` share per expense category for the selected month/filter.
  - Small categories below a threshold (e.g., `< 3%`) can be grouped into `"Others"` to keep the chart readable.
  - **Interactivity:** Tapping a slice highlights the category and lets the user drill down into its transactions.
- **Income vs. Expense Trend (Bar / Line Chart):**
  - Displays side-by-side Income and Expense bars (plus optional Net line) across the last 6 or 12 months.
  - Tapping a month bar shows exact figures for that month.

### 3.3 How Recurring Transactions Work
- **Rule Creation:** User defines Title, Type, Amount, Category, Payment Mode, Account, Frequency (`Monthly`, `Weekly`, `Yearly`, `Daily`), Start Date, and Mode (`Auto-log` vs. `Ask before logging`).
- **Execution Engine:**
  - Runs on app launch (and optionally via a daily background task).
  - Queries all active rules where `next_run_date <= today`.
  - If `Auto-log` is enabled: creates the transaction dated `next_run_date`, links `recurring_rule_id`, and advances `next_run_date` to the next cycle.
  - If `Ask before logging` is enabled: surfaces a `"Due Recurring Entries"` card on the Dashboard for 1-tap Confirm or Skip.
- **Edge Cases:**
  - Month-end clamping: A rule set for the `31st` runs on the `28th/29th` in February and `30th` in 30-day months, while remembering the original anchor day (`31`).
  - Editing or pausing a rule only affects future occurrences, never past logged transactions.

### 3.4 How Multiple Accounts / Wallets & Transfers Work
- **Account Types:** `Cash`, `Bank Account`, `Credit Card` (each with an opening balance).
- **Live Balance Calculation:**
  $$\text{Balance} = \text{Opening Balance} + \text{Income} - \text{Expenses} + \text{Transfers In} - \text{Transfers Out}$$
  - *Credit Cards:* Track outstanding spent amount vs. credit limit.
- **Transfer Flow:**
  - Quick-Add gets a third tab: `Expense` | `Income` | `Transfer`.
  - Fields: `Amount`, `From Account` (e.g., HDFC Bank), `To Account` (e.g., Cash Wallet for ATM withdrawal, or Credit Card for bill payment), `Date`, `Note`.
  - **Accounting Rule:** Transfers update both account balances but are **strictly excluded** from Dashboard Total Income, Total Expenses, and Category Budgets so moving your own money is never double-counted as spending.

---

## 4. Phase 3: Standout / Advanced Features

**Goal:** Reduce manual effort to near zero, support shared expenses, and ensure data portability.

### 4.1 How Receipt OCR / Bill Scanner Works
- **Input:** Camera capture, gallery image, or PDF bill upload.
- **Extraction Pipeline:**
  1. Run OCR (on-device ML Kit / Tesseract first for offline support; optional cloud vision fallback).
  2. Parse candidate fields:
     - **Total Amount:** Prioritize lines near keywords like `Total`, `Grand Total`, `Net Payable`, `Amount Paid`.
     - **Date:** Match common Indian/ISO date formats (`DD/MM/YYYY`, `DD-MMM-YY`, etc.).
     - **Merchant Name:** Extract header lines (top of receipt) to populate `note` and suggest a matching `Category` (e.g., `HPCL` → `Fuel`, `BigBasket` → `Groceries`).
- **Review Step:** Pre-fill the Quick-Add sheet with extracted values and attach the compressed receipt image. The user always reviews and taps `Save` (never blind auto-save).

### 4.2 How Split Expenses & IOUs Work
- **Creating a Split:**
  - Inside Quick-Add (Expense), toggle `"Split with friends"`.
  - Select participants from contacts/saved friends and choose split method: `Equal`, `Exact Amounts`, or `Percentages`.
  - Specify `Who Paid` (`You` or `Friend`).
- **Ledger & Dashboard Impact:**
  - Option to count either **your personal share** or **full paid amount** toward your monthly expense analytics (recommended: count your share as your true expense, track the rest as recoverable IOU).
- **IOUs & Settlement View:**
  - Dedicated `"Splits & IOUs"` screen showing net balance per person (`Rahul owes you ₹450`, `You owe Priya ₹200`).
  - `"Settle Up"` action records a settlement payment and zeroes out the open `SplitShare` records.

### 4.3 How Data Export & Offline Sync Work
- **Data Export:**
  - **CSV / Excel:** Export current filtered view or selected date range with columns: `Date, Type, Category, Amount (₹), Payment Mode, Account, Note`.
  - **PDF Report:** Generate a clean monthly statement with summary totals, category breakdown table, and itemized transactions for tax/reimbursement records.
- **Offline-First Sync:**
  - Every local mutation sets `sync_status = 'pending'` and `updated_at = now()`.
  - When network connectivity is restored, a sync worker pushes pending local changes and pulls remote changes.
  - Conflict resolution: Last-write-wins using `updated_at` timestamps (with soft-delete tombstones so deleted items don't resurrect).

### 4.4 How Natural Language Quick-Entry Works
- **UI:** A single smart input bar on the Dashboard (e.g., `"250 lunch UPI"` or `"1200 petrol card yesterday"`).
- **Deterministic Parsing Pipeline** (works 100% offline with zero latency):
  1. **Amount:** Extract first standalone number/decimal (`250`, `1,200`).
  2. **Payment Mode:** Match keyword/alias dictionary (`upi`, `gpay`, `phonepe`, `paytm` → `UPI`; `cash` → `Cash`; `card`, `cc`, `debit` → `Card`; `neft`, `imps`, `netbanking` → `Net Banking`).
  3. **Date:** Match relative/explicit date tokens (`today`, `yesterday`, `12 nov`). Default to `today`.
  4. **Category:** Match against user's category names + built-in keyword synonyms (`lunch`, `dinner`, `swiggy` → `Food`; `petrol`, `diesel` → `Fuel`).
  5. **Note:** Remaining unmatched descriptive words (e.g., `"lunch"`).
- **Live Preview & Confirmation:** Below the text box, render live editable pills: `[₹250] [Food] [UPI] [Today]`. Tapping `Enter` / `Save` logs it immediately; tapping any pill lets the user override it before saving.

---

## 5. Implementation Roadmap Checklist

- [ ] **Phase 0 — Setup:** Confirm tech stack, initialize project, set up local database schema, and configure theme/currency formatters.
- [ ] **Phase 1 — Core MVP:**
  - [ ] Seed default categories and build Category Manager.
  - [ ] Build Quick-Add bottom sheet (Expense/Income, Amount, Date, Category, Payment Mode, Note).
  - [ ] Build Dashboard Summary (Monthly totals + Recent list).
  - [ ] Build Transactions List with Search & Multi-filters + Edit/Delete.
- [ ] **Phase 2 — Smart & Visual Upgrades:**
  - [ ] Add Multiple Accounts/Wallets + Transfer flow.
  - [ ] Add Category Budgets + 80%/100% threshold alerts.
  - [ ] Add Category Donut Chart & Monthly Cashflow Bar Chart.
  - [ ] Add Recurring Transactions rule engine & due-entry prompts.
- [ ] **Phase 3 — Standout Features:**
  - [ ] Add Natural Language Quick-Entry parser + live preview pills.
  - [ ] Add CSV & PDF Export.
  - [ ] Add Receipt OCR scanner + attachment storage.
  - [ ] Add Split Expenses & IOU settlement ledger.
  - [ ] Add Cloud Auth & Offline-First background sync.
