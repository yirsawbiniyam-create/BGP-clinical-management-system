import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CreditCard,
  Edit3,
  FileDown,
  FileText,
  FlaskConical,
  History,
  Loader2,
  Lock,
  Pill,
  Printer,
  QrCode,
  Search,
  Shield,
  Stethoscope,
  Syringe,
  User,
  Users
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  ensureAnonymousFirebaseAuth,
  findRegisteredPatientByCardNumber,
  findRegisteredPatientByPoliceId
} from '../firestoreService';
import {
  ClinicAssets,
  ClinicPatient,
  ClinicVisit,
  LangMode,
  extractIdFromScannedText,
  sanitizeText
} from '../types';
import { QRScannerModal } from './QRScannerModal';
import { MedicalCardPrintPanel } from './MedicalCardPrint';
import { PatientCardEditModal } from './PatientCardEditModal';

interface PatientHistoryPortalProps {
  initialCardNumber?: string;
  standalone?: boolean;
  lockedToInitialCard?: boolean;
  requireVerification?: boolean;
  patients?: ClinicPatient[];
  visits?: ClinicVisit[];
  assets: ClinicAssets;
  currentUserName?: string;
  lang: LangMode;
  onChangeLang?: (next: LangMode) => void;
  onBackToLogin?: () => void;
}

