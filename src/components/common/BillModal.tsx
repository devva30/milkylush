// The printable bill, used by Order History & Bills and by One-Time Orders.
// The amounts and tax lines are exactly as the Orders page has always printed them.

import { doc } from 'firebase/firestore';
import { Printer, X } from 'lucide-react';
import { db } from '../../firebase';
import { useLiveDoc } from '../../data/useFirestore';
import { hubDoc, type HubId } from '../../data/hubs';
import type { DeliveryAgent, Order, User } from '../../types';

interface BillModalProps {
  order: Order;
  users: User[];
  deliveryAgents: DeliveryAgent[];
  selectedHubId: string;
  onClose: () => void;
}

export default function BillModal({ order, users, deliveryAgents, selectedHubId, onClose }: BillModalProps) {
  const hubId = selectedHubId as HubId;
  // Bill header: hub address (Service Areas), GSTIN + phone (hub contact), FSSAI (Mobile Control)
  const hubInfo = useLiveDoc<{ address?: string }>(doc(db, 'hubs', hubId), [hubId]);
  const hubContact = useLiveDoc<{ gstin?: string; phone?: string }>(hubDoc(hubId, 'settings', 'contact'), [hubId]);
  const appConfig = useLiveDoc<{ fssaiNumber?: string; supportEmail?: string }>(doc(db, 'config', 'app'), []);
  const hubCodeName = selectedHubId === 'hosur' ? 'hosur' : 'bengaluru';

  const o = order;
  const u = users.find((usr) => usr.id === o.userId);
  const custName = u?.name || 'Customer';
  const custPhone = u?.phone || 'N/A';
  const custEmail = u?.email || 'N/A';
  const addressText = o.address || u?.savedAddresses?.[0] || 'Address Pending';
  const currentAgent = deliveryAgents.find((a) => a.id === o.deliveryAgentId);

  const subtotalCalc = (o.items || []).reduce((acc, item) => acc + item.quantity * (item.product?.price || 90), 0);
  const cgstCalc = (subtotalCalc * 0.025).toFixed(2);
  const sgstCalc = (subtotalCalc * 0.025).toFixed(2);
  const grandTotalCalc = (subtotalCalc * 1.05).toFixed(1);

  const getItemDisplayName = (item: any) => {
    if (!item?.product?.name || item.product.name.toLowerCase() === 'dummy') {
      return item?.product?.name || 'Item';
    }
    return item.product.name;
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(15, 23, 42, 0.75)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 999999,
      padding: '1.5rem',
      overflowY: 'auto'
    }}>
      <div style={{
        backgroundColor: '#FFFFFF',
        borderRadius: '16px',
        padding: '2rem 2.25rem',
        maxWidth: '680px',
        width: '100%',
        maxHeight: '90vh',
        overflowY: 'auto',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        fontFamily: "var(--font-body)",
        color: '#111827',
        textAlign: 'left',
        margin: 'auto'
      }} id="printable-bill-invoice">
        
        {/* Modal Actions Bar (Hidden on print) */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid #E5E7EB', paddingBottom: '0.85rem' }} className="no-print">
          <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#047857' }}>
            MILKYLUSH OFFICIAL TAX BILL INVOICE
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              onClick={() => window.print()}
              style={{
                padding: '0.5rem 1.25rem',
                borderRadius: '8px',
                backgroundColor: '#047857',
                color: '#FFFFFF',
                border: 'none',
                fontWeight: 600,
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Printer size={16} /> Print Bill / Save PDF
            </button>
            <button
              onClick={onClose}
              style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid #D1D5DB', backgroundColor: '#FFFFFF', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}
            >
              <X size={18} /> Close
            </button>
          </div>
        </div>

        {/* Printable Invoice Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #047857', paddingBottom: '1.25rem', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#047857', margin: 0, letterSpacing: '-0.02em' }}>
              MILKYLUSH DAIRY
            </h1>
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: '#374151', marginTop: '2px' }}>
              MilkyLush Technologies Pvt. Ltd.
            </div>
            <div style={{ fontSize: '0.78rem', color: '#6B7280', marginTop: '2px', lineHeight: '1.4' }}>
              {hubInfo.data?.address || '—'}<br />
              GSTIN: <strong>{hubContact.data?.gstin || 'not set'}</strong> | FSSAI Lic: <strong>{appConfig.data?.fssaiNumber || 'not set'}</strong><br />
              Support: {hubContact.data?.phone || '—'} | www.milkylush.com
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#111827', textTransform: 'uppercase' }}>
              TAX INVOICE
            </div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#047857', marginTop: '4px' }}>
              NO: INV-{o.id}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#6B7280', marginTop: '2px' }}>
              Date: {new Date(o.orderDate || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#6B7280' }}>
              Hub: {hubCodeName}
            </div>
          </div>
        </div>

        {/* Customer & Billing Details */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1.5rem', marginBottom: '1.5rem', backgroundColor: '#F9FAFB', padding: '1rem', borderRadius: '12px', border: '1px solid #E5E7EB' }}>
          <div>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>BILLED &amp; DELIVERED TO:</div>
            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#111827', marginTop: '4px' }}>{custName}</div>
            <div style={{ fontSize: '0.84rem', color: '#4B5563', marginTop: '2px' }}>Mobile: <strong>{custPhone}</strong></div>
            <div style={{ fontSize: '0.84rem', color: '#4B5563' }}>Email: {custEmail}</div>
            <div style={{ fontSize: '0.84rem', color: '#374151', marginTop: '4px', lineHeight: '1.3' }}>Address: {addressText}</div>
          </div>

          <div style={{ borderLeft: '1px solid #E5E7EB', paddingLeft: '1.25rem' }}>
            <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#6B7280', textTransform: 'uppercase' }}>DELIVERY &amp; ORDER INFO:</div>
            <div style={{ fontSize: '0.82rem', color: '#374151', marginTop: '6px' }}>
              Order Type: <strong>{o.orderType === 'subscription' || o.isSubscriptionDelivery ? 'Prepaid Subscription Drop' : 'One-Time Delivery'}</strong>
            </div>
            <div style={{ fontSize: '0.82rem', color: '#374151', marginTop: '4px' }}>
              Fulfillment Rider: <strong>{currentAgent?.name || 'Assigned Express Rider'}</strong>
            </div>
          </div>
        </div>

        {/* Itemized Table */}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '1.5rem', fontSize: '0.82rem' }}>
          <thead>
            <tr style={{ backgroundColor: '#ECFDF5', borderBottom: '2px solid #A7F3D0', color: '#065F46', textAlign: 'left' }}>
              <th style={{ padding: '8px 10px', width: '30px' }}>#</th>
              <th style={{ padding: '8px 10px' }}>ITEMS &amp; SPECIFICATION</th>
              <th style={{ padding: '8px 10px', textAlign: 'center' }}>HSN</th>
              <th style={{ padding: '8px 10px', textAlign: 'center' }}>QTY</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>RATE (₹)</th>
              <th style={{ padding: '8px 10px', textAlign: 'right' }}>TOTAL (₹)</th>
            </tr>
          </thead>
          <tbody>
            {o.items?.map((item, idx) => (
              <tr key={idx} style={{ borderBottom: '1px solid #E5E7EB' }}>
                <td style={{ padding: '10px', fontWeight: 600 }}>{idx + 1}</td>
                <td style={{ padding: '10px' }}>
                  <div style={{ fontWeight: 700, color: '#111827' }}>{getItemDisplayName(item)}</div>
                  <div style={{ fontSize: '0.78rem', color: '#6B7280' }}>{item.product?.unit || '750ml Reusable Glass Bottle'}</div>
                </td>
                <td style={{ padding: '10px', textAlign: 'center', color: '#6B7280' }}>0401</td>
                <td style={{ padding: '10px', textAlign: 'center', fontWeight: 700 }}>{item.quantity}</td>
                <td style={{ padding: '10px', textAlign: 'right' }}>₹{item.product?.price || 90}</td>
                <td style={{ padding: '10px', textAlign: 'right', fontWeight: 700 }}>₹{item.quantity * (item.product?.price || 90)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Invoice Calculations Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '2rem' }}>
          <div style={{ flex: 1, fontSize: '0.8rem', color: '#6B7280', lineHeight: '1.4' }}>
            <div style={{ fontWeight: 700, color: '#111827', marginBottom: '4px' }}>Terms &amp; Bottle Return Policy:</div>
            • Goods once delivered in sealed condition cannot be returned.<br />
            • Please place empty, washed glass bottles outside for next morning collection.<br />
            • This is a computer-generated tax bill invoice, no signature required.
          </div>

          <div style={{ width: '240px', backgroundColor: '#F9FAFB', padding: '0.85rem 1rem', borderRadius: '10px', border: '1px solid #E5E7EB', fontSize: '0.8rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#4B5563', marginBottom: '4px' }}>
              <span>Taxable Subtotal:</span>
              <span>₹{subtotalCalc}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#4B5563', marginBottom: '4px' }}>
              <span>CGST (2.5%):</span>
              <span>₹{cgstCalc}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#4B5563', marginBottom: '4px' }}>
              <span>SGST (2.5%):</span>
              <span>₹{sgstCalc}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#059669', fontWeight: 600, marginBottom: '6px' }}>
              <span>Delivery Charge:</span>
              <span>FREE</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.1rem', fontWeight: 700, color: '#047857', borderTop: '2px solid #047857', paddingTop: '6px' }}>
              <span>Grand Total:</span>
              <span>₹{grandTotalCalc}</span>
            </div>
          </div>
        </div>

        <div style={{ marginTop: '2rem', textAlign: 'center', borderTop: '1px dashed #D1D5DB', paddingTop: '1rem', fontSize: '0.84rem', fontWeight: 600, color: '#047857' }}>
          🌱 Thank you for subscribing to MilkyLush Fresh Glass Bottle Milk Delivery!
        </div>

      </div>
    </div>
  );
}
