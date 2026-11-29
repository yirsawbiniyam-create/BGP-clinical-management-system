import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  QrCode,
  Search,
  Send,
  Clock,
  CheckCircle2,
  UserCheck,
  Loader2,
  Plus,
  Edit3,
  Sparkles
} from 'lucide-react';
import {
  ClinicAssets,
  ClinicPatient,
  ClinicStaff,
  ClinicVisit,
  LangMode,
  VisitType,
  extractIdFromScannedText,
  todayDateKey
} from '../types';
import {
  createClinicVisitAndQueue,
  findRegisteredPatientByCardNumber,
  findRegisteredPatientByPoliceId,
  sendClinicNotification
} from '../firestoreService';
import { QRScannerModal } from './QRScannerModal';
import { MedicalCardPrintPanel } from './MedicalCardPrint';
import { PatientCardEditModal } from './PatientCardEditModal';

interface CardRoomViewProps {
  patients: ClinicPatient[];
  visits: ClinicVisit[];
  staffList: ClinicStaff[];
  assets: ClinicAssets;
  lang: LangMode;
  currentUserName?: string;
  preselectedPatient?: ClinicPatient | null;
  onGoRegister: () => void;
  onViewHistory: (cardNumber: string) => void;
  onOpenAssistant?: (opts: {
    department: 'doctor' | 'lab' | 'pharmacy' | 'injection' | 'card_room' | 'general';
    contextSummary?: string;
    cardNumber?: string;
    visitId?: string;
  }) => void;
}