export const PatientHistoryPortal: React.FC<PatientHistoryPortalProps> = ({
  initialCardNumber = '',
  standalone = false,
  lockedToInitialCard = false,
  requireVerification = false,
  patients = [],
  visits = [],
  assets,
  currentUserName = 'Clinic Staff',
  lang,
  onChangeLang,
  onBackToLogin
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const [searchInput, setSearchInput] = useState(initialCardNumber);
  const [verifySecret, setVerifySecret] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [patient, setPatient] = useState<ClinicPatient | null>(null);
  const [patientVisits, setPatientVisits] = useState<ClinicVisit[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showCardModal, setShowCardModal] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [previewLetter, setPreviewLetter] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const historySheetRef = useRef<HTMLDivElement | null>(null);

  const handleLookup = async (rawQuery?: string, fromQrScan = false) => {
    const clean = extractIdFromScannedText(rawQuery ?? searchInput);
    setErrorMsg(null);
    if (!clean) {
      setErrorMsg(
        t('እባክዎ የካርድ ቁጥር (00001) ወይም የፖሊስ መታወቂያ ቁጥር ያስገቡ።', 'Enter Medical Card # or Police ID #.')
      );
      return;
    }

    if (requireVerification && !fromQrScan && !verifySecret.trim()) {
      setErrorMsg(
        t(
          'ለደህንነት ሲባል የስልክዎን የመጨረሻ 4 ቁጥሮች ወይም የፖሊስ መታወቂያ ቁጥርዎን ያስገቡ (ወይም የካርድዎን QR ስካን ያድርጉ)።',
          'For privacy, enter the last 4 digits of your phone or your Police ID # (or scan your card QR).'
        )
      );
      return;
    }

    setLoading(true);
    try {
      await ensureAnonymousFirebaseAuth();

      // Only check in-memory patient array when NOT in standalone mode
      let foundPatient: ClinicPatient | null =
        !standalone && patients.length > 0
          ? patients.find(
              (p) =>
                p.card_number === clean.padStart(5, '0') ||
                p.card_number === clean ||
                p.police_id_number.toLowerCase() === clean.toLowerCase()
            ) || null
          : null;

      if (!foundPatient) {
        foundPatient =
          (await findRegisteredPatientByCardNumber(clean)) ||
          (!lockedToInitialCard ? await findRegisteredPatientByPoliceId(clean) : null);
      }

      if (!foundPatient) {
        setPatient(null);
        setPatientVisits([]);
        setErrorMsg(t('ታካሚው በሲስተሙ ውስጥ አልተገኘም።', 'Patient record not found.'));
        return;
      }

      // Enforce ownership verification when patient manually looks up in /my-card
      if (requireVerification && !fromQrScan) {
        const cleanSecret = verifySecret.trim().toLowerCase();
        const phoneDigits = (foundPatient.phone || '').replace(/\D/g, '');
        const last4 = phoneDigits.slice(-4);
        const matchesPhone =
          Boolean(last4 && cleanSecret.replace(/\D/g, '') === last4) ||
          Boolean(phoneDigits && cleanSecret.replace(/\D/g, '') === phoneDigits);
        const matchesPoliceId =
          foundPatient.police_id_number.toLowerCase() === cleanSecret;

        if (!matchesPhone && !matchesPoliceId) {
          setPatient(null);
          setPatientVisits([]);
          setErrorMsg(
            t(
              'ያስገቡት የማረጋገጫ ስልክ ቁጥር / የፖሊስ መታወቂያ ከካርዱ ባለቤት ጋር አልተዛመደም። የሌላ ሰው ማህደር ማየት አይፈቀድም።',
              'Verification failed: phone / Police ID does not match this card holder.'
            )
          );
          return;
        }
      }

      setPatient(foundPatient);

      if (visits.length > 0 && !standalone) {
        const matched = visits
          .filter((v) => v.card_number === foundPatient!.card_number)
          .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
        setPatientVisits(matched);
      } else {
        const vq = query(
          collection(db, 'clinic_visits'),
          where('card_number', '==', foundPatient.card_number),
          limit(25)
        );
        const vsnap = await getDocs(vq);
        const rows = vsnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) } as ClinicVisit))
          .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
        setPatientVisits(rows);
      }
    } catch (e: any) {
      setErrorMsg(e?.message || t('ፍለጋው አልተሳካም።', 'Lookup failed.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCardNumber) {
      handleLookup(initialCardNumber, true);
    }
  }, [initialCardNumber]);

  const handleDownloadHistoryPdf = async () => {
    if (!historySheetRef.current || !patient) return;
    setExportingPdf(true);
    try {
      const canvas = await html2canvas(historySheetRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pdfW = pdf.internal.pageSize.getWidth();
      const pdfH = pdf.internal.pageSize.getHeight();
      const imgW = pdfW - 16;
      const imgH = (canvas.height * imgW) / canvas.width;
      let heightLeft = imgH;
      let position = 8;

      pdf.addImage(imgData, 'PNG', 8, position, imgW, imgH);
      heightLeft -= pdfH - 16;
      while (heightLeft > 0) {
        position = heightLeft - imgH + 8;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 8, position, imgW, imgH);
        heightLeft -= pdfH - 16;
      }
      pdf.save(`Patient-History-${patient.card_number}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  const scheduledAppointments = patientVisits.filter((v) => v.appointment?.date);

  return (
    <div className={standalone ? 'min-h-screen bg-slate-100 p-3 sm:p-6' : 'space-y-4'}>
      <div className={standalone ? 'max-w-4xl mx-auto space-y-4' : 'space-y-4'}>
        {standalone && (
          <div className="no-print bg-[#0B1B3A] text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-white border-2 border-[#C89B2B] overflow-hidden flex items-center justify-center shrink-0">
                {assets.health_logo || assets.police_logo ? (
                  <img
                    src={assets.health_logo || assets.police_logo}
                    alt="Logo"
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  <Shield size={20} className="text-[#0B1B3A]" />
                )}
              </div>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-extrabold truncate">
                  {t('የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ', 'BG Police Health Department')}
                </h1>
                <p className="text-xs text-slate-300 truncate">
                  {t(
                    'የግል የታካሚ ካርድ እና የህክምና ታሪክ (የተገደበ እይታ)',
                    'Private Patient Medical Card & History (Restricted View)'
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onBackToLogin && (
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1.5"
                >
                  <ArrowLeft size={14} />
                  <span>{t('ተመለስ', 'Back')}</span>
                </button>
              )}
              {onChangeLang && (
                <button
                  type="button"
                  onClick={() => onChangeLang(lang === 'am' ? 'en' : 'am')}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold"
                >
                  {lang === 'am' ? 'English' : 'አማርኛ'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Strict Isolation Notice when locked to a scanned QR card */}
        {lockedToInitialCard && (
          <div className="no-print p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
            <Lock size={15} className="text-emerald-700 shrink-0" />
            <span>
              {t(
                `በQR ስካን የተከፈተ የግል ማህደር — ካርድ #${initialCardNumber} ብቻ (ወደ ሌሎች ታካሚዎች ወይም ዋና ሲስተም መግባት የተከለከለ ነው)`,
                `Private QR Session — Restricted strictly to Card #${initialCardNumber} only.`
              )}
            </span>
          </div>
        )}

        {/* Search / Verification Bar (HIDDEN when locked via direct QR scan /card/:id) */}
        {!lockedToInitialCard && (
          <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(sanitizeText(e.target.value, 64))}
                  onKeyDown={(e) => e.key === 'Enter' && handleLookup(undefined, false)}
                  placeholder={t(
                    'የህክምና ካርድ ቁጥር (00001) ወይም የፖሊስ መታወቂያ ቁጥር...',
                    'Medical Card # (00001) or Police ID #...'
                  )}
                  className="w-full min-h-[46px] pl-10 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1B3A]"
                />
              </div>

              {requireVerification && (
                <div className="flex-1 min-w-[200px]">
                  <input
                    type="text"
                    value={verifySecret}
                    onChange={(e) => setVerifySecret(sanitizeText(e.target.value, 64))}
                    onKeyDown={(e) => e.key === 'Enter' && handleLookup(undefined, false)}
                    placeholder={t(
                      'ማረጋገጫ፡ የስልክ መጨረሻ 4 ቁጥር ወይም ፖሊስ መታወቂያ*',
                      'Verify: Last 4 phone digits or Police ID*'
                    )}
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1B3A]"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="min-h-[46px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
              >
                <QrCode size={17} />
                <span>{t('QR ስካን', 'Scan QR')}</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleLookup(undefined, false)}
                className="min-h-[46px] px-5 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-xs font-bold"
              >
                {loading ? t('በመፈለግ ላይ...', 'Searching...') : t('ማህደሬን አሳይ', 'View History')}
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        {loading && !patient && (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 flex flex-col items-center gap-2 text-slate-500 text-xs font-bold">
            <Loader2 size={24} className="animate-spin text-[#0B1B3A]" />
            <span>{t('የታካሚ ማህደር በመጫን ላይ...', 'Loading medical record...')}</span>
          </div>
        )}

        {patient && (
          <div ref={historySheetRef} className="space-y-4">
            {/* Patient Header Summary + Actions */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-20 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                  {patient.photo_url ? (
                    <img
                      src={patient.photo_url}
                      alt={patient.full_name_am}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User size={28} className="text-slate-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-lg bg-[#0B1B3A] text-[#C89B2B] text-xs font-black font-mono tabular-nums">
                      #{patient.card_number}
                    </span>
                    <span className="text-xs font-semibold text-slate-500 font-mono">
                      {t('ፖሊስ መታወቂያ፡', 'Police ID:')} {patient.police_id_number}
                    </span>
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900 mt-1 truncate">
                    {lang === 'am'
                      ? patient.full_name_am
                      : patient.full_name_en || patient.full_name_am}
                  </h2>
                  <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1 mt-0.5">
                    <span>
                      {t('ስልክ፡', 'Phone:')} {patient.phone}
                    </span>
                    <span>
                      {t('የደም አይነት፡', 'Blood:')}{' '}
                      <strong className="text-rose-700">{patient.blood_type || '-'}</strong>
                    </span>
                    <span>
                      {t('የቤተሰብ ታካሚዎች፡', 'Family Dependents:')}{' '}
                      <strong>{patient.family_members?.length || 0}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCardModal((v) => !v)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <CreditCard size={15} />
                  <span>
                    {showCardModal
                      ? t('ካርድ ደብቅ', 'Hide Card')
                      : t('ካርድ / ፕሪንት / PDF', 'Card / Print / PDF')}
                  </span>
                </button>

                {!standalone && (
                  <button
                    type="button"
                    onClick={() => setEditModalOpen(true)}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#0B1B3A] text-xs font-extrabold flex items-center gap-1.5"
                  >
                    <Edit3 size={15} />
                    <span>{t('ካርድ አስተካክል / ቤተሰብ ጨምር', 'Edit Card / Add Family')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer size={15} />
                  <span>{t('ታሪክ ፕሪንት', 'Print')}</span>
                </button>

                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleDownloadHistoryPdf}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {exportingPdf ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
                  <span>{t('ታሪክ PDF አውርድ', 'Download PDF')}</span>
                </button>
              </div>
            </div>

            {showCardModal && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4">
                <MedicalCardPrintPanel patient={patient} assets={assets} lang={lang} />
              </div>
            )}

            {/* Family Dependents */}
            {patient.family_members && patient.family_members.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <h3 className="text-sm font-extrabold text-[#0B1B3A] flex items-center gap-2">
                  <Users size={16} />
                  <span>{t('የተፈቀዱ የቤተሰብ ታካሚዎች', 'Commission-Approved Family Dependents')}</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {patient.family_members.map((fm) => (
                    <div
                      key={fm.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-3"
                    >
                      <div className="w-12 h-14 rounded-lg bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                        {fm.photo_url ? (
                          <img
                            src={fm.photo_url}
                            alt={fm.full_name_am}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User size={20} className="text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-slate-900 truncate">
                          {fm.full_name_am}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {fm.relation} • {t('ዕድሜ', 'Age')}: {fm.age || '-'}
                        </div>
                        {fm.approval_letter_url && (
                          <button
                            type="button"
                            onClick={() => setPreviewLetter(fm.approval_letter_url)}
                            className="no-print mt-1 text-[11px] font-bold text-[#0B1B3A] underline inline-flex items-center gap-1"
                          >
                            <FileText size={11} />
                            {t('የፈቃድ ደብዳቤ እይ', 'Approval Letter')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Scheduled Appointments */}
            {scheduledAppointments.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                <h3 className="text-sm font-extrabold text-[#0B1B3A] flex items-center gap-2">
                  <Calendar size={16} />
                  <span>{t('ቀጠሮዎች', 'Scheduled Appointments')}</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {scheduledAppointments.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-xs font-extrabold text-amber-950 font-mono">
                          {v.appointment?.date} {v.appointment?.time || ''}
                        </div>
                        <div className="text-xs text-amber-900 mt-0.5">
                          {v.appointment?.reason || t('ክትትል ቀጠሮ', 'Follow-up Appointment')}
                          {v.appointment?.is_injection_followup
                            ? ` • (${t('የመርፌ ቀጠሮ', 'Injection Follow-up')})`
                            : ''}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white border border-amber-300 text-[11px] font-bold text-amber-900">
                        {v.patient_relation === 'self' ? patient.full_name_am : v.patient_relation}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Complete Medical Back History */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-extrabold text-[#0B1B3A] flex items-center gap-2">
                <History size={16} />
                <span>{t('ሙሉ የህክምና ታሪክ (Back History)', 'Complete Medical Back History')}</span>
              </h3>

              {patientVisits.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {t('እስካሁን የተመዘገበ የህክምና ጉብኝት የለም።', 'No previous visits recorded.')}
                </div>
              ) : (
                <div className="space-y-3">
                  {patientVisits.map((v) => (
                    <div
                      key={v.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold text-[#0B1B3A] font-mono">
                            {v.date_key}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-[11px] font-bold">
                            {v.visit_type}
                          </span>
                          <span className="text-xs font-semibold text-slate-600">
                            {v.patient_relation === 'self'
                              ? t('አባሉ ራሱ', 'Self')
                              : v.patient_relation}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-600 flex items-center gap-1">
                          <Stethoscope size={13} />
                          {v.assigned_doctor_name || t('ሀኪም', 'Doctor')}
                        </span>
                      </div>

                      {v.chief_complaint && (
                        <div className="text-xs">
                          <strong className="text-slate-700">{t('ቅሬታ፡', 'Complaint:')}</strong>{' '}
                          {v.chief_complaint}
                        </div>
                      )}
                      {v.diagnosis && (
                        <div className="text-xs">
                          <strong className="text-slate-700">{t('ምርመራ ውጤት፡', 'Diagnosis:')}</strong>{' '}
                          {v.diagnosis}
                        </div>
                      )}

                      {v.lab_results && v.lab_results.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs space-y-1">
                          <div className="font-bold text-[#0B1B3A] flex items-center gap-1">
                            <FlaskConical size={13} />
                            {t('የላቦራቶሪ ውጤቶች', 'Lab Results')}
                          </div>
                          {v.lab_results.map((lr) => (
                            <div key={lr.id} className="flex justify-between gap-2 text-slate-700">
                              <span>{lr.test_name}</span>
                              <span className="font-mono font-bold">
                                {lr.result || lr.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {v.injection_orders && v.injection_orders.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs space-y-1">
                          <div className="font-bold text-[#0B1B3A] flex items-center gap-1">
                            <Syringe size={13} />
                            {t('መርፌዎች', 'Injections')}
                          </div>
                          {v.injection_orders.map((inj) => (
                            <div key={inj.id} className="flex justify-between gap-2 text-slate-700">
                              <span>
                                {inj.medication} ({inj.dose})
                              </span>
                              <span className="font-mono font-bold">
                                {inj.administered_doses}/{inj.total_doses}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {v.prescriptions && v.prescriptions.length > 0 && (
                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs space-y-1">
                          <div className="font-bold text-[#0B1B3A] flex items-center gap-1">
                            <Pill size={13} />
                            {t('የታዘዙ መድሀኒቶች', 'Prescriptions')}
                          </div>
                          {v.prescriptions.map((rx) => (
                            <div
                              key={rx.id}
                              className="flex flex-wrap justify-between gap-2 text-slate-700"
                            >
                              <span>
                                {rx.item_name} • {rx.dosage} × {rx.quantity} (
                                {t('ያዘዘው፡', 'By:')} {rx.prescribed_by})
                              </span>
                              <span
                                className={`font-bold ${
                                  rx.dispense_status === 'given'
                                    ? 'text-emerald-700'
                                    : rx.dispense_status === 'out_of_stock' ||
                                        rx.dispense_status === 'not_registered'
                                      ? 'text-rose-700'
                                      : 'text-amber-700'
                                }`}
                              >
                                {rx.dispense_status === 'given'
                                  ? t('ተሰጥቷል', 'Dispensed')
                                  : rx.dispense_status === 'out_of_stock'
                                    ? t('አልቋል / አልተሰጠም', 'Out of Stock')
                                    : rx.dispense_status === 'not_registered'
                                      ? t('ያልተመዘገበ', 'Not Registered')
                                      : t('በመጠባበቅ ላይ', 'Pending')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Approval Letter Lightbox */}
      {previewLetter && (
        <div
          onClick={() => setPreviewLetter(null)}
          className="fixed inset-0 z-50 bg-black/75 p-4 flex items-center justify-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-4 max-w-lg w-full space-y-3"
          >
            <img
              src={previewLetter}
              alt="Approval Letter"
              className="w-full max-h-[75vh] object-contain rounded-xl"
            />
            <button
              type="button"
              onClick={() => setPreviewLetter(null)}
              className="w-full min-h-[42px] rounded-xl bg-[#0B1B3A] text-white text-xs font-bold"
            >
              {t('ዝጋ', 'Close')}
            </button>
          </div>
        </div>
      )}

      {!standalone && patient && editModalOpen && (
        <PatientCardEditModal
          open={editModalOpen}
          patient={patient}
          currentUserName={currentUserName}
          lang={lang}
          onClose={() => setEditModalOpen(false)}
          onSaved={(updated) => {
            setPatient(updated);
            setEditModalOpen(false);
          }}
        />
      )}

      {!lockedToInitialCard && (
        <QRScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onDetected={(txt) => {
            setScannerOpen(false);
            const clean = extractIdFromScannedText(txt);
            setSearchInput(clean);
            handleLookup(clean, true);
          }}
          titleAm="የህክምና ካርድ QR ስካን"
          titleEn="Scan Medical Card QR"
          lang={lang}
        />
      )}
    </div>
  );
};
