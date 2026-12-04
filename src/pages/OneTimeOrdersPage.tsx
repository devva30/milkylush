import { useMemo, useState } from 'react';
import { orderBy, query } from 'firebase/firestore';
import { CalendarDays, Download, Mail, Phone, Printer, Search, StickyNote, Truck } from 'lucide-react';
import { hubCol, type HubId } from '../data/hubs';
import { usePagedQuery } from '../data/useFirestore';
import { useCustomerEmails, useOrderDrops } from '../data/deliveryExtras';
import { addDays, formatDateTime, formatDay, todayKey } from '../data/dates';
import { DataState, LoadMore } from '../components/common/DataState';
import { StatusTabs } from '../components/common/StatusTabs';
import BillModal from '../components/common/BillModal';
import type { DeliveryAgent, Order, User } from '../types';
import { milkTotals, sizeLabel } from '../utils/deliverySummary';
import { formatAddressDetails } from '../utils/addressFormatter';

interface OneTimeOrdersPageProps {
  selectedHubId: string;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onNavigateTab?: (tab: string, targetId?: string) => void;
}

/** hubs/{hubId}/orders/{HSR-ORD-…}: one doc per one-time order, written by the app or by an admin. */
interface OrderRecord {
  customerUid: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  addressText?: string;
  deliveryInstructions?: string;
  items?: { name: string; unit: string; qty: number; price?: number }[]; // price in paise
  total?: number; // paise
  deliveryDate?: string;
  status: string;
  paymentMethod?: string;
  isFreeSample?: boolean;
  createdAt?: unknown;
}

type State = 'pending' | 'out' | 'delivered' | 'failed' | 'cancelled' | 'unpaid';

const STATE_LABEL: Record<State, string> = {
  pending: 'To deliver', out: 'Out for delivery', delivered: 'Delivered', failed: 'Failed', cancelled: 'Cancelled', unpaid: 'Not paid',
};
const STATE_COLOURS: Record<State, [string, string, string]> = {
  pending: ['#F1F5F9', '#334155', '#E2E8F0'],
  out: ['#FFFBEB', '#92400E', '#FDE68A'],
  delivered: ['#ECFDF5', '#00421F', '#A7F3D0'],
  failed: ['#FEF2F2', '#991B1B', '#FECACA'],
  cancelled: ['#FEF2F2', '#991B1B', '#FECACA'],
  unpaid: ['#F3F4F6', '#4B5563', '#E5E7EB'],
};
type Tab = 'pending' | 'completed' | 'cancelled' | 'unpaid';
const TAB_OF: Record<State, Tab> = {
  pending: 'pending', out: 'pending', delivered: 'completed', failed: 'cancelled', cancelled: 'cancelled', unpaid: 'unpaid',
};
const TAB_NAME: Record<Tab, string> = { pending: 'pending', completed: 'completed', cancelled: 'cancelled or failed', unpaid: 'unpaid' };

const PAYMENT: Record<string, string> = { razorpay: 'Paid online', free: 'Free sample', cod: 'Cash on delivery' };

/** The order stays "placed" until the day is closed, so the delivery says how far it has got. */
function stateOf(orderStatus: string, dropStatus?: string): State {
  if (orderStatus === 'pending_payment') return 'unpaid';
  if (orderStatus === 'cancelled') return 'cancelled';
  const status = orderStatus === 'placed' ? dropStatus : orderStatus;
  if (status === 'delivered') return 'delivered';
  if (status === 'out_for_delivery') return 'out';
  if (status === 'failed') return 'failed';
  if (status === 'cancelled' || status === 'skipped') return 'cancelled';
  return 'pending';
}

const control: React.CSSProperties = {
  padding: '0.42rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-color)',
  backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontWeight: 600, fontSize: '0.84rem',
};

const cardStyle = (colour: string): React.CSSProperties => ({
  backgroundColor: 'var(--bg-card)', borderRadius: '14px', padding: '0.85rem 1.15rem',
  borderTop: '1px solid var(--border-color)', borderRight: '1px solid var(--border-color)',
  borderBottom: '1px solid var(--border-color)', borderLeft: '1px solid var(--border-color)',
});
const cardTitle: React.CSSProperties = {
  fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase',
};

function Card({ title, value, colour }: { title: string; value: number; colour: string }) {
  return (
    <div style={cardStyle(colour)}>
      <div style={cardTitle}>{title}</div>
      <div style={{ fontSize: '1.75rem', fontWeight: 700, color: colour, marginTop: '2px', lineHeight: 1.2 }}>{value}</div>
    </div>
  );
}

