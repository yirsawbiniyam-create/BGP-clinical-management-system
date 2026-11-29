import React, { useMemo, useState } from 'react';
import { Syringe, CheckCircle2, UserCheck, Calendar, Sparkles } from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ClinicVisit, LangMode, todayDateKey } from '../types';
import {
  handleFirestoreError,
  OperationType,
  sendClinicNotification,
  syncQueueDisplay
} from '../firestoreService';

interface InjectionViewProps {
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

export function InjectionView({
  visits,
  currentUserName,
  lang,
  onOpenAssistant
}: InjectionViewProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const today = todayDateKey();
  const [busyId, setBusyId] = useState<string | null>(null);

  const injectionQueue = useMemo(
    () =>
      visits
        .filter((v) => v.date_key === today && v.current_stage === 'injection')
        .sort((a, b) => a.queue_number - b.queue_number),
    [visits, today]
  );

  const scheduledInjectionFollowups = useMemo(
    () =>
      visits.filter(
        (v) => v.appointment?.is_injection_followup && v.appointment.status === 'scheduled'
      ),
    [visits]
  );

  const handleAccept = async (v: ClinicVisit) => {
    setBusyId(v.id);
    const nowIso = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        stage_status: 'in_progress',
        updated_at: nowIso,
        timeline: [
          ...(v.timeline || []),
          {
            at: nowIso,
            from_stage: 'injection',
            to_stage: 'injection',
            action: 'Patient admitted to Injection / Nursing room',
            by: currentUserName
          }
        ]
      });
      await syncQueueDisplay(v.id, {
        card_number: v.card_number,
        queue_number: v.queue_number,
        from_stage: 'injection',
        current_stage: 'injection',
        stage_status: 'in_progress',
        assigned_room: t('መርፌ ክፍል', 'Injection Room'),
        assigned_doctor_name: currentUserName,
        date_key: v.date_key,
        updated_at: nowIso
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleAdministerDose = async (v: ClinicVisit, orderId: string) => {
    setBusyId(v.id);
    const nowIso = new Date().toISOString();
    const updatedOrders = (v.injection_orders || []).map((o) => {
      if (o.id !== orderId) return o;
      const nextCount = Math.min(o.total_doses, Number(o.administered_doses || 0) + 1);
      return {
        ...o,
        administered_doses: nextCount,
        status: nextCount >= o.total_doses ? ('completed' as const) : ('pending' as const),
        last_given_at: nowIso,
        given_by: currentUserName
      };
    });

    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        injection_orders: updatedOrders,
        updated_at: nowIso
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleFinishInjection = async (v: ClinicVisit, nextStage: 'pharmacy' | 'completed') => {
    setBusyId(v.id);
    const nowIso = new Date().toISOString();
    const nextStatus = nextStage === 'completed' ? 'completed' : 'pending';
    try {
      await updateDoc(doc(db, 'clinic_visits', v.id), {
        current_stage: nextStage,
        stage_status: nextStatus,
        updated_at: nowIso,
        timeline: [
          ...(v.timeline || []),
          {
            at: nowIso,
            from_stage: 'injection',
            to_stage: nextStage,
            action: `Injection room finished; moved to ${nextStage}`,
            by: currentUserName
          }
        ]
      });
      await syncQueueDisplay(v.id, {
        card_number: v.card_number,
        queue_number: v.queue_number,
        from_stage: 'injection',
        current_stage: nextStage,
        stage_status: nextStatus,
        assigned_room: nextStage === 'pharmacy' ? t('ፋርማሲ', 'Pharmacy') : t('ተጠናቋል', 'Completed'),
        assigned_doctor_name: v.assigned_doctor_name,
        date_key: v.date_key,
        updated_at: nowIso
      });
      await sendClinicNotification({
        title_am: `መርፌ ክፍል (#${v.card_number}) ወደ ${nextStage === 'pharmacy' ? 'ፋርማሲ' : 'ተጠናቋል'}`,
        title_en: `Injection Room (#${v.card_number}) -> ${nextStage}`,
        message_am: `${v.patient_name_am} የመርፌ አገልግሎት በ ${currentUserName} ተጠናቅቋል።`,
        message_en: `Injection treatment for ${v.patient_name_en || v.patient_name_am} completed by ${currentUserName}.`,
        type: nextStage === 'pharmacy' ? 'pharmacy' : 'injection',
        target_role: nextStage === 'pharmacy' ? 'Pharmacy' : 'CardRoom',
        from_department: 'Injection Room',
        to_department: nextStage,
        card_number: v.card_number,
        visit_id: v.id,
        created_by: currentUserName
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `clinic_visits/${v.id}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#0B1B3A] flex items-center gap-2">
            <Syringe size={20} className="text-blue-700" />
            {t('የመርፌ እና ተመላላሽ ታካሚዎች ክፍል', 'Injection & Repeat Follow-Up Station')}
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            {t(
              'የመርፌ ትዕዛዝ ያላቸውን እና ተመላላሽ የመርፌ ቀጠሮዎችን እዚህ ያስተናግዱ።',
              'Administer ordered injections and track multi-dose repeat follow-up patients.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-xs font-black px-3 py-1.5 rounded-xl bg-blue-50 text-blue-900 border border-blue-200">
            {injectionQueue.length} {t('ዛሬ', 'today')}
          </span>
          {onOpenAssistant && (
            <button
              type="button"
              onClick={() =>
                onOpenAssistant({
                  department: 'injection',
                  contextSummary:
                    injectionQueue.length > 0
                      ? `Pending injections: ${injectionQueue
                          .flatMap((v) =>
                            (v.injection_orders || []).map((o) => `${o.medication} (${o.dose} ${o.route})`)
                          )
                          .slice(0, 8)
                          .join(', ')}`
                      : undefined
                })
              }
              className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles size={14} className="text-amber-300" />
              {t('አጋዥ እና ምክክር', 'Helper & Consult')}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {injectionQueue.length === 0 ? (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            {t('አሁን በመርፌ ክፍል ውስጥ ያለ ታካሚ የለም።', 'No patients currently in the Injection queue.')}
          </div>
        ) : (
          injectionQueue.map((v) => (
            <div key={v.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-mono font-black text-emerald-800">
                    #{v.queue_number} · {t('ካርድ', 'Card')} {v.card_number}
                  </span>
                  <h3 className="text-base font-black text-[#0B1B3A]">{v.patient_name_am}</h3>
                </div>
                {v.stage_status === 'pending' ? (
                  <button
                    type="button"
                    disabled={busyId === v.id}
                    onClick={() => handleAccept(v)}
                    className="px-3 py-2 rounded-xl bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserCheck size={14} />
                    {t('ተቀበል', 'Accept')}
                  </button>
                ) : (
                  <span className="text-xs font-bold text-blue-700">{t('በመርፌ ክፍል ውስጥ', 'In Room')}</span>
                )}
              </div>

              {(v.injection_orders || []).length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-600">
                  {t('ተመላላሽ የመርፌ / ነርሲንግ ጉብኝት', 'Repeat injection / nursing visit')}
                </div>
              ) : (
                <div className="space-y-2">
                  {v.injection_orders.map((inj) => (
                    <div
                      key={inj.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <div className="font-bold text-slate-900">
                          {inj.medication} ({inj.dose} · {inj.route})
                        </div>
                        <div className="text-slate-600 font-mono">
                          {t('የተሰጠ', 'Given')}: {inj.administered_doses}/{inj.total_doses}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === v.id || inj.administered_doses >= inj.total_doses}
                        onClick={() => handleAdministerDose(v, inj.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                      >
                        {inj.administered_doses >= inj.total_doses
                          ? t('ተጠናቋል ✓', 'Done ✓')
                          : t('ተሰጥቷል +1', 'Give Dose +1')}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
                {v.prescriptions?.length > 0 && (
                  <button
                    type="button"
                    disabled={busyId === v.id}
                    onClick={() => handleFinishInjection(v, 'pharmacy')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {t('ወደ ፋርማሲ ላክ', 'Send to Pharmacy')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => handleFinishInjection(v, 'completed')}
                  className="px-4 py-2 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  {t('ጨርሷል', 'Complete Visit')}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Scheduled Repeat Injection Follow-Ups */}
      {scheduledInjectionFollowups.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-black text-[#0B1B3A] flex items-center gap-2">
            <Calendar size={16} className="text-amber-700" />
            {t('ቀጠሮ ያላቸው ተመላላሽ የመርፌ ታካሚዎች', 'Scheduled Repeat Injection Follow-Ups')}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {scheduledInjectionFollowups.map((v) => (
              <div key={v.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                <div className="font-mono font-black text-emerald-800">#{v.card_number}</div>
                <div className="font-bold text-slate-900">{v.patient_name_am}</div>
                <div className="text-slate-600 mt-1">
                  {v.appointment?.date} · {v.appointment?.time} — {v.appointment?.reason}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
