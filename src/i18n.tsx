import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';

export type AppLanguage = 'en' | 'ml';

const LANG_STORAGE_KEY = 'expense_tracker_lang';

const TRANSLATIONS = {
  en: {
    // Navigation & Global
    home: 'Home',
    reports: 'Reports',
    emis: 'EMIs',
    transactions: 'Transactions',
    categories: 'Categories',
    savingsAndFunds: 'Savings & Funds',
    aiAssistant: 'AI Assistant',
    settings: 'Settings',
    lockApp: 'Lock App',
    logout: 'Logout',
    menu: 'Menu',
    aiWorkingBg: 'AI is working in background...',

    // Dashboard
    dashboard: 'Dashboard',
    safeToSpendLeft: 'Safe to Spend Left',
    overSafeToSpend: 'Over Safe-to-Spend',
    editLimit: 'Edit Limit',
    setLimit: 'Set Limit',
    smartMonthlySummary: 'Smart Monthly Summary',
    income: 'Income',
    expenses: 'Expenses',
    remainingBalance: 'Remaining Balance',
    savings: 'Savings',
    upcomingEmis: 'Upcoming EMIs & Payments',
    recentActivity: 'Recent Activity',
    viewAll: 'View all',
    addFirstEntry: 'Add First Entry',
    monthComparison: 'Month Comparison',
    dailySpendPace: 'Daily Spend Pace',
    vsLastMonth: 'vs Last Month',
    dailyPace: 'Daily Pace',

    // Quick Add
    quickAdd: 'Quick Add',
    editTransaction: 'Edit Transaction',
    expense: 'Expense',
    date: 'Date',
    today: 'Today',
    yesterday: 'Yesterday',
    paymentMode: 'Payment Mode',
    category: 'Category',
    manage: 'Manage',
    save: 'Save',
    saveAndAdd: 'Save & Add',
    updateTransaction: 'Update Transaction',
    addToSavingsOpt: 'Add to Savings / Mutual Fund (optional)',
    noneRegularTx: 'None (regular transaction)',

    // Settings
    profileSettings: 'Profile Settings',
    personal: 'Personal',
    edit: 'Edit',
    budgetAndLimits: 'Budget & Limits',
    monthlySpendLimit: 'Monthly Spend Limit',
    monthlySpendLimitSub: 'Base for safe-to-spend pace',
    dailySpendLimit: 'Daily Spend Limit',
    monthlySalaryDate: 'Monthly Salary & Date',
    securityAndPrivacy: 'Security & Privacy',
    appLockBio: 'App Lock (Biometrics)',
    appLockBioSub: 'Require fingerprint or PIN',
    changePinPassword: 'Change PIN / Password',
    changePinPasswordSub: 'Update your 4–6 digit login PIN',
    hideBalances: 'Hide Balances on Launch',
    hideBalancesSub: 'Mask dashboard totals until tapped',
    preferences: 'Preferences',
    aiAutoCat: 'AI Auto-Categorization',
    aiAutoCatSub: 'Tag Food, Fuel & Bills automatically',
    language: 'Language',
    languageSub: 'Switch between English & Malayalam',
    lockAppNow: 'Lock App Now',
    lockAppNowSub: 'Return to PIN / Fingerprint screen',
    signOut: 'Sign Out',
    signOutSub: 'Lock session on this device',

    // Screens Titles
    financialReports: 'Financial Reports',
    emiOptions: 'EMI Options',
    savingsTitle: 'Savings & Mutual Funds',
    askAboutExpenses: 'Ask about your expenses',
    aiWriting: 'AI is writing...',
    clear: 'Clear',
  },
  ml: {
    // Navigation & Global
    home: 'ഹോം',
    reports: 'റിപ്പോർട്ടുകൾ',
    emis: 'ഇഎംഐ',
    transactions: 'ഇടപാടുകൾ',
    categories: 'വിഭാഗങ്ങൾ',
    savingsAndFunds: 'സമ്പാദ്യം & ഫണ്ട്',
    aiAssistant: 'AI സഹായി',
    settings: 'ക്രമീകരണങ്ങൾ',
    lockApp: 'ആപ്പ് ലോക്ക്',
    logout: 'ലോഗൗട്ട്',
    menu: 'മെനു',
    aiWorkingBg: 'AI പശ്ചാത്തലത്തിൽ പ്രവർത്തിക്കുന്നു...',

    // Dashboard
    dashboard: 'ഡാഷ്ബോർഡ്',
    safeToSpendLeft: 'ചെലവഴിക്കാവുന്ന തുക',
    overSafeToSpend: 'പരിധി കവിഞ്ഞു',
    editLimit: 'പരിധി മാറ്റുക',
    setLimit: 'പരിധി നിശ്ചയിക്കുക',
    smartMonthlySummary: 'പ്രതിമാസ സംഗ്രഹം',
    income: 'വരുമാനം',
    expenses: 'ചെലവുകൾ',
    remainingBalance: 'ബാക്കി തുക',
    savings: 'സമ്പാദ്യം',
    upcomingEmis: 'വരാനിരിക്കുന്ന ഇഎംഐ',
    recentActivity: 'സമീപകാല ഇടപാടുകൾ',
    viewAll: 'എല്ലാം കാണുക',
    addFirstEntry: 'ആദ്യ ഇടപാട് ചേർക്കുക',
    monthComparison: 'മാസ താരതമ്യം',
    dailySpendPace: 'ദൈനംദിന ചെലവ്',
    vsLastMonth: 'കഴിഞ്ഞ മാസം',
    dailyPace: 'ദൈനംദിന വേഗത',

    // Quick Add
    quickAdd: 'വേഗത്തിൽ ചേർക്കുക',
    editTransaction: 'ഇടപാട് തിരുത്തുക',
    expense: 'ചെലവ്',
    date: 'തീയതി',
    today: 'ഇന്ന്',
    yesterday: 'ഇന്നലെ',
    paymentMode: 'പേയ്മെന്റ് രീതി',
    category: 'വിഭാഗം',
    manage: 'നിയന്ത്രിക്കുക',
    save: 'സേവ്',
    saveAndAdd: 'സേവ് & തുടരുക',
    updateTransaction: 'അപ്ഡേറ്റ് ചെയ്യുക',
    addToSavingsOpt: 'സമ്പാദ്യം / മ്യൂച്വൽ ഫണ്ടിലേക്ക് ചേർക്കുക (ഐച്ഛികം)',
    noneRegularTx: 'ഒന്നുമില്ല (സാധാരണ ഇടപാട്)',

    // Settings
    profileSettings: 'പ്രൊഫൈൽ ക്രമീകരണങ്ങൾ',
    personal: 'വ്യക്തിഗതം',
    edit: 'തിരുത്തുക',
    budgetAndLimits: 'ബജറ്റും പരിധികളും',
    monthlySpendLimit: 'പ്രതിമാസ ചെലവ് പരിധി',
    monthlySpendLimitSub: 'ചെലവ് നിയന്ത്രണത്തിനുള്ള അടിസ്ഥാന പരിധി',
    dailySpendLimit: 'ദൈനംദിന ചെലവ് പരിധി',
    monthlySalaryDate: 'പ്രതിമാസ ശമ്പളവും തീയതിയും',
    securityAndPrivacy: 'സുരക്ഷയും സ്വകാര്യതയും',
    appLockBio: 'ആപ്പ് ലോക്ക് (ബയോമെട്രിക്)',
    appLockBioSub: 'വിരലടയാളം അല്ലെങ്കിൽ പിൻ ആവശ്യമാണ്',
    changePinPassword: 'പിൻ / പാസ്‌വേഡ് മാറ്റുക',
    changePinPasswordSub: '4–6 അക്ക ലോഗിൻ പിൻ മാറ്റുക',
    hideBalances: 'തുടക്കത്തിൽ തുക മറയ്ക്കുക',
    hideBalancesSub: 'ടാപ്പ് ചെയ്യുന്നത് വരെ തുക മറച്ചു വയ്ക്കുക',
    preferences: 'മുൻഗണനകൾ',
    aiAutoCat: 'AI ഓട്ടോ വിഭാഗീകരണം',
    aiAutoCatSub: 'ഭക്ഷണം, ഇന്ധനം, ബില്ലുകൾ സ്വയം തിരഞ്ഞെടുക്കുക',
    language: 'ഭാഷ (Language)',
    languageSub: 'ഇംഗ്ലീഷ് അല്ലെങ്കിൽ മലയാളം തിരഞ്ഞെടുക്കുക',
    lockAppNow: 'ഇപ്പോൾ ആപ്പ് ലോക്ക് ചെയ്യുക',
    lockAppNowSub: 'പിൻ / വിരലടയാള സ്ക്രീനിലേക്ക് മടങ്ങുക',
    signOut: 'സൈൻ ഔട്ട്',
    signOutSub: 'ഈ ഉപകരണത്തിലെ സെഷൻ അവസാനിപ്പിക്കുക',

    // Screens Titles
    financialReports: 'സാമ്പത്തിക റിപ്പോർട്ടുകൾ',
    emiOptions: 'ഇഎംഐ വിവരങ്ങൾ',
    savingsTitle: 'സമ്പാദ്യവും മ്യൂച്വൽ ഫണ്ടുകളും',
    askAboutExpenses: 'നിങ്ങളുടെ ചെലവുകളെക്കുറിച്ച് ചോദിക്കൂ',
    aiWriting: 'AI എഴുതുന്നു...',
    clear: 'മായ്ക്കുക',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.en;

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(() => {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    return saved === 'ml' ? 'ml' : 'en';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    document.body.classList.toggle('lang-ml', lang === 'ml');
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: TranslationKey) => {
      return TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key];
    },
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}
