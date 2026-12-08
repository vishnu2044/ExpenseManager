# ExpenseTracker — User Guide

Welcome to **ExpenseTracker**, a mobile-first personal finance app designed for fast daily expense and income logging, smart monthly budgeting, financial reporting, and EMI tracking.

All amounts are formatted in **Indian Rupees (`₹`)** using the `en-IN` numbering system.

---

## Navigation Overview

Once signed in, you can move between the five main sections using the **bottom navigation bar**:

| Tab | What It Does |
|---|---|
| **Home** | Smart monthly dashboard, Safe-to-Spend tracker, comparison charts, and recent activity |
| **Transactions** | Full searchable and filterable ledger grouped by date |
| **Categories** | Manage custom and default Expense & Income categories |
| **Reports** | Monthly, Quarterly, and Yearly financial summaries with CSV export |
| **EMIs** | Track active loans, monthly due dates, repayment progress, and EMI payments |

A floating **`+` button** in the bottom-right corner lets you open **Quick Add** from any screen to log an expense or income in seconds.

---

## 1. Getting Started & Account Security

### Creating a Profile
1. On the welcome screen, switch to the **Sign Up / Register** tab.
2. Enter your **Full Name** (minimum 2 characters) and **Mobile Number** (10–15 digits).
3. Choose a **4 to 6 digit PIN** and confirm it.
4. *(Optional)* Enter a **Monthly Safe-to-Spend Limit (`₹`)**. If you leave this blank, the app automatically calculates your monthly limit from your logged income.
5. *(Android only)* Toggle **Fingerprint Unlock** on or off if your device supports biometrics.
6. Tap to create your profile. A set of default Expense and Income categories is automatically created for your account.

### Signing In & Unlocking
- **PIN / Bio (Quick Unlock):** When you have a saved profile on the device, the app opens in **PIN / Bio** mode:
  - **4-Digit Keypad:** Tap your 4-digit PIN — it submits automatically as soon as the 4th digit is entered.
  - **Fingerprint Unlock:** If enabled, the Android biometric prompt appears automatically (or you can tap the fingerprint button) to unlock your wallet.
- **Sign In:** Switch to **Sign In** to log in with any registered **Mobile Number** and **4–6 digit PIN**.

### Profile & Security Settings
Tap your **initial avatar** in the top-left corner of the **Home** screen (or tap **Set Limit / Edit Limit** on the Safe-to-Spend card) to open **Profile & Security**:
- **Display Name:** Update your name.
- **Monthly Safe-to-Spend Limit (`₹`):** Set a custom monthly spending cap, or clear it to fall back to your monthly income.
- **Fingerprint Unlock:** Enable or disable biometric unlock (requires fingerprint confirmation when enabling).
- **Change Login PIN:** Tap **Change Login PIN**, enter your current PIN and a new 4–6 digit PIN, then save.
- **Lock App:** Locks the app immediately and returns to the **PIN / Bio** unlock screen (also accessible from the **lock icon** in the top-right of the Home screen).
- **Sign Out:** Clears your saved session and profile from the device.

---

## 2. Logging & Editing Transactions (Quick Add)

Tap the floating **`+`** button (or **Add First Entry** on an empty month) to open the **Quick Add** sheet:

1. **Choose Type:** Toggle between **Expense** and **Income**.
2. **Enter Amount:** Type the amount in `₹` (supports up to 2 decimal places).
3. **Select Date:** Tap **Today**, **Yesterday**, or use the date picker for any other date.
4. **Select Payment Mode:** Choose **UPI**, **Cash**, **Card**, or **Net Banking**.
   - *Tip:* The app remembers your most recently used payment mode for faster entry next time.
5. **Choose Category:** Tap any active category chip for the selected type. Tap **Manage** if you want to jump to the Categories screen to add or edit categories.
6. **Add a Note *(Optional)*:** Add a short description (e.g., `"Lunch at cafe"` or `"Electricity bill"`).
7. **Save:**
   - **Save:** Saves the transaction and closes the sheet.
   - **Save & Add:** Saves the transaction, clears the amount and note, and keeps the sheet open so you can log multiple entries back-to-back.

### Editing or Deleting a Transaction
Tap any transaction row in **Home** (Recent Activity) or **Transactions** to open it in edit mode:
- Update the type, amount, date, payment mode, category, or note and save.
- Tap the **Delete** button to permanently remove the entry.

---

## 3. Smart Monthly Dashboard (`Home`)

The **Home** tab gives you an instant financial snapshot for the selected month.

### Month Switcher
Use the **`< Mon YYYY >`** control in the top-right header to move between previous, current, and future months. All cards, charts, and recent activity update for the chosen month.

### Safe-to-Spend Hero Card
- **Safe to Spend Left:** Shows how much you can still spend this month (`Monthly Limit or Income − Total Expenses`).
- **Per-Day Allowance:** Displays `₹X / day` calculated across the remaining days in the month.
- **Limit Source:** Uses your custom **Monthly Safe-to-Spend Limit** if configured; otherwise uses that month's **Total Income**. Tap **Set Limit / Edit Limit** to adjust it anytime.
- **Progress Bar Colors:**
  - **Teal:** Under `80%` of your limit spent.
  - **Amber:** Between `80%` and `99%` spent.
  - **Red:** `100%` or more spent (**Over Safe-to-Spend**).

### Smart Monthly Summary
- **Income & Expenses:** Shows monthly totals along with percentage change badges compared to the previous month.
- **Remaining Balance:** Net cashflow for the month (`Income − Expenses`).
- **Savings:** Net savings amount and **Savings Rate (%)** when income is present.
- **Upcoming EMIs & Payments:** Shows the total amount and count of active EMIs due this month. Tapping this strip takes you directly to the **EMIs** tab.

