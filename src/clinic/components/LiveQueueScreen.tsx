import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Clock,
  Maximize2,
  Minimize2,
  Monitor,
  ShieldCheck,
  Stethoscope,
  Users
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { ensureAnonymousFirebaseAuth, handleFirestoreError, OperationType } from '../firestoreService';
import {
  ClinicAssets,
  ClinicQueueDisplay,
  ClinicStaffPresence,
  LangMode,
  StageStatus,
  VisitStage,
  todayDateKey
} from '../types';

interface LiveQueueScreenProps {
  assets: ClinicAssets;
  lang: LangMode;
}

export const LiveQueueScreen: React.FC<LiveQueueScreenProps> = ({ assets, lang }) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const [queueItems, setQueueItems] = useState<ClinicQueueDisplay[]>([]);
  const [staffPresence, setStaffPresence] = useState<ClinicStaffPresence[]>([]);
  const [stageFilter, setStageFilter] = useState<'active' | VisitStage | 'all'>('active');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nowClock, setNowClock] = useState(() => new Date());
  const [recentTransitions, setRecentTransitions] = useState<
    Record<string, { kind: 'stage' | 'status' | 'new'; seq: number }>
  >({});

  const prevStagesRef = useRef<Map<string, { stage: string; status: string }>>(new Map());
  const initialSnapshotDoneRef = useRef(false);
  const transitionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const timer = setInterval(() => setNowClock(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let unsubQueue: (() => void) | undefined;
    let unsubStaff: (() => void) | undefined;
    let cancelled = false;

    const init = async () => {
      await ensureAnonymousFirebaseAuth();
      if (cancelled) return;

      const today = todayDateKey();
      const qQueue = query(
        collection(db, 'clinic_queue_display'),
        where('date_key', '==', today)
      );
      unsubQueue = onSnapshot(
        qQueue,
        (snap) => {
          const rows = snap.docs.map(
            (d) => ({ id: d.id, ...(d.data() as any) } as ClinicQueueDisplay)
          );
          rows.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

          const newlyChanged: Record<string, { kind: 'stage' | 'status' | 'new'; seq: number }> =
            {};
          const nextMap = new Map<string, { stage: string; status: string }>();
          const stamp = Date.now();

          for (const r of rows) {
            nextMap.set(r.id, { stage: r.current_stage, status: r.stage_status });
            if (initialSnapshotDoneRef.current) {
              const prev = prevStagesRef.current.get(r.id);
              if (!prev) {
                newlyChanged[r.id] = { kind: 'new', seq: stamp };
              } else if (prev.stage !== r.current_stage) {
                newlyChanged[r.id] = { kind: 'stage', seq: stamp };
              } else if (prev.status !== r.stage_status) {
                newlyChanged[r.id] = { kind: 'status', seq: stamp };
              }
            }
          }

          prevStagesRef.current = nextMap;
          initialSnapshotDoneRef.current = true;

          if (Object.keys(newlyChanged).length > 0) {
            setRecentTransitions((prev) => ({ ...prev, ...newlyChanged }));
            Object.keys(newlyChanged).forEach((id) => {
              const existingTimer = transitionTimersRef.current.get(id);
              if (existingTimer) clearTimeout(existingTimer);
              const tmr = setTimeout(() => {
                setRecentTransitions((curr) => {
                  if (!curr[id]) return curr;
                  const copy = { ...curr };
                  delete copy[id];
                  return copy;
                });
                transitionTimersRef.current.delete(id);
              }, 3600);
              transitionTimersRef.current.set(id, tmr);
            });
          }

          setQueueItems(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_queue_display')
      );

      unsubStaff = onSnapshot(
        collection(db, 'clinic_staff_presence'),
        (snap) => {
          const rows = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as any) } as ClinicStaffPresence))
            .filter((s) => s.active !== false);
          rows.sort((a, b) => Number(b.is_on_duty_now) - Number(a.is_on_duty_now));
          setStaffPresence(rows);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'clinic_staff_presence')
      );
    };

    init().catch(console.error);
    return () => {
      cancelled = true;
      unsubQueue?.();
      unsubStaff?.();
      transitionTimersRef.current.forEach((tmr) => clearTimeout(tmr));
      transitionTimersRef.current.clear();
    };
  }, []);

  const stageLabel = (stage: string) => {
    switch (stage) {
      case 'card_room':
        return t('ካርድ ክፍል', 'Card Room');
      case 'doctor':
        return t('ሀኪም', 'Doctor');
      case 'lab':
        return t('ላቦራቶሪ', 'Laboratory');
      case 'injection':
        return t('መርፌ ክፍል', 'Injection');
      case 'pharmacy':
        return t('ፋርማሲ', 'Pharmacy');
      case 'completed':
        return t('ተጠናቋል', 'Completed');
      default:
        return stage;
    }
  };

  const statusMeta = (status: StageStatus) => {
    switch (status) {
      case 'in_progress':
        return {
          label: t('በአገልግሎት ላይ', 'In Progress'),
          cls: 'bg-emerald-50 text-emerald-800 border-emerald-200'
        };
      case 'lab_done':
        return {
          label: t('የላብ ውጤት ደርሷል', 'Lab Ready'),
          cls: 'bg-amber-50 text-amber-800 border-amber-300'
        };
      case 'completed':
        return {
          label: t('ተጠናቋል', 'Completed'),
          cls: 'bg-slate-100 text-slate-600 border-slate-200'
        };
      default:
        return {
          label: t('በመጠባበቅ ላይ', 'Waiting'),
          cls: 'bg-sky-50 text-sky-800 border-sky-200'
        };
    }
  };

  const filteredQueue = useMemo(() => {
    if (stageFilter === 'all') return queueItems;
    if (stageFilter === 'active') return queueItems.filter((q) => q.current_stage !== 'completed');
    return queueItems.filter((q) => q.current_stage === stageFilter);
  }, [queueItems, stageFilter]);

  const onDutyStaff = useMemo(
    () => staffPresence.filter((s) => s.is_on_duty_now),
    [staffPresence]
  );
  const offDutyCount = staffPresence.length - onDutyStaff.length;

  const activeDoctorsCount = onDutyStaff.filter((s) => s.role === 'Doctor').length;
  const waitingTotal = queueItems.filter(
    (q) => q.current_stage !== 'completed' && q.stage_status !== 'in_progress'
  ).length;
  const inExamTotal = queueItems.filter(
    (q) => q.current_stage !== 'completed' && q.stage_status === 'in_progress'
  ).length;

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-slate-100 p-4 sm:p-6 overflow-y-auto'
          : 'space-y-4'
      }
    >
      {/* Top Institutional Monitor Header */}
      <div className="bg-[#0B1B3A] text-white rounded-2xl p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-full bg-white/10 border border-[#C89B2B]/70 flex items-center justify-center shrink-0 overflow-hidden">
            {assets.health_logo || assets.police_logo ? (
              <img
                src={assets.health_logo || assets.police_logo}
                alt="Health Logo"
                className="w-full h-full object-cover rounded-full"
              />
            ) : (
              <Monitor className="text-[#C89B2B]" size={22} />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold truncate">
              {t(
                'የመጠበቂያ ክፍል ቀጥታ የወረፋ እና የሀኪሞች ስክሪን',
                'Live Waiting Room Queue & On-Duty Doctors Screen'
              )}
            </h2>
            <p className="text-xs text-slate-300 flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
              <span>
                {t(
                  'ለታካሚ ሚስጥር ጥበቃ የካርድ ቁጥር ብቻ ይታያል (ስም እና የህክምና መረጃ አይታይም)',
                  'Privacy Protected: Card numbers only — patient names & medical info hidden'
                )}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <div className="text-xs text-slate-300 font-medium">{todayDateKey()}</div>
            <div className="text-sm font-bold font-mono tabular-nums text-[#C89B2B]">
              {nowClock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-2 transition-colors"
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            <span className="hidden sm:inline">
              {isFullscreen ? t('ዝጋ', 'Exit Fullscreen') : t('ሙሉ ስክሪን', 'Fullscreen')}
            </span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">
              {t('በመጠባበቅ ላይ', 'Waiting Now')}
            </div>
            <div className="text-2xl font-black text-[#0B1B3A] tabular-nums mt-0.5">
              {waitingTotal}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
            <Clock size={20} />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">
              {t('በአገልግሎት ላይ', 'In Service')}
            </div>
            <div className="text-2xl font-black text-emerald-700 tabular-nums mt-0.5">
              {inExamTotal}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Activity size={20} />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">
              {t('በስራ ላይ ያሉ ሀኪሞች', 'Doctors On Duty')}
            </div>
            <div className="text-2xl font-black text-[#0B1B3A] tabular-nums mt-0.5">
              {activeDoctorsCount}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <Stethoscope size={20} />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold text-slate-500 uppercase">
              {t('ጠቅላላ በስራ ላይ', 'Total Staff On Shift')}
            </div>
            <div className="text-2xl font-black text-slate-900 tabular-nums mt-0.5">
              {onDutyStaff.length}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Users size={20} />
          </div>
        </div>
      </div>

      {/* Side-by-Side Live Queue (Left) & Live On-Duty Staff (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT: Zero-PII Patient Card Number Queue & Movement */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#0B1B3A]">
                {t('የታካሚ ወረፋ እና የክፍል ዝውውር (በካርድ ቁጥር)', 'Live Patient Queue & Stage Movement')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {t('የዛሬው የአገልግሎት ቅደም ተከተል', 'Today’s live service sequence')}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['active', t('ንቁ ወረፋ', 'Active')],
                  ['doctor', t('ሀኪም', 'Doctor')],
                  ['lab', t('ላብ', 'Lab')],
                  ['injection', t('መርፌ', 'Injection')],
                  ['pharmacy', t('ፋርማሲ', 'Pharmacy')],
                  ['completed', t('የተጠናቀቁ', 'Completed')]
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStageFilter(key)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    stageFilter === key
                      ? 'bg-[#0B1B3A] text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {filteredQueue.length === 0 ? (
              <div className="py-16 text-center text-slate-400 text-sm">
                {t('በዚህ ክፍል ውስጥ አሁን ወረፋ የለም።', 'No patients currently in this queue.')}
              </div>
            ) : (
              filteredQueue.map((item, idx) => {
                const badge = statusMeta(item.stage_status);
                const transition = recentTransitions[item.id];
                const isStageMoving = transition?.kind === 'stage' || transition?.kind === 'new';
                const isStatusMoving = transition?.kind === 'status';

                return (
                  <div
                    key={`${item.id}_${transition?.seq || 'stable'}`}
                    style={
                      !transition
                        ? { animationDelay: `${Math.min(idx * 35, 240)}ms` }
                        : undefined
                    }
                    className={`p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3 transition-all duration-500 ease-out border-l-4 ${
                      isStageMoving
                        ? 'animate-queue-stage-transfer border-l-[#C89B2B] bg-amber-50/50'
                        : isStatusMoving
                        ? 'animate-queue-item-enter border-l-emerald-500 bg-emerald-50/30'
                        : 'animate-queue-item-enter border-l-transparent hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`min-w-[54px] h-12 rounded-xl text-white flex flex-col items-center justify-center px-2 transition-colors duration-500 ${
                          isStageMoving
                            ? 'bg-emerald-800 animate-queue-badge-pop shadow-sm'
                            : 'bg-[#0B1B3A]'
                        }`}
                      >
                        <span className="text-[9px] uppercase tracking-wider text-[#C89B2B] font-bold">
                          {t('ወረፋ', 'Q#')}
                        </span>
                        <span className="text-base font-black tabular-nums leading-none">
                          {item.queue_number || '-'}
                        </span>
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-lg font-black text-[#0B1B3A] font-mono tabular-nums tracking-wide">
                            #{item.card_number}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400">
                            {t('ካርድ ቁጥር', 'Card No.')}
                          </span>
                          {isStageMoving && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-extrabold animate-queue-badge-pop">
                              {transition?.kind === 'new'
                                ? t('አዲስ ገብቷል', 'New Check-In')
                                : t('ወደ አዲስ ክፍል ተዛውሯል', 'Stage Updated')}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mt-1 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 transition-colors duration-300">
                            {stageLabel(item.from_stage || 'card_room')}
                          </span>
                          <ArrowRight
                            size={14}
                            className={`text-[#C89B2B] transition-transform duration-300 ${
                              isStageMoving ? 'animate-queue-arrow-glide' : ''
                            }`}
                          />
                          <span
                            className={`px-2.5 py-0.5 rounded-md font-bold transition-all duration-500 ${
                              isStageMoving
                                ? 'bg-[#0B1B3A] text-[#fef08a] animate-queue-badge-pop shadow-xs'
                                : 'bg-blue-50 text-[#0B1B3A]'
                            }`}
                          >
                            {stageLabel(item.current_stage)}
                          </span>
                          {item.assigned_room && (
                            <span className="text-slate-500 transition-opacity duration-300">
                              • {item.assigned_room}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 ml-auto">
                      {item.assigned_doctor_name && (
                        <span className="text-xs font-semibold text-slate-600 hidden sm:inline">
                          {item.assigned_doctor_name}
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-1 rounded-lg border text-xs font-bold transition-all duration-500 ${
                          transition ? 'animate-queue-badge-pop ' : ''
                        }${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT: Live On-Duty Doctors & Clinic Staff by Room */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[#0B1B3A]">
                {t('በስራ ላይ ያሉ ሀኪሞች እና ባለሙያዎች', 'Live On-Duty Doctors & Staff')}
              </h3>
              <p className="text-[11px] text-slate-500">
                {t(
                  'በአቴንዳንስ QR መግቢያ የገቡ ባለሙያዎች በቀጥታ ይታያሉ',
                  'Synced live from QR Staff Attendance check-ins'
                )}
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold tabular-nums">
              {onDutyStaff.length} {t('በስራ ላይ', 'Online')}
            </span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
            {onDutyStaff.length === 0 ? (
              <div className="py-14 px-4 text-center text-slate-400 text-sm">
                {t(
                  'አሁን በስራ መግቢያ የገባ ባለሙያ የለም።',
                  'No staff currently clocked in.'
                )}
              </div>
            ) : (
              onDutyStaff.map((staff) => (
                <div
                  key={staff.id}
                  className="p-3.5 sm:px-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                      <Stethoscope size={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {lang === 'am'
                          ? staff.full_name_am
                          : staff.full_name_en || staff.full_name_am}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {staff.room_name || staff.department} • {staff.role}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block px-2 py-1 rounded-lg text-[11px] font-bold border ${
                        staff.current_mode === 'duty'
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      }`}
                    >
                      {staff.current_mode === 'duty'
                        ? t('ዲዉቲ', 'Duty')
                        : t('መደበኛ ስራ', 'On Shift')}
                    </span>
                    {staff.last_checkin_at && (
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {new Date(staff.last_checkin_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {offDutyCount > 0 && (
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between">
              <span>{t('ከስራ ውጭ / ያልገቡ ባለሙያዎች', 'Off-Shift Registered Staff')}</span>
              <span className="font-bold tabular-nums text-slate-700">{offDutyCount}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
