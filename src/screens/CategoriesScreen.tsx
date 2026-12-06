import { useState } from 'react';
import { Archive, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Category, TransactionType } from '../types';
import { api, ApiError } from '../services/api';
import {
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  CategoryIcon,
} from '../utils/icons';

interface CategoriesScreenProps {
  categories: Category[];
  onChanged: () => void;
}

export function CategoriesScreen({ categories, onChanged }: CategoriesScreenProps) {
  const [tab, setTab] = useState<TransactionType>('expense');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('circle-dot');
  const [color, setColor] = useState('#0f766e');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Reassign / Archive dialog state when deleting a category in use
  const [inUseCategory, setInUseCategory] = useState<{
    category: Category;
    count: number;
  } | null>(null);
  const [reassignToId, setReassignToId] = useState<number | ''>('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const activeCategories = categories.filter((c) => c.type === tab && !c.isArchived);
  const archivedCategories = categories.filter((c) => c.type === tab && c.isArchived);

  function openCreate() {
    setEditing(null);
    setName('');
    setIcon('circle-dot');
    setColor(CATEGORY_COLOR_OPTIONS[0]);
    setError('');
    setModalOpen(true);
  }

  function openEdit(cat: Category) {
    setEditing(cat);
    setName(cat.name);
    setIcon(cat.icon);
    setColor(cat.color);
    setError('');
    setModalOpen(true);
  }

  async function handleSave() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Category name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (editing) {
        await api.updateCategory(editing.id, { name: trimmed, icon, color });
      } else {
        await api.createCategory({ name: trimmed, type: tab, icon, color });
      }
      onChanged();
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save category');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(cat: Category) {
    try {
      await api.deleteCategory(cat.id);
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CATEGORY_IN_USE') {
        const count = Number(err.data?.transactionCount ?? 0);
        const fallback = activeCategories.find((c) => c.id !== cat.id);
        setReassignToId(fallback ? fallback.id : '');
        setActionError('');
        setInUseCategory({ category: cat, count });
      } else {
        alert(err instanceof Error ? err.message : 'Failed to delete category');
      }
    }
  }

  async function handleArchive(cat: Category, archive: boolean) {
    setActionBusy(true);
    setActionError('');
    try {
      await api.updateCategory(cat.id, { isArchived: archive });
      setInUseCategory(null);
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update category');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReassignAndDelete() {
    if (!inUseCategory || !reassignToId) return;
    setActionBusy(true);
    setActionError('');
    try {
      await api.deleteCategory(inUseCategory.category.id, Number(reassignToId));
      setInUseCategory(null);
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reassign and delete category');
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="page-content">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Categories</h1>
        <button type="button" className="btn btn-primary" style={{ padding: '9px 14px' }} onClick={openCreate}>
          <Plus size={16} /> New
        </button>
      </div>

      {/* Type Tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 6,
          padding: 4,
          background: 'var(--surface-muted)',
          borderRadius: 12,
        }}
      >
        {(['expense', 'income'] as TransactionType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            style={{
              padding: '9px 12px',
              borderRadius: 9,
              border: 'none',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              background: tab === t ? 'var(--surface)' : 'transparent',
              color: tab === t ? 'var(--text)' : 'var(--text-secondary)',
              boxShadow: tab === t ? 'var(--shadow-sm)' : 'none',
            }}
          >
            {t === 'expense' ? 'Expense Categories' : 'Income Categories'}
          </button>
        ))}
      </div>

      {/* Active List */}
      <div className="card" style={{ overflow: 'hidden' }}>
        {activeCategories.map((cat) => (
          <div
            key={cat.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '12px 14px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                background: `${cat.color}1A`,
                color: cat.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <CategoryIcon name={cat.icon} size={18} />
            </div>

            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{cat.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {cat.transactionCount ?? 0} transactions
                {cat.isDefault ? ' • Default' : ''}
              </div>
            </div>

            <button
              type="button"
              onClick={() => openEdit(cat)}
              aria-label={`Edit ${cat.name}`}
              style={{
                border: 'none',
                background: 'var(--surface-muted)',
                width: 32,
                height: 32,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: 'var(--text-secondary)',
              }}
            >
              <Pencil size={14} />
            </button>

            <button
              type="button"
              onClick={() => handleDelete(cat)}
              aria-label={`Delete ${cat.name}`}
              style={{
                border: 'none',
                background: 'var(--expense-soft)',
                width: 32,
                height: 32,
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: 'var(--expense)',
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      {/* Archived List */}
      {archivedCategories.length > 0 && (
        <div className="card" style={{ overflow: 'hidden' }}>
          <div
            style={{
              padding: '10px 14px',
              background: 'var(--surface-muted)',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--text-secondary)',
            }}
          >
            Archived
          </div>
          {archivedCategories.map((cat) => (
            <div
              key={cat.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '11px 14px',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{cat.name}</span>
              <button
                type="button"
                className="chip"
                onClick={() => handleArchive(cat, false)}
              >
                Restore
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="sheet-backdrop" onClick={() => setModalOpen(false)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                {editing ? 'Edit Category' : `New ${tab === 'expense' ? 'Expense' : 'Income'} Category`}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                style={{
                  border: 'none',
                  background: 'var(--surface-muted)',
                  width: 32,
                  height: 32,
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Name
              </label>
              <input
                type="text"
                className="input-field"
                placeholder="e.g., Subscriptions"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={32}
              />
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Color
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {CATEGORY_COLOR_OPTIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 999,
                      background: c,
                      border: color === c ? '3px solid var(--text)' : '2px solid transparent',
                      cursor: 'pointer',
                    }}
                  />
                ))}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Icon
              </label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {CATEGORY_ICON_OPTIONS.map((ic) => {
                  const active = icon === ic;
                  return (
                    <button
                      key={ic}
                      type="button"
                      onClick={() => setIcon(ic)}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        border: active ? `2px solid ${color}` : '1px solid var(--border)',
                        background: active ? `${color}1A` : 'var(--surface)',
                        color: active ? color : 'var(--text-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <CategoryIcon name={ic} size={18} />
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'var(--expense-soft)',
                  color: 'var(--expense)',
                  fontSize: 13,
                  marginBottom: 12,
                }}
              >
                {error}
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Category'}
            </button>
          </div>
        </div>
      )}

      {/* Safe Deletion / Reassign Sheet */}
      {inUseCategory && (
        <div className="sheet-backdrop" onClick={() => setInUseCategory(null)}>
          <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700 }}>
              Category in Use
            </h2>
            <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--text-secondary)' }}>
              <strong>{inUseCategory.category.name}</strong> has{' '}
              <strong>{inUseCategory.count}</strong> transaction(s). You can archive it to keep
              your history intact, or reassign those transactions to another category.
            </p>

            <button
              type="button"
              className="btn btn-secondary"
              style={{ width: '100%', marginBottom: 12 }}
              disabled={actionBusy}
              onClick={() => handleArchive(inUseCategory.category, true)}
            >
              <Archive size={16} /> Archive Category (Recommended)
            </button>

            {actionError && (
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: 'var(--expense-soft)',
                  color: 'var(--expense)',
                  fontSize: 13,
                  marginBottom: 12,
                }}
              >
                {actionError}
              </div>
            )}

            {activeCategories.filter((c) => c.id !== inUseCategory.category.id).length > 0 && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  Or reassign transactions to:
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="input-field"
                    value={reassignToId}
                    disabled={actionBusy}
                    onChange={(e) => setReassignToId(Number(e.target.value))}
                  >
                    {activeCategories
                      .filter((c) => c.id !== inUseCategory.category.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={actionBusy}
                    onClick={handleReassignAndDelete}
                  >
                    {actionBusy ? 'Deleting...' : 'Delete'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