### Visual Charts
Toggle between two interactive charts:
- **vs Last Month:** Side-by-side bar chart comparing **Income**, **Expenses**, and **Savings** against the previous month, with a quick spending comparison insight at the bottom.
- **Daily Pace:** Area/line chart plotting your cumulative daily spending across the month against a dashed ideal linear pace line.

### Recent Activity
Displays your latest transactions for the selected month. Tap any entry to edit/delete it, or tap **View all** to open the full **Transactions** ledger.

---

## 4. Transactions Ledger & Search (`Transactions`)

The **Transactions** tab lets you browse, search, and filter all your entries:

- **Date Grouping:** Transactions are grouped under **Today**, **Yesterday**, or formatted date headers (e.g., `Tue, 08 Dec 2026`).
- **Live Search:** Type in the search bar to filter by **note**, **category name**, or **amount**.
- **Summary Strip:** Always shows the matching **entry count**, total **Income (`+₹`)**, and total **Expenses (`-₹`)** for your current search and filters.
- **Filters Drawer:** Tap **Filters** to narrow results by:
  - **Date Range:** `This Month`, `Last Month`, `This Week`, `All Time`, or `Custom` (pick Start and End dates).
  - **Type:** `All`, `Expense`, or `Income`.
  - **Payment Mode:** Multi-select (`UPI`, `Cash`, `Card`, `Net Banking`).
  - **Categories:** Multi-select any active or archived category.
  - Tap **Clear All Filters** to reset everything back to `This Month`.

---

## 5. Categories Management (`Categories`)

Switch between **Expense Categories** and **Income Categories** to organize how your money is tracked.

### Default Categories
New accounts come pre-seeded with:
- **Expense (9):** Food, Fuel, Groceries, Bills, Shopping, Travel, Health, Entertainment, Other
- **Income (5):** Salary, Freelance, Investment, Gift, Other

### Creating & Editing Categories
1. Tap **New** (top right) or the **pencil icon** on an existing category.
2. Enter a **Name** (up to 32 characters), pick a **Color**, and choose an **Icon**.
3. Save your changes.

### Archiving, Restoring & Safe Deletion
- **Unused Categories:** Tapping the **trash icon** deletes the category immediately.
- **Categories in Use:** If a category already has transactions, the app prevents accidental data loss and offers two safe options:
  1. **Archive:** Hides the category from Quick Add for new transactions while keeping all historical transactions intact. Archived categories appear in an **Archived** section at the bottom and can be brought back anytime with **Restore**.
  2. **Reassign & Delete:** Move all existing transactions from that category to another active category, then delete the old one.

---

## 6. Financial Reports & CSV Export (`Reports`)

The **Reports** tab turns your transaction history into period summaries:

1. **Select Period Granularity:** Choose **Monthly**, **Quarterly**, or **Yearly**.
2. **Navigate Periods:** Use `<` and `>` to step backward or forward through months, quarters (`Q1–Q4`), or years.
3. **Summary Metrics:** View **Total Income**, **Total Expenses**, **Net Savings** (with **Savings Rate %**), **Avg Daily Spend**, and a comparison message showing whether expenses are higher or lower than the previous period.
4. **Trend Bar Chart:**
   - **Monthly:** Shows a **Weekly Breakdown** of Income vs. Expenses.
   - **Quarterly / Yearly:** Shows a **Monthly Breakdown** across the quarter or year.
5. **Category Breakdown:** Toggle between **Expense** and **Income** to see each category's transaction count, percentage share, total amount, and progress bar.
6. **Export CSV:** Tap **Export CSV** in the top-right corner to download a `.csv` spreadsheet containing the period summary and full category breakdown.

---

## 7. EMI Tracker (`EMIs`)

Keep recurring loan commitments separate and easy to track in the **EMIs** tab.

### Summary Card
At the top, view your **Total Monthly EMIs** across all active loans and your **Total Outstanding Balance**.

### Adding or Editing an EMI
Tap **Add EMI** (or the **pencil icon** on an existing EMI) and fill in:
- **EMI Name** *(required)* and **Lender** *(optional)*.
- **Monthly EMI Amount (`₹`)** *(required)*.
- **Tenure (Months)** (`1–600`) and **Paid Months** (`0` up to tenure).
- **Due Day (`1–31`):** The day of each month the EMI is due (automatically clamps to the last day in shorter months).
- **Start Date** and optional **Loan Principal (`₹`)** & **Interest Rate (`% p.a.`)**.
- **Reminder Preferences:** Toggle reminders **ON/OFF** and choose whether to be notified on the due day or a set number of days before.

### Tracking & Recording Monthly Payments
Each active EMI card displays:
- Repayment progress (`paid / tenure months paid (%)`) and **Outstanding Balance Left**.
- A **Reminder Schedule Badge** (e.g., `Notify 1d before (5th)` or `Reminder off`).
- **Mark Paid:** Tap **Mark Paid** when you pay this month's installment, choose the **Payment Date** and **Payment Mode**, and confirm.
  - Once paid for the current month, the card shows **Paid this month**.
  - If you marked an EMI paid without logging an expense transaction, tap **`+ Add to Expenses`** to record it in your ledger.
  - Tap the **Undo** icon if you marked it paid by mistake.
- **Completed Loans:** Once all tenure months are paid, the EMI moves to the **Completed Loans** section automatically.
