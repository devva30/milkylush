import { useState, useMemo, useEffect } from 'react';
import { closeDay } from '../data/stats';
import { Download, Search, ArrowLeft, ExternalLink, ChevronLeft, ChevronRight, Phone, Mail, CalendarDays, StickyNote } from 'lucide-react';
import type { Order, DeliveryAgent, User, Product } from '../types';
import type { HubId } from '../data/hubs';
import { todayKey, formatDay } from '../data/dates';
import { useDeliveryExtras } from '../data/deliveryExtras';
import { milkTotals, sizeLabel, daysLeftLabel } from '../utils/deliverySummary';
import {
  useDeliveries, generateDeliveries, ensureDeliveries, setDeliveryStatus, reassignDelivery, deliveryToOrder as toOrderRow, DB_STATUS,
} from '../data/deliveries';
import { DateFilter, todayRange, type DateRange } from '../components/common/DateFilter';
import { DataState } from '../components/common/DataState';
import { StatusTabs } from '../components/common/StatusTabs';


import FulfillmentSheetView from '../components/common/FulfillmentSheetView';
import { formatAddressDetails } from '../utils/addressFormatter';

// Status view for the day's list: pending = not yet done, cancelled = not delivered
// (cancelled, failed or skipped).
type StatusView = 'pending' | 'delivered' | 'cancelled';
const statusGroup = (s: string): StatusView =>
  s === 'delivered' ? 'delivered' : (s === 'cancelled' || s === 'failed' || s === 'skipped') ? 'cancelled' : 'pending';

interface TodaysDeliveriesPageProps {
  selectedHubId: string;
  /** Ignored: the page reads hubs/{hubId}/deliveries for the chosen date. Kept so callers compile. */
  orders?: Order[];
  subscriptions?: any[];
  users?: User[];
  products?: Product[];
  deliveryAgents: DeliveryAgent[];
  isLoading?: boolean;
  onOpenAddOrderModal?: () => void;
  onUpdateOrderStatus?: (orderId: string, status: Order['status']) => void;
  onUpdateOrderDriver?: (orderId: string, agentId: string) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onNavigateTab?: (tab: string) => void;
}