export default function OneTimeOrdersPage({ selectedHubId, showToast, onNavigateTab }: OneTimeOrdersPageProps) {
  const hubId = selectedHubId as HubId;
  const orders = usePagedQuery<OrderRecord>(query(hubCol(hubId, 'orders'), orderBy('createdAt', 'desc')), [hubId]);

  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<Tab>('pending');
  const [billFor, setBillFor] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<'all' | 'regular' | 'free'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'tomorrow' | 'yesterday' | 'pick'>('all');
  const [pickedDate, setPickedDate] = useState(todayKey());

  const { emails, loading: emailsLoading } = useCustomerEmails(orders.data.map((o) => o.customerUid));
  const { drops } = useOrderDrops(hubId, orders.data
    .filter((o) => o.deliveryDate && o.status !== 'pending_payment' && o.status !== 'cancelled')
    .map((o) => `${o.deliveryDate}_${o.id}`));

  const rows = useMemo(() => orders.data.map((o) => {
    const dropId = `${o.deliveryDate}_${o.id}`;
    const drop = drops[dropId];
    return {
      ...o,
      dropId: drop ? dropId : null,
      driver: drop?.riderName ?? '',
      state: stateOf(o.status, drop?.status),
      email: emails[o.customerUid],
      address: formatAddressDetails(o.addressText || 'Address not available').cleanAddress,
    };
  }), [orders.data, drops, emails]);

  // The delivery date narrows everything on the page, the totals included.
  const day = dateFilter === 'today' ? todayKey() : dateFilter === 'tomorrow' ? addDays(todayKey(), 1)
    : dateFilter === 'yesterday' ? addDays(todayKey(), -1) : dateFilter === 'pick' ? pickedDate : null;
  const inDay = rows.filter((o) => !day || o.deliveryDate === day);

  // Orders never paid for, and cancelled ones, are shown only when asked for.
  const real = inDay.filter((o) => o.state !== 'unpaid' && o.state !== 'cancelled');

  const milk = milkTotals(real.filter((o) => o.state !== 'failed').flatMap((o) => o.items ?? []));
  const milkSizes = Array.from(new Set([1000, 500, ...milk.sizes.map((x) => x.ml)]))
    .sort((a, b) => b - a)
    .map((ml) => ({ ml, count: milk.sizes.find((x) => x.ml === ml)?.count ?? 0 }));

  const countOf = (s: State) => inDay.filter((o) => o.state === s).length;

  const text = search.trim().toLowerCase();
  const inTab = (t: Tab) => inDay.filter((o) => TAB_OF[o.state] === t);
  const filtered = inTab(tab)
    .filter((o) => (typeFilter === 'all' ? true : typeFilter === 'free' ? !!o.isFreeSample : !o.isFreeSample))
    .filter((o) => !text || [o.id, o.customerName, o.customerPhone, o.email, o.address, ...(o.items ?? []).map((i) => i.name)]
      .some((v) => String(v ?? '').toLowerCase().includes(text)));

  // The bill takes an order in the same shape, and with the same number, as on Order History & Bills.
  const billRow = rows.find((o) => o.id === billFor);
  const bill = billRow && {
    order: {
      id: `${billRow.deliveryDate}_${billRow.id}`, userId: billRow.customerUid, orderDate: billRow.deliveryDate, orderType: 'one-time',
      address: billRow.address, deliveryAgentId: billRow.driver ? 'driver' : '',
      items: (billRow.items ?? []).map((i) => ({ product: { name: i.name, unit: i.unit, price: (i.price ?? 0) / 100 }, quantity: i.qty })),
    } as unknown as Order,
    users: [{ id: billRow.customerUid, name: billRow.customerName, phone: billRow.customerPhone, email: billRow.email || undefined }] as unknown as User[],
    agents: (billRow.driver ? [{ id: 'driver', name: billRow.driver }] : []) as unknown as DeliveryAgent[],
  };

  const exportCsv = () => {
    if (filtered.length === 0) {
      showToast('No orders to export.', 'info');
      return;
    }
    // Text starting with = + - @ would run as a formula in Excel.
    const cell = (v: unknown) => {
      let t = String(v ?? '');
      if (/^[=+\-@]/.test(t)) t = `'${t}`;
      return `"${t.replace(/"/g, '""')}"`;
    };
    const lines = [['Order ID', 'Customer Name', 'Phone', 'Email', 'Address', 'Products', 'Amount (Rs)', 'Payment', 'Ordered On', 'Delivery Date', 'Driver', 'Status'].map(cell).join(',')];
    filtered.forEach((o) => lines.push([
      o.id, o.customerName, o.customerPhone, o.email ?? '', o.address,
      (o.items ?? []).map((i) => `${i.name} ${i.unit} x${i.qty}`).join('; '),
      (o.total ?? 0) / 100, PAYMENT[o.paymentMethod ?? ''] ?? o.paymentMethod ?? '',
      formatDateTime(o.createdAt), o.deliveryDate ? formatDay(o.deliveryDate) : '', o.driver, STATE_LABEL[o.state],
    ].map(cell).join(',')));
    const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `One_Time_Orders_${hubId}_${todayKey()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Exported one-time orders to CSV!', 'success');
  };

  const cellStyle: React.CSSProperties = { verticalAlign: 'top', padding: '0.85rem' };
  const line: React.CSSProperties = { fontSize: '0.78rem', fontWeight: 400, color: 'var(--text-muted)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' };
  const icon = { flexShrink: 0 } as const;

  return (
    <DataState loading={orders.loading} error={orders.error} onRetry={orders.retry} loadingLabel="Loading orders…">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem', textAlign: 'left' }}>

        <div className="stat-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '1rem' }}>
          <Card title="One-time orders" value={real.length} colour="#00502A" />
          <Card title="To deliver" value={countOf('pending') + countOf('out')} colour="#00502A" />
          <Card title="Delivered" value={countOf('delivered')} colour="#0A6B3C" />
          <Card title="Cancelled / failed" value={countOf('cancelled') + countOf('failed')} colour="#DC2626" />
          <div data-testid="orders-milk-card" style={cardStyle('#00502A')}>
            <div style={cardTitle}>Milk · {day ? formatDay(day) : 'all dates'}</div>
            <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#00502A', marginTop: '2px', lineHeight: 1.2 }}>{Number(milk.litres.toFixed(2))} L</div>
            <div style={{ borderTop: '1px solid var(--border-color)', marginTop: '0.35rem', paddingTop: '0.3rem' }}>
              {milkSizes.map((x) => (
                <div key={x.ml} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                  <span>{sizeLabel(x.ml)} bottles</span><strong>{x.count}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        {orders.hasMore && (
          <div style={{ fontSize: '0.8rem', color: '#B45309' }}>
            Showing the newest {orders.data.length} orders. The counts cover only these; press "Load more" at the bottom for older ones.
          </div>
        )}

        <StatusTabs<Tab>
          active={tab}
          onChange={setTab}
          tabs={[
            { id: 'pending', label: 'Pending', count: inTab('pending').length },
            { id: 'completed', label: 'Completed', count: inTab('completed').length },
            { id: 'cancelled', label: 'Cancelled', count: inTab('cancelled').length },
            { id: 'unpaid', label: 'Not paid', count: inTab('unpaid').length },
          ]}
        />

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, marginRight: 'auto', display: 'flex', gap: '8px', alignItems: 'center' }}>
            Order list <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-muted)' }}>{filtered.length} shown</span>
          </h3>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)' }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, email or order"
              style={{ ...control, fontWeight: 400, paddingLeft: '30px', width: '250px', maxWidth: '100%', outline: 'none' }} />
          </div>
          <select data-testid="orders-date" aria-label="Delivery date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value as typeof dateFilter)} style={control}>
            <option value="all">All delivery dates</option>
            <option value="today">Delivery today</option>
            <option value="tomorrow">Delivery tomorrow</option>
            <option value="yesterday">Delivery yesterday</option>
            <option value="pick">Pick a date…</option>
          </select>
          {dateFilter === 'pick' && (
            <input type="date" aria-label="Pick a delivery date" value={pickedDate} onChange={(e) => e.target.value && setPickedDate(e.target.value)} style={control} />
          )}
          <select data-testid="orders-type" aria-label="Order type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)} style={control}>
            <option value="all">All types</option>
            <option value="regular">Without free samples</option>
            <option value="free">Free samples only</option>
          </select>
          <button type="button" onClick={exportCsv} style={{ ...control, display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
            <Download size={14} /> Export CSV
          </button>
        </div>

        <div className="table-container dl-table-wrap" style={{ border: 'none', borderRadius: 0, overflowX: 'auto', backgroundColor: 'transparent' }}>
          <table className="admin-table flat-table subs-table person-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr><th>CUSTOMER</th><th>ADDRESS</th><th>PRODUCTS</th><th>AMOUNT</th><th>DATES</th><th>STATUS</th></tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const [bg, fg, edge] = STATE_COLOURS[o.state];
                return (
                  <tr key={o.id}>
                    <td style={{ ...cellStyle, fontSize: '0.86rem', fontWeight: 600, minWidth: '190px' }}>
                      {o.customerName || 'Customer'}
                      <div style={line}><Phone size={12} style={icon} />{o.customerPhone ? <a href={`tel:${o.customerPhone}`} style={{ color: 'var(--text-main)', textDecoration: 'none' }}>{o.customerPhone}</a> : 'No phone'}</div>
                      <div style={line}><Mail size={12} style={icon} />{o.email ? o.email : o.email === '' ? 'No email' : emailsLoading ? '…' : '—'}</div>
                      <div className="id-mono" style={{ ...line, fontSize: '0.72rem' }}>{o.id}</div>
                    </td>
                    <td style={{ ...cellStyle, fontSize: '0.8rem', minWidth: '170px', maxWidth: '230px', lineHeight: 1.5 }}>
                      {o.address}
                      {o.deliveryInstructions && (
                        <div style={{ marginTop: '5px', fontSize: '0.76rem', color: '#92400E', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '3px 8px', display: 'flex', gap: '6px' }}>
                          <StickyNote size={12} style={{ ...icon, marginTop: '3px' }} /><span>{o.deliveryInstructions}</span>
                        </div>
                      )}
                    </td>
                    <td style={{ ...cellStyle, fontSize: '0.8rem', minWidth: '140px' }}>
                      {(o.items ?? []).map((it, i) => (
                        <div key={i} style={{ marginBottom: '6px' }}>
                          <div style={{ fontWeight: 600 }}>{it.name}</div>
                          <div style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>{it.unit ? `${it.unit} · ` : ''}<span style={{ whiteSpace: 'nowrap' }}>{`Qty ${it.qty}`}</span></div>
                        </div>
                      ))}
                    </td>
                    <td style={{ ...cellStyle, whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700, color: '#00502A', fontSize: '0.88rem' }}>₹{(o.total ?? 0) / 100}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {o.state === 'unpaid' ? 'Payment not done' : o.isFreeSample ? 'Free sample' : PAYMENT[o.paymentMethod ?? ''] ?? o.paymentMethod ?? ''}
                      </div>
                    </td>
                    <td style={cellStyle}>
                      <div style={{ ...line, marginTop: 0, color: 'var(--text-main)', fontWeight: 600 }}><CalendarDays size={12} style={icon} />Deliver {o.deliveryDate ? formatDay(o.deliveryDate) : '—'}</div>
                      <div style={{ ...line, fontSize: '0.72rem' }}>Ordered {formatDateTime(o.createdAt)}</div>
                    </td>
                    <td style={cellStyle}>
                      <span style={{ backgroundColor: bg, color: fg, border: `1px solid ${edge}`, padding: '3px 10px', borderRadius: '12px', fontSize: '0.76rem', fontWeight: 700, whiteSpace: 'nowrap', display: 'inline-block' }}>
                        {STATE_LABEL[o.state]}
                      </span>
                      {o.dropId && (
                        <div style={line}><Truck size={12} style={icon} />{o.driver || 'No driver yet'}</div>
                      )}
                      <div style={{ display: 'flex', gap: '6px', marginTop: '6px' }}>
                        {o.dropId && onNavigateTab && (
                          <button type="button" onClick={() => onNavigateTab('orders', o.dropId!)} style={{ ...control, fontSize: '0.76rem', padding: '0.3rem 0.65rem', cursor: 'pointer' }}>
                            View
                          </button>
                        )}
                        {/* No bill where nothing was paid for: unpaid, cancelled and free samples */}
                        {o.state !== 'unpaid' && o.state !== 'cancelled' && !o.isFreeSample && (
                          <button type="button" onClick={() => setBillFor(o.id)} style={{ ...control, fontSize: '0.76rem', padding: '0.3rem 0.65rem', cursor: 'pointer', backgroundColor: '#00502A', color: '#FFFFFF', borderColor: '#00502A', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Printer size={12} /> Bill
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>No {TAB_NAME[tab]} one-time orders match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {bill && (
          <BillModal order={bill.order} users={bill.users} deliveryAgents={bill.agents} selectedHubId={selectedHubId} onClose={() => setBillFor(null)} />
        )}

        <LoadMore hasMore={orders.hasMore} loading={orders.loadingMore} onClick={orders.loadMore} />
      </div>
    </DataState>
  );
}
