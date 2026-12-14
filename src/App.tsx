import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { BarChart3, CreditCard, Home, Menu, Plus, Sparkles } from 'lucide-react';
import type { Category, SavingsGoal, Transaction, UserProfile } from './types';
import { api, authStorage, setUnauthorizedHandler } from './services/api';
import { AuthScreen } from './components/AuthScreen';
import { QuickAddSheet } from './components/QuickAddSheet';
import { SideNavDrawer } from './components/SideNavDrawer';
import { DashboardScreen } from './screens/DashboardScreen';
import { TransactionsScreen } from './screens/TransactionsScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { EmisScreen } from './screens/EmisScreen';
import { AiChatScreen } from './screens/AiChatScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SavingsScreen } from './screens/SavingsScreen';
import { BudgetsScreen } from './screens/BudgetsScreen';
import { FriendsScreen } from './screens/FriendsScreen';
import { WalletsScreen } from './screens/WalletsScreen';
import { AiChatProvider, useAiChat } from './context/AiChatContext';
import { LanguageProvider, useLanguage } from './i18n';
import { formatINR, getCurrentMonthKey, getTodayIso } from './utils/format';
import { isSoundNotificationsEnabled, sendAppNotification } from './utils/notifications';

interface AppLayoutProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onLock: () => void;
  onSignOut: () => void;
}

