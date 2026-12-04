// What a delivery doc does not carry: the customer's email and the plan's dates.

import { useEffect, useState } from 'react';
import { doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { hubCol, hubDoc, type HubId } from './hubs';
import { subscriptionEndDate } from './deliveries';

export interface PlanDates {
  startDate: string;
  endDate: string | null;
}

export interface DeliveryExtras {
  loading: boolean;
  /** by customer uid; '' = the customer has no email on file */
  emails: Record<string, string>;
  /** by subscription id */
  plans: Record<string, PlanDates>;
}

export function useDeliveryExtras(hubId: HubId, rows: { sourceType: string; sourceId: string; customerUid: string }[]): DeliveryExtras {
  // Keyed on who is listed, so a status or rider change does not read everything again.
  const uidKey = Array.from(new Set(rows.map((r) => r.customerUid).filter(Boolean))).sort().join(',');
  const subKey = Array.from(new Set(rows.filter((r) => r.sourceType === 'subscription').map((r) => r.sourceId))).sort().join(',');
  const [state, setState] = useState<DeliveryExtras>({ loading: false, emails: {}, plans: {} });

  useEffect(() => {
    let current = true;
    setState((s) => ({ ...s, loading: true }));
    const emails: Record<string, string> = {};
    const plans: Record<string, PlanDates> = {};

    Promise.all([
      ...uidKey.split(',').filter(Boolean).map(async (uid) => {
        try {
          const snap = await getDoc(doc(db, 'users', uid));
          emails[uid] = String(snap.data()?.email ?? '').trim();
        } catch { /* left out: shown as a dash */ }
      }),
      ...subKey.split(',').filter(Boolean).map(async (id) => {
        try {
          const sub = (await getDoc(hubDoc(hubId, 'subscriptions', id))).data() as any;
          if (sub?.startDate) plans[id] = { startDate: sub.startDate, endDate: subscriptionEndDate(sub) };
        } catch { /* left out: shown as a dash */ }
      }),
    ]).then(() => {
      if (current) setState({ loading: false, emails, plans });
    });

    return () => { current = false; };
  }, [hubId, uidKey, subKey]);

  return state;
}

/** Email of each customer uid ('' = none on file). Read once per customer listed. */
export function useCustomerEmails(uids: string[]): { loading: boolean; emails: Record<string, string> } {
  const key = Array.from(new Set(uids.filter(Boolean))).sort().join(',');
  const [state, setState] = useState<{ loading: boolean; emails: Record<string, string> }>({ loading: false, emails: {} });

  useEffect(() => {
    let current = true;
    setState((s) => ({ ...s, loading: true }));
    const emails: Record<string, string> = {};
    Promise.all(key.split(',').filter(Boolean).map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'users', uid));
        emails[uid] = String(snap.data()?.email ?? '').trim();
      } catch { /* left out: shown as a dash */ }
    })).then(() => { if (current) setState({ loading: false, emails }); });
    return () => { current = false; };
  }, [key]);

  return state;
}

export interface OrderDrop {
  status: string;
  riderName: string;
}

/** The delivery made for each one-time order: it has the live status and the driver. */
export function useOrderDrops(hubId: HubId, dropIds: string[]): { loading: boolean; drops: Record<string, OrderDrop> } {
  const key = Array.from(new Set(dropIds)).sort().join(',');
  const [state, setState] = useState<{ loading: boolean; drops: Record<string, OrderDrop> }>({ loading: false, drops: {} });

  useEffect(() => {
    let current = true;
    setState((s) => ({ ...s, loading: true }));
    const drops: Record<string, OrderDrop> = {};
    Promise.all(key.split(',').filter(Boolean).map(async (id) => {
      try {
        const drop = (await getDoc(hubDoc(hubId, 'deliveries', id))).data();
        if (drop) drops[id] = { status: String(drop.status ?? ''), riderName: String(drop.riderName ?? '') };
      } catch { /* left out: the order's own status is shown */ }
    })).then(() => { if (current) setState({ loading: false, drops }); });
    return () => { current = false; };
  }, [hubId, key]);

  return state;
}

export interface ActivePlan extends PlanDates {
  id: string;
  productName: string;
  quantity: number;
  paused: boolean;
}

/** Every running plan of a hub, by customer. One query, so a long list costs little. */
export function useActivePlans(hubId: HubId): { loading: boolean; plans: Record<string, ActivePlan[]> } {
  const [state, setState] = useState<{ loading: boolean; plans: Record<string, ActivePlan[]> }>({ loading: true, plans: {} });

  useEffect(() => {
    let current = true;
    setState({ loading: true, plans: {} });
    getDocs(query(hubCol(hubId, 'subscriptions'), where('status', 'in', ['active', 'paused'])))
      .then((snap) => {
        const plans: Record<string, ActivePlan[]> = {};
        snap.docs.forEach((d) => {
          const sub = d.data() as any;
          if (!sub.customerUid || !sub.startDate) return;
          (plans[sub.customerUid] ||= []).push({
            id: d.id, productName: String(sub.productName ?? 'Plan'), quantity: Number(sub.quantity) || 1,
            paused: sub.status === 'paused', startDate: sub.startDate, endDate: subscriptionEndDate(sub),
          });
        });
        if (current) setState({ loading: false, plans });
      })
      .catch(() => { if (current) setState({ loading: false, plans: {} }); });
    return () => { current = false; };
  }, [hubId]);

  return state;
}
