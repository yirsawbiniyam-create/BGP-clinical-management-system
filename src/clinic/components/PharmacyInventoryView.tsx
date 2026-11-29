import React, { useMemo, useState } from 'react';
import {
  Pill,
  Package,
  Plus,
  Check,
  XCircle,
  AlertTriangle,
  CheckCircle2,
  UserCheck
} from 'lucide-react';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ClinicInventoryItem, ClinicVisit, LangMode, PrescriptionItem, todayDateKey } from '../types';
import {
  dispenseInventoryStock,
  handleFirestoreError,
  OperationType,
  syncQueueDisplay
} from '../firestoreService';

interface PharmacyInventoryViewProps {
  visits: ClinicVisit[];
  inventory: ClinicInventoryItem[];
  currentUserName: string;
  lang: LangMode;
}

export function PharmacyInventoryView({
  visits,
  inventory,
  currentUserName,
  lang
}: PharmacyInventoryViewProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const today = todayDateKey();

  const [tab, setTab] = useState<'dispense' | 'store'>('dispense');
  const [alertMsg, setAlertMsg] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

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

  const outOfStockItems = useMemo(() => inventory.filter((i) => Number(i.quantity) <= 0), [inventory]);
  const lowStockItems = useMemo(
    () => inventory.filter((i) => Number(i.quantity) > 0 && Number(i.quantity) <= Number(i.min_threshold || 5)),
    [inventory]
  );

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

  const handleDispenseItem = async (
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
        const res = await dispenseInventoryStock(rx.inventory_item_id, Math.max(1, Number(rx.quantity || 1)));
        if (!res.success) {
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
              'መድሀኒቶች ሲሰጡ በራሱ ከስቶር ይቀንሳል፤ ሲያልቅም ማለቁን ወዲያው ያሳውቃል።',
              'Dispensing automatically deducts registered stock and alerts immediately when items run out.'
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('dispense')}
            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'dispense' ? 'bg-[#0B1B3A] text-white' : 'text-slate-700'
            }`}
          >
            {t('የፋርማሲ ማደያ', 'Dispensing')} ({pharmacyQueue.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('store')}
            className={`px-4 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              tab === 'store' ? 'bg-[#0B1B3A] text-white' : 'text-slate-700'
            }`}
          >
            {t('ስቶር / መድሀኒት መመዝገቢያ', 'Store Inventory')} ({inventory.length})
          </button>
        </div>
      </div>

      {/* Out of Stock Global Alert */}
      {(outOfStockItems.length > 0 || lowStockItems.length > 0) && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-1">
          <div className="text-xs font-black text-red-900 flex items-center gap-2">
            <AlertTriangle size={16} className="text-red-600" />
            {t('የስቶር ማለቂያ ማስጠንቀቂያ (Stock Alert)', 'Pharmacy Store Stock Alert')}
          </div>
          {outOfStockItems.length > 0 && (
            <div className="text-xs text-red-800 font-semibold">
              {t('ያለቁ (Stock = 0):', 'Out of Stock (0):')}{' '}
              {outOfStockItems.map((i) => `${i.name_am} (${i.name_en})`).join(' · ')}
            </div>
          )}
          {lowStockItems.length > 0 && (
            <div className="text-xs text-amber-800 font-semibold">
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
              ? 'bg-amber-50 border-amber-300 text-amber-950'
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
                      {t('አዛዥ ሀኪም', 'Ordered by')}: <span className="font-bold">{v.assigned_doctor_name}</span>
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
                      ? inventory.find((i) => i.id === rx.inventory_item_id)
                      : null;
                    return (
                      <div
                        key={rx.id}
                        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="text-xs space-y-0.5">
                          <div className="font-black text-slate-900 text-sm">{rx.item_name}</div>
                          <div className="text-slate-600">
                            {t('መጠን', 'Qty')}: <span className="font-mono font-bold">{rx.quantity}</span> · {rx.dosage} ·{' '}
                            {rx.duration} · {t('አዛዥ', 'By')}: {rx.prescribed_by}
                          </div>
                          {invMatch ? (
                            <div
                              className={`font-bold ${
                                invMatch.quantity <= 0 ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              {invMatch.quantity <= 0
                                ? t('በስቶር አልቋል (0)', 'Store Stock: 0 (Out of Stock)')
                                : t(`በስቶር ቀሪ: ${invMatch.quantity} ${invMatch.unit}`, `In Store: ${invMatch.quantity} ${invMatch.unit}`)}
                            </div>
                          ) : (
                            <div className="font-bold text-red-700">
                              {t('በስቶር ያልተመዘገበ (Not Registered)', 'Not Registered in Store')}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {rx.dispense_status === 'given' ? (
                            <span className="px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-black flex items-center gap-1">
                              <Check size={14} /> {t('ተሰጥቷል ✓', 'Given ✓')}
                            </span>
                          ) : rx.dispense_status === 'out_of_stock' || rx.dispense_status === 'not_registered' ? (
                            <span className="px-3 py-1.5 rounded-lg bg-red-100 text-red-900 text-xs font-black flex items-center gap-1">
                              <XCircle size={14} /> {t('አልተሰጠም / በስቶር የለም', 'Not Given / Unavailable')}
                            </span>
                          ) : null}

                          {rx.dispense_status !== 'given' && (
                            <>
                              <button
                                type="button"
                                disabled={busyKey === `${v.id}_${rx.id}`}
                                onClick={() => handleDispenseItem(v, rx, 'given')}
                                className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Check size={14} />
                                {t('ሰጥቻለሁ (ራይት)', 'Dispense ✓')}
                              </button>
                              <button
                                type="button"
                                disabled={busyKey === `${v.id}_${rx.id}`}
                                onClick={() => handleDispenseItem(v, rx, 'out_of_stock')}
                                className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle size={14} />
                                {t('በስቶር የለም', 'Out of Stock')}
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
              <input
                type="text"
                required
                value={nameAm}
                onChange={(e) => setNameAm(e.target.value)}
                placeholder={t('ስም (አማርኛ) - ምሳሌ አሞክሲሲሊን', 'Name (Amharic)')}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
              />
              <input
                type="text"
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder={t('ስም (English) - e.g. Amoxicillin 500mg', 'Name (English)')}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none"
              >
                <option value="medicine">{t('መድሀኒት (Medicine)', 'Medicine')}</option>
                <option value="supply">{t('የህክምና ቁሳቁስ (Supply)', 'Medical Supply')}</option>
                <option value="equipment">{t('መሳሪያ (Equipment)', 'Equipment')}</option>
              </select>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder={t('መለኪያ (Tablets / Box / Vial)', 'Unit')}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
              />
              <input
                type="number"
                min={0}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                placeholder={t('ብዛት (Quantity)', 'Quantity')}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none"
              />
              <input
                type="number"
                min={0}
                value={minThreshold}
                onChange={(e) => setMinThreshold(Number(e.target.value))}
                placeholder={t('ዝቅተኛ ማንቂያ (Min Alert)', 'Min Alert')}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none"
              />
              <input
                type="text"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder={t('ባች ቁጥር (Batch #)', 'Batch #')}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none"
              />
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none"
              />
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

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                  <th className="px-4 py-3">{t('መድሀኒት / ማተሪያል', 'Item Name')}</th>
                  <th className="px-4 py-3">{t('ምድብ', 'Category')}</th>
                  <th className="px-4 py-3">{t('ቀሪ ብዛት', 'Stock')}</th>
                  <th className="px-4 py-3">{t('የሚያበቃበት', 'Expiry')}</th>
                  <th className="px-4 py-3">{t('ሁኔታ', 'Status')}</th>
                  <th className="px-4 py-3 text-right">{t('መጨመሪያ', 'Restock')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {inventory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {item.name_am} <span className="text-slate-500 font-normal">({item.name_en})</span>
                    </td>
                    <td className="px-4 py-3 uppercase text-slate-600 font-semibold">{item.category}</td>
                    <td className="px-4 py-3 font-mono font-black text-slate-900">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">{item.expiry_date || '-'}</td>
                    <td className="px-4 py-3 font-bold">
                      {item.quantity <= 0 ? (
                        <span className="text-red-700">{t('አልቋል (0)', 'OUT OF STOCK')}</span>
                      ) : item.quantity <= item.min_threshold ? (
                        <span className="text-amber-700">{t('ሊያልቅ ነው', 'Low Stock')}</span>
                      ) : (
                        <span className="text-emerald-700">{t('በቂ አለ', 'In Stock')}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleRestock(item, 20)}
                        className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
                      >
                        +20
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
