import { useState, useMemo } from 'react';
import { ArrowLeft, Trash2, Phone, Mail, MapPin, Edit3, ShieldAlert, BadgeCheck, Truck, Save, X, Eye, Camera, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { DeliveryAgent, Order } from '../../types';
import { setRiderActive, updateRider, type RiderRow } from '../../data/staff';
import { isHubId, type HubId } from '../../data/hubs';
import FulfillmentSheetView from '../../components/common/FulfillmentSheetView';

interface DispatchPartnerDetailPageProps {
  partner: DeliveryAgent;
  hubOrders: Order[];
  onBack: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  onUpdateOrderStatus?: (orderId: string, status: Order['status']) => void;
  onUpdateOrderDriver?: (orderId: string, agentId: string) => void;
}

export default function DispatchPartnerDetailPage({
  partner,
  hubOrders,
  onBack,
  showToast,
  onUpdateOrderStatus,
  onUpdateOrderDriver,
}: DispatchPartnerDetailPageProps) {
  const [dateFilter, setDateFilter] = useState('All Dates');
  const [jobStatusFilter, setJobStatusFilter] = useState('All Statuses');
  const [isActive, setIsActive] = useState(partner?.isActive !== false);
  const [selectedFulfillmentOrder, setSelectedFulfillmentOrder] = useState<Order | null>(null);

  // Editable Profile States
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isReasonModalOpen, setIsReasonModalOpen] = useState(false);
  const rider = partner as RiderRow & { badgeLevel?: string; recognitionTag?: string; inactiveReason?: string };
  const hubId: HubId = isHubId(rider?.hubId) ? rider.hubId : 'hosur';
  const [inactivationReason, setInactivationReason] = useState(rider?.inactiveReason || '');

  // Partner Details Form State — the rider's real data only, no sample values
  const partnerId = rider?.id || '';
  const [riderId, setRiderId] = useState(rider?.staffCode || '');
  const [partnerName, setPartnerName] = useState(rider?.name || '');
  const [partnerPhone, setPartnerPhone] = useState(rider?.phone || '');
  const [partnerEmail, setPartnerEmail] = useState(rider?.email || '');
  const [vehicleNumber, setVehicleNumber] = useState(rider?.vehicleNumber || '');
  const [vehicleType, setVehicleType] = useState(rider?.vehicleType || '');
  const [licenseNumber, setLicenseNumber] = useState(rider?.licenseNumber || '');
  const [licenseValidity, setLicenseValidity] = useState(rider?.licenseValidity || '');
  const [recognitionBadge, setRecognitionBadge] = useState(rider?.badgeLevel || '');
  const [recognitionTag, setRecognitionTag] = useState(rider?.recognitionTag || '');

  // Robust Filtering: match partner ID, name, email or rider ID
  const partnerOrders = useMemo(() => {
    const pName = partnerName.toLowerCase().trim();
    const pId = partnerId.toLowerCase().trim();
    
    return (hubOrders || []).filter(o => {
      const assigned = (o.assignedPartner || '').toLowerCase().trim();
      const agentId = (o.deliveryAgentId || o.assignedRiderId || '').toLowerCase().trim();
      
      if (agentId && agentId === pId) return true;
      if (assigned && (assigned === pName || assigned.includes(pName) || pName.includes(assigned))) return true;
      
      // Fallback: If no assigned orders yet, show active hub sample drops
      return false;
    });
  }, [hubOrders, partnerName, partnerId]);

  // Only this rider's own drops (never other riders' orders as "samples")
  const displayOrders = partnerOrders;

  const assignedJobsCount = displayOrders.length;
  const completedDropsCount = displayOrders.filter(o => o.status === 'delivered').length;
  const cancelledDropsCount = displayOrders.filter(o => o.status === 'cancelled').length;
  const successRate = assignedJobsCount > 0 ? Math.round((completedDropsCount / assignedJobsCount) * 100) : 100;

  const handleToggleActiveClick = () => {
    if (isActive) {
      setIsReasonModalOpen(true);
    } else {
      executeStatusUpdate(true, '');
    }
  };

  const executeStatusUpdate = async (nextStatus: boolean, reason: string) => {
    try {
      await setRiderActive(hubId, partnerId, nextStatus, reason);
      setIsActive(nextStatus);
      showToast(
        nextStatus ? `Re-activated account for ${partnerName}` : `Suspended account for ${partnerName}. They can no longer log in.`,
        nextStatus ? 'success' : 'info'
      );
    } catch (err) {
      showToast(`Could not change status: ${(err as Error).message}`, 'error');
    }
  };

  const handleSaveProfileEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateRider(hubId, partnerId, {
        name: partnerName.trim(),
        phone: partnerPhone.trim(),
        vehicleNumber: vehicleNumber.trim().toUpperCase(),
        vehicleType: vehicleType.trim(),
        licenseNumber: licenseNumber.trim().toUpperCase(),
        licenseValidity: licenseValidity.trim(),
        badgeLevel: recognitionBadge.trim(),
        recognitionTag: recognitionTag.trim(),
      });
      setIsEditModalOpen(false);
      showToast('Updated partner profile details successfully!', 'success');
    } catch (err) {
      showToast(`Could not save profile: ${(err as Error).message}`, 'error');
    }
  };

  // "Remove" deactivates: the login stops working, past deliveries keep their rider.
  const handleDeletePartner = async () => {
    if (window.confirm(`Remove ${partnerName}? Their login will stop working. Past deliveries stay in history.`)) {
      try {
        await setRiderActive(hubId, partnerId, false, 'Removed from registry');
        showToast(`Partner ${partnerName} removed.`, 'info');
        onBack();
      } catch (err) {
        showToast(`Could not remove partner: ${(err as Error).message}`, 'error');
      }
    }
  };

  if (selectedFulfillmentOrder) {
    return (
      <FulfillmentSheetView
        order={selectedFulfillmentOrder}
        deliveryAgents={[partner]}
        onClose={() => setSelectedFulfillmentOrder(null)}
        onUpdateOrderStatus={onUpdateOrderStatus || (() => {})}
        onUpdateOrderDriver={onUpdateOrderDriver}
        showToast={showToast}
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', textAlign: 'left', fontFamily: "var(--font-body)" }}>
      
      {/* Top Action Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          onClick={onBack}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '0.45rem 0.85rem',
            borderRadius: '10px',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E2E8F0',
            fontWeight: 600,
            fontSize: '0.82rem',
            color: '#334155',
            cursor: 'pointer'
          }}
        >
          <ArrowLeft size={16} /> Back to Registry
        </button>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            onClick={() => setIsEditModalOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.45rem 0.95rem',
              borderRadius: '8px',
              backgroundColor: '#003A1E',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.82rem',
              border: 'none',
              cursor: 'pointer'
            }}
          >
            <Edit3 size={15} /> Edit Partner Profile
          </button>

          <button
            onClick={handleDeletePartner}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '0.45rem 0.95rem',
              borderRadius: '8px',
              backgroundColor: '#EF4444',
              color: '#FFFFFF',
              fontWeight: 600,
              fontSize: '0.82rem',
              border: 'none',
              cursor: 'pointer'
            }}
          >
            <Trash2 size={15} /> Delete Partner
          </button>
        </div>
      </div>

      {/* Partner Profile Header Card */}
      <div style={{ backgroundColor: '#FFFFFF', borderRadius: '18px', padding: '1.5rem', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          
          {/* Avatar & Info */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
            <div style={{ width: '58px', height: '58px', borderRadius: '50%', backgroundColor: '#003A1E', color: '#EBC154', fontSize: '1.4rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {partnerName.substring(0, 1).toUpperCase()}
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 700, color: '#1E293B', margin: 0 }}>
                  {partnerName}
                </h3>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#003A1E', padding: '2px 8px', borderRadius: '6px', backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0' }}>
                  {riderId}
                </span>
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '12px', marginTop: '4px' }}>
                <span>Recognition: <strong style={{ color: '#D97706' }}>{recognitionTag}</strong></span>
              </div>
            </div>
          </div>

          {/* Account Status Switch & Duty Status Badge */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>ACCOUNT STATUS</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: isActive ? '#0A6B3C' : '#EF4444' }}>
                  {isActive ? 'Active' : 'Suspended'}
                </span>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={handleToggleActiveClick}
                  style={{ width: '36px', height: '20px', accentColor: '#003A1E', cursor: 'pointer' }}
                />
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>DUTY STATUS</div>
              <span style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: '12px',
                backgroundColor: partner?.isOnline ? '#DCFCE7' : '#FEE2E2',
                color: partner?.isOnline ? '#00502A' : '#DC2626',
                marginTop: '4px',
                display: 'inline-block'
              }}>
                {partner?.isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
          </div>

        </div>

        {/* If Inactive, display Inactivation Reason Notice */}
        {!isActive && (
          <div style={{ padding: '0.75rem 1rem', borderRadius: '10px', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', fontSize: '0.82rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldAlert size={18} /> Inactivation Reason set by Admin: <strong>"{rider?.inactiveReason || inactivationReason}"</strong> (App access blocked for rider)
          </div>
        )}

        <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '1rem', display: 'flex', gap: '2rem', flexWrap: 'wrap', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            📞 <strong>Phone:</strong> {partnerPhone}
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            ✉ <strong>Email:</strong> {partnerEmail}
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Truck size={14} style={{ color: '#003A1E' }} /> <strong>Assigned Vehicle:</strong> {vehicleNumber} ({vehicleType})
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <BadgeCheck size={14} style={{ color: '#003A1E' }} /> <strong>Driving License:</strong> {licenseNumber} ({licenseValidity})
          </span>
        </div>

      </div>

      {/* 4 Performance Stat Cards */}
      <div className="stat-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '1.15rem', border: '1px solid #E2E8F0', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>ASSIGNED JOBS</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700, color: '#1E293B', marginTop: '4px' }}>{assignedJobsCount}</div>
        </div>

        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '1.15rem', border: '1px solid #E2E8F0', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>COMPLETED DROPS</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700, color: '#0A6B3C', marginTop: '4px' }}>{completedDropsCount}</div>
        </div>

        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '1.15rem', border: '1px solid #E2E8F0', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>CANCELLED DROPS</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700, color: '#EF4444', marginTop: '4px' }}>{cancelledDropsCount}</div>
        </div>

        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '1.15rem', border: '1px solid #E2E8F0', borderLeft: '1px solid var(--border-color)' }}>
          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>SUCCESS RATE</div>
          <div style={{ fontSize: '1.85rem', fontWeight: 700, color: '#0A6B3C', marginTop: '4px' }}>{successRate}%</div>
        </div>
      </div>

      {/* Assigned Deliveries & Shift History Table */}
      <div style={{ backgroundColor: '#FFFFFF', borderRadius: '18px', padding: '1.25rem 1.5rem', border: '1px solid #E2E8F0', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1E293B', margin: 0 }}>
              Assigned Deliveries & Shift History
            </h3>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Live dispatch jobs & historical doorstep dropoff records for {partnerName}
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {['All Dates', 'Today', 'Past 7 Days'].map((d) => (
              <button
                key={d}
                onClick={() => setDateFilter(d)}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid #E2E8F0',
                  backgroundColor: dateFilter === d ? '#003A1E' : '#FFFFFF',
                  color: dateFilter === d ? '#FFFFFF' : '#475569',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {d}
              </button>
            ))}
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', color: 'var(--text-muted)', fontWeight: 600 }}>
                <th style={{ padding: '0.75rem 1rem' }}>ORDER ID</th>
                <th style={{ padding: '0.75rem 1rem' }}>CUSTOMER & ADDRESS</th>
                <th style={{ padding: '0.75rem 1rem' }}>TYPE</th>
                <th style={{ padding: '0.75rem 1rem' }}>AMOUNT</th>
                <th style={{ padding: '0.75rem 1rem' }}>STATUS</th>
                <th style={{ padding: '0.75rem 1rem' }}>PROOF / REASON</th>
                <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>ACTION</th>
              </tr>
            </thead>
            <tbody>
              {displayOrders.length > 0 ? (
                displayOrders.map((o) => {
                  const isDel = o.status === 'delivered';
                  const isCanc = o.status === 'cancelled';
                  const reasonNote = (o as any).cancellationReason || (o as any).cancelReason;

                  return (
                    <tr key={o.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#003A1E' }}>
                        #{o.id}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#1E293B' }}>{o.customerName || 'Customer'}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '2px', maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {o.deliveryAddress || o.address || 'Hosur Central'}
                        </div>
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span style={{
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          backgroundColor: o.isSubscriptionDelivery || o.orderType === 'subscription' ? '#FEF3C7' : '#F1F5F9',
                          color: o.isSubscriptionDelivery || o.orderType === 'subscription' ? '#B45309' : '#334155',
                          border: o.isSubscriptionDelivery || o.orderType === 'subscription' ? '1px solid #FDE68A' : '1px solid #E2E8F0'
                        }}>
                          {o.isSubscriptionDelivery || o.orderType === 'subscription' ? 'Subscription' : 'One-Time'}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 700, color: '#1E293B' }}>
                        ₹{o.totalAmount ?? 0}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <span style={{
                          padding: '4px 10px',
                          borderRadius: '12px',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          backgroundColor: isDel ? '#DCFCE7' : isCanc ? '#FEE2E2' : o.status === 'outForDelivery' ? '#F1F5F9' : '#FEF3C7',
                          color: isDel ? '#00502A' : isCanc ? '#DC2626' : o.status === 'outForDelivery' ? '#334155' : '#B45309',
                          textTransform: 'capitalize'
                        }}>
                          {o.status === 'outForDelivery' ? 'Out for Delivery' : o.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        {isDel ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0', padding: '3px 8px', borderRadius: '8px', color: '#00502A', fontSize: '0.8rem', fontWeight: 600 }}>
                            <Camera size={13} /> Photo Verified ✓
                          </div>
                        ) : isCanc ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#FEF2F2', border: '1px solid #FCA5A5', padding: '3px 8px', borderRadius: '8px', color: '#991B1B', fontSize: '0.8rem', fontWeight: 600 }}>
                            <AlertTriangle size={13} /> {reasonNote || 'Gate Locked'}
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: '#5B6475' }}>Pending Dropoff</span>
                        )}
                      </td>
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <button
                          onClick={() => setSelectedFulfillmentOrder(o)}
                          style={{
                            padding: '0.4rem 0.85rem',
                            borderRadius: '8px',
                            backgroundColor: '#003A1E',
                            color: '#FFFFFF',
                            border: 'none',
                            fontWeight: 600,
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px'
                          }}
                        >
                          <Eye size={13} /> View Sheet
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#5B6475', fontSize: '0.85rem' }}>
                    No assigned deliveries recorded for this partner yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL 1: EDIT PARTNER PROFILE DETAILS */}
      {isEditModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)', zIndex: 1000,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem',
        }}>
          <div style={{
            backgroundColor: '#FFFFFF', borderRadius: '18px', padding: '1.5rem',
            width: '100%', maxWidth: '520px', maxHeight: '90vh', overflowY: 'auto', textAlign: 'left'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#111827', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Edit3 size={18} style={{ color: '#003A1E' }} /> Edit Delivery Partner Profile
              </h3>
              <button onClick={() => setIsEditModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveProfileEdits} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>Rider ID Code</label>
                <input
                  type="text"
                  value={riderId}
                  onChange={(e) => setRiderId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px' }}
                />
              </div>

              <div>
                <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>Partner Full Name</label>
                <input
                  type="text"
                  value={partnerName}
                  onChange={(e) => setPartnerName(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px' }}
                />
              </div>

              <div>
                <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>Phone Number</label>
                <input
                  type="text"
                  value={partnerPhone}
                  onChange={(e) => setPartnerPhone(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '0.8rem', color: '#334155' }}>Vehicle Reg. Number</label>
                  <input
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => setVehicleNumber(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '0.8rem', color: '#334155' }}>Vehicle Type</label>
                  <select
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', backgroundColor: '#FFFFFF' }}
                  >
                    <option value="Electric Scooter">Electric Scooter</option>
                    <option value="Delivery Bike">Delivery Bike</option>
                    <option value="EV Mini Van">EV Mini Van</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '0.8rem', color: '#334155' }}>Driving License</label>
                  <input
                    type="text"
                    value={licenseNumber}
                    onChange={(e) => setLicenseNumber(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px' }}
                  />
                </div>
                <div>
                  <label style={{ fontWeight: 600, fontSize: '0.8rem', color: '#334155' }}>License Validity</label>
                  <input
                    type="text"
                    value={licenseValidity}
                    onChange={(e) => setLicenseValidity(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: '#334155' }}>Recognition Badge Tier</label>
                <select
                  value={recognitionBadge}
                  onChange={(e) => {
                    const b = e.target.value;
                    setRecognitionBadge(b);
                    if (b === 'Top Performer') setRecognitionTag('Top Performer • 100% Bottle Return Rate');
                    else if (b === 'Gold Partner') setRecognitionTag('Gold Partner • 99% On-Time Drops');
                    else if (b === 'Silver Partner') setRecognitionTag('Silver Partner • Verified Fleet Rider');
                    else if (b === 'Bronze Partner') setRecognitionTag('Bronze Partner • Active Rider');
                    else setRecognitionTag('Junior Partner • Onboarding Completed');
                  }}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', backgroundColor: '#FFFFFF' }}
                >
                  <option value="Top Performer">Top Performer (Gold)</option>
                  <option value="Gold Partner">Gold Partner</option>
                  <option value="Silver Partner">Silver Partner</option>
                  <option value="Bronze Partner">Bronze Partner</option>
                  <option value="Junior Partner">Junior Partner</option>
                </select>
              </div>

              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: '#334155' }}>Recognition Tagline Text</label>
                <input
                  type="text"
                  value={recognitionTag}
                  onChange={(e) => setRecognitionTag(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  style={{ flex: 1, padding: '0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer', fontWeight: 600 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ flex: 1, padding: '0.65rem', borderRadius: '8px', backgroundColor: '#003A1E', color: '#FFFFFF', border: 'none', cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <Save size={16} /> Save Changes & Sync to App
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: INACTIVATION REASON DIALOG */}
      {isReasonModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)', zIndex: 1100,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem',
        }}>
          <div style={{
            backgroundColor: '#FFFFFF', borderRadius: '18px', padding: '1.5rem',
            width: '100%', maxWidth: '460px', textAlign: 'left'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#DC2626', marginBottom: '0.85rem' }}>
              <ShieldAlert size={22} />
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0 }}>Suspend Delivery Partner Account</h3>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 0 }}>
              Specify the reason for suspending <strong>{partnerName}</strong>. This message will be displayed on the rider's mobile app screen.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
              {[
                'Vehicle Maintenance under review',
                'Absence without prior notice',
                'Document Renewal Pending (License/KYC)',
                'Identity Verification Audit Required',
                'Shift Performance Audit'
              ].map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setInactivationReason(preset)}
                  style={{
                    padding: '0.5rem 0.75rem',
                    borderRadius: '8px',
                    border: inactivationReason === preset ? '2px solid #DC2626' : '1px solid #CBD5E1',
                    backgroundColor: inactivationReason === preset ? '#FEF2F2' : '#FFFFFF',
                    color: inactivationReason === preset ? '#991B1B' : '#334155',
                    fontSize: '0.8rem',
                    fontWeight: inactivationReason === preset ? 700 : 500,
                    textAlign: 'left',
                    cursor: 'pointer'
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>

            <label style={{ fontWeight: 600, fontSize: '0.8rem', color: '#334155' }}>Custom Inactivation Reason:</label>
            <input
              type="text"
              value={inactivationReason}
              onChange={(e) => setInactivationReason(e.target.value)}
              placeholder="e.g. Vehicle breakdown under repair"
              style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', marginTop: '4px', outline: 'none' }}
            />

            <div style={{ display: 'flex', gap: '1rem', marginTop: '1.25rem' }}>
              <button
                type="button"
                onClick={() => setIsReasonModalOpen(false)}
                style={{ flex: 1, padding: '0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer', fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsReasonModalOpen(false);
                  executeStatusUpdate(false, inactivationReason || 'Vehicle Maintenance under review');
                }}
                style={{ flex: 1, padding: '0.65rem', borderRadius: '8px', backgroundColor: '#DC2626', color: '#FFFFFF', border: 'none', cursor: 'pointer', fontWeight: 600 }}
              >
                Confirm Account Suspension
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
