// Tabs that split a list by how far each row has got, with the count on each.

interface StatusTabsProps<T extends string> {
  tabs: { id: T; label: string; count: number }[];
  active: T;
  onChange: (id: T) => void;
}

export function StatusTabs<T extends string>({ tabs, active, onChange }: StatusTabsProps<T>) {
  return (
    <div role="tablist" style={{ display: 'flex', gap: '0.25rem', borderBottom: '1px solid var(--border-color)', overflowX: 'auto' }}>
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            data-testid={`tab-${t.id}`}
            onClick={() => onChange(t.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px', padding: '0.6rem 1rem', cursor: 'pointer',
              background: 'none', border: 'none', borderBottom: `3px solid ${on ? '#00502A' : 'transparent'}`, marginBottom: '-1px',
              color: on ? '#00502A' : 'var(--text-muted)', fontWeight: on ? 700 : 600, fontSize: '0.9rem', whiteSpace: 'nowrap',
            }}
          >
            {t.label}
            <span style={{ fontSize: '0.74rem', fontWeight: 700, padding: '1px 8px', borderRadius: '999px', backgroundColor: on ? '#00502A' : 'var(--border-color)', color: on ? '#FFFFFF' : 'var(--text-main)' }}>
              {t.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
