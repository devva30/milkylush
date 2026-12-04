import { useState, useMemo } from 'react';
import { CreditCard, Search, Download, CheckCircle2, RefreshCw, ArrowUpRight, ArrowDownLeft } from 'lucide-react';
import type { User, Order } from '../types';
import type { HubId } from '../data/hubs';
import { formatDay, formatDateTime } from '../data/dates';
import { useHubPayments, markPaymentChecked, markPaymentRefunded } from '../data/payments';
import { DateFilter, lastDaysRange, type DateRange } from '../components/common/DateFilter';
import { DataState, LoadMore } from '../components/common/DataState';

interface PaymentsPageProps {
  selectedHubId: string;
  /** Unused: the page loads hubs/{hub}/payments itself. */
  users?: User[];
  orders?: Order[];
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export interface PaymentTransaction {
  id: string;
  orderId?: string;
  customerName: string;
  customerPhone: string;
  date: string;
  time: string;
  amount: number;
  paymentMethod: string;
  type: 'Order Payment' | 'Subscription Payment';
  status: 'SUCCESS' | 'FAILED' | 'REFUNDED';
  reconciled: boolean;
}

export default function PaymentsPage({ selectedHubId, showToast }: PaymentsPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'orders' | 'subscriptions' | 'refunds'>('all');
  const [range, setRange] = useState<DateRange>(lastDaysRange(7));
  const [busyId, setBusyId] = useState<string | null>(null);
  const hubId = selectedHubId as HubId;
  const isHosur = hubId === 'hosur';
  const payments = useHubPayments(hubId, range.from, range.to);

  const METHOD: Record<string, string> = { upi: 'Razorpay UPI', card: 'Razorpay Card', netbanking: 'Online Banking', wallet: 'Razorpay Wallet', free: 'Free (₹0)' };

  // One row per Razorpay payment the customer app recorded
  const liveTransactions: PaymentTransaction[] = useMemo(() => payments.data.map((p) => {
    const when = formatDateTime(p.createdAt);
    const [d, t] = when.includes(', ') ? [when.slice(0, when.lastIndexOf(', ')), when.slice(when.lastIndexOf(', ') + 2)] : [when, ''];
    return {
      id: p.id,
      orderId: p.refId,
      customerName: p.customerId ? `${p.customerName ?? 'Customer'} (${p.customerId})` : (p.customerName ?? 'Customer'),
      customerPhone: p.customerPhone ?? '—',
      date: d,
      time: t,
      amount: p.amount / 100,
      paymentMethod: METHOD[p.method ?? ''] ?? (p.method ? p.method.toUpperCase() : 'Razorpay'),
      type: p.purpose === 'subscription' ? 'Subscription Payment' : 'Order Payment',
      status: p.status === 'refunded' ? 'REFUNDED' : p.status === 'failed' ? 'FAILED' : 'SUCCESS',
      reconciled: !!p.reconciled,
    };
  }), [payments.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Metrics (for the loaded period)
  const totalDeliveredRevenue = liveTransactions.filter(t => t.status === 'SUCCESS').reduce((sum, t) => sum + t.amount, 0);
  const totalSubscriptionPayments = liveTransactions.filter(t => t.status === 'SUCCESS' && t.type === 'Subscription Payment').reduce((sum, t) => sum + t.amount, 0);
  const totalRefunded = liveTransactions.filter(t => t.status === 'REFUNDED').reduce((sum, t) => sum + t.amount, 0);
  const uncheckedCount = liveTransactions.filter(t => !t.reconciled && t.status !== 'FAILED').length;

  const handleChecked = async (id: string, checked: boolean) => {
    setBusyId(id);
    try {
      await markPaymentChecked(hubId, id, checked);
      showToast(checked ? 'Marked as checked against Razorpay.' : 'Check removed.', 'success');
      payments.retry();
    } catch (err) {
      showToast(`Could not update payment: ${(err as Error).message}`, 'error');
    } finally { setBusyId(null); }
  };
  const handleRefunded = async (id: string) => {
    if (!window.confirm(`Mark ${id} as refunded? Do this only after refunding it in the Razorpay dashboard.`)) return;
    setBusyId(id);
    try {
      await markPaymentRefunded(hubId, id);
      showToast('Payment marked refunded.', 'info');
      payments.retry();
    } catch (err) {
      showToast(`Could not update payment: ${(err as Error).message}`, 'error');
    } finally { setBusyId(null); }
  };

  // Filtered List
  const filteredTransactions = useMemo(() => {
    return liveTransactions.filter(t => {
      const matchesSearch =
        t.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.customerPhone.includes(searchQuery) ||
        t.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (t.orderId && t.orderId.toLowerCase().includes(searchQuery.toLowerCase()));
      
      if (!matchesSearch) return false;

      if (filterType === 'orders' && t.type !== 'Order Payment') return false;
      if (filterType === 'subscriptions' && t.type !== 'Subscription Payment') return false;
      if (filterType === 'refunds' && t.status !== 'REFUNDED') return false;

      return true;
    });
  }, [liveTransactions, searchQuery, filterType]);

  const handleExportCSV = () => {
    const headers = ['Razorpay Payment ID', 'Order / Subscription ID', 'Customer Name', 'Phone', 'Date', 'Amount', 'Payment Method', 'Type', 'Status', 'Checked'];
    const rows = filteredTransactions.map(t => [
      `"${t.id}"`,
      `"${t.orderId || '-'}"`,
      `"${t.customerName}"`,
      `"${t.customerPhone}"`,
      `"${t.date} ${t.time}"`,
      t.amount,
      `"${t.paymentMethod}"`,
      `"${t.type}"`,
      t.status,
      t.reconciled ? 'Yes' : 'No'
    ].join(','));

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Payments_${isHosur ? 'Hosur' : 'Bangalore'}_${range.from}_to_${range.to}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Exported Payments Ledger to CSV!', 'success');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', textAlign: 'left' }}>
      
      {/* Header Banner */}
      <div style={{
        backgroundColor: '#ECFDF5',
        borderRadius: '16px',
        padding: '1.25rem 1.5rem',
        border: '1px solid #A7F3D0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '14px',
            backgroundColor: '#00502A',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <CreditCard size={24} />
          </div>
          <div>
            <h2 className="page-heading" style={{ fontFamily: 'var(--font-title)', fontSize: '1.35rem', fontWeight: 700, margin: 0, color: '#064E3B' }}>
              Payments Ledger
            </h2>
            <div className="page-sub" style={{ fontSize: '0.8rem', color: '#00502A', marginTop: '3px' }}>
              Razorpay payments recorded by the customer app for {isHosur ? 'Hosur Hub' : 'Bangalore Hub'}, {formatDay(range.from)} – {formatDay(range.to)}. Check each one against the Razorpay dashboard daily.
            </div>
          </div>
        </div>

        <button
          onClick={handleExportCSV}
          style={{
            padding: '0.45rem 0.95rem',
            borderRadius: '10px',
            backgroundColor: '#FFFFFF',
            color: '#00502A',
            fontWeight: 600,
            fontSize: '0.8rem',
            border: '1px solid #A7F3D0',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px'
          }}
        >
          <Download size={15} /> Export Ledger CSV
        </button>
      </div>

      {/* 4 Metric Summary Cards */}
      <div className="stat-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        
        <div style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            TOTAL REVENUE CASHFLOW
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#00502A', margin: '0.15rem 0 0.05rem 0', fontFamily: 'var(--font-title)' }}>
            ₹{totalDeliveredRevenue.toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            Successful payments in period
          </div>
        </div>

        <div style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            SUBSCRIPTION PAYMENTS
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#00502A', margin: '0.15rem 0 0.05rem 0', fontFamily: 'var(--font-title)' }}>
            ₹{totalSubscriptionPayments.toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            Plans paid in period
          </div>
        </div>

        <div style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            REFUNDED
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#0A6B3C', margin: '0.15rem 0 0.05rem 0', fontFamily: 'var(--font-title)' }}>
            ₹{totalRefunded.toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            Refunded via Razorpay
          </div>
        </div>

        <div style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            TRANSACTIONS RECORDED
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#D97706', margin: '0.15rem 0 0.05rem 0', fontFamily: 'var(--font-title)' }}>
            {liveTransactions.length} Txns
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            {uncheckedCount} not yet checked
          </div>
        </div>

      </div>

      {/* Filter and Search Bar Toolbar */}
      <div className="card-panel" style={{ padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        
        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: 'All Transactions' },
            { id: 'orders', label: 'Order Payments' },
            { id: 'subscriptions', label: 'Subscription Payments' },
            { id: 'refunds', label: 'Refunds' },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterType(f.id as any)}
              style={{
                padding: '0.38rem 0.75rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: filterType === f.id ? '#00502A' : 'var(--bg-main)',
                color: filterType === f.id ? '#FFFFFF' : 'var(--text-main)',
                fontWeight: 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              {f.label}
            </button>
          ))}
          <DateFilter value={range} onChange={setRange} presets={['today', 'yesterday', 'last7', 'last30']} allowRange />
        </div>

        {/* Search Input */}
        <div style={{ position: 'relative', width: '250px' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search customer, transaction ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '0.38rem 0.75rem 0.38rem 28px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              backgroundColor: 'var(--bg-main)',
              fontSize: '0.84rem',
              color: 'var(--text-main)',
              outline: 'none'
            }}
          />
        </div>

      </div>

      {/* Realtime Ledger Table */}
      <DataState loading={payments.loading} error={payments.error} onRetry={payments.retry} loadingLabel="Loading payments…">
      <div style={{ backgroundColor: 'var(--bg-card)', borderRadius: '16px', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
        <div className="table-container" style={{ border: 'none', borderRadius: 0 }}>
          <table className="admin-table" style={{ width: '100%' }}>
            <thead>
              <tr style={{ backgroundColor: 'var(--bg-main)', textTransform: 'uppercase', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                <th style={{ padding: '0.85rem 1rem' }}>TRANSACTION ID</th>
                <th style={{ padding: '0.85rem 1rem' }}>CUSTOMER DETAILS</th>
                <th style={{ padding: '0.85rem 1rem' }}>DATE &amp; TIME</th>
                <th style={{ padding: '0.85rem 1rem' }}>METHOD</th>
                <th style={{ padding: '0.85rem 1rem' }}>CATEGORY</th>
                <th style={{ padding: '0.85rem 1rem' }}>AMOUNT</th>
                <th style={{ padding: '0.85rem 1rem' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {filteredTransactions.map((t) => (
                <tr key={t.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', fontWeight: 600, color: 'var(--text-main)', fontSize: '0.82rem' }}>
                    {t.id}
                  </td>
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.88rem' }}>{t.customerName}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '1px' }}>Ph: {t.customerPhone}</div>
                  </td>
                  <td style={{ padding: '0.85rem 1rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    <div>{t.date}</div>
                    <div style={{ fontSize: '0.78rem' }}>{t.time}</div>
                  </td>
                  <td style={{ padding: '0.85rem 1rem', fontSize: '0.8rem', fontWeight: 600, color: '#00502A' }}>
                    {t.paymentMethod}
                  </td>
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <span style={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: t.type === 'Subscription Payment' ? '#00502A' : '#00502A',
                      backgroundColor: t.type === 'Subscription Payment' ? '#F1F5F9' : '#ECFDF5',
                      padding: '3px 8px',
                      borderRadius: '8px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      {t.type === 'Subscription Payment' ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
                      {t.type}
                    </span>
                  </td>
                  <td style={{ padding: '0.85rem 1rem', fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-main)' }}>
                    ₹{t.amount.toLocaleString('en-IN')}
                  </td>
                  <td style={{ padding: '0.85rem 1rem' }}>
                    <span style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: t.status === 'SUCCESS' ? '#00502A' : t.status === 'FAILED' ? '#DC2626' : '#D97706',
                      backgroundColor: t.status === 'SUCCESS' ? '#ECFDF5' : '#FEF3C7',
                      border: t.status === 'SUCCESS' ? '1px solid #A7F3D0' : '1px solid #FDE68A',
                      padding: '3px 9px',
                      borderRadius: '12px'
                    }}>
                      {t.status}
                    </span>
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                      <button disabled={busyId === t.id} onClick={() => handleChecked(t.id, !t.reconciled)}
                        style={{ fontSize: '0.75rem', fontWeight: 600, padding: '2px 8px', borderRadius: '8px', cursor: 'pointer',
                          border: '1px solid var(--border-color)', backgroundColor: t.reconciled ? '#ECFDF5' : 'var(--bg-main)', color: t.reconciled ? '#00502A' : 'var(--text-muted)' }}>
                        {t.reconciled ? '✓ Checked' : 'Mark checked'}
                      </button>
                      {t.status === 'SUCCESS' && (
                        <button disabled={busyId === t.id} onClick={() => handleRefunded(t.id)}
                          style={{ fontSize: '0.75rem', fontWeight: 600, padding: '2px 8px', borderRadius: '8px', cursor: 'pointer',
                            border: '1px solid #FCA5A5', backgroundColor: '#FEF2F2', color: '#DC2626' }}>
                          Mark refunded
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                    No payment ledger transactions found matching your criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <LoadMore hasMore={payments.hasMore} loading={payments.loadingMore} onClick={payments.loadMore} />
      </DataState>
    </div>
  );
}
