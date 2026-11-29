import React, { useMemo, useState } from 'react';
import {
  Stethoscope,
  FlaskConical,
  Pill,
  Syringe,
  Calendar,
  CheckCircle2,
  UserCheck,
  AlertTriangle,
  Plus,
  Trash2,
  History,
  Send,
  Sparkles
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  ClinicInventoryItem,
  ClinicVisit,
  InjectionOrderItem,
  LabOrderItem,
  LangMode,
  PrescriptionItem,
  VisitStage,
  getInventoryExpiryStatus,
  todayDateKey
} from '../types';
import {
  handleFirestoreError,
  OperationType,
  sendClinicNotification,
  syncQueueDisplay
} from '../firestoreService';

interface DoctorViewProps {
  visits: ClinicVisit[];
  inventory: ClinicInventoryItem[];
  currentUserName: string;
  lang: LangMode;
  onViewPatientHistory: (cardNumber: string) => void;
  onOpenAssistant?: (opts: {
    department: 'doctor' | 'lab' | 'pharmacy' | 'injection' | 'card_room' | 'general';
    contextSummary?: string;
    cardNumber?: string;
    visitId?: string;
  }) => void;
}

const COMMON_LAB_TESTS = [
  'CBC (Complete Blood Count)',
  'Malaria RDT / Blood Film',
  'Urinalysis',
  'Stool Examination',
  'Blood Glucose (FBS/RBS)',
  'Widal / Weil-Felix',
  'H. Pylori',
  'Liver / Renal Function (LFT/RFT)',
  'X-Ray / Ultrasound'
];

