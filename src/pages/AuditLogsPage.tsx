import { useState, useMemo } from 'react';
import { Search, Download, ShieldCheck, UserCheck, Key, Settings, FileText, ChevronLeft, ChevronRight } from 'lucide-react';
import { useToast } from '../context/ToastContext';

import type { AdminAuditLogItem } from '../types';
import type { HubId } from '../data/hubs';
import { useHubAuditLogs, auditToUi } from '../data/audit';
import { DateFilter, lastDaysRange, type DateRange } from '../components/common/DateFilter';
import { DataState, LoadMore } from '../components/common/DataState';

export type AdminAuditLog = AdminAuditLogItem;

interface AuditLogsPageProps {
  selectedHubId: string;
  /** Unused: the page loads hubs/{hub}/auditLogs itself. */
  auditLogs?: AdminAuditLogItem[];
}

export default function AuditLogsPage({ selectedHubId }: AuditLogsPageProps) {
  const { showToast } = useToast();
  const [range, setRange] = useState<DateRange>(lastDaysRange(7));
  const logsQuery = useHubAuditLogs(selectedHubId as HubId, range.from, range.to);
  const auditLogs = useMemo(() => logsQuery.data.map(auditToUi), [logsQuery.data]);
  const adminOptions = useMemo(() => {
    const m = new Map<string, string>();
    auditLogs.forEach((l) => m.set(l.adminEmail, `${l.adminName} (${l.adminRole})`));
    return Array.from(m.entries());
  }, [auditLogs]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>('all');
  const [activeAdminFilter, setActiveAdminFilter] = useState<string>('all');
  const [selectedPayloadLog, setSelectedPayloadLog] = useState<AdminAuditLogItem | null>(null);

  // Pagination State
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const hubLabel = selectedHubId === 'bengaluru' ? 'BANGALORE HUB' : 'HOSUR HUB';

  // Filter logs by search, category, admin user, and date
  const filteredLogs = useMemo(() => {
    return auditLogs.filter((log) => {
      // Search Query
      const matchesSearch = log.actionSummary.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            log.adminName.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            log.adminEmail.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            log.targetEntity.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            log.ipAddress.includes(searchQuery);
      if (!matchesSearch) return false;

      // Category Filter
      if (activeCategoryFilter !== 'all' && log.category !== activeCategoryFilter) {
        return false;
      }

      // Admin Email Filter
      if (activeAdminFilter !== 'all' && log.adminEmail !== activeAdminFilter) {
        return false;
      }

      return true;
    });
  }, [auditLogs, searchQuery, activeCategoryFilter, activeAdminFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / (pageSize === 9999 ? filteredLogs.length || 1 : pageSize)));

  const paginatedLogs = useMemo(() => {
    if (pageSize === 9999) return filteredLogs;
    const start = (currentPage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, currentPage, pageSize]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', textAlign: 'left' }}>
      
      {/* Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#00502A', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
            ADMIN SECURITY &amp; SYSTEM AUDIT PORTAL • {hubLabel}
          </div>
          <h2 className="page-heading" style={{ fontFamily: 'var(--font-title)', fontSize: '1.65rem', fontWeight: 700, color: 'var(--text-main)', margin: '2px 0 0 0' }}>
            Admin Activity &amp; Operation History Trail
          </h2>
          <p className="page-sub" style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Historical audit log of administrative user actions, security grants, catalog changes, and doorstep operations.
          </p>
        </div>
      </div>

      {/* 4 Admin Metric Cards */}
      <div className="stat-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
        
        {/* Card 1: TOTAL ADMIN ACTIONS */}
        <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', padding: '1.25rem', border: '1px solid var(--border-color)', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--primary-light, #00502A)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              TOTAL ADMIN ACTIONS
            </span>
            <ShieldCheck size={18} style={{ color: '#0A6B3C' }} />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-main)', fontFamily: 'var(--font-title)', marginTop: '4px' }}>
            {auditLogs.length}
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Recorded administrative operations
          </div>
        </div>

        {/* Card 2: SECURITY & LOGINS */}
        <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', padding: '1.25rem', border: '1px solid var(--border-color)', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#00502A', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              SECURITY &amp; LOGINS
            </span>
            <Key size={18} style={{ color: '#00502A' }} />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-main)', fontFamily: 'var(--font-title)', marginTop: '4px' }}>
            {auditLogs.filter(l => l.category === 'Security & Login').length}
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Admin logins &amp; permission grants
          </div>
        </div>

        {/* Card 3: PRICING & CATALOG EDITS */}
        <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', padding: '1.25rem', border: '1px solid var(--border-color)', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#D97706', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              PRICING &amp; CATALOG EDITS
            </span>
            <Settings size={18} style={{ color: '#D97706' }} />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-main)', fontFamily: 'var(--font-title)', marginTop: '4px' }}>
            {auditLogs.filter(l => l.category === 'Catalog & Pricing').length}
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Product price &amp; plan overrides
          </div>
        </div>

        {/* Card 4: FINANCIAL & REFUND LOGS */}
        <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', padding: '1.25rem', border: '1px solid var(--border-color)', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#00502A', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              FINANCIAL &amp; REFUNDS
            </span>
            <FileText size={18} style={{ color: '#00502A' }} />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-main)', fontFamily: 'var(--font-title)', marginTop: '4px' }}>
            {auditLogs.filter(l => l.category === 'Financials & Refunds').length}
          </div>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            Wallet refunds &amp; report exports
          </div>
        </div>

      </div>

      <DataState loading={logsQuery.loading} error={logsQuery.error} onRetry={logsQuery.retry} loadingLabel="Loading audit logs…">
      {/* Filter and Date Bar Toolbar */}
      <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', padding: '1.25rem', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        
        {/* Top Controls Row */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          
          {/* Admin User Filter Dropdown */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserCheck size={16} style={{ color: '#00502A' }} />
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)' }}>Filter Admin User:</span>
            <select
              value={activeAdminFilter}
              onChange={(e) => setActiveAdminFilter(e.target.value)}
              style={{
                padding: '0.4rem 0.85rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-main)',
                color: 'var(--text-main)',
                fontSize: '0.82rem',
                fontWeight: 600,
                outline: 'none'
              }}
            >
              <option value="all">All Admin Users</option>
              {adminOptions.map(([email, label]) => (
                <option key={email} value={email}>{label}</option>
              ))}
            </select>
            <DateFilter value={range} onChange={(r) => { setRange(r); setCurrentPage(1); }} presets={['today', 'yesterday', 'last7', 'last30']} allowRange />
          </div>

          {/* Search Box & Export CSV */}
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: '260px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input 
                type="text"
                placeholder="Search admin, action, or record..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.45rem 0.75rem 0.45rem 30px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-main)',
                  color: 'var(--text-main)',
                  fontSize: '0.82rem',
                  outline: 'none'
                }}
              />
            </div>

            <button
              onClick={() => showToast('Exported admin activity audit logs to CSV', 'info')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: '#00502A',
                color: '#FFFFFF',
                fontSize: '0.82rem',
                fontWeight: 600,
                padding: '0.45rem 1rem',
                borderRadius: '8px',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              <Download size={14} /> Export CSV
            </button>
          </div>

        </div>

        {/* Category Pills Row */}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginRight: '4px' }}>
            Category:
          </span>
          {[
            { id: 'all', label: 'All Categories' },
            { id: 'Security & Login', label: 'Security & Logins' },
            { id: 'Catalog & Pricing', label: 'Catalog & Pricing' },
            { id: 'Hub Operations', label: 'Hub Operations' },
            { id: 'Financials & Refunds', label: 'Financials & Refunds' },
            { id: 'User Roles', label: 'User & Admin Roles' }
          ].map(cat => (
            <button
              key={cat.id}
              onClick={() => setActiveCategoryFilter(cat.id)}
              style={{
                padding: '0.35rem 0.85rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: activeCategoryFilter === cat.id ? '#00502A' : 'var(--bg-main)',
                color: activeCategoryFilter === cat.id ? '#FFFFFF' : 'var(--text-main)',
                fontSize: '0.84rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

      </div>

      {/* Main Admin Audit Logs Table */}
      <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
        <div className="table-container" style={{ border: 'none', borderRadius: '0' }}>
          <table className="admin-table" style={{ width: '100%' }}>
            <thead>
              <tr style={{ backgroundColor: 'var(--bg-main)', textTransform: 'uppercase', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                <th style={{ padding: '0.85rem 1rem' }}>TIMESTAMP</th>
                <th style={{ padding: '0.85rem 1rem' }}>ADMIN OPERATOR</th>
                <th style={{ padding: '0.85rem 1rem' }}>CATEGORY</th>
                <th style={{ padding: '0.85rem 1rem' }}>ACTION DETAILS</th>
                <th style={{ padding: '0.85rem 1rem' }}>TARGET MODULE</th>
                <th style={{ padding: '0.85rem 1rem' }}>PAYLOAD</th>
              </tr>
            </thead>
            <tbody>
              {paginatedLogs.map((log) => (
                <tr key={log.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  
                  {/* TIMESTAMP Column */}
                  <td style={{ padding: '0.85rem 1rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap' }}>
                    {log.timestamp}
                  </td>
                  
                  {/* ADMIN OPERATOR Column */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.85rem' }}>{log.adminName}</span>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{log.adminEmail}</span>
                      <span style={{ fontSize: '0.76rem', fontWeight: 600, color: '#00502A', backgroundColor: '#ECFDF5', padding: '1px 6px', borderRadius: '6px', width: 'fit-content', marginTop: '3px' }}>
                        {log.adminRole}
                      </span>
                    </div>
                  </td>

                  {/* CATEGORY Column */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <span style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: log.category === 'Security & Login' ? '#00502A' : log.category === 'Catalog & Pricing' ? '#D97706' : log.category === 'Financials & Refunds' ? '#00502A' : '#0A6B3C',
                      backgroundColor: log.category === 'Security & Login' ? '#F1F5F9' : log.category === 'Catalog & Pricing' ? '#FEF3C7' : log.category === 'Financials & Refunds' ? '#F1F5F9' : '#ECFDF5',
                      padding: '3px 10px',
                      borderRadius: '10px',
                      whiteSpace: 'nowrap'
                    }}>
                      {log.category}
                    </span>
                  </td>

                  {/* ACTION DETAILS Column */}
                  <td style={{ padding: '0.85rem 1rem', fontSize: '0.82rem', color: 'var(--text-main)', fontWeight: 600, maxWidth: '320px' }}>
                    {log.actionSummary}
                  </td>

                  {/* TARGET MODULE Column */}
                  <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                    {log.targetEntity}
                  </td>

                  {/* PAYLOAD Column */}
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <button
                      onClick={() => setSelectedPayloadLog(log)}
                      style={{
                        padding: '0.35rem 0.65rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color)',
                        backgroundColor: 'var(--bg-main)',
                        color: 'var(--text-main)',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      {'{ }'} Inspect JSON
                    </button>
                  </td>

                </tr>
              ))}
              {paginatedLogs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                    No admin audit logs match your search filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Standardized Pagination Footer */}
        <div style={{
          padding: '0.85rem 1.25rem',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Showing {filteredLogs.length > 0 ? (currentPage - 1) * (pageSize === 9999 ? filteredLogs.length : pageSize) + 1 : 0} to {Math.min(currentPage * (pageSize === 9999 ? filteredLogs.length : pageSize), filteredLogs.length)} of {filteredLogs.length} entries
            </span>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              <span>Show</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                style={{
                  padding: '0.25rem 0.5rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-main)',
                  color: 'var(--text-main)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  outline: 'none'
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={9999}>All</option>
              </select>
              <span>entries</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              style={{
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-main)',
                color: currentPage === 1 ? 'var(--text-muted)' : 'var(--text-main)',
                cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <ChevronLeft size={16} />
            </button>
            <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-main)' }}>
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              style={{
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-main)',
                color: currentPage >= totalPages ? 'var(--text-muted)' : 'var(--text-main)',
                cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <ChevronRight size={16} />
            </button>
          </div>

        </div>

      </div>

      <LoadMore hasMore={logsQuery.hasMore} loading={logsQuery.loadingMore} onClick={logsQuery.loadMore} />
      </DataState>

      {/* JSON Payload Inspection Modal */}
      {selectedPayloadLog && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '20px',
            padding: '1.75rem',
            maxWidth: '520px',
            width: '100%',
            boxShadow: 'var(--shadow-lg)',
            textAlign: 'left'
          }}>
            <h3 style={{ fontFamily: 'var(--font-title)', fontWeight: 700, fontSize: '1.25rem', marginBottom: '0.25rem', color: 'var(--text-main)' }}>
              Audit Log Payload: {selectedPayloadLog.id}
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Executed by {selectedPayloadLog.adminName} ({selectedPayloadLog.adminEmail}) on {selectedPayloadLog.timestamp}.
            </p>

            <pre style={{
              backgroundColor: '#1E293B',
              color: '#38BDF8',
              padding: '1rem',
              borderRadius: '12px',
              fontSize: '0.82rem',
              fontFamily: 'monospace',
              overflowX: 'auto',
              maxHeight: '260px'
            }}>
              {selectedPayloadLog.payloadJson || '{\n  "status": "No additional payload parameter"\n}'}
            </pre>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
              <button 
                onClick={() => setSelectedPayloadLog(null)}
                style={{
                  padding: '0.6rem 1.25rem',
                  borderRadius: '10px',
                  backgroundColor: '#00502A',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer'
                }}
              >
                Close Audit View
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
