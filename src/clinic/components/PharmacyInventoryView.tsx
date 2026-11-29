import React, { useMemo, useState } from 'react';
import {
  Pill,
  Package,
  Plus,
  Check,
  XCircle,
  AlertTriangle,
  CheckCircle2,
  UserCheck,
  CalendarClock,
  ShieldAlert,
  Sparkles
} from 'lucide-react';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  ClinicInventoryItem,
  ClinicVisit,
  LangMode,
  PrescriptionItem,
  getInventoryExpiryStatus,
  todayDateKey
} from '../types';
import {
  dispenseInventoryStock,
  handleFirestoreError,
  OperationType,
  sendClinicNotification,
  syncQueueDisplay
} from '../firestoreService';

interface PharmacyInventoryViewProps {
  visits: ClinicVisit[];
  inventory: ClinicInventoryItem[];
  currentUserName: string;
  lang: LangMode;
  onOpenAssistant?: (opts: {
    department: 'doctor' | 'lab' | 'pharmacy' | 'injection' | 'card_room' | 'general';
    contextSummary?: string;
    cardNumber?: string;
    visitId?: string;
  }) => void;
}

export function PharmacyInventoryView({
  visits,
  inventory,
  currentUserName,
  lang,
  onOpenAssistant
}: PharmacyInventoryViewProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const today = todayDateKey();

  const [tab, setTab] = useState<'dispense' | 'store'>('dispense');
  const [storeFilter, setStoreFilter] = useState<'all' | 'expiring' | 'low'>('all');
  const [alertMsg, setAlertMsg] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Near-expiry confirmation modal state
  const [expiryConfirmTarget, setExpiryConfirmTarget] = useState<{
    visit: ClinicVisit;
    rx: PrescriptionItem;
    item: ClinicInventoryItem;
    daysRemaining: number;
  } | null>(null);

  // Store Item Form
  const [nameAm, setNameAm] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [category, setCategory] = useState<'medicine' | 'supply' | 'equipment'>('medicine');
  const [unit, setUnit] = useState('Tablets / Strips');
  const [quantity, setQuantity] = useState(50);
  const [minThreshold, setMinThreshold] = useState(10);
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [addingItem, setAddingItem] = useState(false);

  const pharmacyQueue = useMemo(
    () =>
      visits
        .filter((v) => v.date_key === today && v.current_stage === 'pharmacy')
        .sort((a, b) => a.queue_number - b.queue_number),
    [visits, today]
  );

  const outOfStockItems = useMemo(
    () => inventory.filter((i) => Number(i.quantity) <= 0),
    [inventory]
  );
  const lowStockItems = useMemo(
    () =>
      inventory.filter(
        (i) => Number(i.quantity) > 0 && Number(i.quantity) <= Number(i.min_threshold || 5)
      ),
    [inventory]
  );

  const expiredItems = useMemo(
    () =>
      inventory.filter((i) => getInventoryExpiryStatus(i.expiry_date).status === 'expired'),
    [inventory]
  );

  const expiringSoonItems = useMemo(
    () =>
      inventory.filter((i) => getInventoryExpiryStatus(i.expiry_date).status === 'expiring_soon'),
    [inventory]
  );

  const filteredInventory = useMemo(() => {
    if (storeFilter === 'expiring') {
      return inventory.filter((i) => {
        const st = getInventoryExpiryStatus(i.expiry_date).status;
        return st === 'expired' || st === 'expiring_soon';
      });
    }
    if (storeFilter === 'low') {
      return inventory.filter((i) => Number(i.quantity) <= Number(i.min_threshold || 5));
    }
    return inventory;
  }, [inventory, storeFilter]);

  const handleAcceptPharmacy = async (v: ClinicVisit) => {
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        stage_status: 'in_progress',
        updated_at: nowIso
      });
      await syncQueueDisplay(v.id, {
        card_number: v.card_number,
        queue_number: v.queue_number,
        from_stage: 'pharmacy',
        current_stage: 'pharmacy',
        stage_status: 'in_progress',
        assigned_room: t('ፋርማሲ ክፍል', 'Pharmacy'),
        assigned_doctor_name: v.assigned_doctor_name,
        date_key: v.date_key,
        updated_at: nowIso
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    }
  };

  const executeDispenseItem = async (
    v: ClinicVisit,
    rx: PrescriptionItem,
    action: 'given' | 'out_of_stock'
  ) => {
    setBusyKey(`${v.id}_${rx.id}`);
    setAlertMsg(null);
    const nowIso = new Date().toISOString();

    try {
      let finalStatus: PrescriptionItem['dispense_status'] = action;
      if (action === 'given') {
        if (!rx.inventory_item_id) {
          setAlertMsg({
            type: 'warn',
            text: t(
              `"${rx.item_name}" በስቶር ውስጥ አልተመዘገበም — በስቶር የለም!`,
              `"${rx.item_name}" is not registered in the store inventory.`
            )
          });
          setBusyKey(null);
          return;
        }
        const res = await dispenseInventoryStock(
          rx.inventory_item_id,
          Math.max(1, Number(rx.quantity || 1))
        );
        if (!res.success) {
          if (res.reason === 'expired') {
            setAlertMsg({
              type: 'warn',
              text: t(
                `ተከልክሏል! "${rx.item_name}" የአገልግሎት ጊዜው ስላለፈ ለታካሚ መስጠት አይቻልም።`,
                `Blocked: "${rx.item_name}" has EXPIRED and cannot be dispensed.`
              )
            });
            setBusyKey(null);
            return;
          }
          finalStatus = res.reason === 'not_registered' ? 'not_registered' : 'out_of_stock';
          setAlertMsg({
            type: 'warn',
            text: t(
              `"${rx.item_name}" በስቶር ውስጥ አልቋል ወይም በቂ አይደለም (ቀሪ: ${res.remaining})!`,
              `Out of stock / insufficient "${rx.item_name}" in store (remaining: ${res.remaining}).`
            )
          });
        } else {
          if (res.remaining <= 0) {
            setAlertMsg({
              type: 'warn',
              text: t(
                `ተሰጥቷል ✓ — ማሳሰቢያ፡ "${rx.item_name}" አሁን ሙሉ በሙሉ አልቋል (Stock: 0)!`,
                `Dispensed ✓ — Alert: "${rx.item_name}" is now completely OUT OF STOCK (0)!`
              )
            });
            await sendClinicNotification({
              title_am: `መድሀኒት አልቋል: ${rx.item_name}`,
              title_en: `Out of Stock Alert: ${rx.item_name}`,
              message_am: `"${rx.item_name}" ከፋርማሲ ስቶር ሙሉ በሙሉ አልቋል (0 ቀሪ)።`,
              message_en: `"${rx.item_name}" stock reached 0 after dispensing.`,
              type: 'alert',
              target_role: 'Administrator',
              from_department: 'Pharmacy',
              to_department: 'Admin & Doctor',
              card_number: v.card_number,
              visit_id: v.id,
              created_by: currentUserName
            });
          } else {
            setAlertMsg({
              type: 'ok',
              text: t(
                `"${rx.item_name}" ወጪ ሆኖ ተሰጥቷል። ቀሪ ስቶር: ${res.remaining}`,
                `Dispensed "${rx.item_name}". Remaining stock: ${res.remaining}`
              )
            });
          }
        }
      }

      const updatedRx = (v.prescriptions || []).map((item) =>
        item.id === rx.id
          ? {
              ...item,
              dispense_status: finalStatus,
              dispensed_by: currentUserName,
              dispensed_at: nowIso
            }
          : item
      );

      await updateDoc(doc(db, 'clinic_visits', v.id), {
        prescriptions: updatedRx,
        updated_at: nowIso
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDispenseClick = (
    v: ClinicVisit,
    rx: PrescriptionItem,
    invMatch: ClinicInventoryItem | null
  ) => {
    if (invMatch) {
      const exp = getInventoryExpiryStatus(invMatch.expiry_date);
      if (exp.status === 'expired') {
        setAlertMsg({
          type: 'warn',
          text: t(
            `ተከልክሏል! "${invMatch.name_am}" የአገልግሎት ጊዜው (${invMatch.expiry_date}) አልፏል።`,
            `Blocked: "${invMatch.name_en}" expired on ${invMatch.expiry_date} and cannot be dispensed.`
          )
        });
        return;
      }
      if (exp.status === 'expiring_soon' && exp.daysRemaining !== null) {
        setExpiryConfirmTarget({
          visit: v,
          rx,
          item: invMatch,
          daysRemaining: exp.daysRemaining
        });
        return;
      }
    }
    executeDispenseItem(v, rx, 'given');
  };

  const handleCompletePharmacy = async (v: ClinicVisit) => {
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        current_stage: 'completed',
        stage_status: 'completed',
        updated_at: nowIso,
        timeline: [
          ...(v.timeline || []),
          {
            at: nowIso,
            from_stage: 'pharmacy',
            to_stage: 'completed',
            action: 'Pharmacy completed dispensing & discharged patient',
            by: currentUserName
          }
        ]
      });
      await syncQueueDisplay(v.id, {
        card_number: v.card_number,
        queue_number: v.queue_number,
        from_stage: 'pharmacy',
        current_stage: 'completed',
        stage_status: 'completed',
        assigned_room: t('ተጠናቋል', 'Completed'),
        assigned_doctor_name: v.assigned_doctor_name,
        date_key: v.date_key,
        updated_at: nowIso
      });
      await sendClinicNotification({
        title_am: `ፋርማሲ አገልግሎት ተጠናቋል (#${v.card_number})`,
        title_en: `Pharmacy Dispensing Completed (#${v.card_number})`,
        message_am: `${v.patient_name_am} መድሀኒቱን ወስዶ ህክምናውን አጠናቋል።`,
        message_en: `${v.patient_name_en || v.patient_name_am} completed pharmacy dispensing.`,
        type: 'pharmacy',
        target_role: 'CardRoom',
        from_department: 'Pharmacy',
        to_department: 'Completed',
        card_number: v.card_number,
        visit_id: v.id,
        created_by: currentUserName
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    }
  };

  const handleAddStoreItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAm.trim() || !nameEn.trim()) return;
    setAddingItem(true);
    const nowIso = new Date().toISOString();
    try {
      await addDoc(collection(db, 'clinic_inventory'), {
        name_am: nameAm.trim(),
        name_en: nameEn.trim(),
        category,
        unit: unit.trim() || 'pcs',
        quantity: Math.max(0, Number(quantity || 0)),
        min_threshold: Math.max(0, Number(minThreshold || 5)),
        batch_number: batchNumber.trim(),
        expiry_date: expiryDate,
        active: true,
        created_at: nowIso,
        updated_at: nowIso
      });
      setNameAm('');
      setNameEn('');
      setBatchNumber('');
      setExpiryDate('');
      setQuantity(50);
      setAlertMsg({
        type: 'ok',
        text: t('መድሀኒቱ / ማተሪያሉ በስቶር ውስጥ ተመዝግቧል።', 'Item registered in clinic store.')
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'clinic_inventory');
    } finally {
      setAddingItem(false);
    }
  };

  const handleRestock = async (item: ClinicInventoryItem, addQty: number) => {
    try {
      await updateDoc(doc(db, 'clinic_inventory', item.id), {
        quantity: Math.max(0, Number(item.quantity || 0) + addQty),
        updated_at: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_inventory/${item.id}`);
    }
  };

  const handleUpdateExpiryDate = async (item: ClinicInventoryItem, newDate: string) => {
    try {
      await updateDoc(doc(db, 'clinic_inventory', item.id), {
        expiry_date: newDate,
        updated_at: new Date().toISOString()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_inventory/${item.id}`);
    }
  };

  const renderExpiryLabel = (expiryDateStr?: string) => {
    const exp = getInventoryExpiryStatus(expiryDateStr);
    if (exp.status === 'expired' && exp.daysRemaining !== null) {
      return (
        <span className="text-red-700 font-black">
          {t(
            `ጊዜው አልፏል (${Math.abs(exp.daysRemaining)} ቀን በፊት)`,
            `EXPIRED (${Math.abs(exp.daysRemaining)}d ago)`
          )}
        </span>
      );
    }
    if (exp.status === 'expiring_soon' && exp.daysRemaining !== null) {
      return (
        <span className="text-red-700 font-black">
          {exp.daysRemaining === 0
            ? t('ዛሬ ያበቃል!', 'Expires TODAY!')
            : t(`በ${exp.daysRemaining} ቀን ውስጥ ያበቃል`, `Expires in ${exp.daysRemaining}d`)}
        </span>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-[#0B1B3A] flex items-center gap-2">
            <Pill size={20} className="text-emerald-700" />
            {t('ፋርማሲ እና የመድሀኒት/ቁሳቁስ ስቶር', 'Pharmacy Dispensing & Medical Store')}
          </h2>
          <p className="text-xs text-slate-600">
            {t(
              'መድሀኒቶች ሲሰጡ በራሱ ከስቶር ይቀንሳል፤ የመጠቀሚያ ጊዜያቸው በ30 ቀን ውስጥ የሆኑትን በቀይ ያሳያል።',
              'Tracks stock and expiry dates — items expiring within 30 days are highlighted in red with dispensing guards.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('dispense')}
              className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                tab === 'dispense' ? 'bg-[#0B1B3A] text-white' : 'text-slate-700'
              }`}
            >
              {t('የፋርማሲ ማደያ', 'Dispensing')} ({pharmacyQueue.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('store')}
              className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap ${
                tab === 'store' ? 'bg-[#0B1B3A] text-white' : 'text-slate-700'
              }`}
            >
              {t('ስቶር / መድሀኒት መመዝገቢያ', 'Store Inventory')} ({inventory.length})
            </button>
          </div>
          {onOpenAssistant && (
            <button
              type="button"
              onClick={() => {
                const outNames = outOfStockItems
                  .slice(0, 8)
                  .map((i) => i.name_en || i.name_am)
                  .join(', ');
                const pendingRx = pharmacyQueue
                  .slice(0, 3)
                  .flatMap((v) =>
                    (v.prescriptions || []).map((rx) => `${rx.item_name} (${rx.dosage})`)
                  )
                  .slice(0, 10)
                  .join('; ');
                const summary = [
                  pendingRx ? `Current prescriptions in queue: ${pendingRx}` : '',
                  outNames ? `Out of stock medicines: ${outNames}` : '',
                  expiredItems.length > 0 ? `Expired stock count: ${expiredItems.length}` : '',
                  expiringSoonItems.length > 0
                    ? `Expiring <=30d count: ${expiringSoonItems.length}`
                    : ''
                ]
                  .filter(Boolean)
                  .join('\n');
                onOpenAssistant({
                  department: 'pharmacy',
                  contextSummary: summary || undefined
                });
              }}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles size={14} className="text-amber-300" />
              {t('የፋርማሲ አጋዥ እና ምክክር', 'Pharmacy Helper & Consult')}
            </button>
          )}
        </div>
      </div>

      {/* Expiry Date Alert Banner (Expired + Within 30 Days) */}
      {(expiredItems.length > 0 || expiringSoonItems.length > 0) && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-300 space-y-1.5">
          <div className="text-xs font-black text-red-900 flex items-center gap-2">
            <CalendarClock size={16} className="text-red-600 shrink-0" />
            {t(
              'የመድሀኒት አገልግሎት ጊዜ ማብቂያ ማስጠንቀቂያ (በ30 ቀን ውስጥ / ያለፈበት)',
              'Expiry Date Alert (Expired or Within 30 Days)'
            )}
          </div>
          {expiredItems.length > 0 && (
            <div className="text-xs text-red-800 font-bold">
              {t('ጊዜያቸው ያለፈባቸው (መስጠት ተከልክሏል):', 'EXPIRED (Dispensing Blocked):')}{' '}
              {expiredItems
                .map((i) => `${i.name_am} (${i.expiry_date})`)
                .join(' · ')}
            </div>
          )}
          {expiringSoonItems.length > 0 && (
            <div className="text-xs text-red-700 font-semibold">
              {t('በ30 ቀን ውስጥ የሚያበቁ:', 'Expiring ≤ 30 Days:')}{' '}
              {expiringSoonItems
                .map((i) => {
                  const d = getInventoryExpiryStatus(i.expiry_date).daysRemaining;
                  return `${i.name_am} (${d}d — ${i.expiry_date})`;
                })
                .join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* Out of Stock Global Alert */}
      {(outOfStockItems.length > 0 || lowStockItems.length > 0) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
          <div className="text-xs font-black text-amber-950 flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-700" />
            {t('የስቶር ማለቂያ ማስጠንቀቂያ (Stock Alert)', 'Pharmacy Store Stock Alert')}
          </div>
          {outOfStockItems.length > 0 && (
            <div className="text-xs text-red-800 font-semibold">
              {t('ያለቁ (Stock = 0):', 'Out of Stock (0):')}{' '}
              {outOfStockItems.map((i) => `${i.name_am} (${i.name_en})`).join(' · ')}
            </div>
          )}
          {lowStockItems.length > 0 && (
            <div className="text-xs text-amber-900 font-semibold">
              {t('ሊያልቁ የተቃረቡ (Low Stock):', 'Low Stock:')}{' '}
              {lowStockItems.map((i) => `${i.name_am} (${i.quantity})`).join(' · ')}
            </div>
          )}
        </div>
      )}

      {alertMsg && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            alertMsg.type === 'warn'
              ? 'bg-red-50 border-red-300 text-red-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {alertMsg.type === 'warn' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
          {alertMsg.text}
        </div>
      )}

      {tab === 'dispense' && (
        <div className="space-y-4">
          {pharmacyQueue.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
              {t('በአሁኑ ጊዜ ፋርማሲ ላይ የሚጠብቅ ታካሚ የለም።', 'No prescriptions waiting in Pharmacy queue.')}
            </div>
          ) : (
            pharmacyQueue.map((v) => (
              <div key={v.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <div className="text-xs font-mono font-black text-emerald-800">
                      #{v.queue_number} · {t('ካርድ', 'Card')} {v.card_number}
                    </div>
                    <h3 className="text-base font-black text-[#0B1B3A]">{v.patient_name_am}</h3>
                    <div className="text-xs text-slate-600">
                      {t('አዛዥ ሀኪም', 'Ordered by')}:{' '}
                      <span className="font-bold">{v.assigned_doctor_name}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {v.stage_status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleAcceptPharmacy(v)}
                        className="px-3 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck size={14} />
                        {t('ተቀበል', 'Accept')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCompletePharmacy(v)}
                      className="px-4 py-2 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold cursor-pointer"
                    >
                      {t('ጨርሶ ወጥቷል', 'Complete & Discharge')}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {(v.prescriptions || []).map((rx) => {
                    const invMatch = rx.inventory_item_id
                      ? inventory.find((i) => i.id === rx.inventory_item_id) || null
                      : null;
                    const exp = getInventoryExpiryStatus(invMatch?.expiry_date);
                    const isRedExpiry = exp.status === 'expired' || exp.status === 'expiring_soon';
                    const isExpired = exp.status === 'expired';

                    return (
                      <div
                        key={rx.id}
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isRedExpiry
                            ? 'bg-red-50 border-red-300'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="text-xs space-y-1">
                          <div className="font-black text-slate-900 text-sm flex flex-wrap items-center gap-2">
                            <span>{rx.item_name}</span>
                            {isRedExpiry && invMatch?.expiry_date && (
                              <span className="text-xs font-bold text-red-700 flex items-center gap-1">
                                <CalendarClock size={13} />
                                {renderExpiryLabel(invMatch.expiry_date)} ({invMatch.expiry_date})
                              </span>
                            )}
                          </div>
                          <div className="text-slate-600">
                            {t('መጠን', 'Qty')}:{' '}
                            <span className="font-mono font-bold">{rx.quantity}</span> · {rx.dosage} ·{' '}
                            {rx.duration} · {t('አዛዥ', 'By')}: {rx.prescribed_by}
                          </div>
                          {invMatch ? (
                            <div className="flex flex-wrap items-center gap-3">
                              <span
                                className={`font-bold ${
                                  invMatch.quantity <= 0 ? 'text-red-700' : 'text-emerald-700'
                                }`}
                              >
                                {invMatch.quantity <= 0
                                  ? t('በስቶር አልቋል (0)', 'Store Stock: 0 (Out of Stock)')
                                  : t(
                                      `በስቶር ቀሪ: ${invMatch.quantity} ${invMatch.unit}`,
                                      `In Store: ${invMatch.quantity} ${invMatch.unit}`
                                    )}
                              </span>
                              {invMatch.expiry_date && (
                                <span
                                  className={`font-mono ${
                                    isRedExpiry ? 'text-red-700 font-black' : 'text-slate-500'
                                  }`}
                                >
                                  {t('የሚያበቃበት', 'Expiry')}: {invMatch.expiry_date}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="font-bold text-red-700">
                              {t('በስቶር ያልተመዘገበ (Not Registered)', 'Not Registered in Store')}
                            </div>
                          )}

                          {isExpired && (
                            <div className="text-xs font-extrabold text-red-800 flex items-center gap-1">
                              <ShieldAlert size={13} />
                              {t(
                                'ይህ መድሀኒት ጊዜው ስላለፈበት ለታካሚ መስጠት አይቻልም!',
                                'Dispensing blocked: medication is past its expiry date.'
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {rx.dispense_status === 'given' ? (
                            <span className="px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-black flex items-center gap-1">
                              <Check size={14} /> {t('ተሰጥቷል ✓', 'Given ✓')}
                            </span>
                          ) : rx.dispense_status === 'out_of_stock' ||
                            rx.dispense_status === 'not_registered' ? (
                            <span className="px-3 py-1.5 rounded-lg bg-red-100 text-red-900 text-xs font-black flex items-center gap-1">
                              <XCircle size={14} />{' '}
                              {t('አልተሰጠም / በስቶር የለም', 'Not Given / Unavailable')}
                            </span>
                          ) : null}

                          {rx.dispense_status !== 'given' && (
                            <>
                              <button
                                type="button"
                                disabled={busyKey === `${v.id}_${rx.id}` || isExpired}
                                onClick={() => handleDispenseClick(v, rx, invMatch)}
                                className={`px-3 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                  exp.status === 'expiring_soon'
                                    ? 'bg-red-700 hover:bg-red-800'
                                    : 'bg-emerald-700 hover:bg-emerald-800'
                                }`}
                              >
                                <Check size={14} />
                                {isExpired
                                  ? t('ተከልክሏል (Expired)', 'Blocked (Expired)')
                                  : exp.status === 'expiring_soon'
                                    ? t('በማስጠንቀቂያ ስጥ', 'Warn & Dispense')
                                    : t('ሰጥቻለሁ (ራይት)', 'Dispense ✓')}
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `${v.id}_${rx.id}`}
                                onClick={() => executeDispenseItem(v, rx, 'out_of_stock')}
                                className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle size={14} />
                                {t('በስቶር የለም', 'Unavailable')}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'store' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddStoreItem}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <h3 className="text-sm font-black text-[#0B1B3A] flex items-center gap-2">
              <Package size={16} className="text-emerald-700" />
              {t('አዲስ መድሀኒት ወይም የህክምና ቁሳቁስ በስቶር መዝግብ', 'Register Medicine or Medical Supply in Store')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ስም (አማርኛ)*', 'Name (Amharic)*')}
                </label>
                <input
                  type="text"
                  required
                  value={nameAm}
                  onChange={(e) => setNameAm(e.target.value)}
                  placeholder={t('ምሳሌ አሞክሲሲሊን', 'Amoxicillin')}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ስም (English)*', 'Name (English)*')}
                </label>
                <input
                  type="text"
                  required
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  placeholder="Amoxicillin 500mg"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ምድብ', 'Category')}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none"
                >
                  <option value="medicine">{t('መድሀኒት (Medicine)', 'Medicine')}</option>
                  <option value="supply">{t('የህክምና ቁሳቁስ (Supply)', 'Medical Supply')}</option>
                  <option value="equipment">{t('መሳሪያ (Equipment)', 'Equipment')}</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('መለኪያ', 'Unit')}
                </label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Tablets / Box / Vial"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ብዛት', 'Quantity')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ዝቅተኛ ማንቂያ', 'Min Alert Threshold')}
                </label>
                <input
                  type="number"
                  min={0}
                  value={minThreshold}
                  onChange={(e) => setMinThreshold(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono tabular-nums outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('ባች ቁጥር', 'Batch #')}
                </label>
                <input
                  type="text"
                  value={batchNumber}
                  onChange={(e) => setBatchNumber(e.target.value)}
                  placeholder="BATCH-2026"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {t('የመጠቀሚያ ጊዜ ማብቂያ (Expiry Date)', 'Expiry Date')}
                </label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={addingItem}
              className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Plus size={15} />
              {t('ስቶር ውስጥ መዝግብ', 'Register in Store')}
            </button>
          </form>

          {/* Store Filter Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
              <button
                type="button"
                onClick={() => setStoreFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  storeFilter === 'all' ? 'bg-white text-[#0B1B3A] shadow-xs' : 'text-slate-600'
                }`}
              >
                {t('ሁሉም', 'All Items')} ({inventory.length})
              </button>
              <button
                type="button"
                onClick={() => setStoreFilter('expiring')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  storeFilter === 'expiring'
                    ? 'bg-red-700 text-white shadow-xs'
                    : 'text-red-700 hover:bg-red-50'
                }`}
              >
                {t('≤ 30 ቀን / ጊዜው ያለፈ', 'Expiring ≤ 30d / Expired')} (
                {expiredItems.length + expiringSoonItems.length})
              </button>
              <button
                type="button"
                onClick={() => setStoreFilter('low')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  storeFilter === 'low'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-amber-800 hover:bg-amber-50'
                }`}
              >
                {t('ያለቀ / ዝቅተኛ', 'Low / Out of Stock')} (
                {outOfStockItems.length + lowStockItems.length})
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                  <th className="px-4 py-3">{t('መድሀኒት / ማተሪያል', 'Item Name')}</th>
                  <th className="px-4 py-3">{t('ምድብ', 'Category')}</th>
                  <th className="px-4 py-3">{t('ቀሪ ብዛት', 'Stock')}</th>
                  <th className="px-4 py-3">{t('የሚያበቃበት ቀን', 'Expiry Date')}</th>
                  <th className="px-4 py-3">{t('ሁኔታ', 'Status')}</th>
                  <th className="px-4 py-3 text-right">{t('መጨመሪያ', 'Restock')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredInventory.map((item) => {
                  const exp = getInventoryExpiryStatus(item.expiry_date);
                  const isRedExpiry = exp.status === 'expired' || exp.status === 'expiring_soon';
                  return (
                    <tr
                      key={item.id}
                      className={
                        isRedExpiry
                          ? 'bg-red-50 hover:bg-red-100/80 text-red-950'
                          : 'hover:bg-slate-50'
                      }
                    >
                      <td className="px-4 py-3 font-bold">
                        <div className={isRedExpiry ? 'text-red-950' : 'text-slate-900'}>
                          {item.name_am}{' '}
                          <span className="text-slate-500 font-normal">({item.name_en})</span>
                        </div>
                        {item.batch_number && (
                          <div className="text-[11px] font-mono text-slate-500">
                            Batch: {item.batch_number}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 uppercase text-slate-600 font-semibold">
                        {item.category}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-black text-slate-900">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        <div className="flex flex-col gap-1">
                          <input
                            type="date"
                            value={item.expiry_date || ''}
                            onChange={(e) => handleUpdateExpiryDate(item, e.target.value)}
                            className={`px-2 py-1 rounded-lg border text-xs font-mono ${
                              isRedExpiry
                                ? 'border-red-400 bg-white text-red-800 font-black'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          />
                          {renderExpiryLabel(item.expiry_date)}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold">
                        <div className="flex flex-col gap-0.5">
                          {exp.status === 'expired' ? (
                            <span className="text-red-700 font-black">
                              {t('ጊዜው አልፏል — ተከልክሏል', 'EXPIRED (BLOCKED)')}
                            </span>
                          ) : exp.status === 'expiring_soon' ? (
                            <span className="text-red-700 font-black">
                              {t('≤ 30 ቀን ማስጠንቀቂያ', 'EXPIRING ≤ 30 DAYS')}
                            </span>
                          ) : null}
                          {item.quantity <= 0 ? (
                            <span className="text-red-700">{t('አልቋል (0)', 'OUT OF STOCK')}</span>
                          ) : item.quantity <= item.min_threshold ? (
                            <span className="text-amber-700">{t('ሊያልቅ ነው', 'Low Stock')}</span>
                          ) : !isRedExpiry ? (
                            <span className="text-emerald-700">{t('በቂ አለ', 'In Stock')}</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRestock(item, 20)}
                          className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer tabular-nums"
                        >
                          +20
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredInventory.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      {t('በዚህ ማጣሪያ ውስጥ የተገኘ መድሀኒት የለም።', 'No inventory items match this filter.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Near-Expiry Dispensing Confirmation Warning Modal */}
      {expiryConfirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[190] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full bg-white border border-red-300 rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-red-700 text-white px-5 py-4 flex items-center gap-2.5">
              <CalendarClock size={20} />
              <h3 className="text-sm font-extrabold">
                {t('የመድሀኒት ጊዜ ማብቂያ ማስጠንቀቂያ (≤ 30 ቀን)', 'Near-Expiry Medication Warning')}
              </h3>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-700">
              <p className="font-bold text-red-900 text-sm">
                {expiryConfirmTarget.item.name_am} ({expiryConfirmTarget.item.name_en})
              </p>
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-1">
                <div>
                  {t('የሚያበቃበት ቀን', 'Expiry Date')}:{' '}
                  <strong className="font-mono text-red-800">
                    {expiryConfirmTarget.item.expiry_date}
                  </strong>
                </div>
                <div>
                  {t('የቀሩ ቀናት', 'Days Remaining')}:{' '}
                  <strong className="font-mono text-red-800 tabular-nums">
                    {expiryConfirmTarget.daysRemaining === 0
                      ? t('ዛሬ ያበቃል', 'Expires Today (0 days)')
                      : `${expiryConfirmTarget.daysRemaining} ${t('ቀናት', 'days')}`}
                  </strong>
                </div>
                {expiryConfirmTarget.item.batch_number && (
                  <div>
                    Batch: <strong className="font-mono">{expiryConfirmTarget.item.batch_number}</strong>
                  </div>
                )}
              </div>
              <p className="text-slate-600 leading-relaxed">
                {t(
                  'ይህ መድሀኒት በ30 ቀን ውስጥ የሚያበቃ ስለሆነ የህክምናው ቆይታ ከማብቂያው ቀን በፊት መጠናቀቁን ያረጋግጡ። ለመስጠት እርግጠኛ ነዎት?',
                  'This item expires within 30 days. Verify the treatment course finishes before expiry before dispensing.'
                )}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setExpiryConfirmTarget(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold"
                >
                  {t('ተመለስ / ሰርዝ', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = expiryConfirmTarget;
                    setExpiryConfirmTarget(null);
                    executeDispenseItem(target.visit, target.rx, 'given');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-extrabold"
                >
                  {t('አረጋግጬ ስጥ', 'Confirm & Dispense')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