export function DoctorView({
  visits,
  inventory,
  currentUserName,
  lang,
  onViewPatientHistory,
  onOpenAssistant
}: DoctorViewProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const today = todayDateKey();

  // Smart Queue: Prioritize completed lab results returning to Doctor, then FIFO queue order
  const doctorQueue = useMemo(() => {
    return visits
      .filter((v) => v.date_key === today && v.current_stage === 'doctor' && v.stage_status !== 'completed')
      .sort((a, b) => {
        // Returning from lab gets priority over newly arrived pending if first step finished
        const aScore = a.stage_status === 'lab_done' ? 0 : 1;
        const bScore = b.stage_status === 'lab_done' ? 0 : 1;
        if (aScore !== bScore) return aScore - bScore;
        return (a.priority_order || a.queue_number) - (b.priority_order || b.queue_number);
      });
  }, [visits, today]);

  const [activeVisitId, setActiveVisitId] = useState<string | null>(null);
  const activeVisit = useMemo(
    () => doctorQueue.find((v) => v.id === activeVisitId) || doctorQueue[0] || null,
    [doctorQueue, activeVisitId]
  );

  // Clinical Editor State
  const [bp, setBp] = useState('');
  const [temp, setTemp] = useState('');
  const [pulse, setPulse] = useState('');
  const [weight, setWeight] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');

  // Lab Order State
  const [labInput, setLabInput] = useState('');
  const [pendingLabOrders, setPendingLabOrders] = useState<LabOrderItem[]>([]);

  // Injection Order State
  const [injMed, setInjMed] = useState('');
  const [injDose, setInjDose] = useState('');
  const [injRoute, setInjRoute] = useState('IM');
  const [injTotalDoses, setInjTotalDoses] = useState(1);
  const [pendingInjections, setPendingInjections] = useState<InjectionOrderItem[]>([]);

  // Prescription State with live Inventory Stock Check
  const [rxSearch, setRxSearch] = useState('');
  const [rxSelectedItemId, setRxSelectedItemId] = useState('');
  const [rxDosage, setRxDosage] = useState('');
  const [rxDuration, setRxDuration] = useState('');
  const [rxQty, setRxQty] = useState(1);
  const [pendingPrescriptions, setPendingPrescriptions] = useState<PrescriptionItem[]>([]);

  // Appointment State
  const [apptDate, setApptDate] = useState('');
  const [apptTime, setApptTime] = useState('09:00');
  const [apptReason, setApptReason] = useState('');
  const [apptIsInjection, setApptIsInjection] = useState(false);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const loadVisitIntoEditor = (v: ClinicVisit) => {
    setActiveVisitId(v.id);
    setBp(v.vitals?.bp || '');
    setTemp(v.vitals?.temp || '');
    setPulse(v.vitals?.pulse || '');
    setWeight(v.vitals?.weight || '');
    setDiagnosis(v.diagnosis || '');
    setClinicalNotes(v.clinical_notes || '');
    setPendingLabOrders(v.lab_orders || []);
    setPendingInjections(v.injection_orders || []);
    setPendingPrescriptions(v.prescriptions || []);
    setApptDate(v.appointment?.date || '');
    setApptTime(v.appointment?.time || '09:00');
    setApptReason(v.appointment?.reason || '');
    setApptIsInjection(Boolean(v.appointment?.is_injection_followup));
    setStatusMsg('');
  };

  const handleAcceptPatient = async (v: ClinicVisit) => {
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        stage_status: 'in_progress',
        updated_at: nowIso,
        timeline: [
          ...(v.timeline || []),
          {
            at: nowIso,
            from_stage: 'doctor',
            to_stage: 'doctor',
            action: 'Doctor called & accepted patient into exam room',
            by: currentUserName
          }
        ]
      });
      await syncQueueDisplay(v.id, {
        card_number: v.card_number,
        queue_number: v.queue_number,
        from_stage: 'doctor',
        current_stage: 'doctor',
        stage_status: 'in_progress',
        assigned_room: v.assigned_room,
        assigned_doctor_name: currentUserName,
        date_key: v.date_key,
        updated_at: nowIso
      });
      loadVisitIntoEditor(v);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    }
  };

  const matchingInventory = useMemo(() => {
    const q = rxSearch.trim().toLowerCase();
    if (!q) return inventory;
    return inventory.filter(
      (i) => i.name_am.toLowerCase().includes(q) || i.name_en.toLowerCase().includes(q)
    );
  }, [inventory, rxSearch]);

  const selectedInvItem = useMemo(
    () => inventory.find((i) => i.id === rxSelectedItemId) || null,
    [inventory, rxSelectedItemId]
  );

  // Also check if typed rxSearch matches an unregistered or out-of-stock item
  const exactInvMatch = useMemo(() => {
    if (selectedInvItem) return selectedInvItem;
    const q = rxSearch.trim().toLowerCase();
    if (!q) return null;
    return (
      inventory.find(
        (i) => i.name_en.toLowerCase() === q || i.name_am.toLowerCase() === q
      ) || null
    );
  }, [selectedInvItem, inventory, rxSearch]);

  const handleAddPrescription = () => {
    const name = exactInvMatch
      ? `${exactInvMatch.name_am} (${exactInvMatch.name_en})`
      : rxSearch.trim();
    if (!name) return;

    const dispenseStatus: PrescriptionItem['dispense_status'] = !exactInvMatch
      ? 'not_registered'
      : exactInvMatch.quantity <= 0
      ? 'out_of_stock'
      : 'pending';

    const item: PrescriptionItem = {
      id: `rx_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      inventory_item_id: exactInvMatch?.id,
      item_name: name,
      dosage: rxDosage.trim() || 'As directed',
      duration: rxDuration.trim() || '5 days',
      quantity: Math.max(1, Number(rxQty || 1)),
      prescribed_by: currentUserName,
      prescribed_at: new Date().toISOString(),
      dispense_status: dispenseStatus
    };

    setPendingPrescriptions((prev) => [...prev, item]);
    setRxSearch('');
    setRxSelectedItemId('');
    setRxDosage('');
    setRxDuration('');
    setRxQty(1);
  };

  const handleAddLabTest = (testName?: string) => {
    const clean = (testName ?? labInput).trim();
    if (!clean) return;
    setPendingLabOrders((prev) => [
      ...prev,
      {
        id: `lab_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        test_name: clean,
        status: 'ordered'
      }
    ]);
    if (!testName) setLabInput('');
  };

  const handleAddInjection = () => {
    if (!injMed.trim()) return;
    setPendingInjections((prev) => [
      ...prev,
      {
        id: `inj_${Date.now()}`,
        medication: injMed.trim(),
        dose: injDose.trim() || '1 amp',
        route: injRoute,
        total_doses: Math.max(1, Number(injTotalDoses || 1)),
        administered_doses: 0,
        status: 'pending'
      }
    ]);
    setInjMed('');
    setInjDose('');
    setInjTotalDoses(1);
  };

  const handleRouteVisit = async (nextStage: VisitStage) => {
    if (!activeVisit) return;
    setSaving(true);
    setStatusMsg('');
    const nowIso = new Date().toISOString();
    const nextStatus = nextStage === 'completed' ? 'completed' : 'pending';

    const apptPayload = apptDate
      ? {
          date: apptDate,
          time: apptTime || '09:00',
          reason: apptReason.trim() || (apptIsInjection ? 'Injection Follow-up' : 'Medical Follow-up'),
          is_injection_followup: apptIsInjection,
          department: apptIsInjection ? ('injection' as VisitStage) : ('doctor' as VisitStage),
          status: 'scheduled' as const
        }
      : null;

    try {
      await updateDoc(doc(db, 'clinic_visits', activeVisit.id), {
        vitals: { bp, temp, pulse, weight },
        diagnosis: diagnosis.trim(),
        clinical_notes: clinicalNotes.trim(),
        lab_orders: pendingLabOrders,
        injection_orders: pendingInjections,
        prescriptions: pendingPrescriptions,
        appointment: apptPayload,
        current_stage: nextStage,
        stage_status: nextStatus,
        updated_at: nowIso,
        timeline: [
          ...(activeVisit.timeline || []),
          {
            at: nowIso,
            from_stage: 'doctor',
            to_stage: nextStage,
            action: `Doctor routed patient to ${nextStage}`,
            by: currentUserName
          }
        ]
      });

      await syncQueueDisplay(activeVisit.id, {
        card_number: activeVisit.card_number,
        queue_number: activeVisit.queue_number,
        from_stage: 'doctor',
        current_stage: nextStage,
        stage_status: nextStatus,
        assigned_room: activeVisit.assigned_room,
        assigned_doctor_name: currentUserName,
        date_key: activeVisit.date_key,
        updated_at: nowIso
      });

      const targetRoleMap: Record<string, string> = {
        lab: 'Lab',
        injection: 'Injection',
        pharmacy: 'Pharmacy',
        completed: 'CardRoom'
      };
      const notifTypeMap: Record<string, 'lab' | 'injection' | 'pharmacy' | 'dispatch'> = {
        lab: 'lab',
        injection: 'injection',
        pharmacy: 'pharmacy',
        completed: 'dispatch'
      };
      await sendClinicNotification({
        title_am: `ታካሚ #${activeVisit.card_number} ከሀኪም ክፍል ወደ ${nextStage} ተልኳል`,
        title_en: `Patient #${activeVisit.card_number} routed from Doctor to ${nextStage}`,
        message_am: `${activeVisit.patient_name_am} (ወረፋ #${activeVisit.queue_number}) በ ${currentUserName} ወደ ${nextStage} ተመርቷል።`,
        message_en: `${activeVisit.patient_name_en || activeVisit.patient_name_am} routed by ${currentUserName} to ${nextStage}.`,
        type: notifTypeMap[nextStage] || 'dispatch',
        target_role: targetRoleMap[nextStage] || 'all',
        from_department: 'Doctor Room',
        to_department: nextStage,
        card_number: activeVisit.card_number,
        visit_id: activeVisit.id,
        created_by: currentUserName
      });

      setStatusMsg(
        t(
          `ካርድ #${activeVisit.card_number} ወደ ${nextStage} ተልኳል።`,
          `Card #${activeVisit.card_number} routed to ${nextStage}.`
        )
      );
      setActiveVisitId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${activeVisit.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Doctor Queue */}
      <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
        <div className="px-5 py-4 bg-[#0B1B3A] text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Stethoscope size={18} className="text-[#E5C158]" />
            <h2 className="text-sm font-black">{t('የሀኪም ወረፋ (Queue)', 'Doctor Examination Queue')}</h2>
          </div>
          <span className="text-xs font-mono font-bold bg-white/15 px-2.5 py-0.5 rounded-lg">
            {doctorQueue.length}
          </span>
        </div>

        <div className="divide-y divide-slate-100 max-h-[650px] overflow-y-auto">
          {doctorQueue.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {t('በአሁኑ ጊዜ በሀኪም ወረፋ ላይ ታካሚ የለም።', 'No patients currently waiting in Doctor queue.')}
            </div>
          ) : (
            doctorQueue.map((v) => {
              const isSelected = activeVisit?.id === v.id;
              return (
                <div
                  key={v.id}
                  onClick={() => loadVisitIntoEditor(v)}
                  className={`p-4 cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-black text-emerald-800">
                      #{v.queue_number} · {t('ካርድ', 'Card')} {v.card_number}
                    </span>
                    <span
                      className={`text-[11px] font-bold ${
                        v.stage_status === 'lab_done'
                          ? 'text-purple-700'
                          : v.stage_status === 'in_progress'
                          ? 'text-blue-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {v.stage_status === 'lab_done'
                        ? t('ከላብራቶሪ ተመልሷል ★', 'Lab Results Ready ★')
                        : v.stage_status === 'in_progress'
                        ? t('በምርመራ ላይ', 'In Exam')
                        : t('በመጠባበቅ ላይ', 'Pending')}
                    </span>
                  </div>
                  <div className="text-sm font-black text-slate-900 mt-1">{v.patient_name_am}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {v.visit_type} · {v.chief_complaint || t('ምርመራ', 'Consultation')}
                  </div>
                  {v.stage_status === 'pending' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAcceptPatient(v);
                      }}
                      className="mt-2.5 w-full py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <UserCheck size={14} />
                      {t('ጥራ እና ተቀበል (በምርመራ ላይ)', 'Call & Accept Patient')}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Clinical Examination Workbench */}
      <div className="lg:col-span-8 space-y-5">
        {statusMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 size={17} />
            {statusMsg}
          </div>
        )}

        {!activeVisit ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-4">
            <p className="text-sm text-slate-500">
              {t('ምርመራ ለመጀመር ከግራ በኩል ታካሚ ይምረጡ ወይም ይጥሩ።', 'Select or call a patient from the queue to begin examination.')}
            </p>
            {onOpenAssistant && (
              <button
                type="button"
                onClick={() =>
                  onOpenAssistant({
                    department: 'doctor',
                    contextSummary: t(
                      'የሀኪም ክሊኒካዊ አጋዥ፣ ሪፈራል ውሳኔ እና የስራ ክፍሎች ምክክር',
                      'Doctor clinical decision support, referral guidance, and inter-department consult'
                    )
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold cursor-pointer"
              >
                <Sparkles size={15} className="text-amber-300" />
                {t('ብልህ አጋዥ / ሪፈራል እና ምክክር ክፈት', 'Open Clinical Helper, Referral & Consult')}
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
            {/* Patient Header + Back History & Assistant Trigger */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="text-xs font-mono font-black text-emerald-800">
                  {t('ካርድ ቁጥር', 'Card')} #{activeVisit.card_number} · {t('ወረፋ', 'Queue')} #{activeVisit.queue_number}
                </div>
                <h3 className="text-lg font-black text-[#0B1B3A]">{activeVisit.patient_name_am}</h3>
                <div className="text-xs text-slate-600">
                  {activeVisit.patient_relation !== 'self' ? `${activeVisit.patient_relation} · ` : ''}
                  {activeVisit.chief_complaint || t('ምንም ቅሬታ አልተመዘገበም', 'No triage complaint')}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeVisit.stage_status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => handleAcceptPatient(activeVisit)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserCheck size={14} />
                    {t('ተቀበል (በምርመራ ላይ)', 'Accept into Exam')}
                  </button>
                )}
                {onOpenAssistant && (
                  <button
                    type="button"
                    onClick={() => {
                      const outOfStockNames = inventory
                        .filter((i) => Number(i.quantity) <= 0)
                        .slice(0, 8)
                        .map((i) => i.name_en || i.name_am)
                        .join(', ');
                      const labSummary = (activeVisit.lab_results || [])
                        .map((lr) => `${lr.test_name}: ${lr.result || 'pending'}`)
                        .join('; ');
                      const summaryParts = [
                        activeVisit.chief_complaint ? `Chief complaint: ${activeVisit.chief_complaint}` : '',
                        `Vitals: BP ${bp || '-'}, Temp ${temp || '-'}, Pulse ${pulse || '-'}, Weight ${weight || '-'}`,
                        diagnosis ? `Working diagnosis: ${diagnosis}` : '',
                        clinicalNotes ? `Notes: ${clinicalNotes}` : '',
                        labSummary ? `Lab results: ${labSummary}` : '',
                        outOfStockNames ? `Out of stock items in pharmacy: ${outOfStockNames}` : ''
                      ]
                        .filter(Boolean)
                        .join('\n');
                      onOpenAssistant({
                        department: 'doctor',
                        contextSummary: summaryParts,
                        cardNumber: activeVisit.card_number,
                        visitId: activeVisit.id
                      });
                    }}
                    className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles size={14} className="text-amber-300" />
                    {t('ብልህ አጋዥ / ሪፈራል እና ምክክር', 'Clinical Helper & Consult')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onViewPatientHistory(activeVisit.card_number)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-[#0B1B3A] flex items-center gap-1.5 cursor-pointer"
                >
                  <History size={14} />
                  {t('ባክ ሂስትሪ (Back History)', 'Full Back History')}
                </button>
              </div>
            </div>

            {/* Lab Results Returned Banner (if any) */}
            {(activeVisit.lab_results?.length > 0 || activeVisit.lab_notes) && (
              <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-2">
                <div className="text-xs font-black text-purple-900 flex items-center gap-1.5">
                  <FlaskConical size={15} />
                  {t('ከላብራቶሪ የተመለሰ ውጤት', 'Returned Laboratory Results')} ({activeVisit.lab_technician_name || 'Lab'})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {activeVisit.lab_results.map((lr) => (
                    <div key={lr.id} className="bg-white rounded-lg p-2.5 border border-purple-200">
                      <div className="font-bold text-slate-900">{lr.test_name}</div>
                      <div className="text-purple-900 font-semibold mt-0.5">
                        {t('ውጤት', 'Result')}: {lr.result || '-'}
                      </div>
                    </div>
                  ))}
                </div>
                {activeVisit.lab_notes && (
                  <p className="text-xs text-purple-900">{activeVisit.lab_notes}</p>
                )}
              </div>
            )}

            {/* Vitals & Diagnosis */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  value={bp}
                  onChange={(e) => setBp(e.target.value)}
                  placeholder="BP (e.g. 120/80)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono outline-none"
                />
                <input
                  type="text"
                  value={temp}
                  onChange={(e) => setTemp(e.target.value)}
                  placeholder="Temp (36.8°C)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono outline-none"
                />
                <input
                  type="text"
                  value={pulse}
                  onChange={(e) => setPulse(e.target.value)}
                  placeholder="Pulse (76 bpm)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono outline-none"
                />
                <input
                  type="text"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder="Weight (kg)"
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono outline-none"
                />
              </div>
              <input
                type="text"
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder={t('የምርመራ ውጤት / Diagnosis', 'Clinical Diagnosis')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold outline-none focus:border-[#0B1B3A]"
              />
              <textarea
                rows={2}
                value={clinicalNotes}
                onChange={(e) => setClinicalNotes(e.target.value)}
                placeholder={t('የሀኪም ማስታወሻ / Clinical Notes', 'Clinical examination notes...')}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#0B1B3A]"
              />
            </div>

            {/* Lab Orders Builder */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-black text-[#0B1B3A] flex items-center gap-1.5">
                <FlaskConical size={15} className="text-purple-700" />
                {t('የላብራቶሪ ምርመራ ማዘዣ', 'Order Laboratory Tests')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_LAB_TESTS.map((test) => (
                  <button
                    key={test}
                    type="button"
                    onClick={() => handleAddLabTest(test)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-purple-500 text-[11px] font-semibold text-slate-800 cursor-pointer"
                  >
                    + {test}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={labInput}
                  onChange={(e) => setLabInput(e.target.value)}
                  placeholder={t('ሌላ የላብራቶሪ ምርመራ ስም...', 'Custom lab test name...')}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleAddLabTest()}
                  className="px-3.5 py-2 rounded-xl bg-purple-700 text-white text-xs font-bold cursor-pointer"
                >
                  {t('ጨምር', 'Add')}
                </button>
              </div>
              {pendingLabOrders.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {pendingLabOrders.map((lo) => (
                    <div
                      key={lo.id}
                      className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-950 text-xs font-bold flex items-center gap-1.5"
                    >
                      <span>{lo.test_name}</span>
                      <button
                        type="button"
                        onClick={() => setPendingLabOrders((p) => p.filter((x) => x.id !== lo.id))}
                        className="text-purple-700 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Pharmacy Prescription Builder with Real-Time Store Availability Check */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-black text-[#0B1B3A] flex items-center gap-1.5">
                <Pill size={15} className="text-emerald-700" />
                {t('የፋርማሲ መድሀኒት/ማተሪያል ማዘዣ (ከስቶር ጋር የተገናኘ)', 'Prescribe Medicine / Supplies (Live Store Check)')}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <select
                    value={rxSelectedItemId}
                    onChange={(e) => {
                      setRxSelectedItemId(e.target.value);
                      const found = inventory.find((x) => x.id === e.target.value);
                      if (found) setRxSearch(found.name_en);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold outline-none"
                  >
                    <option value="">{t('-- ከተመዘገበው ስቶር ይምረጡ --', '-- Select from Registered Store --')}</option>
                    {matchingInventory.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name_am} ({item.name_en}) —{' '}
                        {item.quantity > 0
                          ? t(`አለ (${item.quantity} ${item.unit})`, `In Stock (${item.quantity} ${item.unit})`)
                          : t('አልቋል (0)', 'OUT OF STOCK (0)')}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={rxSearch}
                  onChange={(e) => {
                    setRxSearch(e.target.value);
                    setRxSelectedItemId('');
                  }}
                  placeholder={t('ወይም የመድሀኒት ስም ይፃፉ...', 'Or type medicine/supply name...')}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
              </div>

              {/* Instant Store Warning Banner */}
              {(rxSearch.trim() || exactInvMatch) && (
                <div>
                  {!exactInvMatch ? (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
                      <AlertTriangle size={15} />
                      {t(
                        'ማሳሰቢያ፡ ይህ መድሀኒት/ማተሪያል በክሊኒኩ ስቶር ውስጥ አልተመዘገበም (የለም)።',
                        'Alert: This item is NOT registered / NOT available in clinic store.'
                      )}
                    </div>
                  ) : exactInvMatch.quantity <= 0 ? (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
                      <AlertTriangle size={15} />
                      {t(
                        `ማሳሰቢያ፡ "${exactInvMatch.name_am}" በስቶር ውስጥ ተመዝግቦ አልቋል (Stock: 0)።`,
                        `Out of Stock: "${exactInvMatch.name_en}" has 0 remaining in store.`
                      )}
                    </div>
                  ) : (() => {
                    const exp = getInventoryExpiryStatus(exactInvMatch.expiry_date);
                    if (exp.status === 'expired') {
                      return (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-900 text-xs font-bold flex items-center gap-2">
                          <AlertTriangle size={15} className="text-red-600 shrink-0" />
                          {t(
                            `ማሳሰቢያ፡ "${exactInvMatch.name_am}" የመጠቀሚያ ጊዜው (${exactInvMatch.expiry_date}) አልፏል!`,
                            `EXPIRED: "${exactInvMatch.name_en}" expired on ${exactInvMatch.expiry_date} (blocked in Pharmacy).`
                          )}
                        </div>
                      );
                    }
                    if (exp.status === 'expiring_soon') {
                      return (
                        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-center gap-2">
                          <AlertTriangle size={15} className="text-red-600 shrink-0" />
                          {t(
                            `ቀሪ ${exactInvMatch.quantity} ${exactInvMatch.unit} — በ${exp.daysRemaining} ቀን ውስጥ ያበቃል (${exactInvMatch.expiry_date})`,
                            `In store (${exactInvMatch.quantity} ${exactInvMatch.unit}) — Expires in ${exp.daysRemaining}d (${exactInvMatch.expiry_date})`
                          )}
                        </div>
                      );
                    }
                    return (
                      <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                        <CheckCircle2 size={15} />
                        {t(
                          `በስቶር ውስጥ ይገኛል (${exactInvMatch.quantity} ${exactInvMatch.unit})`,
                          `Available in store (${exactInvMatch.quantity} ${exactInvMatch.unit})`
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  value={rxDosage}
                  onChange={(e) => setRxDosage(e.target.value)}
                  placeholder={t('አወሳሰድ (500mg BID)', 'Dosage')}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
                <input
                  type="text"
                  value={rxDuration}
                  onChange={(e) => setRxDuration(e.target.value)}
                  placeholder={t('ቀናት (5 days)', 'Duration')}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
                <input
                  type="number"
                  min={1}
                  value={rxQty}
                  onChange={(e) => setRxQty(Number(e.target.value))}
                  placeholder="Qty"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddPrescription}
                  className="col-span-3 sm:col-span-1 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  + {t('ማዘዣ ጨምር', 'Add Rx')}
                </button>
              </div>

              {pendingPrescriptions.length > 0 && (
                <div className="space-y-1.5">
                  {pendingPrescriptions.map((rx) => (
                    <div
                      key={rx.id}
                      className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">{rx.item_name}</span>{' '}
                        <span className="font-mono text-slate-600">
                          ×{rx.quantity} ({rx.dosage}, {rx.duration})
                        </span>
                        <span className="block text-[10px] text-slate-500">
                          {t('አዛዥ ሀኪም', 'Ordered by')}: {rx.prescribed_by} ·{' '}
                          {rx.dispense_status === 'out_of_stock'
                            ? t('አልቋል', 'Out of Stock')
                            : rx.dispense_status === 'not_registered'
                            ? t('በስቶር የለም', 'Not Registered')
                            : t('ለፋርማሲ ዝግጁ', 'Pending Pharmacy')}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingPrescriptions((p) => p.filter((x) => x.id !== rx.id))}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Injection & Follow-up Appointment */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-xs font-black text-[#0B1B3A] flex items-center gap-1.5">
                  <Syringe size={15} className="text-blue-700" />
                  {t('የመርፌ ትዕዛዝ (ካለ)', 'Injection Order (Optional)')}
                </div>
                <input
                  type="text"
                  value={injMed}
                  onChange={(e) => setInjMed(e.target.value)}
                  placeholder={t('የመርፌ መድሀኒት ስም', 'Injection medication')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={injDose}
                    onChange={(e) => setInjDose(e.target.value)}
                    placeholder="Dose"
                    className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                  />
                  <select
                    value={injRoute}
                    onChange={(e) => setInjRoute(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold outline-none"
                  >
                    <option value="IM">IM</option>
                    <option value="IV">IV</option>
                    <option value="SC">SC</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={injTotalDoses}
                    onChange={(e) => setInjTotalDoses(Number(e.target.value))}
                    placeholder="Doses"
                    className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddInjection}
                  className="px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  + {t('መርፌ ጨምር', 'Add Injection')}
                </button>
                {pendingInjections.map((inj) => (
                  <div key={inj.id} className="text-xs font-bold text-blue-900 flex justify-between">
                    <span>
                      {inj.medication} ({inj.dose} {inj.route} × {inj.total_doses})
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingInjections((p) => p.filter((x) => x.id !== inj.id))}
                      className="text-red-600 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="text-xs font-black text-[#0B1B3A] flex items-center gap-1.5">
                  <Calendar size={15} className="text-amber-700" />
                  {t('ቀጣይ ቀጠሮ መሙያ (ካለ)', 'Follow-up Appointment (Optional)')}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={apptDate}
                    onChange={(e) => setApptDate(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none"
                  />
                  <input
                    type="time"
                    value={apptTime}
                    onChange={(e) => setApptTime(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono outline-none"
                  />
                </div>
                <input
                  type="text"
                  value={apptReason}
                  onChange={(e) => setApptReason(e.target.value)}
                  placeholder={t('የቀጠሮው ምክንያት (ምሳሌ፡ ለመርፌ / ለድጋሚ ምርመራ)', 'Reason (e.g. follow-up / injection)')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={apptIsInjection}
                    onChange={(e) => setApptIsInjection(e.target.checked)}
                  />
                  {t('ተመላላሽ / የመርፌ ቀጠሮ ነው', 'Repeat / Injection Follow-up')}
                </label>
              </div>
            </div>

            {/* Paperless Routing Buttons */}
            <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2.5 justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleRouteVisit('lab')}
                className="px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FlaskConical size={15} />
                {t('ወደ ላብራቶሪ ላክ', 'Send to Lab')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleRouteVisit('injection')}
                className="px-4 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Syringe size={15} />
                {t('ወደ መርፌ ክፍል ላክ', 'Send to Injection')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleRouteVisit('pharmacy')}
                className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Pill size={15} />
                {t('ወደ ፋርማሲ ላክ', 'Send to Pharmacy')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleRouteVisit('completed')}
                className="px-4 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send size={15} />
                {t('ህክምናውን ጨርሷል', 'Complete & Discharge')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
