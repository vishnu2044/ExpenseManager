import { NavLink } from 'react-router-dom';
import {
  BarChart3,
  CreditCard,
  Home,
  ListFilter,
  Lock,
  LogOut,
  PiggyBank,
  Settings,
  Sparkles,
  Tags,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types';

interface SideNavDrawerProps {
  open: boolean;
  user: UserProfile;
  aiSending: boolean;
  onClose: () => void;
  onLock: () => void;
  onSignOut: () => void;
}

export function SideNavDrawer({
  open,
  user,
  aiSending,
  onClose,
  onLock,
  onSignOut,
}: SideNavDrawerProps) {
  if (!open) return null;

  const navItems = [
    { to: '/', label: 'Home', icon: Home, end: true },
    { to: '/transactions', label: 'Transactions', icon: ListFilter },
    { to: '/categories', label: 'Categories', icon: Tags },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    { to: '/emis', label: 'EMIs', icon: CreditCard },
    { to: '/savings', label: 'Savings & Funds', icon: PiggyBank },
    { to: '/ai', label: 'AI Assistant', icon: Sparkles, badge: aiSending },
    { to: '/settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
        aria-label="Side navigation"
      >
        {/* User Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            paddingBottom: 14,
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 999,
                background: 'var(--primary)',
                color: '#ffffff',
                fontSize: 16,
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{user.phone}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            style={{
              width: 32,
              height: 32,
              borderRadius: 999,
              border: 'none',
              background: 'var(--surface-muted)',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Navigation Links */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, marginTop: 12, overflowY: 'auto' }}>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) => `drawer-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.badge && <span className="ai-pulse-dot" style={{ background: 'var(--primary)' }} />}
              </NavLink>
            );
          })}
        </div>

        {/* Bottom Actions: Lock & Logout */}
        <div
          style={{
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onClose();
              onLock();
            }}
          >
            <Lock size={16} />
            Lock App
          </button>
          <button
            type="button"
            className="btn btn-danger"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onClose();
              onSignOut();
            }}
          >
            <LogOut size={16} />
            Logout
          </button>
        </div>
      </aside>
    </div>
  );
}