export default function TodaysDeliveriesPage({
  selectedHubId,
  products = [],
  deliveryAgents,
  isLoading = false,
  onOpenAddOrderModal,
  showToast,
  onNavigateTab,
}: TodaysDeliveriesPageProps) {
  const [filterType, setFilterType] = useState<string>('all');
  const [driverView, setDriverView] = useState<string>('all');
  const [statusView, setStatusView] = useState<StatusView>('pending');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedFulfillmentOrder, setSelectedFulfillmentOrder] = useState<Order | null>(null);
  const [cancellationReason, setCancellationReason] = useState<string>('');
  const [savingInstruction, setSavingInstruction] = useState<boolean>(false);

  // Pagination & Range state
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  const hubId = selectedHubId as HubId;
  const isHosur = hubId === 'hosur';
  const hubCodeName = hubId;
  const [range, setRange] = useState<DateRange>(todayRange());
  const date = range.from;
  const isToday = date === todayKey();
  const dayLabel = isToday ? 'today' : formatDay(date);
  const deliveriesQuery = useDeliveries(hubId, date);
  useEffect(() => { ensureDeliveries(hubId, date); }, [hubId, date]); // live list shows new drops by itself
  const [generating, setGenerating] = useState(false);

  // Auto-sync drops for today when page is opened so active subscriptions show immediately
  useEffect(() => {
    let active = true;
    if (isToday && !deliveriesQuery.loading) {
      const syncKey = `synced_${hubId}_${date}`;
      if (!sessionStorage.getItem(syncKey)) {
        sessionStorage.setItem(syncKey, 'true');
        generateDeliveries(hubId, date)
          .then((r) => {
            if (active && r.created > 0) {
              showToast(`Synced ${r.created} scheduled drop(s) for active subscriptions`, 'info');
            }
          })
          .catch(() => {});
      }
    }
    return () => { active = false; };
  }, [hubId, date, isToday, deliveriesQuery.loading]);

  // One row per drop, grouped by rider then stop order
  const todayOnlyOrders = useMemo(() => deliveriesQuery.data
    .slice()
    .sort((a, b) => (a.riderName ?? '~').localeCompare(b.riderName ?? '~') || a.stopSeq - b.stopSeq)
    .map(toOrderRow), [deliveriesQuery.data]);

  const extras = useDeliveryExtras(hubId, deliveriesQuery.data);

  // Milk actually going out: cancelled, skipped and failed drops are left out.
  const milk = useMemo(() => milkTotals(
    deliveriesQuery.data
      .filter((d) => d.status !== 'cancelled' && d.status !== 'skipped' && d.status !== 'failed')
      .flatMap((d) => d.items ?? [])
  ), [deliveriesQuery.data]);
  // 1 litre and half litre are always shown, even at zero.
  const milkSizes = Array.from(new Set([1000, 500, ...milk.sizes.map((x) => x.ml)]))
    .sort((a, b) => b - a)
    .map((ml) => ({ ml, count: milk.sizes.find((x) => x.ml === ml)?.count ?? 0 }));

  const detailsOf = (o: Order) => {
    const plan = o.subscriptionId ? extras.plans[o.subscriptionId] : undefined;
    return {
      phone: String((o as any).customerPhone ?? ''),
      email: extras.emails[o.userId as string],
      plan,
      left: plan ? daysLeftLabel(todayKey(), plan.endDate) : '',
    };
  };

  // Customer details travel on each delivery, so no customer list is loaded.
  const users = useMemo(() => {
    const m = new Map<string, User>();
    deliveriesQuery.data.forEach((d) => m.set(d.customerUid, {
      id: d.customerUid, name: d.customerName, phone: d.customerPhone, savedAddresses: [d.addressText], customerId: d.customerId,
    } as unknown as User));
    return Array.from(m.values());
  }, [deliveriesQuery.data]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const r = await generateDeliveries(hubId, date);
      showToast(
        `${formatDay(date)}: ${r.created} new, ${r.refreshed} updated, ${r.skippedNow} now skipped` +
        (r.unassigned ? `. ${r.unassigned} drop(s) have no rider - assign those customers to a route.` : '.'),
        r.unassigned ? 'info' : 'success');
    } catch (err) {
      showToast(`Could not generate deliveries: ${(err as Error).message}`, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const [closing, setClosing] = useState(false);
  const handleCloseDay = async () => {
    if (!window.confirm(`Close ${formatDay(date)}? One-time orders get their delivery result and the day's totals are saved. You can close again later to refresh them.`)) return;
    setClosing(true);
    try {
      const r = await closeDay(hubId, date);
      showToast(`${formatDay(date)} closed: ${r.deliveriesDone}/${r.deliveriesScheduled} delivered, ${r.deliveriesFailed} failed, ${r.ordersUpdated} order(s) updated.`, 'success');
    } catch (err) {
      showToast(`Could not close the day: ${(err as Error).message}`, 'error');
    } finally {
      setClosing(false);
    }
  };

  const handleStatus = async (id: string, status: Order['status']) => {
    const next = DB_STATUS[status as string];
    if (!next) return;
    try {
      await setDeliveryStatus(hubId, id, next);
      showToast(`Delivery ${id} -> ${next.replace(/_/g, ' ')}`, 'success');
    } catch (err) {
      showToast(`Could not update delivery: ${(err as Error).message}`, 'error');
    }
  };

  const handleDriver = async (id: string, agentId: string) => {
    const agent = deliveryAgents.find((a) => a.id === agentId);
    try {
      await reassignDelivery(hubId, id, agent ? { uid: agent.id, name: agent.name } : null);
      showToast(agent ? `Assigned ${agent.name}` : 'Rider removed from this drop', 'success');
    } catch (err) {
      showToast(`Could not reassign: ${(err as Error).message}`, 'error');
    }
  };

  const activeOrdersList = todayOnlyOrders;

  // Compact Header metrics
  const totalTodayCount = activeOrdersList.length;
  const subScheduledCount = activeOrdersList.filter((o) => o.isSubscriptionDelivery || o.orderType === 'subscription').length;
  const oneTimeScheduledCount = activeOrdersList.filter((o) => !o.isSubscriptionDelivery && o.orderType !== 'subscription').length;

  const statusCounts = useMemo(() => {
    const c = { pending: 0, delivered: 0, cancelled: 0 };
    activeOrdersList.forEach((o) => { c[statusGroup(o.status as string)]++; });
    return c;
  }, [activeOrdersList]);

  const filteredOrders = useMemo(() => {
    return activeOrdersList.filter((o) => {
      if (statusGroup(o.status as string) !== statusView) return false;
      const u = users.find((usr) => usr.id === o.userId);
      const { phone, email } = detailsOf(o);
      const matchesSearch =
        phone.includes(searchQuery) ||
        (email || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (u?.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (o.address || '').toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesSearch) return false;

      const isSubscription = o.isSubscriptionDelivery || o.orderType === 'subscription';
      if (filterType === 'subscriptions' && !isSubscription) return false;
      if (filterType === 'onetime' && isSubscription) return false;
      if (driverView === 'assigned' && !o.deliveryAgentId) return false;
      if (driverView === 'unassigned' && o.deliveryAgentId) return false;
      return true;
    });
  }, [activeOrdersList, users, searchQuery, filterType, driverView, statusView, extras]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / (pageSize === 9999 ? filteredOrders.length || 1 : pageSize)));
  
  const paginatedOrders = useMemo(() => {
    if (pageSize === 9999) return filteredOrders;
    const start = (currentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, currentPage, pageSize]);

  const handleExportCSV = () => {
    if (filteredOrders.length === 0) {
      showToast('No orders to export.', 'info');
      return;
    }
    const headers = ['Order ID', 'Customer Name', 'Phone', 'Email', 'Start Date', 'End Date', 'Days Left', 'Delivery Address', 'Products', 'Order Type', 'Driver Assigned', 'Status', 'Amount'];
    const rows = filteredOrders.map((o) => {
      const u = users.find((usr) => usr.id === o.userId);
      const agent = deliveryAgents.find((a) => a.id === o.deliveryAgentId);
      const prods = o.items?.map((i) => `${i.product?.name || 'Item'} (x${i.quantity})`).join('; ') || 'Milk';
      return [
        `"${o.id}"`,
        u ? `"${u.name}"` : '"Customer"',
        `"${detailsOf(o).phone}"`,
        `"${detailsOf(o).email ?? ''}"`,
        `"${detailsOf(o).plan?.startDate ?? ''}"`,
        `"${detailsOf(o).plan?.endDate ?? ''}"`,
        `"${detailsOf(o).left}"`,
        `"${(o.address || u?.savedAddresses?.[0] || 'Hub Area').replace(/"/g, '""')}"`,
        `"${prods.replace(/"/g, '""')}"`,
        o.orderType || 'one-time',
        agent ? `"${agent.name}"` : '"Unassigned"',
        o.status,
        `₹${o.totalAmount}`,
      ].join(',');
    });
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `Today_Deliveries_${isHosur ? 'Hosur' : 'Bangalore'}_${date}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Exported today's delivery schedule manifest to CSV!", 'success');
  };

  if (selectedFulfillmentOrder) {
    return (
      <FulfillmentSheetView
        order={selectedFulfillmentOrder}
        users={users}
        deliveryAgents={deliveryAgents}
        selectedHubId={selectedHubId}
        deliveryHubId={hubId}
        onClose={() => setSelectedFulfillmentOrder(null)}
        onUpdateOrderStatus={(orderId, status) => {
          handleStatus(orderId, status);
          setSelectedFulfillmentOrder((prev) => prev ? { ...prev, status } : null);
        }}
        onUpdateOrderDriver={(orderId, agentId) => {
          handleDriver(orderId, agentId);
          setSelectedFulfillmentOrder((prev) => prev ? { ...prev, deliveryAgentId: agentId } : null);
        }}
        showToast={showToast}
        onNavigateTab={onNavigateTab}
      />
    );
  }

  // Main Pipeline Table View (Smaller Sleek Header Cards + Readonly Status + View Details Action)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', textAlign: 'left' }}>
      
      {/* Date + Generate */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-main)' }}>Deliveries for {formatDay(date)}</span>
          <DateFilter value={range} onChange={(r) => { setRange(r); setCurrentPage(1); }} />
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {date <= todayKey() && (
          <button className="btn-secondary" onClick={handleCloseDay} disabled={closing} style={{ opacity: closing ? 0.7 : 1 }}>
            {closing ? 'Closing…' : `Close day`}
          </button>
        )}
        <button className="btn-primary" onClick={handleGenerate} disabled={generating} style={{ opacity: generating ? 0.7 : 1 }}>
          {generating ? 'Generating…' : `Generate deliveries for ${formatDay(date)}`}
        </button>
        </div>
      </div>

      <DataState loading={deliveriesQuery.loading} error={deliveriesQuery.error} onRetry={deliveriesQuery.retry} loadingLabel="Loading deliveries…">

      {/* Top 3 Summary Cards - COMPACT SLEEK SIZE */}
      <div className="stat-row dl-cards" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
        
        {/* Card 1: TODAY'S SCHEDULED DELIVERIES */}
        <div style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)',
          boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            {isToday ? "TODAY'S" : formatDay(date).toUpperCase()} SCHEDULED DELIVERIES
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: 'var(--text-main)', margin: '0.15rem 0 0.05rem 0', fontFamily: 'var(--font-title)', lineHeight: 1.1 }}>
            {totalTodayCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            Total deliveries scheduled for {dayLabel}
          </div>
        </div>

        {/* Card 2: SUBSCRIPTION SCHEDULED */}
        <div style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)',
          boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            SUBSCRIPTION SCHEDULED
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#00502A', margin: '0.15rem 0 0.05rem 0', fontFamily: 'var(--font-title)', lineHeight: 1.1 }}>
            {subScheduledCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            Recurring subscription drops {dayLabel}
          </div>
        </div>

        {/* Card 3: ONE-TIME SCHEDULED */}
        <div style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)',
          boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            ONE-TIME SCHEDULED
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#D97706', margin: '0.15rem 0 0.05rem 0', fontFamily: 'var(--font-title)', lineHeight: 1.1 }}>
            {oneTimeScheduledCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 500 }}>
            Single custom order deliveries today
          </div>
        </div>

        {/* Card 4: MILK GOING OUT */}
        <div data-testid="milk-card" style={{
          backgroundColor: 'var(--bg-card)',
          borderRadius: '14px',
          padding: '0.85rem 1.15rem',
          borderLeft: '1px solid var(--border-color)',
          borderTop: '1px solid var(--border-color)',
          borderRight: '1px solid var(--border-color)',
          borderBottom: '1px solid var(--border-color)',
          boxShadow: '0 2px 6px rgba(0,0,0,0.03)'
        }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            TOTAL MILK {isToday ? 'TODAY' : formatDay(date).toUpperCase()}
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 700, color: '#00502A', margin: '0.15rem 0 0.35rem 0', fontFamily: 'var(--font-title)', lineHeight: 1.1 }}>
            {Number(milk.litres.toFixed(2))} L
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', borderTop: '1px solid var(--border-color)', paddingTop: '0.35rem' }}>
            {milkSizes.map((x) => (
              <div key={x.ml} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', color: 'var(--text-main)' }}>
                <span>{sizeLabel(x.ml)} bottles</span>
                <strong>{x.count}</strong>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* Main Delivery Pipeline Card */}
      <div style={{ padding: 0 }}>

        <div style={{ marginBottom: '0.85rem' }}>
          <StatusTabs<StatusView>
            active={statusView}
            onChange={(v) => { setStatusView(v); setCurrentPage(1); }}
            tabs={[
              { id: 'pending', label: 'Pending', count: statusCounts.pending },
              { id: 'delivered', label: 'Completed', count: statusCounts.delivered },
              { id: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled },
            ]}
          />
        </div>
        
        {/* Header & Filter Bar */}
        <div style={{
          padding: '0.25rem 0 0.85rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.85rem'
        }}>
          <h3 style={{ fontFamily: 'var(--font-title)', fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            Delivery list
            <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-muted)' }}>{filteredOrders.length} shown</span>
          </h3>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search name, phone, email or address"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  padding: '0.45rem 0.75rem 0.45rem 30px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: 'var(--bg-main)',
                  fontSize: '0.84rem',
                  color: 'var(--text-main)',
                  outline: 'none',
                  width: '250px',
                  maxWidth: '100%',
                }}
              />
            </div>

          {([
            {
              id: 'type-filter', label: 'Order type', value: filterType, onChange: (v: string) => setFilterType(v),
              options: [['all', 'All types'], ['subscriptions', 'Subscriptions'], ['onetime', 'One-time']],
            },
            {
              id: 'driver-filter', label: 'Driver', value: driverView, onChange: (v: string) => setDriverView(v),
              options: [['all', 'All drivers'], ['assigned', 'Assigned'], ['unassigned', 'Not assigned']],
            },
          ]).map((f) => (
            <select
              key={f.id}
              data-testid={f.id}
              aria-label={f.label}
              value={f.value}
              onChange={(e) => { f.onChange(e.target.value); setCurrentPage(1); }}
              style={{
                padding: '0.42rem 0.6rem',
                borderRadius: '8px',
                border: f.value === 'all' ? '1px solid var(--border-color)' : '1px solid #00502A',
                backgroundColor: f.value === 'all' ? 'var(--bg-main)' : 'var(--nav-active-bg)',
                color: 'var(--text-main)',
                fontWeight: 600,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              {f.options.map(([value, text]) => (
                <option key={value} value={value}>{text}</option>
              ))}
            </select>
          ))}

            {onOpenAddOrderModal && (
              <button
                onClick={onOpenAddOrderModal}
                style={{
                  padding: '0.38rem 0.75rem',
                  borderRadius: '8px',
                  backgroundColor: '#00502A',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                }}
              >
                + New Delivery
              </button>
            )}

            <button
              onClick={handleExportCSV}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '0.38rem 0.75rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-main)',
                color: 'var(--text-main)',
                fontWeight: 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
              }}
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Table matching Screenshot 1 */}
        <div className="table-container dl-table-wrap" style={{ border: 'none', borderRadius: 0, overflowX: 'auto', backgroundColor: 'transparent' }}>
          <table className="admin-table deliveries-table flat-table person-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--bg-main)' }}>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left' }}>CUSTOMER</th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left' }}>ADDRESS</th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left' }}>PRODUCTS</th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left' }}>TYPE / NO.</th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left' }}>DRIVER</th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'left' }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {paginatedOrders.map((o) => {
                const u = users.find((usr) => usr.id === o.userId);
                const isSub = o.isSubscriptionDelivery || o.orderType === 'subscription';
                const customerName = u?.name || 'Customer';

                let fullAddressText = o.address || o.deliveryAddress || '';
                const isExplicitValid = fullAddressText && fullAddressText.length > 5 && !fullAddressText.startsWith('Doorstep') && !fullAddressText.startsWith('Hub Area');

                if (!isExplicitValid && u) {
                  if (u.savedAddresses && u.savedAddresses.length > 0) {
                    const activeIdx = u.activeAddressIndex ?? (u.savedAddresses.length - 1);
                    const activeAddr = u.savedAddresses[activeIdx];
                    if (activeAddr && activeAddr.length > 5) {
                      const isAddrHosur = activeAddr.toLowerCase().includes('hosur') || activeAddr.toLowerCase().includes('tamil nadu') || activeAddr.toLowerCase().includes('tn');
                      if (isHosur === isAddrHosur || u.savedAddresses.length === 1) {
                        fullAddressText = activeAddr;
                      }
                    }
                    if (!fullAddressText) {
                      const matched = u.savedAddresses.find(a => {
                        const isH = a.toLowerCase().includes('hosur') || a.toLowerCase().includes('tamil nadu') || a.toLowerCase().includes('tn');
                        return isHosur ? isH : !isH;
                      });
                      fullAddressText = matched || u.savedAddresses[0];
                    }
                  } else if (u.address && u.address.length > 5) {
                    fullAddressText = u.address;
                  }
                }
                if (!fullAddressText || fullAddressText.startsWith('Doorstep')) {
                  fullAddressText = 'Address not available';
                }

                const hasGpsInText = fullAddressText.includes('[GPS:');
                const { cleanAddress, hubId: addrHubId } = formatAddressDetails(fullAddressText);

                return (
                  <tr
                    key={o.id}
                    onClick={() => setSelectedFulfillmentOrder(o)}
                    style={{ borderBottom: '1px solid var(--border-color)', cursor: 'pointer' }}
                  >
                    {/* ORDER ID */}
                    {/* Customer Name */}
                    <td style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)', verticalAlign: 'top', padding: '0.85rem 0.85rem', minWidth: '190px' }}>
                      {customerName}
                      {(() => {
                        const { phone, email, plan, left } = detailsOf(o);
                        const line = { fontSize: '0.76rem', fontWeight: 400, color: 'var(--text-muted)', marginTop: '3px', whiteSpace: 'nowrap' as const, display: 'flex', alignItems: 'center', gap: '6px' };
                        const link = { color: 'var(--text-main)', textDecoration: 'none' };
                        const endingSoon = /^(Ended|Ends today|[1-3] days? left)$/.test(left);
                        const waiting = extras.loading ? '…' : '—';
                        return (
                          <>
                            <div style={line}><Phone size={12} style={{ flexShrink: 0 }} />{phone ? <a href={`tel:${phone}`} onClick={(e) => e.stopPropagation()} style={link}>{phone}</a> : 'No phone'}</div>
                            <div style={line}><Mail size={12} style={{ flexShrink: 0 }} />{email ? <a href={`mailto:${email}`} onClick={(e) => e.stopPropagation()} style={link}>{email}</a> : email === '' ? 'No email' : waiting}</div>
                            {isSub && (
                              <div style={{ ...line, marginTop: '6px' }}>
                                <CalendarDays size={12} style={{ flexShrink: 0 }} />
                                <span>Started {plan ? formatDay(plan.startDate) : waiting}</span>
                                {plan && (
                                  <span style={{ padding: '1px 8px', borderRadius: '999px', fontSize: '0.74rem', fontWeight: 600, backgroundColor: endingSoon ? '#FEF3C7' : '#ECFDF5', color: endingSoon ? '#92400E' : '#00421F' }}>
                                    {left}
                                  </span>
                                )}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </td>

                    {/* Delivery Address */}
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-main)', minWidth: '190px', maxWidth: '240px', verticalAlign: 'top', padding: '0.85rem 0.85rem', lineHeight: 1.5 }}>
                      {cleanAddress}
                      {o.deliveryInstructions && (
                        <div style={{ marginTop: '6px', fontSize: '0.76rem', fontWeight: 500, color: '#92400E', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '4px 8px', display: 'flex', gap: '6px', alignItems: 'flex-start' }}>
                          <StickyNote size={12} style={{ flexShrink: 0, marginTop: '3px' }} />
                          <span>{o.deliveryInstructions}</span>
                        </div>
                      )}
                    </td>

                    {/* Products Bulleted List */}
                    <td style={{ verticalAlign: 'top', padding: '0.85rem 0.85rem', fontSize: '0.8rem', minWidth: '140px' }}>
                      {o.items && o.items.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          {o.items.map((it, idx) => (
                            <div key={idx}>
                              <div style={{ color: 'var(--text-main)', fontWeight: 600 }}>{it.product?.name || 'Product'}</div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem', marginTop: '2px' }}>
                                {it.product?.unit ? `${it.product.unit} · ` : ''}<span style={{ whiteSpace: 'nowrap' }}>{`Qty ${it.quantity}`}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>

                    {/* Order Type Badge */}
                    <td style={{ verticalAlign: 'top', padding: '0.85rem 0.85rem' }}>
                      <span
                        style={{
                          backgroundColor: isSub ? '#ECFDF5' : '#FEF3C7',
                          color: isSub ? '#00502A' : '#D97706',
                          border: isSub ? '1px solid #A7F3D0' : '1px solid #FDE68A',
                          padding: '3px 9px',
                          borderRadius: '8px',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                      >
                        {isSub ? 'Subscription' : 'One-Time'}
                      </span>
                      <div className="dl-order-no" title={o.id} style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '3px', whiteSpace: 'nowrap' }}>
                        {o.id.replace(/^\d{4}-\d{2}-\d{2}_/, '')}
                      </div>
                    </td>

                    {/* Driver Assigned Dropdown */}
                    <td style={{ verticalAlign: 'top', padding: '0.85rem 0.85rem' }} onClick={(e) => e.stopPropagation()}>
                      <select
                        value={o.deliveryAgentId || ''}
                        onChange={(e) => {
                          handleDriver(o.id, e.target.value);
                        }}
                        style={{
                          padding: '0.35rem 0.55rem',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-main)',
                          color: 'var(--text-main)',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          outline: 'none',
                          cursor: 'pointer',
                          maxWidth: '200px',
                        }}
                      >
                        <option value="">-- Assign Driver --</option>
                        {deliveryAgents.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.assignedZone || 'Route'})
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* STATUS IS READ-ONLY IN MAIN TABLE (Pill Badge matching Screenshot 1) */}
                    <td style={{ verticalAlign: 'top', padding: '0.85rem 0.85rem' }}>
                      <span
                        style={{
                          backgroundColor: o.status === 'delivered' ? '#ECFDF5' : o.status === 'outForDelivery' ? '#FFFBEB' : ['cancelled', 'skipped', 'failed'].includes(o.status as string) ? '#FEF2F2' : '#F1F5F9',
                          color: o.status === 'delivered' ? '#00421F' : o.status === 'outForDelivery' ? '#92400E' : ['cancelled', 'skipped', 'failed'].includes(o.status as string) ? '#991B1B' : '#334155',
                          border: o.status === 'delivered' ? '1px solid #A7F3D0' : o.status === 'outForDelivery' ? '1px solid #FDE68A' : ['cancelled', 'skipped', 'failed'].includes(o.status as string) ? '1px solid #FECACA' : '1px solid #E2E8F0',
                          whiteSpace: 'nowrap',
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          display: 'inline-block',
                          textTransform: 'capitalize',
                        }}
                      >
                        {({ pending: 'Pending', outForDelivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled', skipped: 'Skipped', failed: 'Failed' } as Record<string, string>)[o.status as string] ?? o.status}
                      </span>
                      <div style={{ marginTop: '8px' }} onClick={(e) => e.stopPropagation()}>
                        <button
                        onClick={() => setSelectedFulfillmentOrder(o)}
                        style={{
                          padding: '0.35rem 0.65rem',
                          borderRadius: '6px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-main)',
                          color: 'var(--text-main)',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        View
                      </button>
                      </div>
                    </td>



                  </tr>
                );
              })}
              {isLoading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '3.5rem 1.5rem' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px' }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        border: '3.5px solid #E5E7EB',
                        borderTop: '3.5px solid #00502A',
                        borderRadius: '50%',
                        animation: 'spinToday 0.8s linear infinite'
                      }} />
                      <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#00502A' }}>
                        Syncing &amp; Fetching Today's Live Deliveries...
                      </div>
                      <style>{`@keyframes spinToday { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
                    </div>
                  </td>
                </tr>
              ) : paginatedOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                    {totalTodayCount === 0
                      ? `No delivery records for ${dayLabel}. If none were generated yet, press "Generate deliveries" above.`
                      : `No ${statusView === 'delivered' ? 'completed' : statusView} deliveries for ${dayLabel} matching the filters.`}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        {/* Pagination & Display Range Footer Bar */}
        <div style={{
          padding: '0.85rem 0',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Showing {filteredOrders.length > 0 ? (currentPage - 1) * (pageSize === 9999 ? filteredOrders.length : pageSize) + 1 : 0} to {Math.min(currentPage * (pageSize === 9999 ? filteredOrders.length : pageSize), filteredOrders.length)} of {filteredOrders.length} entries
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

      </DataState>
    </div>
  );
}
