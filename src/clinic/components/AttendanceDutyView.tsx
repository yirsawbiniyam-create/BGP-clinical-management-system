import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  LogIn,
  LogOut,
  Plus,
  Printer,
  QrCode,
  Save,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  X
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { QRCodeSVG } from 'qrcode.react';
import { addDoc, collection, deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  OperationType,
  ensureAnonymousFirebaseAuth,
  handleFirestoreError,
  processStaffAttendanceAction,
  syncStaffPresence,
  verifyStaffByUniqueCode
} from '../firestoreService';
import {
  ClinicAssets,
  ClinicAttendance,
  ClinicDutyRoster,
  ClinicRole,
  ClinicStaff,
  LangMode,
  currentMonthKey,
  sanitizeText,
  todayDateKey
} from '../types';
import { QRScannerModal } from './QRScannerModal';

interface AttendanceDutyViewProps {
  mode: 'full' | 'standalone_qr';
  staffList?: ClinicStaff[];
  dutyRoster?: ClinicDutyRoster[];
  attendanceLogs?: ClinicAttendance[];
  assets: ClinicAssets;
  isAdmin?: boolean;
  lang: LangMode;
  onChangeLang?: (next: LangMode) => void;
}

export const AttendanceDutyView: React.FC<AttendanceDutyViewProps> = ({
  mode,
  staffList = [],
  dutyRoster = [],
  attendanceLogs = [],
  assets,
  isAdmin = false,
  lang,
  onChangeLang
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const [activeTab, setActiveTab] = useState<'kiosk' | 'poster' | 'staff' | 'duty'>('kiosk');

  // Kiosk step state
  const [codeInput, setCodeInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifiedStaff, setVerifiedStaff] = useState<ClinicStaff | null>(null);
  const [kioskError, setKioskError] = useState<string | null>(null);
  const [kioskResult, setKioskResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);

  // Admin: Register Staff Form
  const [staffNameAm, setStaffNameAm] = useState('');
  const [staffNameEn, setStaffNameEn] = useState('');
  const [staffDept, setStaffDept] = useState('');
  const [staffRoom, setStaffRoom] = useState('');
  const [staffRole, setStaffRole] = useState<ClinicRole>('Doctor');
  const [staffCode, setStaffCode] = useState('');
  const [staffPoliceId, setStaffPoliceId] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);

  // Admin: Edit / Delete / Print Individual Staff Pass
  const [editingStaff, setEditingStaff] = useState<ClinicStaff | null>(null);
  const [deletingStaff, setDeletingStaff] = useState<ClinicStaff | null>(null);
  const [passStaff, setPassStaff] = useState<ClinicStaff | null>(null);
  const [printAllPasses, setPrintAllPasses] = useState(false);
  const passPrintRef = useRef<HTMLDivElement | null>(null);

  // Admin: Duty Roster Form
  const [rosterStaffId, setRosterStaffId] = useState('');
  const [rosterDate, setRosterDate] = useState(todayDateKey());
  const [rosterStart, setRosterStart] = useState('17:00');
  const [rosterEnd, setRosterEnd] = useState('08:00');
  const [rosterNotes, setRosterNotes] = useState('');
  const [savingRoster, setSavingRoster] = useState(false);

  // Duty Summary Filters
  const [reportDay, setReportDay] = useState(todayDateKey());
  const [reportMonth, setReportMonth] = useState(currentMonthKey());

  const posterPrintRef = useRef<HTMLDivElement>(null);

  const attendanceQrUrl = `${window.location.origin}/attendance`;

  const extractStaffCodeFromQr = (raw: string) => {
    const trimmed = sanitizeText(raw, 200);
    const match = trimmed.match(/[?&]code=([^&\s]+)/i);
    if (match) return decodeURIComponent(match[1]);
    return trimmed;
  };

  const handleVerifyCode = async (rawCode?: string) => {
    const clean = extractStaffCodeFromQr(rawCode ?? codeInput);
    setKioskError(null);
    setKioskResult(null);
    if (!clean) {
      setKioskError(t('እባክዎ ልዩ መለያ ኮድዎን ያስገቡ።', 'Please enter your unique staff code.'));
      return;
    }
    setCodeInput(clean);
    setVerifying(true);
    try {
      const found = await verifyStaffByUniqueCode(clean);
      if (!found || found.active === false) {
        setVerifiedStaff(null);
        setKioskError(
          t('ይህ ልዩ ኮድ በክሊኒኩ ሰራተኞች መዝገብ ውስጥ አልተገኘም።', 'Staff code not found or inactive.')
        );
      } else {
        setVerifiedStaff(found);
      }
    } catch (e: any) {
      setKioskError(e?.message || t('ማረጋገጥ አልተቻለም።', 'Verification failed.'));
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code');
    if (codeParam) {
      setCodeInput(codeParam);
      handleVerifyCode(codeParam);
    }
  }, []);

  const handleAction = async (shiftMode: 'regular' | 'duty', action: 'in' | 'out') => {
    if (!verifiedStaff) return;
    setSubmittingAction(true);
    setKioskResult(null);
    setKioskError(null);
    try {
      const res = await processStaffAttendanceAction({
        staff: verifiedStaff,
        mode: shiftMode,
        action
      });
      setKioskResult({
        ok: res.ok,
        msg: lang === 'am' ? res.messageAm : res.messageEn
      });
      if (res.ok) {
        const refreshed = await verifyStaffByUniqueCode(verifiedStaff.unique_code);
        if (refreshed) setVerifiedStaff(refreshed);
      }
    } catch (e: any) {
      setKioskResult({
        ok: false,
        msg: e?.message || t('ስህተት ተፈጥሯል።', 'Failed to record attendance.')
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const nameAm = sanitizeText(staffNameAm, 200);
    const dept = sanitizeText(staffDept, 120);
    const code = sanitizeText(staffCode, 40);
    if (!nameAm || !dept || code.length < 2) return;

    const dup = staffList.find(
      (s) => s.unique_code.toLowerCase() === code.toLowerCase()
    );
    if (dup) {
      setKioskError(
        t('ይህ ልዩ ኮድ ለሌላ ባለሙያ ተሰጥቷል።', 'This unique code is already assigned to another staff member.')
      );
      return;
    }

    setSavingStaff(true);
    setKioskError(null);
    try {
      await ensureAnonymousFirebaseAuth();
      const nowIso = new Date().toISOString();
      const staffId = `stf_${Date.now()}`;
      const payload: Omit<ClinicStaff, 'id'> = {
        full_name_am: nameAm,
        full_name_en: sanitizeText(staffNameEn, 200) || nameAm,
        department: dept,
        room_name: sanitizeText(staffRoom, 120) || dept,
        role: staffRole,
        unique_code: code,
        police_id_number: sanitizeText(staffPoliceId, 64),
        phone: sanitizeText(staffPhone, 40),
        is_on_duty_now: false,
        current_mode: 'off',
        last_checkin_at: '',
        active: true,
        created_at: nowIso
      };
      await setDoc(doc(db, 'clinic_staff', staffId), payload);
      await syncStaffPresence({ id: staffId, ...payload }, false, 'off', '');
      setStaffNameAm('');
      setStaffNameEn('');
      setStaffDept('');
      setStaffRoom('');
      setStaffCode('');
      setStaffPoliceId('');
      setStaffPhone('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'clinic_staff');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleSaveStaffEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingStaff) return;
    const cleanNameAm = sanitizeText(editingStaff.full_name_am, 200);
    const cleanDept = sanitizeText(editingStaff.department, 120);
    const cleanCode = sanitizeText(editingStaff.unique_code, 40);
    if (!cleanNameAm || !cleanDept || cleanCode.length < 2) return;

    const dup = staffList.find(
      (s) => s.id !== editingStaff.id && s.unique_code.toLowerCase() === cleanCode.toLowerCase()
    );
    if (dup) {
      setKioskError(
        t('ይህ ልዩ ኮድ ለሌላ ባለሙያ ተሰጥቷል።', 'Unique code is already used by another staff member.')
      );
      return;
    }

    setSavingStaff(true);
    try {
      const updated: ClinicStaff = {
        ...editingStaff,
        full_name_am: cleanNameAm,
        full_name_en: sanitizeText(editingStaff.full_name_en, 200) || cleanNameAm,
        department: cleanDept,
        room_name: sanitizeText(editingStaff.room_name, 120) || cleanDept,
        unique_code: cleanCode,
        police_id_number: sanitizeText(editingStaff.police_id_number, 64),
        phone: sanitizeText(editingStaff.phone, 40)
      };

      await updateDoc(doc(db, 'clinic_staff', updated.id), {
        full_name_am: updated.full_name_am,
        full_name_en: updated.full_name_en,
        department: updated.department,
        room_name: updated.room_name,
        role: updated.role,
        unique_code: updated.unique_code,
        police_id_number: updated.police_id_number,
        phone: updated.phone,
        active: updated.active !== false
      });

      await syncStaffPresence(
        updated,
        updated.is_on_duty_now,
        updated.current_mode || 'off',
        updated.last_checkin_at || ''
      );
      setEditingStaff(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `clinic_staff/${editingStaff.id}`);
    } finally {
      setSavingStaff(false);
    }
  };

  const handleConfirmDeleteStaff = async () => {
    if (!isAdmin || !deletingStaff) return;
    setSavingStaff(true);
    try {
      await deleteDoc(doc(db, 'clinic_staff', deletingStaff.id));
      await deleteDoc(doc(db, 'clinic_staff_presence', deletingStaff.id)).catch(() => {});
      setDeletingStaff(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `clinic_staff/${deletingStaff.id}`);
    } finally {
      setSavingStaff(false);
    }
  };

  const toggleStaffActive = async (staff: ClinicStaff) => {
    if (!isAdmin) return;
    try {
      const nextActive = staff.active === false;
      await updateDoc(doc(db, 'clinic_staff', staff.id), {
        active: nextActive
      });
      await syncStaffPresence(
        { ...staff, active: nextActive },
        nextActive ? staff.is_on_duty_now : false,
        nextActive ? staff.current_mode : 'off',
        staff.last_checkin_at || ''
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `clinic_staff/${staff.id}`);
    }
  };

  const handleDownloadPassPng = async (staff: ClinicStaff) => {
    if (!passPrintRef.current) return;
    const canvas = await html2canvas(passPrintRef.current, {
      scale: 3,
      useCORS: true,
      backgroundColor: '#ffffff'
    });
    const a = document.createElement('a');
    a.download = `staff-pass-${staff.unique_code}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  const handleAddRoster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const staff = staffList.find((s) => s.id === rosterStaffId);
    if (!staff || !rosterDate || !rosterStart || !rosterEnd) return;
    setSavingRoster(true);
    try {
      await addDoc(collection(db, 'clinic_duty_roster'), {
        staff_id: staff.id,
        staff_name: staff.full_name_am,
        unique_code: staff.unique_code,
        department: staff.room_name || staff.department,
        duty_date: rosterDate,
        start_time: rosterStart,
        end_time: rosterEnd,
        notes: sanitizeText(rosterNotes, 300),
        created_at: new Date().toISOString()
      });
      setRosterNotes('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'clinic_duty_roster');
    } finally {
      setSavingRoster(false);
    }
  };

  const handleDeleteRoster = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'clinic_duty_roster', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `clinic_duty_roster/${id}`);
    }
  };

  // Daily & Monthly Duty Hours Aggregation
  const dutyMonthlySummary = useMemo(() => {
    const map = new Map<
      string,
      {
        staff_id: string;
        staff_name: string;
        department: string;
        monthDays: Set<string>;
        monthMinutes: number;
        dayMinutes: number;
        sessionsCount: number;
      }
    >();

    for (const log of attendanceLogs) {
      if (log.mode !== 'duty') continue;
      if (log.month_key !== reportMonth && log.date_key !== reportDay) continue;

      const existing = map.get(log.staff_id) || {
        staff_id: log.staff_id,
        staff_name: log.staff_name,
        department: log.department,
        monthDays: new Set<string>(),
        monthMinutes: 0,
        dayMinutes: 0,
        sessionsCount: 0
      };

      const mins =
        log.status === 'completed'
          ? Number(log.duration_minutes || 0)
          : Math.max(
              1,
              Math.round((Date.now() - new Date(log.clock_in_at).getTime()) / 60000)
            );

      if (log.month_key === reportMonth) {
        existing.monthDays.add(log.date_key);
        existing.monthMinutes += mins;
        existing.sessionsCount += 1;
      }
      if (log.date_key === reportDay) {
        existing.dayMinutes += mins;
      }
      map.set(log.staff_id, existing);
    }

    return Array.from(map.values()).sort((a, b) => b.monthMinutes - a.monthMinutes);
  }, [attendanceLogs, reportDay, reportMonth]);

  const formatHm = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return lang === 'am' ? `${h} ሰዓት ${m} ደቂቃ` : `${h}h ${m}m`;
  };

  const renderStaffPassCard = (s: ClinicStaff) => {
    const passUrl = `${window.location.origin}/attendance?code=${encodeURIComponent(s.unique_code)}`;
    const logoSrc = assets.health_logo || assets.police_logo;
    return (
      <div className="border-2 border-[#0B1B3A] rounded-2xl p-4 bg-white space-y-3 shadow-xs break-inside-avoid">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-full border border-[#C89B2B] overflow-hidden bg-white flex items-center justify-center shrink-0">
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt="Logo"
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <Shield size={18} className="text-[#0B1B3A]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-black text-[#0B1B3A] truncate">
                የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ
              </div>
              <div className="text-[10px] font-bold text-emerald-700 truncate">
                {t('የባለሙያ መለያ እና የQR አቴንዳንስ ካርድ', 'Staff Unique Code & QR Pass')}
              </div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#0B1B3A] text-[#C89B2B] text-[10px] font-bold shrink-0">
            {s.role}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div>
              <div className="text-[10px] font-bold text-slate-400 uppercase">
                {t('ሙሉ ስም', 'Full Name')}
              </div>
              <div className="text-sm font-black text-slate-900 truncate">{s.full_name_am}</div>
              {s.full_name_en && s.full_name_en !== s.full_name_am && (
                <div className="text-[11px] font-semibold text-slate-600 truncate">
                  {s.full_name_en}
                </div>
              )}
            </div>

            <div>
              <div className="text-[10px] font-bold text-slate-400 uppercase">
                {t('ክፍል / ቢሮ', 'Department / Room')}
              </div>
              <div className="text-xs font-bold text-slate-800 truncate">
                {s.room_name || s.department}
              </div>
            </div>

            <div className="inline-block px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200">
              <div className="text-[9px] font-bold text-emerald-800 uppercase">
                {t('ልዩ ኮድ · UNIQUE CODE', 'UNIQUE CODE')}
              </div>
              <div className="text-base font-black font-mono tracking-wider text-[#0B1B3A]">
                {s.unique_code}
              </div>
            </div>
          </div>

          <div className="p-1.5 bg-white border border-slate-300 rounded-xl shrink-0">
            <QRCodeSVG value={passUrl} size={88} level="H" />
          </div>
        </div>
      </div>
    );
  };

  const renderKiosk = () => (
    <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="bg-[#0B1B3A] text-white p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-white border-2 border-[#C89B2B] flex items-center justify-center overflow-hidden shrink-0">
            {assets.health_logo || assets.police_logo ? (
              <img
                src={assets.health_logo || assets.police_logo}
                alt="Logo"
                className="w-full h-full object-cover rounded-full"
              />
            ) : (
              <UserCheck size={22} className="text-[#0B1B3A]" />
            )}
          </div>
          <div>
            <h3 className="text-base font-extrabold">
              {t('የባለሙያዎች ሰዓት መቆጣጠሪያ እና ዲዉቲ', 'Staff Attendance & Duty Check-In')}
            </h3>
            <p className="text-xs text-slate-300">
              {t('ልዩ ኮድዎን ያስገቡ ወይም QR ስካን ያድርጉ', 'Enter your unique staff code or scan QR')}
            </p>
          </div>
        </div>
        {mode === 'standalone_qr' && onChangeLang && (
          <button
            type="button"
            onClick={() => onChangeLang(lang === 'am' ? 'en' : 'am')}
            className="px-3 py-2 rounded-lg bg-white/10 text-xs font-bold"
          >
            {lang === 'am' ? 'English' : 'አማርኛ'}
          </button>
        )}
      </div>

      <div className="p-5 space-y-5">
        {!verifiedStaff ? (
          <div className="space-y-4">
            <label className="block text-xs font-bold text-slate-700">
              {t('የባለሙያ ልዩ ኮድ (Unique Code)', 'Staff Unique Code')}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleVerifyCode()}
                placeholder={t('ለምሳሌ፡ DOC-101', 'e.g. DOC-101')}
                className="flex-1 min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#0B1B3A]"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="min-h-[46px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
              >
                <QrCode size={18} />
                <span className="hidden sm:inline">{t('ስካን', 'Scan')}</span>
              </button>
            </div>

            {kioskError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{kioskError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={verifying}
              onClick={() => handleVerifyCode()}
              className="w-full min-h-[48px] rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {verifying ? t('በማረጋገጥ ላይ...', 'Verifying...') : t('ቀጥል (Next)', 'Next')}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
              <div>
                <div className="text-base font-extrabold text-[#0B1B3A]">
                  {lang === 'am'
                    ? verifiedStaff.full_name_am
                    : verifiedStaff.full_name_en || verifiedStaff.full_name_am}
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {verifiedStaff.room_name || verifiedStaff.department} • {verifiedStaff.role}
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                  verifiedStaff.is_on_duty_now
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {verifiedStaff.is_on_duty_now
                  ? verifiedStaff.current_mode === 'duty'
                    ? t('በዲዉቲ ላይ', 'On Duty')
                    : t('በስራ ላይ', 'Clocked In')
                  : t('ውጭ / ያልገባ', 'Off Shift')}
              </span>
            </div>

            {kioskResult && (
              <div
                className={`p-4 rounded-xl border text-sm font-bold flex items-start gap-2.5 ${
                  kioskResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {kioskResult.ok ? (
                  <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert size={20} className="text-red-600 shrink-0 mt-0.5" />
                )}
                <span>{kioskResult.msg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={submittingAction || verifiedStaff.is_on_duty_now}
                onClick={() => handleAction('regular', 'in')}
                className="min-h-[52px] px-3 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex flex-col items-center justify-center gap-1 disabled:opacity-40"
              >
                <LogIn size={18} />
                <span>{t('መግቢያ (መደበኛ)', 'Clock In')}</span>
              </button>

              <button
                type="button"
                disabled={submittingAction || verifiedStaff.is_on_duty_now}
                onClick={() => handleAction('duty', 'in')}
                className="min-h-[52px] px-3 py-2.5 rounded-xl bg-[#C89B2B] hover:bg-[#b58922] text-[#0B1B3A] text-xs font-extrabold flex flex-col items-center justify-center gap-1 disabled:opacity-40"
              >
                <Clock size={18} />
                <span>{t('ዲዉቲ (Duty)', 'Duty Shift')}</span>
              </button>

              <button
                type="button"
                disabled={submittingAction || !verifiedStaff.is_on_duty_now}
                onClick={() =>
                  handleAction(
                    verifiedStaff.current_mode === 'duty' ? 'duty' : 'regular',
                    'out'
                  )
                }
                className="min-h-[52px] px-3 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex flex-col items-center justify-center gap-1 disabled:opacity-40"
              >
                <LogOut size={18} />
                <span>{t('መዉጫ', 'Clock Out')}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setVerifiedStaff(null);
                setCodeInput('');
                setKioskResult(null);
                setKioskError(null);
              }}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold"
            >
              {t('ሌላ ባለሙያ / ተመለስ', 'Switch Staff / Back')}
            </button>
          </div>
        )}
      </div>

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(txt) => {
          setScannerOpen(false);
          const clean = extractStaffCodeFromQr(txt);
          setCodeInput(clean);
          handleVerifyCode(clean);
        }}
        titleAm="የባለሙያ ኮድ QR ስካን"
        titleEn="Scan Staff Code QR"
        lang={lang}
      />
    </div>
  );

  if (mode === 'standalone_qr') {
    return (
      <div className="min-h-screen bg-slate-100 p-4 sm:p-8 flex flex-col items-center justify-center">
        <div className="w-full max-w-xl space-y-4">
          <div className="text-center">
            <h1 className="text-lg font-extrabold text-[#0B1B3A]">
              {t('የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ', 'Benishangul-Gumuz Police Health Department')}
            </h1>
            <p className="text-xs text-slate-500">
              {t('ቀጥታ የሰራተኞች QR አቴንዳንስ እና ዲዉቲ', 'Live QR Staff Attendance & Duty')}
            </p>
          </div>
          {renderKiosk()}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-2 flex flex-wrap gap-2">
        {(
          [
            ['kiosk', t('መግቢያ / መዉጫ / ዲዉቲ', 'Clock In / Out / Duty'), UserCheck],
            ['poster', t('ግድግዳ QR ፖስተር', 'Wall QR Poster'), QrCode],
            ['staff', t('የባለሙያዎች መዝገብ እና ልዩ ኮድ', 'Staff Registry & Codes'), Users],
            ['duty', t('የዲዉቲ ተረኞች እና ሰዓት', 'Duty Roster & Hours'), Calendar]
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors ${
              activeTab === key
                ? 'bg-[#0B1B3A] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon size={16} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'kiosk' && renderKiosk()}

      {activeTab === 'poster' && (
        <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
          <div ref={posterPrintRef} className="space-y-4 p-4 border-2 border-[#0B1B3A] rounded-2xl">
            <div className="flex items-center justify-center gap-3">
              {(assets.health_logo || assets.police_logo) && (
                <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#C89B2B] bg-white flex items-center justify-center shrink-0">
                  <img
                    src={assets.health_logo || assets.police_logo}
                    alt="Logo"
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>
              )}
              <div className="text-left">
                <div className="text-sm font-black text-[#0B1B3A]">
                  የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ
                </div>
                <div className="text-xs font-bold text-slate-600">
                  Benishangul-Gumuz Police Health Dept.
                </div>
              </div>
            </div>
            <div className="py-3 bg-slate-50 rounded-xl flex justify-center">
              <QRCodeSVG value={attendanceQrUrl} size={220} level="H" includeMargin />
            </div>
            <div className="space-y-1">
              <div className="text-base font-black text-[#0B1B3A]">
                {t('የባለሙያዎች ስራ መግቢያ / መዉጫ / ዲዉቲ QR', 'STAFF ATTENDANCE & DUTY QR')}
              </div>
              <p className="text-xs text-slate-600">
                {t(
                  'ስልክዎን በመጠቀም QR ስካን ያድርጉና ልዩ ኮድዎን ያስገቡ',
                  'Scan with phone camera and enter your unique staff code'
                )}
              </p>
              <div className="text-[11px] font-mono text-slate-400 break-all">
                {attendanceQrUrl}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="no-print min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold inline-flex items-center gap-2"
          >
            <Printer size={16} />
            <span>{t('ግድግዳ ላይ ለመለጠፍ ፕሪንት አድርግ', 'Print Wall QR Poster')}</span>
          </button>
        </div>
      )}

      {activeTab === 'staff' && (
        <div className="space-y-4">
          {printAllPasses && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="no-print flex items-center justify-between border-b border-slate-200 pb-3">
                <h3 className="text-sm font-black text-[#0B1B3A]">
                  {t(
                    'የሁሉም ሰራተኞች ልዩ ኮድ እና QR መለያ ካርዶች (ለእያንዳንዳቸው የሚሰጥ)',
                    'All Staff Individual Unique Code & QR Passes'
                  )}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-4 py-2 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Printer size={15} />
                    <span>{t('ሁሉንም ፕሪንት አድርግ', 'Print All')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintAllPasses(false)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                  >
                    {t('ዝጋ', 'Close')}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {staffList.map((s) => (
                  <div key={s.id}>{renderStaffPassCard(s)}</div>
                ))}
              </div>
            </div>
          )}

          <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {isAdmin && (
              <form
                onSubmit={handleAddStaff}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <h3 className="text-sm font-extrabold text-[#0B1B3A]">
                  {t('አዲስ የጤና ባለሙያ መዝግብ', 'Register Clinic Staff')}
                </h3>
                {kioskError && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold">
                    {kioskError}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    required
                    value={staffNameAm}
                    onChange={(e) => setStaffNameAm(e.target.value)}
                    placeholder={t('ሙሉ ስም (አማርኛ)*', 'Full Name (AM)*')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    value={staffNameEn}
                    onChange={(e) => setStaffNameEn(e.target.value)}
                    placeholder={t('ሙሉ ስም (እንግሊዝኛ)', 'Full Name (EN)')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    required
                    value={staffDept}
                    onChange={(e) => setStaffDept(e.target.value)}
                    placeholder={t('ክፍል / የስራ ዘርፍ*', 'Department*')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    value={staffRoom}
                    onChange={(e) => setStaffRoom(e.target.value)}
                    placeholder={t('የቢሮ/ክፍል ቁጥር (ምሳሌ OPD-1)', 'Room (e.g. OPD-1)')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <select
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as ClinicRole)}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-semibold"
                  >
                    <option value="Doctor">{t('ሀኪም (Doctor)', 'Doctor')}</option>
                    <option value="Lab">{t('ላቦራቶሪ (Lab)', 'Lab')}</option>
                    <option value="Pharmacy">{t('ፋርማሲ (Pharmacy)', 'Pharmacy')}</option>
                    <option value="Injection">{t('መርፌ ክፍል (Injection)', 'Injection')}</option>
                    <option value="CardRoom">{t('ካርድ ክፍል (CardRoom)', 'Card Room')}</option>
                    <option value="Administrator">{t('አስተዳዳሪ (Admin)', 'Administrator')}</option>
                  </select>
                  <input
                    required
                    value={staffCode}
                    onChange={(e) => setStaffCode(e.target.value)}
                    placeholder={t('ልዩ ኮድ (ለQR መግቢያ)*', 'Unique Code*')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-mono font-bold"
                  />
                  <input
                    value={staffPoliceId}
                    onChange={(e) => setStaffPoliceId(e.target.value)}
                    placeholder={t('የፖሊስ መታወቂያ ቁጥር', 'Police ID #')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                  <input
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder={t('ስልክ ቁጥር', 'Phone')}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingStaff}
                  className="w-full min-h-[44px] rounded-xl bg-[#0B1B3A] text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Plus size={16} />
                  <span>{savingStaff ? t('በማስቀመጥ ላይ...', 'Saving...') : t('ባለሙያ መዝግብ', 'Add Staff')}</span>
                </button>
              </form>
            )}

            <div
              className={`${
                isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
              } bg-white border border-slate-200 rounded-2xl overflow-hidden`}
            >
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-extrabold text-[#0B1B3A]">
                    {t('የክሊኒኩ ባለሙያዎች ዝርዝር እና ልዩ ኮድ', 'Registered Staff & Unique Codes')}
                  </h3>
                  <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-xs font-bold tabular-nums">
                    {staffList.length}
                  </span>
                </div>
                {isAdmin && staffList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPrintAllPasses((v) => !v)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Printer size={13} />
                    <span>{t('የሁሉንም ካርድ ፕሪንት አድርግ', 'Print All Passes')}</span>
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
                {staffList.map((s) => (
                  <div
                    key={s.id}
                    className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">
                          {lang === 'am' ? s.full_name_am : s.full_name_en || s.full_name_am}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-xs font-mono font-black text-[#0B1B3A]">
                          {s.unique_code}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {s.room_name || s.department} • {s.role}
                        {s.phone ? ` • ${s.phone}` : ''}
                        {s.police_id_number ? ` • ID: ${s.police_id_number}` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                          s.is_on_duty_now
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {s.is_on_duty_now ? t('በስራ ላይ', 'Online') : t('ውጭ', 'Offline')}
                      </span>

                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => setPassStaff(s)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0B1B3A] text-white text-[11px] font-bold inline-flex items-center gap-1"
                            title={t('ልዩ ኮድ ፕሪንት / ስጥ', 'Print Staff Pass')}
                          >
                            <Printer size={12} />
                            <span>{t('ካርድ/ኮድ', 'Pass')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingStaff({ ...s })}
                            className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-[11px] font-bold inline-flex items-center gap-1"
                            title={t('ቀይር / አስተካክል', 'Edit Staff')}
                          >
                            <Edit3 size={12} />
                            <span>{t('ቀይር', 'Edit')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStaffActive(s)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold hover:bg-slate-100"
                          >
                            {s.active === false ? t('አንቃ', 'Enable') : t('አቦዝን', 'Disable')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingStaff(s)}
                            className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            title={t('አጥፋ', 'Delete Staff')}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'duty' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {isAdmin && (
              <form
                onSubmit={handleAddRoster}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3"
              >
                <h3 className="text-sm font-extrabold text-[#0B1B3A]">
                  {t('የዲዉቲ ተረኞች ቅድመ ምዝገባ (Admin Only)', 'Pre-Register Duty Roster')}
                </h3>
                <p className="text-xs text-slate-500">
                  {t(
                    'እዚህ ያልተመዘገበ ባለሙያ በQR ሲገባ "ዲዉቲ" የሚለውን መምረጥ አይችልም።',
                    'Only staff pre-registered here for the date may clock into Duty mode.'
                  )}
                </p>
                <select
                  required
                  value={rosterStaffId}
                  onChange={(e) => setRosterStaffId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-semibold"
                >
                  <option value="">{t('-- ባለሙያ ይምረጡ --', '-- Select Staff --')}</option>
                  {staffList
                    .filter((s) => s.active !== false)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name_am} ({s.room_name || s.department})
                      </option>
                    ))}
                </select>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="date"
                    required
                    value={rosterDate}
                    onChange={(e) => setRosterDate(e.target.value)}
                    className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                  <input
                    type="time"
                    required
                    value={rosterStart}
                    onChange={(e) => setRosterStart(e.target.value)}
                    className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                  <input
                    type="time"
                    required
                    value={rosterEnd}
                    onChange={(e) => setRosterEnd(e.target.value)}
                    className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                </div>
                <input
                  value={rosterNotes}
                  onChange={(e) => setRosterNotes(e.target.value)}
                  placeholder={t('ማስታወሻ (አማራጭ)', 'Shift note (optional)')}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs"
                />
                <button
                  type="submit"
                  disabled={savingRoster}
                  className="w-full min-h-[44px] rounded-xl bg-[#C89B2B] text-[#0B1B3A] text-xs font-extrabold"
                >
                  {savingRoster
                    ? t('በማስቀመጥ ላይ...', 'Saving...')
                    : t('ለዲዉቲ መዝግብ', 'Assign Duty Shift')}
                </button>
              </form>
            )}

            <div
              className={`${
                isAdmin ? 'lg:col-span-7' : 'lg:col-span-12'
              } bg-white border border-slate-200 rounded-2xl overflow-hidden`}
            >
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#0B1B3A]">
                  {t('የተመዘገቡ የዲዉቲ ተረኞች ዝርዝር', 'Scheduled Duty Roster')}
                </h3>
                <input
                  type="date"
                  value={reportDay}
                  onChange={(e) => setReportDay(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto">
                {dutyRoster
                  .filter((r) => !reportDay || r.duty_date === reportDay)
                  .map((r) => (
                    <div
                      key={r.id}
                      className="p-3.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900">{r.staff_name}</div>
                        <div className="text-xs text-slate-500">
                          {r.department} • <span className="font-mono">{r.duty_date}</span> ({r.start_time}–{r.end_time})
                        </div>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRoster(r.id)}
                          className="px-2.5 py-1 rounded-lg bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100"
                        >
                          {t('ሰርዝ', 'Remove')}
                        </button>
                      )}
                    </div>
                  ))}
                {dutyRoster.filter((r) => !reportDay || r.duty_date === reportDay).length === 0 && (
                  <div className="py-10 text-center text-xs text-slate-400">
                    {t('ለዚህ ቀን የተመዘገበ የዲዉቲ ተረኛ የለም።', 'No duty shifts scheduled for selected date.')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Daily & Monthly Duty Hours Summary */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-4 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1B3A]">
                  {t(
                    'የዲዉቲ ቀናት እና ሰዓታት ድምር ሪፖርት (በቀን እና በወር)',
                    'Duty Days & Total Hours Summary (Daily & Monthly)'
                  )}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-bold text-slate-600">{t('ወር፡', 'Month:')}</label>
                <input
                  type="month"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-bold">{t('ባለሙያ', 'Staff Member')}</th>
                    <th className="py-3 px-4 font-bold">{t('ክፍል', 'Department')}</th>
                    <th className="py-3 px-4 font-bold">{t('የተመረጠው ቀን ሰዓት', 'Selected Day Hours')}</th>
                    <th className="py-3 px-4 font-bold">{t('የወሩ የዲዉቲ ቀናት', 'Monthly Duty Days')}</th>
                    <th className="py-3 px-4 font-bold">{t('የወሩ ጠቅላላ ሰዓት', 'Monthly Total Hours')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dutyMonthlySummary.map((row) => (
                    <tr key={row.staff_id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-bold text-slate-900">{row.staff_name}</td>
                      <td className="py-3 px-4 text-slate-600">{row.department}</td>
                      <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                        {formatHm(row.dayMinutes)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-bold text-[#0B1B3A]">
                        {row.monthDays.size} {t('ቀናት', 'days')} ({row.sessionsCount}x)
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums font-extrabold text-emerald-700">
                        {formatHm(row.monthMinutes)}
                      </td>
                    </tr>
                  ))}
                  {dutyMonthlySummary.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        {t('በዚህ ወር የዲዉቲ መዝገብ አልተገኘም።', 'No duty hours logged for this month.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Admin Edit Staff Modal */}
      {editingStaff && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[200] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSaveStaffEdit}
            className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#0B1B3A] text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                {t('የባለሙያ መረጃ እና ልዩ ኮድ ማስተካከያ', 'Edit Staff & Unique Code')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="p-1.5 rounded-lg hover:bg-white/15"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input
                required
                value={editingStaff.full_name_am}
                onChange={(e) => setEditingStaff({ ...editingStaff, full_name_am: e.target.value })}
                placeholder={t('ሙሉ ስም (አማርኛ)*', 'Full Name (AM)*')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 font-semibold"
              />
              <input
                value={editingStaff.full_name_en}
                onChange={(e) => setEditingStaff({ ...editingStaff, full_name_en: e.target.value })}
                placeholder={t('ሙሉ ስም (EN)', 'Full Name (EN)')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300"
              />
              <input
                required
                value={editingStaff.department}
                onChange={(e) => setEditingStaff({ ...editingStaff, department: e.target.value })}
                placeholder={t('ክፍል*', 'Department*')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300"
              />
              <input
                value={editingStaff.room_name}
                onChange={(e) => setEditingStaff({ ...editingStaff, room_name: e.target.value })}
                placeholder={t('ክፍል / ቢሮ', 'Room')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300"
              />
              <select
                value={editingStaff.role}
                onChange={(e) =>
                  setEditingStaff({ ...editingStaff, role: e.target.value as ClinicRole })
                }
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 font-semibold"
              >
                <option value="Doctor">Doctor</option>
                <option value="Lab">Lab</option>
                <option value="Pharmacy">Pharmacy</option>
                <option value="Injection">Injection</option>
                <option value="CardRoom">CardRoom</option>
                <option value="Administrator">Administrator</option>
              </select>
              <input
                required
                value={editingStaff.unique_code}
                onChange={(e) => setEditingStaff({ ...editingStaff, unique_code: e.target.value })}
                placeholder={t('ልዩ ኮድ*', 'Unique Code*')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 font-mono font-bold"
              />
              <input
                value={editingStaff.police_id_number}
                onChange={(e) =>
                  setEditingStaff({ ...editingStaff, police_id_number: e.target.value })
                }
                placeholder={t('ፖሊስ መታወቂያ ቁጥር', 'Police ID #')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300"
              />
              <input
                value={editingStaff.phone}
                onChange={(e) => setEditingStaff({ ...editingStaff, phone: e.target.value })}
                placeholder={t('ስልክ', 'Phone')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 font-mono"
              />
            </div>
            <div className="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
              >
                {t('ሰርዝ', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={savingStaff}
                className="min-h-[40px] px-5 rounded-xl bg-[#0B1B3A] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Save size={14} />
                <span>{savingStaff ? t('በማስቀመጥ ላይ...', 'Saving...') : t('አስቀምጥ', 'Save')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Admin Delete Staff Confirmation Modal */}
      {deletingStaff && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[200] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-red-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-red-700 font-extrabold text-sm">
              <AlertTriangle size={20} />
              <span>{t('ባለሙያ ከመዝገብ ማጥፊያ', 'Delete Clinic Staff Member')}</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              {t(
                `እርግጠኛ ነዎት "${deletingStaff.full_name_am}" (ኮድ: ${deletingStaff.unique_code}) ከሰራተኞች ዝርዝር ውስጥ ማጥፋት ይፈልጋሉ?`,
                `Are you sure you want to permanently remove "${deletingStaff.full_name_am}" (Code: ${deletingStaff.unique_code})?`
              )}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingStaff(null)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
              >
                {t('ተመለስ', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={savingStaff}
                onClick={handleConfirmDeleteStaff}
                className="min-h-[40px] px-4 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold"
              >
                {t('አጥፋ (Delete)', 'Delete Staff')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Individual Staff Unique Code & QR Pass Print/Download Modal */}
      {passStaff && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[200] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="no-print flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-black text-[#0B1B3A]">
                {t('የባለሙያ ልዩ ኮድ ካርድ (ለባለሙያው የሚሰጥ)', 'Individual Staff Pass Card')}
              </h3>
              <button
                type="button"
                onClick={() => setPassStaff(null)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700"
              >
                <X size={16} />
              </button>
            </div>

            <div ref={passPrintRef}>{renderStaffPassCard(passStaff)}</div>

            <div className="no-print flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => handleDownloadPassPng(passStaff)}
                className="min-h-[40px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Download size={14} />
                <span>{t('PNG አውርድ', 'Download PNG')}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] px-4 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer size={14} />
                <span>{t('ፕሪንት አድርግ', 'Print Pass')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
