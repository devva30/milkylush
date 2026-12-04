import { useState, useMemo, useEffect } from 'react';
import { Search, Printer, X, Download, Edit2, Mail, Phone, CalendarDays } from 'lucide-react';
import { doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useLiveDoc } from '../data/useFirestore';
import type { Order, User, Product, DeliveryAgent } from '../types';
import type { HubId } from '../data/hubs';
import { hubDoc } from '../data/hubs';
import {
  useDeliveriesRange, ensureDeliveries, deliveryToOrder, setDeliveryStatus, reassignDelivery, DB_STATUS, type DeliveryDoc,
} from '../data/deliveries';
import { DateFilter, DELIVERY_PRESETS, recentRange, type DateRange } from '../components/common/DateFilter';
import { DataState, LoadMore } from '../components/common/DataState';
import { logAudit } from '../utils/auditLogger';
import FulfillmentSheetView from '../components/common/FulfillmentSheetView';
import BillModal from '../components/common/BillModal';
import { StatusTabs } from '../components/common/StatusTabs';
import { useDeliveryExtras } from '../data/deliveryExtras';
import { addDays, formatDay, todayKey } from '../data/dates';
import { daysLeftLabel } from '../utils/deliverySummary';

interface OrdersPageProps {
  selectedHubId: string;
  /** Ignored: the page reads hubs/{hubId}/deliveries for the chosen dates. Kept so callers compile. */
  orders?: Order[];
  users?: User[];
  products?: Product[];
  deliveryAgents: DeliveryAgent[];
  targetOrderId?: string | null;
  onOpenAddOrderModal?: () => void;
  onUpdateOrderStatus?: (orderId: string, status: Order['status']) => void;
  onUpdateOrderDriver?: (orderId: string, agentId: string) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onNavigateTab?: (tab: string, targetId?: string) => void;
}

const safeParseDate = (dateStr?: string): Date => {
  if (!dateStr) return new Date('2026-09-09T06:00:00Z');
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) return d;
  try {
    const parts = dateStr.split(',');
    if (parts.length > 0) {
      const dParts = parts[0].trim().split('/');
      if (dParts.length === 3) {
        const m = parseInt(dParts[0], 10) - 1;
        const day = parseInt(dParts[1], 10);
        const y = parseInt(dParts[2], 10);
        return new Date(y, m, day);
      }
    }
  } catch (e) {
    // fallback
  }
  return new Date('2026-09-09T06:00:00Z');
};

type Tab = 'pending' | 'completed' | 'cancelled';
const tabOf = (status: string): Tab =>
  status === 'delivered' ? 'completed' : status === 'cancelled' || status === 'failed' || status === 'skipped' ? 'cancelled' : 'pending';

const control: React.CSSProperties = {
  padding: '0.42rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-color)',
  backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: 600, fontSize: '0.84rem',
};