function AppLayout({ user, onUserUpdated, onLock, onSignOut }: AppLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { sending: aiSending, hasUnreadReply, markReplyRead } = useAiChat();
  const { t } = useLanguage();
  const [categories, setCategories] = useState<Category[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [widgetInitialAmount, setWidgetInitialAmount] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  useEffect(() => {
    if (location.pathname === '/ai' && hasUnreadReply) {
      markReplyRead();
    }
  }, [location.pathname, hasUnreadReply, markReplyRead]);

  const showAddFab = location.pathname === '/' || location.pathname === '/transactions';

  const loadCategories = useCallback(() => {
    api
      .getCategories({ includeArchived: true })
      .then(setCategories)
      .catch((err) => console.error('Failed to load categories:', err));
    api
      .getSavings()
      .then(setSavingsGoals)
      .catch((err) => console.error('Failed to load savings:', err));
  }, []);

  // Trigger sound notifications once per day for due EMIs
  useEffect(() => {
    if (!isSoundNotificationsEnabled()) return;
    const todayIso = getTodayIso();
    const currentMonth = getCurrentMonthKey();
    const [y, m, d] = todayIso.split('-').map(Number);
    const maxDay = new Date(y, m, 0).getDate();

    api
      .getEmis()
      .then((emis) => {
        for (const emi of emis) {
          if (!emi.isActive || !emi.reminderEnabled) continue;
          if (emi.lastPaidMonth === currentMonth) continue;

          const dueInMonth = Math.min(emi.dueDay, maxDay);
          const notifyFromDay = Math.max(1, dueInMonth - emi.reminderDaysBefore);
          if (d >= notifyFromDay && d <= dueInMonth) {
            const notifiedKey = `expense_tracker_emi_notified_${emi.id}_${todayIso}`;
            if (!localStorage.getItem(notifiedKey)) {
              localStorage.setItem(notifiedKey, '1');
              void sendAppNotification({
                id: 1000 + emi.id,
                title: `EMI Reminder: ${emi.title}`,
                body: `${formatINR(emi.emiAmountPaise)} due on day ${dueInMonth} this month.`,
              });
            }
          }
        }
      })
      .catch(() => {});
  }, [user.id]);

  // Trigger Salary Credited sound notification once per month on payday
  useEffect(() => {
    if (!isSoundNotificationsEnabled()) return;
    const currentMonth = getCurrentMonthKey();
    if (user.lastSalaryMonth === currentMonth && user.salaryPaise && user.salaryPaise > 0) {
      const salKey = `expense_tracker_salary_notified_${user.id}_${currentMonth}`;
      if (!localStorage.getItem(salKey)) {
        localStorage.setItem(salKey, '1');
        void sendAppNotification({
          id: 2000 + user.id,
          title: 'Salary Credited!',
          body: `${formatINR(user.salaryPaise)} has been added to your monthly income.`,
        });
      }
    }
  }, [user.id, user.lastSalaryMonth, user.salaryPaise]);

  // Trigger sound notifications once per day for due Friend Lend / Borrow reminders
  useEffect(() => {
    if (!isSoundNotificationsEnabled()) return;
    const todayIso = getTodayIso();
    const [y, m, d] = todayIso.split('-').map(Number);
    const maxDay = new Date(y, m, 0).getDate();

    api
      .getFriends()
      .then(({ items }) => {
        for (const item of items) {
          if (item.isSettled) continue;

          let shouldNotify = false;
          if (item.remindDate && todayIso >= item.remindDate) {
            shouldNotify = true;
          } else if (item.direction === 'borrowed' && item.remindOnSalary && user.salaryDay) {
            const salaryDayClamped = Math.min(user.salaryDay, maxDay);
            if (d >= salaryDayClamped) {
              shouldNotify = true;
            }
          }

          if (shouldNotify) {
            const key = `expense_tracker_friend_notified_${item.id}_${todayIso}`;
            if (!localStorage.getItem(key)) {
              localStorage.setItem(key, '1');
              const isLent = item.direction === 'lent';
              void sendAppNotification({
                id: 6000 + item.id,
                title: isLent
                  ? `Collect from ${item.friendName}`
                  : `Payback Reminder: ${item.friendName}`,
                body: isLent
                  ? `Reminder to collect ${formatINR(item.amountPaise)} lent on ${item.txDate}.`
                  : `Salary day reminder: send ${formatINR(item.amountPaise)} back to ${item.friendName}.`,
              });
            }
          }
        }
      })
      .catch(() => {});
  }, [user.id, user.salaryDay]);

  useEffect(() => {
    const openFromWidget = (amount?: string) => {
      setEditingTx(null);
      setWidgetInitialAmount(amount || '');
      setSheetOpen(true);
    };

    const pending = (window as unknown as { __QUICK_ADD_WIDGET__?: { amount?: string } })
      .__QUICK_ADD_WIDGET__;
    if (pending) {
      delete (window as unknown as { __QUICK_ADD_WIDGET__?: unknown }).__QUICK_ADD_WIDGET__;
      openFromWidget(pending.amount);
    }

    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ amount?: string }>).detail;
      openFromWidget(detail?.amount);
    };
    window.addEventListener('quickAddWidget', handler);
    return () => window.removeEventListener('quickAddWidget', handler);
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories, refreshKey]);

  function triggerRefresh() {
    setRefreshKey((k) => k + 1);
  }

  function openQuickAdd() {
    setEditingTx(null);
    setWidgetInitialAmount('');
    setSheetOpen(true);
  }

  function openEditTransaction(tx: Transaction) {
    setEditingTx(tx);
    setSheetOpen(true);
  }

  return (
    <div className="app-shell">
      {aiSending && location.pathname !== '/ai' && (
        <button
          type="button"
          className="ai-bg-pill"
          onClick={() => navigate('/ai')}
          aria-label="AI is working in background, tap to open chat"
        >
          <span className="ai-pulse-dot" aria-hidden="true" />
          <span>{t('aiWorkingBg')}</span>
        </button>
      )}
      {location.pathname !== '/' && (
        <div className="global-menu-bar">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open side navigation"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              borderRadius: 999,
              padding: '4px 12px 4px 4px',
              cursor: 'pointer',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <span
              style={{
                width: 30,
                height: 30,
                borderRadius: 999,
                background: 'linear-gradient(135deg, var(--indigo) 0%, var(--primary) 100%)',
                color: '#ffffff',
                fontSize: 13,
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <Menu size={15} color="var(--text-secondary)" />
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)' }}>{t('menu')}</span>
          </button>
        </div>
      )}
      <Routes>
        <Route
          path="/"
          element={
            <DashboardScreen
              user={user}
              refreshKey={refreshKey}
              onQuickAdd={openQuickAdd}
              onEditTransaction={openEditTransaction}
              onOpenProfile={() => setDrawerOpen(true)}
              onLockApp={onLock}
            />
          }
        />
        <Route
          path="/transactions"
          element={
            <TransactionsScreen
              categories={categories}
              refreshKey={refreshKey}
              onEditTransaction={openEditTransaction}
            />
          }
        />
        <Route
          path="/categories"
          element={
            <CategoriesScreen categories={categories} onChanged={triggerRefresh} />
          }
        />
        <Route path="/reports" element={<ReportsScreen refreshKey={refreshKey} />} />
        <Route
          path="/emis"
          element={<EmisScreen refreshKey={refreshKey} onChanged={triggerRefresh} />}
        />
        <Route path="/ai" element={<AiChatScreen categories={categories} />} />
        <Route
          path="/savings"
          element={<SavingsScreen refreshKey={refreshKey} onChanged={triggerRefresh} />}
        />
        <Route
          path="/budgets"
          element={<BudgetsScreen refreshKey={refreshKey} onChanged={triggerRefresh} />}
        />
        <Route
          path="/friends"
          element={<FriendsScreen user={user} refreshKey={refreshKey} onChanged={triggerRefresh} />}
        />
        <Route
          path="/wallets"
          element={<WalletsScreen refreshKey={refreshKey} onChanged={triggerRefresh} />}
        />
        <Route
          path="/settings"
          element={
            <SettingsScreen
              user={user}
              onUpdated={(updated) => {
                onUserUpdated(updated);
                triggerRefresh();
              }}
              onLock={onLock}
              onSignOut={onSignOut}
            />
          }
        />
      </Routes>

      {/* Floating AI Chat Button */}
      {location.pathname !== '/ai' && (
        <button
          type="button"
          className={`fab-ai ${!showAddFab ? 'fab-ai--alone' : ''} ${
            aiSending ? 'fab-ai--working' : hasUnreadReply ? 'fab-ai--answered' : ''
          }`}
          onClick={() => navigate('/ai')}
          aria-label={
            hasUnreadReply
              ? 'AI answered — tap to view'
              : aiSending
                ? 'AI is working in background'
                : 'Open AI Chat'
          }
          title={hasUnreadReply ? 'AI answered!' : 'AI Assistant'}
        >
          <Sparkles size={22} />
          {(aiSending || hasUnreadReply) && (
            <span
              className="ai-pulse-dot"
              style={{
                position: 'absolute',
                top: 3,
                right: 3,
                background: hasUnreadReply ? '#fde047' : '#ffffff',
              }}
              aria-hidden="true"
            />
          )}
        </button>
      )}

      {/* Floating Quick-Add Button (Home & Transactions only) */}
      {showAddFab && (
        <button
          type="button"
          className="fab-add"
          onClick={openQuickAdd}
          aria-label="Quick add transaction"
        >
          <Plus size={26} />
        </button>
      )}

      {/* Floating Rounded Bottom Navigation (Home, Reports, EMIs) */}
      <nav className="bottom-nav" aria-label="Main navigation">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <Home size={20} />
          <span>{t('home')}</span>
        </NavLink>
        <NavLink
          to="/reports"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <BarChart3 size={20} />
          <span>{t('reports')}</span>
        </NavLink>
        <NavLink
          to="/emis"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <CreditCard size={20} />
          <span>{t('emis')}</span>
        </NavLink>
      </nav>

      {/* Quick-Add / Edit Bottom Sheet */}
      <QuickAddSheet
        open={sheetOpen}
        categories={categories}
        savingsGoals={savingsGoals}
        initialAmount={widgetInitialAmount}
        editingTransaction={editingTx}
        onClose={() => {
          setSheetOpen(false);
          setWidgetInitialAmount('');
        }}
        onSaved={triggerRefresh}
        onManageCategories={() => navigate('/categories')}
      />

      {/* Side Navigation Drawer */}
      <SideNavDrawer
        open={drawerOpen}
        user={user}
        aiSending={aiSending}
        onClose={() => setDrawerOpen(false)}
        onLock={onLock}
        onSignOut={onSignOut}
      />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const token = authStorage.getToken();
    const saved = authStorage.getSavedProfile();
    return token && saved && !saved.biometricEnabled ? saved : null;
  });
  const [savedProfile, setSavedProfile] = useState(() => authStorage.getSavedProfile());

  useEffect(() => {
    setUnauthorizedHandler(() => {
      authStorage.clearToken();
      setUser(null);
      setSavedProfile(authStorage.getSavedProfile());
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Silently refresh profile in background when authenticated
  useEffect(() => {
    if (!user || !authStorage.getToken()) return;
    api
      .getMe()
      .then(({ user: me }) => {
        authStorage.updateSavedProfile(me);
        setSavedProfile(me);
        setUser(me);
      })
      .catch(() => {
        // 401 handled by unauthorizedHandler
      });
  }, [user?.id]);

  function handleAuthenticated(authedUser: UserProfile) {
    setUser(authedUser);
    setSavedProfile(authStorage.getSavedProfile());
  }

  function handleLock() {
    setSavedProfile(authStorage.getSavedProfile());
    setUser(null);
  }

  function handleSignOut() {
    authStorage.clearAll();
    setSavedProfile(null);
    setUser(null);
  }

  if (!user) {
    return (
      <AuthScreen
        savedProfile={savedProfile}
        hasToken={Boolean(authStorage.getToken())}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <LanguageProvider>
      <BrowserRouter>
        <AiChatProvider userId={user.id}>
          <AppLayout
            user={user}
            onUserUpdated={setUser}
            onLock={handleLock}
            onSignOut={handleSignOut}
          />
        </AiChatProvider>
      </BrowserRouter>
    </LanguageProvider>
  );
}
