import { useState } from 'react';
import { X, UserPlus, ShieldCheck, Truck, BadgeCheck, MapPin } from 'lucide-react';
import { createRider } from '../../data/staff';
import type { HubId } from '../../data/hubs';

interface DispatchRegisterPartnerModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedHubId: string;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export default function DispatchRegisterPartnerModal({
  isOpen,
  onClose,
  selectedHubId,
  showToast
}: DispatchRegisterPartnerModalProps) {
  const [isSaving, setIsSaving] = useState(false);
  
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formAddress, setFormAddress] = useState('');
  
  // New Vehicle, License, and Recognition Badge Fields
  const [formVehicleNumber, setFormVehicleNumber] = useState('');
  const [formVehicleType, setFormVehicleType] = useState('Electric Scooter');
  const [formLicenseNumber, setFormLicenseNumber] = useState('');
  const [formLicenseValidity, setFormLicenseValidity] = useState('');
  const [formRiderId, setFormRiderId] = useState('Assigned on save (e.g. HSR-RDR-001)');
  const [formBadgeLevel, setFormBadgeLevel] = useState('');
  const [formRecognitionTag, setFormRecognitionTag] = useState('');

  if (!isOpen) return null;

  const getEffectiveHubId = (hubId?: string) => {
    if (!hubId) return 'hub_hosur';
    const lower = hubId.toLowerCase();
    if (lower.includes('bengaluru') || lower.includes('blr') || lower.includes('bangalore')) {
      return 'bengaluru';
    }
    return 'hub_hosur';
  };

  const targetHub = getEffectiveHubId(selectedHubId);
  const hubName = targetHub === 'bengaluru' ? "Bangalore Central Hub (Bengaluru)" : "Hosur Central Hub (Hosur)";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName || !formPhone || !formEmail) {
      showToast("Full Name, Phone Number, and Email Address are required", "error");
      return;
    }
    setIsSaving(true);
    try {
      const { staffCode } = await createRider(selectedHubId as HubId, {
        name: formName, phone: formPhone, email: formEmail, password: formPassword, address: formAddress,
        vehicleNumber: formVehicleNumber, vehicleType: formVehicleType,
        licenseNumber: formLicenseNumber, licenseValidity: formLicenseValidity,
        badgeLevel: formBadgeLevel, recognitionTag: formRecognitionTag,
      });
      showToast(`Delivery Partner "${formName}" registered as ${staffCode}. Share the email and password with the rider.`, "success");
      onClose();
    } catch (error) {
      showToast((error as Error).message, "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)', zIndex: 1000,
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem',
      fontFamily: "var(--font-body)"
    }}>
      <div onClick={(e) => e.stopPropagation()} style={{
        backgroundColor: '#FFFFFF', borderRadius: '18px', padding: '1.5rem',
        width: '100%', maxWidth: '540px', maxHeight: '90vh', overflowY: 'auto', textAlign: 'left', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)'
      }}>
        
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h3 style={{ fontSize: '1.35rem', fontWeight: 700, color: '#111827', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={20} style={{ color: '#003A1E' }} /> Register Delivery Partner
          </h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
            <X size={20} />
          </button>
        </div>

        {/* Auto Hub Banner */}
        <div style={{ padding: '0.65rem 1rem', borderRadius: '10px', backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0', color: '#00502A', fontSize: '0.8rem', fontWeight: 600, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <MapPin size={16} /> Auto-assigned to logged admin hub: <span>{hubName}</span>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>Rider ID Code *</label>
              <input
                type="text"
                value={formRiderId}
                onChange={(e) => setFormRiderId(e.target.value)}
                required
                style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', marginTop: '4px', outline: 'none', fontWeight: 600, color: '#003A1E' }}
              />
            </div>
            <div>
              <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>Partner Full Name *</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Ramesh Kumar"
                required
                style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', marginTop: '4px', outline: 'none' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>Mobile Phone Number *</label>
              <input
                type="text"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="e.g. 9876543210"
                required
                style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', marginTop: '4px', outline: 'none' }}
              />
            </div>
            <div>
              <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>Email (Login ID) *</label>
              <input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="ramesh@milkylush.com"
                required
                style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', marginTop: '4px', outline: 'none' }}
              />
            </div>
          </div>

          <div>
            <label style={{ fontWeight: 600, fontSize: '0.82rem', color: '#334155' }}>App Password *</label>
            <input
              type="text"
              value={formPassword}
              onChange={(e) => setFormPassword(e.target.value)}
              placeholder="delivery123"
              required
              style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.85rem', marginTop: '4px', outline: 'none' }}
            />
          </div>

          {/* VEHICLE & IDENTITY DOCUMENTS SECTION */}
          <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '0.85rem', marginTop: '0.2rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#003A1E', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '0.65rem' }}>
              <Truck size={16} /> Vehicle & Driving License Registration
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Vehicle Registration No.</label>
                <input
                  type="text"
                  value={formVehicleNumber}
                  onChange={(e) => setFormVehicleNumber(e.target.value)}
                  placeholder="TN 29 AB 4521"
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', outline: 'none' }}
                />
              </div>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Vehicle Type</label>
                <select
                  value={formVehicleType}
                  onChange={(e) => setFormVehicleType(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', backgroundColor: '#FFFFFF', outline: 'none' }}
                >
                  <option value="Electric Scooter">Electric Scooter</option>
                  <option value="Delivery Bike">Delivery Bike</option>
                  <option value="EV Mini Van">EV Mini Van</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginTop: '0.65rem' }}>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Driving License No.</label>
                <input
                  type="text"
                  value={formLicenseNumber}
                  onChange={(e) => setFormLicenseNumber(e.target.value)}
                  placeholder="DL-90823411"
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', outline: 'none' }}
                />
              </div>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>License Validity</label>
                <input
                  type="text"
                  value={formLicenseValidity}
                  onChange={(e) => setFormLicenseValidity(e.target.value)}
                  placeholder="Valid till 2030"
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', outline: 'none' }}
                />
              </div>
            </div>
          </div>

          {/* RECOGNITION BADGE SECTION */}
          <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: '0.85rem', marginTop: '0.2rem' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#D97706', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '0.65rem' }}>
              <BadgeCheck size={16} /> Initial Partner Recognition Tier
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Badge Level</label>
                <select
                  value={formBadgeLevel}
                  onChange={(e) => {
                    const lvl = e.target.value;
                    setFormBadgeLevel(lvl);
                    if (lvl === 'Top Performer') setFormRecognitionTag('Top Performer • 100% Bottle Return Rate');
                    else if (lvl === 'Gold Partner') setFormRecognitionTag('Gold Partner • 99% On-Time Drops');
                    else if (lvl === 'Silver Partner') setFormRecognitionTag('Silver Partner • Verified Fleet Rider');
                    else if (lvl === 'Bronze Partner') setFormRecognitionTag('Bronze Partner • Active Rider');
                    else setFormRecognitionTag('Junior Partner • Onboarding Completed');
                  }}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', backgroundColor: '#FFFFFF', outline: 'none' }}
                >
                  <option value="Top Performer">Top Performer (Gold)</option>
                  <option value="Gold Partner">Gold Partner</option>
                  <option value="Silver Partner">Silver Partner</option>
                  <option value="Bronze Partner">Bronze Partner</option>
                  <option value="Junior Partner">Junior Partner</option>
                </select>
              </div>
              <div>
                <label style={{ fontWeight: 600, fontSize: '0.8rem', color: 'var(--text-muted)' }}>Recognition Subtitle Tag</label>
                <input
                  type="text"
                  value={formRecognitionTag}
                  onChange={(e) => setFormRecognitionTag(e.target.value)}
                  placeholder="Top Performer • 100% Bottle Return Rate"
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', marginTop: '4px', outline: 'none' }}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              style={{ flex: 1, padding: '0.65rem', borderRadius: '8px', border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF', cursor: 'pointer', fontWeight: 600 }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              style={{ flex: 1, padding: '0.65rem', borderRadius: '8px', backgroundColor: '#003A1E', color: '#FFFFFF', border: 'none', cursor: 'pointer', fontWeight: 600 }}
            >
              {isSaving ? 'Onboarding...' : 'Onboard Partner'}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