export default function OrdersPage({
  selectedHubId,
  deliveryAgents = [],
  targetOrderId,
  onOpenAddOrderModal,
  showToast,
  onNavigateTab,
}: OrdersPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [tab, setTab] = useState<Tab>('pending');
  // Within Pending: what has to go out today, tomorrow, or everything still waiting.
  const [when, setWhen] = useState<'today' | 'tomorrow' | 'all'>('today');
  const [typeFilter, setTypeFilter] = useState<'all' | 'subscription' | 'onetime' | 'freesample'>('all');
  const hubId = selectedHubId as HubId;
  const [range, setRange] = useState<DateRange>(recentRange());
  // Every status is loaded, so each tab can show its own count.
  const deliveriesQuery = useDeliveriesRange(hubId, range.from, range.to);
  const { retry: reloadDeliveries } = deliveriesQuery;
  useEffect(() => {
    let alive = true;
    ensureDeliveries(hubId).then((changed) => { if (alive && changed) reloadDeliveries(); });
    return () => { alive = false; };
  }, [hubId]); // eslint-disable-line react-hooks/exhaustive-deps
  const orders = useMemo(() => deliveriesQuery.data.map(deliveryToOrder), [deliveriesQuery.data]);
  const { emails, plans, loading: emailsLoading } = useDeliveryExtras(hubId, deliveriesQuery.data);
  const planOf = (o: Order) => (o.subscriptionId ? plans[o.subscriptionId] : undefined);
  const dayOf = (w: 'today' | 'tomorrow') => (w === 'today' ? todayKey() : addDays(todayKey(), 1));
  const users = useMemo(() => {
    const m = new Map<string, User>();
    deliveriesQuery.data.forEach((d) => m.set(d.customerUid, {
      id: d.customerUid, name: d.customerName, phone: d.customerPhone, email: emails[d.customerUid] || undefined, savedAddresses: [d.addressText],
    } as unknown as User));
    return Array.from(m.values());
  }, [deliveriesQuery.data, emails]);

  const onUpdateOrderStatus = async (id: string, status: Order['status']) => {
    const next = DB_STATUS[status as string];
    if (!next) return;
    try {
      await setDeliveryStatus(hubId, id, next);
      showToast(`${id} -> ${next.replace(/_/g, ' ')}`, 'success');
    } catch (err) {
      showToast(`Could not update: ${(err as Error).message}`, 'error');
    }
  };
  const onUpdateOrderDriver = async (id: string, agentId: string) => {
    const agent = deliveryAgents.find((a) => a.id === agentId);
    try {
      await reassignDelivery(hubId, id, agent ? { uid: agent.id, name: agent.name } : null);
      showToast(agent ? `Assigned ${agent.name}` : 'Rider removed', 'success');
    } catch (err) {
      showToast(`Could not reassign: ${(err as Error).message}`, 'error');
    }
  };
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<Order | null>(null);

  useEffect(() => {
    if (!targetOrderId) return;
    const cleanTarget = targetOrderId.trim().toLowerCase();
    const found = orders.find(o => {
      const oid = o.id.toLowerCase();
      return oid === cleanTarget || cleanTarget.includes(oid) || oid.includes(cleanTarget);
    });
    if (found) {
      setSelectedOrderDetail(found);
    } else {
      getDoc(doc(db, 'hubs', hubId, 'deliveries', targetOrderId)).then((snap) => {
        if (snap.exists()) {
          const orderData = deliveryToOrder({ id: snap.id, ...(snap.data() as DeliveryDoc) });
          setSelectedOrderDetail(orderData);
        }
      }).catch(() => {});
    }
  }, [targetOrderId, orders, hubId]);
  const [cancellationReason, setCancellationReason] = useState('');

  // The order whose bill is open
  const [billOrder, setBillOrder] = useState<Order | null>(null);

  // Edit Address Modal State
  const [editingAddressOrder, setEditingAddressOrder] = useState<Order | null>(null);
  const [editHouseNo, setEditHouseNo] = useState<string>('');
  const [editStreet, setEditStreet] = useState<string>('');
  const [editArea, setEditArea] = useState<string>('');
  const [editCity, setEditCity] = useState<string>('Hosur');
  const [editState, setEditState] = useState<string>('Tamil Nadu');
  const [editPin, setEditPin] = useState<string>('');
  const [isUpdatingAddress, setIsUpdatingAddress] = useState<boolean>(false);

  // Pagination State
  const pageSize = 10;
  const [currentPage, setCurrentPage] = useState<number>(1);

  const isHosur = selectedHubId === 'hosur';
  const hubCodeName = isHosur ? 'hosur' : 'bengaluru';

  const activeOrders = orders;

  const completed = activeOrders.filter((o) => tabOf(o.status as string) === 'completed');
  const cancelled = activeOrders.filter((o) => tabOf(o.status as string) === 'cancelled');
  const pendingCount = activeOrders.length - completed.length - cancelled.length;
  // What the orders in these dates are worth, leaving out the cancelled ones.
  const totalAmount = activeOrders.filter((o) => tabOf(o.status as string) !== 'cancelled')
    .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

  const filteredOrders = useMemo(() => {
    const text = searchQuery.toLowerCase();
    return activeOrders.filter((o) => {
      if (tabOf(o.status as string) !== tab) return false;
      if (tab === 'pending' && when !== 'all' && o.orderDate !== dayOf(when)) return false;
      const u = users.find((usr) => usr.id === o.userId);
      const matchesSearch = [o.id, u?.name, u?.phone, u?.email, o.address, ...(o.items || []).map((i) => i.product?.name)]
        .some((v) => String(v ?? '').toLowerCase().includes(text));
      if (!matchesSearch) return false;

      // Type Filter
      const isSub = o.isSubscriptionDelivery || o.orderType === 'subscription';
      const isFS = (o as any).isFreeSample || o.id.startsWith('FS_');
      if (typeFilter === 'subscription' && !isSub) return false;
      if (typeFilter === 'onetime' && (isSub || isFS)) return false;
      if (typeFilter === 'freesample' && !isFS) return false;
      return true;
    });
  }, [activeOrders, users, searchQuery, tab, when, typeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, currentPage, pageSize]);

  const handleExportCSV = () => {
    if (filteredOrders.length === 0) {
      showToast('No orders available to export.', 'info');
      return;
    }
    const headers = ['Order ID', 'Customer Name', 'Address', 'Products', 'Amount', 'Status', 'Delivery Date', 'Start Date', 'Approx End Date', 'Days Left'];
    const rows = filteredOrders.map((o) => {
      const u = users.find((usr) => usr.id === o.userId);
      const itemsStr = o.items?.map((i) => `${i.product?.name || 'Item'} (x${i.quantity})`).join('; ') || 'Milk';
      return [
        `"${o.id}"`,
        u ? `"${u.name}"` : '"Customer"',
        `"${(o.address || 'Address').replace(/"/g, '""')}"`,
        `"${itemsStr.replace(/"/g, '""')}"`,
        `₹${o.totalAmount}`,
        o.status,
        o.orderDate,
        planOf(o)?.startDate ?? '',
        planOf(o)?.endDate ?? '',
        planOf(o) ? `"${daysLeftLabel(todayKey(), planOf(o)!.endDate)}"` : '',
      ].join(',');
    });
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Order_History_${isHosur ? 'Hosur' : 'Bangalore'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Exported order history to CSV!', 'success');
  };

  const handleTriggerPrintBill = () => {
    window.print();
  };

  // Dedicated Fulfillment Sheet View
  if (selectedOrderDetail) {
    return (
      <FulfillmentSheetView
        order={selectedOrderDetail}
        users={users}
        deliveryHubId={hubId}
        deliveryAgents={deliveryAgents}
        selectedHubId={selectedHubId}
        onClose={() => setSelectedOrderDetail(null)}
        onUpdateOrderStatus={(orderId, status) => {
          onUpdateOrderStatus(orderId, status);
          setSelectedOrderDetail((prev) => prev ? { ...prev, status } : null);
        }}
        onUpdateOrderDriver={(orderId, agentId) => {
          onUpdateOrderDriver(orderId, agentId);
          setSelectedOrderDetail((prev) => prev ? { ...prev, deliveryAgentId: agentId } : null);
        }}
        showToast={showToast}
        onNavigateTab={onNavigateTab}
      />
    );
  }

  // Main Table View
  return (
    <DataState loading={deliveriesQuery.loading} error={deliveriesQuery.error} onRetry={deliveriesQuery.retry} loadingLabel="Loading orders…">
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', textAlign: 'left' }}>
      
      {/* Top boxes */}
      <div className="stat-row dl-cards" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
        {([
          ['Total orders', String(activeOrders.length), '#00502A'],
          ['Completed', String(completed.length), '#0A6B3C'],
          ['Cancelled', String(cancelled.length), '#DC2626'],
          ['Total amount', `₹${totalAmount.toLocaleString('en-IN')}`, '#00502A'],
        ] as const).map(([title, value, colour]) => (
          <div key={title} className={title === 'Total amount' ? 'stat-highlight' : undefined} style={{ backgroundColor: 'var(--bg-card)', borderRadius: '14px', padding: '0.85rem 1.15rem', borderTop: '1px solid var(--border-color)', borderRight: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)', borderLeft: '1px solid var(--border-color)' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{title}</div>
            <div style={{ fontSize: '1.65rem', fontWeight: 700, color: colour, marginTop: '2px', lineHeight: 1.2 }}>{value}</div>
          </div>
        ))}
      </div>

      {deliveriesQuery.hasMore && (
        <div style={{ fontSize: '0.8rem', color: '#B45309' }}>
          The totals cover the {activeOrders.length} orders loaded so far. Press "Load more" at the bottom for the rest of these dates.
        </div>
      )}

      <StatusTabs<Tab>
        active={tab}
        onChange={(v) => { setTab(v); setCurrentPage(1); }}
        tabs={[
          { id: 'pending', label: 'Pending', count: pendingCount },
          { id: 'completed', label: 'Completed', count: completed.length },
          { id: 'cancelled', label: 'Cancelled', count: cancelled.length },
        ]}
      />

      {tab === 'pending' && (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {(['today', 'tomorrow', 'all'] as const).map((w) => {
            const count = activeOrders.filter((o) => tabOf(o.status as string) === 'pending' && (w === 'all' || o.orderDate === dayOf(w))).length;
            const on = when === w;
            return (
              <button
                key={w}
                type="button"
                data-testid={`when-${w}`}
                aria-pressed={on}
                onClick={() => { setWhen(w); setCurrentPage(1); }}
                style={{ ...control, cursor: 'pointer', backgroundColor: on ? '#00502A' : 'var(--bg-card)', color: on ? '#FFFFFF' : 'var(--text-main)', borderColor: on ? '#00502A' : 'var(--border-color)' }}
              >
                {w === 'today' ? `Today · ${formatDay(dayOf(w))}` : w === 'tomorrow' ? `Tomorrow · ${formatDay(dayOf(w))}` : 'All pending'} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', marginRight: 'auto' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search name, phone, email or order"
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            style={{ ...control, fontWeight: 400, paddingLeft: '30px', width: '250px', maxWidth: '100%', outline: 'none' }}
          />
        </div>
        <select aria-label="Order type" data-testid="history-type" value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value as typeof typeFilter); setCurrentPage(1); }} style={control}>
          <option value="all">All types</option>
          <option value="subscription">Subscription</option>
          <option value="onetime">One-time</option>
          <option value="freesample">Free samples</option>
        </select>
        <DateFilter value={range} onChange={(r) => { setRange(r); setCurrentPage(1); }} presets={DELIVERY_PRESETS} allowRange asDropdown />
        <button type="button" onClick={handleExportCSV} style={{ ...control, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
          <Download size={14} /> Export CSV
        </button>
      </div>

      {/* Orders Table */}
      <div>
        <div className="table-container dl-table-wrap" style={{ border: 'none', borderRadius: 0, overflowX: 'auto', backgroundColor: 'transparent' }}>
          <table className="admin-table flat-table subs-table person-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr><th>CUSTOMER</th><th>ADDRESS</th><th>PRODUCTS</th><th>TYPE</th><th>DATE</th><th>STATUS</th><th>ACTIONS</th></tr>
            </thead>
            <tbody>
              {paginatedOrders.map((o) => {
                const u = users.find((usr) => usr.id === o.userId);
                const isSub = o.isSubscriptionDelivery || o.orderType === 'subscription';
                const customerName = u?.name || 'Customer';
                let displayAddress = o.address || o.deliveryAddress || '';
                const isExplicitValid = displayAddress && displayAddress.length > 5 && !displayAddress.startsWith('Doorstep') && !displayAddress.startsWith('Hub Area');
                if (!isExplicitValid && u) {
                  if (u.savedAddresses && u.savedAddresses.length > 0) {
                    const activeIdx = u.activeAddressIndex ?? (u.savedAddresses.length - 1);
                    const activeAddr = u.savedAddresses[activeIdx];
                    if (activeAddr && activeAddr.length > 5) {
                      const isAddrHosur = activeAddr.toLowerCase().includes('hosur') || activeAddr.toLowerCase().includes('tamil nadu') || activeAddr.toLowerCase().includes('tn');
                      if (isHosur === isAddrHosur || u.savedAddresses.length === 1) {
                        displayAddress = activeAddr;
                      }
                    }
                    if (!displayAddress) {
                      const matched = u.savedAddresses.find(a => {
                        const isH = a.toLowerCase().includes('hosur') || a.toLowerCase().includes('tamil nadu') || a.toLowerCase().includes('tn');
                        return isHosur ? isH : !isH;
                      });
                      displayAddress = matched || u.savedAddresses[0];
                    }
                  } else if (u.address && u.address.length > 5) {
                    displayAddress = u.address;
                  }
                }
                if (!displayAddress || displayAddress.startsWith('Doorstep')) {
                  displayAddress = 'Address not available';
                }

                const cleanAddress = displayAddress
                  .split('|')[0]
                  .replace(/\(.*?\)/g, '')
                  .replace(/,,+/g, ',')
                  .replace(/,\s*,/g, ',')
                  .trim();

                const productsText = o.items && o.items.length > 0
                  ? o.items.map((i) => `${i.product?.name || 'Milk Product'} - ${i.product?.unit || '500ml'} (x${i.quantity})`).join(', ')
                  : 'Fresh Dairy Product - 500ml (x1)';

                const isFS = (o as any).isFreeSample || o.id.startsWith('FS_');
                const email = emails[o.userId as string];
                const cell: React.CSSProperties = { verticalAlign: 'top', padding: '0.85rem', fontSize: '0.8rem' };
                const line: React.CSSProperties = { fontSize: '0.76rem', fontWeight: 400, color: 'var(--text-muted)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' };
                const statusColour = tabOf(o.status as string) === 'completed' ? ['#ECFDF5', '#00421F'] : tabOf(o.status as string) === 'cancelled' ? ['#FEF2F2', '#991B1B'] : o.status === 'outForDelivery' ? ['#FFFBEB', '#92400E'] : ['#F1F5F9', '#334155'];

                return (
                  <tr key={o.id}>
                    <td style={{ ...cell, fontSize: '0.86rem', fontWeight: 600, minWidth: '185px' }}>
                      {customerName}
                      <div style={line}><Phone size={12} style={{ flexShrink: 0 }} />{u?.phone || 'No phone'}</div>
                      <div style={line}><Mail size={12} style={{ flexShrink: 0 }} />{email ? email : email === '' ? 'No email' : emailsLoading ? '…' : '—'}</div>
                      {isSub && (() => {
                        const plan = planOf(o);
                        const left = plan ? daysLeftLabel(todayKey(), plan.endDate) : '';
                        const soon = /^(Ended|Ends today|[1-3] days? left)$/.test(left);
                        return (
                          <div style={{ ...line, marginTop: '5px', flexDirection: 'column', alignItems: 'flex-start', gap: '3px' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <CalendarDays size={12} style={{ flexShrink: 0 }} />Start: {plan ? formatDay(plan.startDate) : emailsLoading ? '\u2026' : '\u2014'}
                            </span>
                            {plan && (
                              <>
                                <span style={{ paddingLeft: '18px' }}>Approx. end: {plan.endDate ? formatDay(plan.endDate) : 'not set'}</span>
                                {plan.endDate && (
                                  <span style={{ marginLeft: '18px', padding: '1px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, backgroundColor: soon ? '#FEF3C7' : '#ECFDF5', color: soon ? '#92400E' : '#00421F' }}>
                                    {left}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        );
                      })()}
                      <div className="id-mono" style={{ ...line, fontSize: '0.7rem' }} title={o.id}>{o.id.replace(/^\d{4}-\d{2}-\d{2}_/, '')}</div>
                    </td>
                    <td style={{ ...cell, minWidth: '150px', maxWidth: '220px', lineHeight: 1.5 }}>{cleanAddress}</td>
                    <td style={{ ...cell, minWidth: '140px', maxWidth: '200px' }}>{productsText}</td>
                    <td style={cell}>
                      <span style={{ fontWeight: 600, whiteSpace: 'nowrap', color: isFS ? '#B45309' : isSub ? '#00502A' : 'var(--text-main)' }}>
                        {isFS ? 'Free sample' : isSub ? 'Subscription' : 'One-time'}
                      </span>
                    </td>
                    <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                      {safeParseDate(o.orderDate).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' })}
                    </td>
                    <td style={cell}>
                      <span style={{ backgroundColor: statusColour[0], color: statusColour[1], padding: '3px 9px', borderRadius: '12px', fontSize: '0.74rem', fontWeight: 700, whiteSpace: 'nowrap', textTransform: 'capitalize' }}>
                        {o.status === 'outForDelivery' ? 'Out for delivery' : o.status}
                      </span>
                    </td>
                    <td style={cell}>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => setSelectedOrderDetail(o)} style={{ ...control, fontSize: '0.76rem', padding: '0.3rem 0.65rem', cursor: 'pointer' }}>
                          View
                        </button>
                        <button type="button" onClick={() => setBillOrder(o)} style={{ ...control, fontSize: '0.76rem', padding: '0.3rem 0.65rem', cursor: 'pointer', backgroundColor: '#00502A', color: '#FFFFFF', borderColor: '#00502A', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Printer size={12} /> Bill
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>No {tab} orders {tab === 'pending' && when !== 'all' ? `for ${when}` : 'for these dates and filters'}.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div style={{
          padding: '0.85rem 0',
          borderTop: '1px solid #E5E7EB',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            Showing {filteredOrders.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} to {Math.min(currentPage * pageSize, filteredOrders.length)} of {filteredOrders.length} entries
          </span>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              style={{
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid #D1D5DB',
                backgroundColor: '#FFFFFF',
                color: currentPage === 1 ? '#9CA3AF' : '#111827',
                cursor: currentPage === 1 ? 'not-allowed' : 'pointer'
              }}
            >
              ❮ Prev
            </button>
            <span style={{ fontSize: '0.84rem', fontWeight: 600, color: '#111827' }}>
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              style={{
                padding: '0.3rem 0.6rem',
                borderRadius: '6px',
                border: '1px solid #D1D5DB',
                backgroundColor: '#FFFFFF',
                color: currentPage >= totalPages ? '#9CA3AF' : '#111827',
                cursor: currentPage >= totalPages ? 'not-allowed' : 'pointer'
              }}
            >
              Next ❯
            </button>
          </div>
        </div>
      </div>

      {billOrder && (
        <BillModal order={billOrder} users={users} deliveryAgents={deliveryAgents} selectedHubId={selectedHubId} onClose={() => setBillOrder(null)} />
      )}

      {/* EDIT ADDRESS MODAL */}
      {editingAddressOrder && (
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
          padding: '1rem',
        }}>
          <div style={{
            backgroundColor: 'var(--bg-card)',
            borderRadius: '20px',
            width: '100%',
            maxWidth: '520px',
            padding: '1.5rem',
            border: '1px solid var(--border-color)',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Edit2 size={18} color="#00502A" />
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text-main)' }}>
                  Edit Shipping Address ({editingAddressOrder.id})
                </h3>
              </div>
              <button
                onClick={() => setEditingAddressOrder(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>House / Door No.</label>
                  <input
                    type="text"
                    value={editHouseNo}
                    onChange={(e) => setEditHouseNo(e.target.value)}
                    placeholder="e.g. Flat 302, Door 45"
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '0.85rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Street / Road</label>
                  <input
                    type="text"
                    value={editStreet}
                    onChange={(e) => setEditStreet(e.target.value)}
                    placeholder="e.g. Gandhi Road"
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '0.85rem' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>Area / Locality</label>
                <input
                  type="text"
                  value={editArea}
                  onChange={(e) => setEditArea(e.target.value)}
                  placeholder="e.g. Darga / Electronic City"
                  style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>City</label>
                  <select
                    value={editCity}
                    onChange={(e) => {
                      const newCity = e.target.value;
                      setEditCity(newCity);
                      setEditState(newCity === 'Hosur' ? 'Tamil Nadu' : 'Karnataka');
                    }}
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '0.85rem', fontWeight: 600 }}
                  >
                    <option value="Hosur">Hosur</option>
                    <option value="Bengaluru">Bengaluru</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>State</label>
                  <input
                    type="text"
                    value={editState}
                    onChange={(e) => setEditState(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '0.85rem' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '4px' }}>PIN Code</label>
                  <input
                    type="text"
                    value={editPin}
                    onChange={(e) => setEditPin(e.target.value)}
                    placeholder="e.g. 635109"
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontSize: '0.85rem' }}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '1.5rem' }}>
              <button
                onClick={() => setEditingAddressOrder(null)}
                style={{ padding: '0.5rem 1rem', borderRadius: '8px', border: '1px solid var(--border-color)', backgroundColor: 'transparent', color: 'var(--text-main)', fontWeight: 600, cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (!editingAddressOrder) return;
                  setIsUpdatingAddress(true);
                  try {
                    const formattedAddress = `${editHouseNo ? editHouseNo + ', ' : ''}${editStreet ? editStreet + ', ' : ''}${editArea ? editArea + ', ' : ''}${editCity}, ${editState} - ${editPin}`;
                    await updateDoc(hubDoc(hubId, 'deliveries', editingAddressOrder.id), {
                      addressText: formattedAddress,
                      'address.line1': [editHouseNo, editStreet].filter(Boolean).join(', '),
                      'address.area': editArea,
                      'address.city': editCity,
                      'address.pincode': editPin,
                      updatedAt: serverTimestamp(),
                    });
                    await logAudit({ hubId, category: 'Hub Operations', action: `Edited address of ${editingAddressOrder.id}`, target: `hubs/${hubId}/deliveries/${editingAddressOrder.id}` });
                    showToast(`Updated address for order ${editingAddressOrder.id}! 📍`, 'success');
                    setEditingAddressOrder(null);
                  } catch (err) {
                    showToast(`Error updating address: ${err}`, 'error');
                  } finally {
                    setIsUpdatingAddress(false);
                  }
                }}
                disabled={isUpdatingAddress}
                style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', border: 'none', backgroundColor: '#00502A', color: '#FFFFFF', fontWeight: 600, cursor: 'pointer' }}
              >
                {isUpdatingAddress ? 'Saving...' : 'Update Address'}
              </button>
            </div>
          </div>
        </div>
      )}
      <LoadMore hasMore={deliveriesQuery.hasMore} loading={deliveriesQuery.loadingMore} onClick={deliveriesQuery.loadMore} />
    </div>
    </DataState>
  );
}
