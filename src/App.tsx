import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { Home, ListFilter, Plus, Tags } from 'lucide-react';
import type { Category, Transaction } from './types';
import { api } from './services/api';
import { QuickAddSheet } from './components/QuickAddSheet';
import { DashboardScreen } from './screens/DashboardScreen';
import { TransactionsScreen } from './screens/TransactionsScreen';
import { CategoriesScreen } from './screens/CategoriesScreen';

function AppLayout() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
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
              refreshKey={refreshKey}
              onQuickAdd={openQuickAdd}
              onEditTransaction={openEditTransaction}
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
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppLayout />
    </BrowserRouter>
  );
}
