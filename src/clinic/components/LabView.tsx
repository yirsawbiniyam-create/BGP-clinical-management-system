import React, { useMemo, useState } from 'react';
import { FlaskConical, CheckCircle2, Clock, Send, Sparkles, UserCheck, Users } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ClinicVisit, LabOrderItem, LangMode, todayDateKey } from '../types';
import {
  handleFirestoreError,
  OperationType,
  sendClinicNotification,
  syncQueueDisplay
} from '../firestoreService';

interface LabViewProps {
  visits: ClinicVisit[];
  currentUserName: string;
  lang: LangMode;
  onOpenAssistant?: (opts: {
    department: 'doctor' | 'lab' | 'pharmacy' | 'injection' | 'card_room' | 'general';
    contextSummary?: string;
    cardNumber?: string;
    visitId?: string;
  }) => void;
}

export function LabView({ visits, currentUserName, lang, onOpenAssistant }: LabViewProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const today = todayDateKey();

  const labVisits = useMemo(
    () =>
      visits
        .filter((v) => v.date_key === today && v.current_stage === 'lab')
        .sort((a, b) => a.queue_number - b.queue_number),
    [visits, today]
  );

  const waitingInLab = useMemo(
    () => labVisits.filter((v) => v.stage_status === 'pending'),
    [labVisits]
  );
  const inProgressLab = useMemo(
    () => labVisits.filter((v) => v.stage_status === 'in_progress'),
    [labVisits]
  );

  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [resultDrafts, setResultDrafts] = useState<Record<string, Record<string, string>>>({});
  const [labNoteDrafts, setLabNoteDrafts] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const activeVisit = useMemo(
    () => inProgressLab.find((v) => v.id === selectedVisitId) || inProgressLab[0] || null,
    [inProgressLab, selectedVisitId]
  );

  const handleAcceptIntoLab = async (v: ClinicVisit) => {
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        stage_status: 'in_progress',
        lab_technician_name: currentUserName,
        updated_at: nowIso,
        timeline: [
          ...(v.timeline || []),
          {
            at: nowIso,
            from_stage: 'lab',
            to_stage: 'lab',
            action: 'Lab accepted sample — In Testing',
            by: currentUserName
          }
        ]
      });
      await syncQueueDisplay(v.id, {
        card_number: v.card_number,
        queue_number: v.queue_number,
        from_stage: 'lab',
        current_stage: 'lab',
        stage_status: 'in_progress',
        assigned_room: t('ላብራቶሪ ክፍል', 'Laboratory'),
        assigned_doctor_name: v.assigned_doctor_name,
        date_key: v.date_key,
        updated_at: nowIso
      });
      setSelectedVisitId(v.id);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    }
  };

  const handleSendResultsBack = async (v: ClinicVisit) => {
    setSubmittingId(v.id);
    const nowIso = new Date().toISOString();
    const perVisitDrafts = resultDrafts[v.id] || {};
    const completedResults: LabOrderItem[] = (v.lab_orders || []).map((o) => ({
      ...o,
      result: (perVisitDrafts[o.id] ?? o.result ?? 'Normal / Negative').trim(),
      status: 'completed',
      completed_at: nowIso
    }));

    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        lab_orders: completedResults,
        lab_results: completedResults,
        lab_notes: (labNoteDrafts[v.id] ?? v.lab_notes ?? '').trim(),
        lab_technician_name: currentUserName,
        current_stage: 'doctor',
        stage_status: 'lab_done',
        // Priority boost so finished lab returns go ahead of slower multi-step tasks
        priority_order: Math.max(1, v.queue_number * 10 - 5),
        updated_at: nowIso,
        timeline: [
          ...(v.timeline || []),
          {
            at: nowIso,
            from_stage: 'lab',
            to_stage: 'doctor',
            action: 'Lab completed tests and sent results back to Doctor',
            by: currentUserName
          }
        ]
      });

      await syncQueueDisplay(v.id, {
        card_number: v.card_number,
        queue_number: v.queue_number,
        from_stage: 'lab',
        current_stage: 'doctor',
        stage_status: 'lab_done',
        assigned_room: v.assigned_room,
        assigned_doctor_name: v.assigned_doctor_name,
        date_key: v.date_key,
        updated_at: nowIso
      });
      await sendClinicNotification({
        title_am: `የላቦራቶሪ ውጤት ተጠናቅቆ ተመልሷል (#${v.card_number})`,
        title_en: `Lab Results Ready (#${v.card_number})`,
        message_am: `${v.patient_name_am} የላብራቶሪ ምርመራ ውጤት በ ${currentUserName} ተሞልቶ ወደ ${v.assigned_doctor_name} ተመልሷል።`,
        message_en: `Lab results for ${v.patient_name_en || v.patient_name_am} returned to ${v.assigned_doctor_name}.`,
        type: 'lab',
        target_role: 'Doctor',
        from_department: 'Laboratory',
        to_department: 'Doctor Room',
        card_number: v.card_number,
        visit_id: v.id,
        created_by: currentUserName
      });
      setSelectedVisitId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#0B1B3A] flex items-center gap-2">
            <FlaskConical size={20} className="text-purple-700" />
            {t('ላብራቶሪ ክፍል — የብዙ ታካሚዎች በአንድ ጊዜ መመርመሪያ', 'Laboratory — Concurrent Multi-Patient Processing')}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {t(
              'በርካታ ታካሚዎችን በአንዴ ተቀብለው በየራሳቸው ዝርዝር ውጤቱን እየሞሉ ለላከው ሀኪም መልሰው መላክ ይችላሉ።',
              'Accept multiple patients simultaneously into active testing, enter results per patient, and return electronically to the ordering Doctor.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-xs font-bold">
          <span className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-mono">
            {t('ወረፋ', 'Waiting')}: {waitingInLab.length}
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 font-mono">
            {t('በምርመራ ላይ', 'In Testing')}: {inProgressLab.length}
          </span>
          {onOpenAssistant && (
            <button
              type="button"
              onClick={() => {
                const testsSummary = activeVisit
                  ? (activeVisit.lab_orders || [])
                      .map((o) => {
                        const draftVal = (resultDrafts[activeVisit.id] || {})[o.id] || o.result || '';
                        return `${o.test_name}${draftVal ? `: ${draftVal}` : ''}`;
                      })
                      .join('; ')
                  : '';
                const summary = activeVisit
                  ? [
                      activeVisit.chief_complaint ? `Complaint: ${activeVisit.chief_complaint}` : '',
                      testsSummary ? `Ordered lab tests/draft results: ${testsSummary}` : '',
                      (labNoteDrafts[activeVisit.id] || activeVisit.lab_notes)
                        ? `Lab notes: ${labNoteDrafts[activeVisit.id] || activeVisit.lab_notes}`
                        : ''
                    ]
                      .filter(Boolean)
                      .join('\n')
                  : undefined;
                onOpenAssistant({
                  department: 'lab',
                  contextSummary: summary,
                  cardNumber: activeVisit?.card_number,
                  visitId: activeVisit?.id
                });
              }}
              className="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles size={14} className="text-amber-300" />
              {t('የላብራቶሪ አጋዥ እና ምክክር', 'Lab Helper & Consult')}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Waiting Queue + Concurrent Active Testing List */}
        <div className="lg:col-span-5 space-y-4">
          {/* Waiting Queue */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-amber-50 border-b border-amber-200 text-xs font-black text-amber-950 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Clock size={14} /> {t('ወረፋ የሚጠብቁ (Pending Lab)', 'Waiting for Lab Intake')}
              </span>
              <span className="font-mono">{waitingInLab.length}</span>
            </div>
            <div className="divide-y divide-slate-100">
              {waitingInLab.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  {t('ወረፋ ላይ ያለ የላብራቶሪ ታካሚ የለም።', 'No waiting lab requests.')}
                </div>
              ) : (
                waitingInLab.map((v) => (
                  <div key={v.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-black text-emerald-800">
                        #{v.queue_number} · {t('ካርድ', 'Card')} {v.card_number}
                      </div>
                      <div className="text-sm font-bold text-slate-900 truncate">{v.patient_name_am}</div>
                      <div className="text-[11px] text-slate-500">
                        {(v.lab_orders || []).length} {t('ምርመራዎች', 'tests')} · {v.assigned_doctor_name}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleAcceptIntoLab(v)}
                      className="px-3 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <UserCheck size={14} />
                      {t('ተቀበል / ጀምር', 'Accept')}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Concurrent Active Testing Batch */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-[#0B1B3A] text-white text-xs font-black flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Users size={14} className="text-[#E5C158]" />
                {t('በአንዴ በምርመራ ላይ ያሉ ዝርዝር', 'Active Concurrent Lab List')}
              </span>
              <span className="font-mono">{inProgressLab.length}</span>
            </div>
            <div className="divide-y divide-slate-100">
              {inProgressLab.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-500">
                  {t('በምርመራ ላይ ያለ ታካሚ የለም። ከላይ ካሉት ይቀበሉ።', 'No active patients in lab processing yet.')}
                </div>
              ) : (
                inProgressLab.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVisitId(v.id)}
                    className={`w-full p-4 text-left transition-colors cursor-pointer ${
                      activeVisit?.id === v.id ? 'bg-purple-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-black text-purple-900">
                        #{v.queue_number} · {t('ካርድ', 'Card')} {v.card_number}
                      </span>
                      <span className="text-[11px] font-bold text-purple-700">
                        {t('በምርመራ ላይ', 'In Testing')}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{v.patient_name_am}</div>
                    <div className="text-[11px] text-slate-500">
                      {(v.lab_orders || []).map((o) => o.test_name).join(', ')}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Enter Lab Results for Selected Active Patient */}
        <div className="lg:col-span-7">
          {!activeVisit ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
              {t(
                'ውጤት ለመሙላት ከግራ በኩል "በምርመራ ላይ" ካለው ዝርዝር ታካሚ ይምረጡ።',
                'Select a patient from the Active Lab List to enter test results.'
              )}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <div>
                  <div className="text-xs font-mono font-black text-purple-800">
                    {t('ካርድ', 'Card')} #{activeVisit.card_number} · {t('ወረፋ', 'Queue')} #{activeVisit.queue_number}
                  </div>
                  <h3 className="text-lg font-black text-[#0B1B3A]">{activeVisit.patient_name_am}</h3>
                  <div className="text-xs text-slate-600">
                    {t('የላከው ሀኪም', 'Ordering Doctor')}: {activeVisit.assigned_doctor_name}
                  </div>
                </div>
                <span className="px-3 py-1 rounded-lg bg-purple-100 text-purple-900 text-xs font-bold">
                  {t('በምርመራ ላይ', 'Testing Active')}
                </span>
              </div>

              <div className="space-y-3">
                {(activeVisit.lab_orders || []).map((order) => (
                  <div key={order.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="text-xs font-black text-slate-900">{order.test_name}</div>
                    <input
                      type="text"
                      value={resultDrafts[activeVisit.id]?.[order.id] ?? order.result ?? ''}
                      onChange={(e) =>
                        setResultDrafts((prev) => ({
                          ...prev,
                          [activeVisit.id]: {
                            ...(prev[activeVisit.id] || {}),
                            [order.id]: e.target.value
                          }
                        }))
                      }
                      placeholder={t('ውጤቱን እዚህ ይፃፉ (ምሳሌ: Negative / Positive / Normal)', 'Enter test result here...')}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm outline-none focus:border-purple-600"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('የላብራቶሪ ባለሙያ ማስታወሻ', 'Lab Technician Summary Note')}
                </label>
                <textarea
                  rows={2}
                  value={labNoteDrafts[activeVisit.id] ?? activeVisit.lab_notes ?? ''}
                  onChange={(e) =>
                    setLabNoteDrafts((prev) => ({ ...prev, [activeVisit.id]: e.target.value }))
                  }
                  placeholder={t('ተጨማሪ ማብራሪያ ካለ...', 'Optional lab notes...')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  disabled={submittingId === activeVisit.id}
                  onClick={() => handleSendResultsBack(activeVisit)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submittingId === activeVisit.id ? (
                    <CheckCircle2 size={15} className="animate-pulse" />
                  ) : (
                    <Send size={15} />
                  )}
                  {t('ውጤቱን ጨርሼ ለሀኪሙ መልስ', 'Complete Lab & Return Results to Doctor')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
