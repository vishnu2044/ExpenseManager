export function DashboardSkeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Hero Card Skeleton */}
      <div className="card" style={{ padding: 18 }}>
        <div className="skeleton" style={{ width: '55%', height: 14, marginBottom: 12 }} />
        <div className="skeleton" style={{ width: '42%', height: 34, marginBottom: 14 }} />
        <div className="skeleton" style={{ width: '100%', height: 8 }} />
      </div>

      {/* Summary Grid Skeleton */}
      <div className="card" style={{ padding: 14 }}>
        <div className="skeleton" style={{ width: '45%', height: 14, marginBottom: 12 }} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton" style={{ height: 62, borderRadius: 12 }} />
          ))}
        </div>
        <div className="skeleton" style={{ width: '100%', height: 38, marginTop: 10, borderRadius: 12 }} />
      </div>

      {/* Chart Skeleton */}
      <div className="card" style={{ padding: 14 }}>
        <div className="skeleton" style={{ width: '40%', height: 14, marginBottom: 12 }} />
        <div className="skeleton" style={{ width: '100%', height: 110, borderRadius: 12 }} />
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '13px 14px',
            borderBottom: i < rows - 1 ? '1px solid var(--border)' : 'none',
          }}
        >
          <div className="skeleton" style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0 }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="skeleton" style={{ width: '52%', height: 13 }} />
            <div className="skeleton" style={{ width: '34%', height: 10 }} />
          </div>
          <div className="skeleton" style={{ width: 56, height: 14 }} />
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <div className="skeleton" style={{ width: '48%', height: 16 }} />
            <div className="skeleton" style={{ width: '24%', height: 16 }} />
          </div>
          <div className="skeleton" style={{ width: '100%', height: 8 }} />
          <div className="skeleton" style={{ width: '60%', height: 12 }} />
        </div>
      ))}
    </div>
  );
}