export function CardRoomView({
  patients,
  visits,
  staffList,
  assets,
  lang,
  currentUserName = 'Card Room',
  preselectedPatient,
  onGoRegister,
  onViewHistory,
  onOpenAssistant
}: CardRoomViewProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  const [searchInput, setSearchInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<ClinicPatient | null>(preselectedPatient || null);
  const [selectedPerson, setSelectedPerson] = useState<string>('self');
  const [visitType, setVisitType] = useState<VisitType>('new');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [showCardModal, setShowCardModal] = useState(false);
  const [editCardOpen, setEditCardOpen] = useState(false);

  useEffect(() => {
    if (preselectedPatient) {
      setSelectedPatient(preselectedPatient);
      setSelectedPerson('self');
    }
  }, [preselectedPatient]);

  const doctors = useMemo(
    () => staffList.filter((s) => s.active !== false && (s.role === 'Doctor' || s.role === 'Injection')),
    [staffList]
  );

  const today = todayDateKey();
  const todayVisits = useMemo(
    () =>
      visits
        .filter((v) => v.date_key === today)
        .sort((a, b) => a.queue_number - b.queue_number),
    [visits, today]
  );

  const handleFindPatient = async (raw?: string) => {
    const val = extractIdFromScannedText(raw ?? searchInput);
    if (!val) return;
    setSearchInput(val);
    setFeedback('');

    const localMatch = patients.find(
      (p) =>
        p.card_number === val.padStart(5, '0') ||
        p.card_number === val ||
        p.police_id_number.toLowerCase() === val.toLowerCase() ||
        p.full_name_am.includes(val) ||
        p.full_name_en.toLowerCase().includes(val.toLowerCase())
    );
    if (localMatch) {
      setSelectedPatient(localMatch);
      setSelectedPerson('self');
      return;
    }

    const byCard = await findRegisteredPatientByCardNumber(val);
    if (byCard) {
      setSelectedPatient(byCard);
      setSelectedPerson('self');
      return;
    }
    const byPolice = await findRegisteredPatientByPoliceId(val);
    if (byPolice) {
      setSelectedPatient(byPolice);
      setSelectedPerson('self');
      return;
    }

    setFeedback(
      t(
        'በዚህ ካርድ ቁጥር ወይም መታወቂያ የተመዘገበ ታካሚ አልተገኘም። መጀመሪያ ካርድ ያውጡ።',
        'No registered patient found for this Card # or Police ID. Register the patient first.'
      )
    );
  };

  const handleDispatchToDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;

    const chosenStaff = doctors.find((d) => d.id === selectedDoctorId);
    const targetStage = visitType === 'injection' ? 'injection' : 'doctor';
    const nextQueue =
      todayVisits.length > 0 ? Math.max(...todayVisits.map((v) => Number(v.queue_number || 0))) + 1 : 1;

    let personNameAm = selectedPatient.full_name_am;
    let personNameEn = selectedPatient.full_name_en || selectedPatient.full_name_am;
    let relationLabel = 'self';

    if (selectedPerson !== 'self') {
      const fam = selectedPatient.family_members?.find((f) => f.id === selectedPerson);
      if (fam) {
        personNameAm = fam.full_name_am;
        personNameEn = fam.full_name_en || fam.full_name_am;
        relationLabel = `${fam.relation}: ${fam.full_name_am}`;
      }
    }

    const nowIso = new Date().toISOString();
    setSending(true);
    setFeedback('');

    try {
      await createClinicVisitAndQueue({
        card_number: selectedPatient.card_number,
        patient_doc_id: selectedPatient.id,
        police_id_number: selectedPatient.police_id_number,
        patient_name_am: personNameAm,
        patient_name_en: personNameEn,
        patient_relation: relationLabel,
        visit_type: visitType,
        current_stage: targetStage,
        stage_status: 'pending',
        queue_number: nextQueue,
        priority_order: nextQueue * 10,
        assigned_doctor_id: chosenStaff?.id || 'general_doctor',
        assigned_doctor_name: chosenStaff
          ? chosenStaff.full_name_am
          : t('የተረኛ / አጠቃላይ ሀኪም', 'Duty / General Physician'),
        assigned_room: chosenStaff?.room_name || chosenStaff?.department || t('ምርመራ ክፍል 1', 'Exam Room 1'),
        chief_complaint: chiefComplaint.trim(),
        vitals: {},
        diagnosis: '',
        clinical_notes: '',
        lab_orders: [],
        lab_results: [],
        lab_notes: '',
        lab_technician_name: '',
        injection_orders: [],
        prescriptions: [],
        appointment: null,
        timeline: [
          {
            at: nowIso,
            from_stage: 'card_room',
            to_stage: targetStage,
            action: `Dispatched from Card Room (Queue #${nextQueue})`,
            by: 'Card Room'
          }
        ],
        date_key: today,
        created_at: nowIso,
        updated_at: nowIso
      });

      await sendClinicNotification({
        title_am: `አዲስ ታካሚ ከካርድ ክፍል ተልኳል (#${selectedPatient.card_number})`,
        title_en: `New Patient Dispatched from Card Room (#${selectedPatient.card_number})`,
        message_am: `${personNameAm} (ወረፋ #${nextQueue}) ወደ ${targetStage === 'injection' ? 'መርፌ ክፍል' : 'ሀኪም ክፍል'} ተልኳል።`,
        message_en: `${personNameEn} (Queue #${nextQueue}) routed to ${targetStage}.`,
        type: 'dispatch',
        target_role: targetStage === 'injection' ? 'Injection' : 'Doctor',
        from_department: 'Card Room',
        to_department: targetStage === 'injection' ? 'Injection Room' : 'Doctor Room',
        card_number: selectedPatient.card_number,
        created_by: currentUserName
      });

      setChiefComplaint('');
      setFeedback(
        t(
          `ካርድ ቁጥር ${selectedPatient.card_number} በወረፋ #${nextQueue} ወደ ሀኪም ክፍል ተልኳል (በመጠባበቅ ላይ / Pending)።`,
          `Card #${selectedPatient.card_number} queued (#${nextQueue}) and dispatched as Pending.`
        )
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search / Scan Patient Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[#0B1B3A] flex items-center gap-2">
              <ClipboardList size={20} className="text-emerald-700" />
              {t('ካርድ ክፍል እና የወረፋ መላኪያ', 'Card Room Reception & Dispatch')}
            </h2>
            <p className="text-xs text-slate-600">
              {t(
                'የታካሚውን ካርድ ቁጥር (00001) ወይም የፖሊስ መታወቂያ ፈልገው ወደ ሚመለከተው ሀኪም ይላኩ።',
                'Look up or scan patient Card # (e.g. 00001) and dispatch to the requested Doctor.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenAssistant && (
              <button
                type="button"
                onClick={() =>
                  onOpenAssistant({
                    department: 'card_room',
                    contextSummary: chiefComplaint ? `Triage note: ${chiefComplaint}` : undefined,
                    cardNumber: selectedPatient?.card_number
                  })
                }
                className="px-3.5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Sparkles size={14} className="text-amber-300" />
                {t('አጋዥ እና ምክክር', 'Helper & Consult')}
              </button>
            )}
            <button
              type="button"
              onClick={onGoRegister}
              className="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus size={15} />
              {t('አዲስ ታካሚ መዝግብ', 'Register New Patient')}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="flex-1 relative">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleFindPatient()}
              placeholder={t('ካርድ ቁጥር (00001)፣ የፖሊስ መታወቂያ ወይም ስም...', 'Card # (00001), Police ID, or name...')}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#0B1B3A]"
            />
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 flex items-center justify-center gap-2 cursor-pointer"
          >
            <QrCode size={16} />
            {t('QR ስካን', 'Scan QR')}
          </button>
          <button
            type="button"
            onClick={() => handleFindPatient()}
            className="px-5 py-2.5 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold cursor-pointer"
          >
            {t('ፈልግ', 'Find')}
          </button>
        </div>

        {/* Quick Patient Pills for Registered Patients */}
        {patients.length > 0 && !selectedPatient && (
          <div className="flex flex-wrap gap-2 pt-1">
            {patients.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedPatient(p);
                  setSelectedPerson('self');
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <span className="font-mono text-emerald-800">#{p.card_number}</span> · {p.full_name_am}
              </button>
            ))}
          </div>
        )}

        {feedback && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
            {feedback}
          </div>
        )}
      </div>

      {/* Selected Patient Dispatch Form */}
      {selectedPatient && (
        <form
          onSubmit={handleDispatchToDoctor}
          className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              {selectedPatient.photo_url && (
                <img
                  src={selectedPatient.photo_url}
                  alt={selectedPatient.full_name_am}
                  className="w-14 h-14 rounded-xl object-cover border border-slate-200"
                />
              )}
              <div>
                <div className="text-xs font-mono font-black text-emerald-800">
                  {t('ካርድ ቁጥር', 'CARD')} #{selectedPatient.card_number} · {selectedPatient.police_id_number}
                </div>
                <div className="text-base font-black text-[#0B1B3A]">{selectedPatient.full_name_am}</div>
                <div className="text-xs text-slate-600">
                  {selectedPatient.phone} · {t('ደም', 'Blood')}: {selectedPatient.blood_type || '-'}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEditCardOpen(true)}
                className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#0B1B3A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 size={14} />
                {t('ካርድ አስተካክል / ቤተሰብ ጨምር', 'Edit Card / Add Family')}
              </button>
              <button
                type="button"
                onClick={() => setShowCardModal(true)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-800 cursor-pointer"
              >
                {t('ካርድ አሳይ/ፕሪንት', 'View / Print Card')}
              </button>
              <button
                type="button"
                onClick={() => onViewHistory(selectedPatient.card_number)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-[#0B1B3A] cursor-pointer"
              >
                {t('የህክምና ታሪክ (History)', 'Medical History')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('ታካሚው ማን ነው?', 'Who is the Patient?')}
              </label>
              <select
                value={selectedPerson}
                onChange={(e) => setSelectedPerson(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none"
              >
                <option value="self">
                  {t('ራሱ አባሉ', 'Member Self')} ({selectedPatient.full_name_am})
                </option>
                {(selectedPatient.family_members || []).map((fm) => (
                  <option key={fm.id} value={fm.id}>
                    {fm.full_name_am} ({fm.relation})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('የአገልግሎት አይነት', 'Visit Type')}
              </label>
              <select
                value={visitType}
                onChange={(e) => setVisitType(e.target.value as VisitType)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none"
              >
                <option value="new">{t('አዲስ ምርመራ (New Visit)', 'New Visit')}</option>
                <option value="followup">{t('ተመላላሽ ታካሚ (Follow-up)', 'Follow-up')}</option>
                <option value="injection">{t('መርፌ / ነርሲንግ (Injection)', 'Injection / Nursing')}</option>
                <option value="appointment">{t('ቀጠሮ ያለው (Appointment)', 'Scheduled Appointment')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('የሚላክበት ሀኪም / ክፍል', 'Assign Doctor / Room')}
              </label>
              <select
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none"
              >
                <option value="">{t('ተረኛ / አጠቃላይ ሀኪም (ምርመራ ክፍል 1)', 'Duty Physician (Exam Room 1)')}</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name_am} — {d.room_name || d.department}{' '}
                    {d.is_on_duty_now ? t('(በስራ ላይ ✓)', '(On Duty ✓)') : t('(ከስራ ውጪ)', '(Off)')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('የታካሚው ዋና ምልክት / ማስታወሻ (አማራጭ)', 'Chief Complaint / Triage Note (Optional)')}
            </label>
            <input
              type="text"
              value={chiefComplaint}
              onChange={(e) => setChiefComplaint(e.target.value)}
              placeholder={t('ምሳሌ፡ ትኩሳት፣ የራስ ምታት፣ ተመላላሽ መርፌ...', 'e.g. Fever, headache, daily injection...')}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#0B1B3A]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={sending}
              className="px-6 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {sending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              {t('ወደ ሀኪም ላክ (ወረፋ ስጥ)', 'Dispatch to Doctor Queue')}
            </button>
          </div>
        </form>
      )}

      {/* Today's Dispatches & Live Acceptance Tracking */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-black text-[#0B1B3A]">
            {t('የዛሬ የካርድ ክፍል መላኪያዎች እና ሁኔታ', 'Today’s Card Room Dispatches & Live Status')}
          </h3>
          <span className="text-xs font-mono font-bold text-slate-500">
            {todayVisits.length} {t('ታካሚዎች', 'visits')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                <th className="px-4 py-3">{t('ወረፋ', 'Queue')}</th>
                <th className="px-4 py-3">{t('ካርድ #', 'Card #')}</th>
                <th className="px-4 py-3">{t('ታካሚ', 'Patient')}</th>
                <th className="px-4 py-3">{t('የተላከበት ሀኪም/ክፍል', 'Assigned Doctor / Room')}</th>
                <th className="px-4 py-3">{t('አሁን ያለበት ደረጃ', 'Current Stage')}</th>
                <th className="px-4 py-3">{t('ሁኔታ', 'Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {todayVisits.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    {t('ዛሬ የተላከ ታካሚ የለም።', 'No dispatches recorded today.')}
                  </td>
                </tr>
              ) : (
                todayVisits.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono font-black text-[#0B1B3A]">#{v.queue_number}</td>
                    <td className="px-4 py-3 font-mono font-black text-emerald-800">{v.card_number}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {v.patient_name_am}
                      {v.patient_relation !== 'self' && (
                        <span className="block text-[11px] text-slate-500 font-normal">{v.patient_relation}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {v.assigned_doctor_name} · {v.assigned_room}
                    </td>
                    <td className="px-4 py-3 font-bold uppercase text-slate-800">{v.current_stage}</td>
                    <td className="px-4 py-3">
                      {v.stage_status === 'pending' ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                          <Clock size={14} /> {t('በመጠባበቅ ላይ (Pending)', 'Pending Arrival')}
                        </span>
                      ) : v.stage_status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                          <CheckCircle2 size={14} /> {t('ተጠናቋል', 'Completed')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-blue-700 font-bold">
                          <UserCheck size={14} /> {t('ደርሷል / በሂደት ላይ', 'Received / In Progress')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Print Modal for Selected Patient Card */}
      {showCardModal && selectedPatient && (
        <div className="fixed inset-0 z-[180] bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-black text-[#0B1B3A]">
                {t('የፖሊስ ዲጂታል የህክምና ካርድ', 'Police Digital Medical Card')} #{selectedPatient.card_number}
              </h3>
              <button
                type="button"
                onClick={() => setShowCardModal(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-bold cursor-pointer"
              >
                {t('ዝጋ', 'Close')}
              </button>
            </div>
            <MedicalCardPrintPanel patient={selectedPatient} assets={assets} lang={lang} />
          </div>
        </div>
      )}

      {selectedPatient && editCardOpen && (
        <PatientCardEditModal
          open={editCardOpen}
          patient={selectedPatient}
          currentUserName={currentUserName}
          lang={lang}
          onClose={() => setEditCardOpen(false)}
          onSaved={(updated) => {
            setSelectedPatient(updated);
            setEditCardOpen(false);
            setFeedback(
              t(
                `ካርድ ቁጥር ${updated.card_number} እና የቤተሰብ መረጃ ተዘምኗል።`,
                `Medical Card #${updated.card_number} updated successfully.`
              )
            );
          }}
        />
      )}

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(val) => handleFindPatient(val)}
        titleAm="የህክምና ካርድ ወይም መታወቂያ QR ስካን"
        titleEn="Scan Medical Card or Police ID QR"
        lang={lang}
      />
    </div>
  );
}
