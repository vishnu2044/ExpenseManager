import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { BarChart3, CreditCard, Home, ListFilter, Plus, Tags } from 'lucide-react';
import type { Category, Transaction, UserProfile } from './types';
import { api, authStorage, setUnauthorizedHandler } from './services/api';
import { AuthScreen } from './components/AuthScreen';
import { ProfileSheet } from './components/ProfileSheet';
import { QuickAddSheet } from './components/QuickAddSheet';
import { DashboardScreen } from './screens/DashboardScreen';
import { TransactionsScreen } from './screens/TransactionsScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { EmisScreen } from './screens/EmisScreen';

interface AppLayoutProps {
  user: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onLock: () => void;
  onSignOut: () => void;
}

function AppLayout({ user, onUserUpdated, onLock, onSignOut }: AppLayoutProps) {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const loadCategories = useCallback(() => {
    api
      .getCategories({ includeArchived: true })
      .then(setCategories)
      .catch((err) => console.error('Failed to load categories:', err));
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories, refreshKey]);

  function triggerRefresh() {
    setRefreshKey((k) => k + 1);
  }

  function openQuickAdd() {
    setEditingTx(null);
    setSheetOpen(true);
  }

  function openEditTransaction(tx: Transaction) {
    setEditingTx(tx);
    setSheetOpen(true);
  }

  return (
    <div className="app-shell">
      <Routes>
        <Route
          path="/"
          element={
            <DashboardScreen
              user={user}
              refreshKey={refreshKey}
              onQuickAdd={openQuickAdd}
              onEditTransaction={openEditTransaction}
              onOpenProfile={() => setProfileOpen(true)}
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
      </Routes>

      {/* Floating Quick-Add Button */}
      <button
        type="button"
        className="fab-add"
        onClick={openQuickAdd}
        aria-label="Quick add transaction"
      >
        <Plus size={26} />
      </button>

      {/* Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Main navigation">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <Home size={20} />
          <span>Home</span>
        </NavLink>
        <NavLink
          to="/transactions"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <ListFilter size={20} />
          <span>Transactions</span>
        </NavLink>
        <NavLink
          to="/categories"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <Tags size={20} />
          <span>Categories</span>
        </NavLink>
        <NavLink
          to="/reports"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <BarChart3 size={20} />
          <span>Reports</span>
        </NavLink>
        <NavLink
          to="/emis"
          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
        >
          <CreditCard size={20} />
          <span>EMIs</span>
        </NavLink>
      </nav>

      {/* Quick-Add / Edit Bottom Sheet */}
      <QuickAddSheet
        open={sheetOpen}
        categories={categories}
        editingTransaction={editingTx}
        onClose={() => setSheetOpen(false)}
        onSaved={triggerRefresh}
        onManageCategories={() => navigate('/categories')}
      />

      {/* Profile & Security Sheet */}
      <ProfileSheet
        open={profileOpen}
        user={user}
        onClose={() => setProfileOpen(false)}
        onUpdated={(updated) => {
          onUserUpdated(updated);
          triggerRefresh();
        }}
        onLock={() => {
          setProfileOpen(false);
          onLock();
        }}
        onSignOut={() => {
          setProfileOpen(false);
          onSignOut();
        }}
      />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(() => {
    const token = authStorage.getToken();
    const saved = authStorage.getSavedProfile();
    return Boolean(token && !saved?.biometricEnabled);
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

  useEffect(() => {
    if (!checkingSession) return;
    api
      .getMe()
      .then(({ user: me }) => {
        authStorage.updateSavedProfile(me);
        setSavedProfile(authStorage.getSavedProfile());
        setUser(me);
      })
      .catch(() => {
        authStorage.clearToken();
        setUser(null);
      })
      .finally(() => {
        setCheckingSession(false);
      });
  }, [checkingSession]);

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

  if (checkingSession) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
        Restoring your session...
      </div>
    );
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
    <BrowserRouter>
      <AppLayout
        user={user}
        onUserUpdated={setUser}
        onLock={handleLock}
        onSignOut={handleSignOut}
      />
    </BrowserRouter>
  );
}
