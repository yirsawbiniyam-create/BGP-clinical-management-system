import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  CreditCard,
  History,
  Loader2,
  LogIn,
  LogOut,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Stethoscope,
  Upload,
  User,
  UserCheck,
  X
} from 'lucide-react';
import {
  ClinicPatient,
  ClinicStaff,
  LangMode,
  PoliceIDRecord,
  extractIdFromScannedText,
  sanitizeText
} from '../types';
import {
  findRegisteredPatientByCardNumber,
  findRegisteredPatientByPoliceId,
  lookupApprovedPoliceId,
  processStaffAttendanceAction,
  verifyStaffByUniqueCode
} from '../firestoreService';

export type ScanResolution =
  | { kind: 'idle' }
  | { kind: 'loading'; query: string }
  | { kind: 'registered_patient'; patient: ClinicPatient }
  | { kind: 'unregistered_police'; record: PoliceIDRecord }
  | { kind: 'staff'; staff: ClinicStaff }
  | { kind: 'error'; messageAm: string; messageEn: string };

interface QuickQRScannerOverlayProps {
  open: boolean;
  onClose: () => void;
  lang: LangMode;
  patients: ClinicPatient[];
  staffList: ClinicStaff[];
  onCheckInPatient: (patient: ClinicPatient) => void;
  onViewPatientHistory: (cardNumber: string) => void;
  onRegisterPoliceMember: (policeIdNumber: string) => void;
  onOpenAttendancePage: () => void;
}

export const QuickQRScannerOverlay: React.FC<QuickQRScannerOverlayProps> = ({
  open,
  onClose,
  lang,
  patients,
  staffList,
  onCheckInPatient,
  onViewPatientHistory,
  onRegisterPoliceMember,
  onOpenAttendancePage
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);

  const [scope, setScope] = useState<'auto' | 'patient' | 'staff'>('auto');
  const [manualInput, setManualInput] = useState('');
  const [cameraActive, setCameraActive] = useState(true);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [resolution, setResolution] = useState<ScanResolution>({ kind: 'idle' });
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [attendanceNotice, setAttendanceNotice] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  const resolveCode = async (rawValue: string) => {
    const extracted = extractIdFromScannedText(rawValue);
    const clean = sanitizeText(extracted, 64);
    if (!clean) {
      setResolution({
        kind: 'error',
        messageAm: 'እባክዎ ትክክለኛ የQR ኮድ ወይም መለያ ቁጥር ያስገቡ።',
        messageEn: 'Please scan or enter a valid QR code or ID number.'
      });
      return;
    }

    stopCamera();
    setCameraActive(false);
    setManualInput(clean);
    setAttendanceNotice(null);
    setResolution({ kind: 'loading', query: clean });

    try {
      // 1. Check Staff Unique Code first when scope is auto or staff
      if (scope === 'auto' || scope === 'staff') {
        const localStaff = staffList.find(
          (s) => s.active !== false && s.unique_code.toLowerCase() === clean.toLowerCase()
        );
        const matchedStaff = localStaff || (await verifyStaffByUniqueCode(clean));
        if (matchedStaff && matchedStaff.active !== false) {
          setResolution({ kind: 'staff', staff: matchedStaff });
          return;
        }
        if (scope === 'staff') {
          setResolution({
            kind: 'error',
            messageAm: `በ "${clean}" የተመዘገበ ንቁ የክሊኒክ ባለሙያ አልተገኘም።`,
            messageEn: `No active clinic staff found for code "${clean}".`
          });
          return;
        }
      }

      // 2. Check Registered Patient by Medical Card # or Police ID #
      const paddedCard = /^\d+$/.test(clean) && clean.length < 5 ? clean.padStart(5, '0') : clean;
      const localPatient = patients.find(
        (p) =>
          p.card_number === paddedCard ||
          p.card_number === clean ||
          p.police_id_number.toLowerCase() === clean.toLowerCase()
      );
      if (localPatient) {
        setResolution({ kind: 'registered_patient', patient: localPatient });
        return;
      }

      const byCard = await findRegisteredPatientByCardNumber(clean);
      if (byCard) {
        setResolution({ kind: 'registered_patient', patient: byCard });
        return;
      }

      const byPolice = await findRegisteredPatientByPoliceId(clean);
      if (byPolice) {
        setResolution({ kind: 'registered_patient', patient: byPolice });
        return;
      }

      // 3. Check Connected Police Digital ID System (`bg-police-id-system` -> `ids`)
      const policeLookup = await lookupApprovedPoliceId(clean);
      if (policeLookup.found && policeLookup.record) {
        if (policeLookup.deleted || !policeLookup.approved) {
          setResolution({
            kind: 'error',
            messageAm: 'ይህ የፖሊስ መታወቂያ ገና አልጸደቀም ወይም ተሰርዟል።',
            messageEn: 'This Police Digital ID is unapproved or inactive.'
          });
          return;
        }
        if (policeLookup.expired) {
          setResolution({
            kind: 'error',
            messageAm: 'የዚህ የፖሊስ መታወቂያ ጊዜ አልቋል።',
            messageEn: 'This Police Digital ID has expired.'
          });
          return;
        }

        // Check duplicate against canonical id_number
        const canonicalPatient = await findRegisteredPatientByPoliceId(
          policeLookup.record.id_number
        );
        if (canonicalPatient) {
          setResolution({ kind: 'registered_patient', patient: canonicalPatient });
        } else {
          setResolution({ kind: 'unregistered_police', record: policeLookup.record });
        }
        return;
      }

      setResolution({
        kind: 'error',
        messageAm: `በ "${clean}" የተገኘ ታካሚ፣ የጸደቀ የፖሊስ መታወቂያ ወይም የሰራተኛ ኮድ የለም።`,
        messageEn: `No registered patient, approved Police ID, or staff code matched "${clean}".`
      });
    } catch (err: any) {
      setResolution({
        kind: 'error',
        messageAm: err?.message || 'ፍለጋው አልተሳካም። እባክዎ እንደገና ይሞክሩ።',
        messageEn: err?.message || 'Lookup failed. Please try again.'
      });
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setResolution({ kind: 'idle' });
      setManualInput('');
      setAttendanceNotice(null);
      setCameraError('');
      setCameraActive(true);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open || !cameraActive) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError('');
    setCameraStarting(true);

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            t(
              'ካሜራ በዚህ ብራውዘር አይደገፍም። የQR ምስል ይምረጡ ወይም ቁጥሩን በእጅ ያስገቡ።',
              'Camera unavailable in this browser. Upload a QR photo or type the code below.'
            )
          );
          setCameraStarting(false);
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });

        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraStarting(false);

        const tick = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            const w = video.videoWidth;
            const h = video.videoHeight;
            if (w > 0 && h > 0) {
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (ctx) {
                ctx.drawImage(video, 0, 0, w, h);
                const imgData = ctx.getImageData(0, 0, w, h);
                const code = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
                if (code?.data) {
                  resolveCode(code.data);
                  return;
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        setCameraStarting(false);
        setCameraError(
          t(
            'ካሜራውን መክፈት አልተቻለም። ፈቃድ ይስጡ፣ QR ፎቶ ይምረጡ ወይም ኮድ ያስገቡ።',
            'Unable to start camera. Allow permission, upload a QR image, or enter a code.'
          )
        );
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, cameraActive]);

  const handleUploadQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, canvas.width, canvas.height);
        if (code?.data) {
          resolveCode(code.data);
          return;
        }
        setCameraError(
          t('በምስሉ ላይ የQR ኮድ ማንበብ አልተቻለም።', 'Could not read a valid QR code from that image.')
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleStaffShift = async (
    staff: ClinicStaff,
    mode: 'regular' | 'duty',
    action: 'in' | 'out'
  ) => {
    setAttendanceBusy(true);
    setAttendanceNotice(null);
    try {
      const res = await processStaffAttendanceAction({ staff, mode, action });
      setAttendanceNotice({
        ok: res.ok,
        msg: lang === 'am' ? res.messageAm : res.messageEn
      });
      if (res.ok) {
        const refreshed = await verifyStaffByUniqueCode(staff.unique_code);
        if (refreshed) {
          setResolution({ kind: 'staff', staff: refreshed });
        }
      }
    } catch (err: any) {
      setAttendanceNotice({
        ok: false,
        msg: err?.message || t('አቴንዳንስ መመዝገብ አልተቻለም።', 'Failed to record attendance.')
      });
    } finally {
      setAttendanceBusy(false);
    }
  };

  const resetForNextScan = () => {
    setResolution({ kind: 'idle' });
    setManualInput('');
    setAttendanceNotice(null);
    setCameraError('');
    setCameraActive(true);
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('ፈጣን QR ስካነር', 'Quick QR Scanner')}
      onClick={() => {
        stopCamera();
        onClose();
      }}
      className="fixed inset-0 z-[180] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden my-auto"
      >
        {/* Overlay Header */}
        <div className="bg-[#0B1B3A] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#C89B2B]/60 flex items-center justify-center shrink-0">
              <QrCode size={20} className="text-[#C89B2B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">
                {t('ፈጣን የዳሽቦርድ QR ስካነር', 'Quick Dashboard QR Scanner')}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                {t(
                  'የታካሚ ካርድ፣ የፖሊስ መታወቂያ ወይም የሰራተኛ QR ስካን ያድርጉ',
                  'Scan Patient Medical Card, Police ID, or Staff QR for check-in or history'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
            aria-label={t('ዝጋ', 'Close')}
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Scope Selector */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                ['auto', t('ራስ-ሰር መለያ (ሁሉም)', 'Auto Detect (All)')],
                ['patient', t('ታካሚ / መታወቂያ', 'Patient / Police ID')],
                ['staff', t('የባለሙያ አቴንዳንስ', 'Staff Attendance')]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setScope(key)}
                className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                  scope === key
                    ? 'bg-white text-[#0B1B3A] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Camera Viewport OR Resolved Result */}
          {resolution.kind === 'idle' ? (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-6 relative aspect-square w-full max-w-[260px] mx-auto bg-slate-900 rounded-2xl overflow-hidden flex items-center justify-center">
                <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                <canvas ref={canvasRef} className="hidden" />
                <div className="absolute inset-6 border-2 border-[#C89B2B]/85 rounded-xl pointer-events-none" />
                {cameraStarting && (
                  <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center text-white gap-2">
                    <Loader2 size={26} className="animate-spin text-[#C89B2B]" />
                    <span className="text-xs font-semibold">
                      {t('ካሜራ በመክፈት ላይ...', 'Starting camera...')}
                    </span>
                  </div>
                )}
              </div>

              <div className="sm:col-span-6 space-y-3">
                <div className="text-xs font-bold text-slate-700">
                  {t('ወይም ቁጥሩን በእጅ ያስገቡ / QR ፎቶ ይምረጡ', 'Or Enter Code / Upload QR Image')}
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search
                      size={15}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && resolveCode(manualInput)}
                      placeholder={t('00001 / BGR-POL-... / DOC-101', '00001 / BGR-POL / Staff Code')}
                      className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-300 text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#0B1B3A]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => resolveCode(manualInput)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0B1B3A] text-white text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    {t('ፈልግ', 'Lookup')}
                  </button>
                </div>

                <label className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
                  <Upload size={15} />
                  <span>{t('ከጋለሪ የQR ፎቶ ስቀል', 'Upload QR Image')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadQrImage}
                    className="hidden"
                  />
                </label>

                {cameraError && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                    <span>{cameraError}</span>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <Camera size={13} className="shrink-0" />
                  <span>
                    {t(
                      'ለታካሚ ቼክ-ኢን፣ የህክምና ታሪክ ወይም የባለሙያ ሰዓት መቆጣጠሪያ ይጠቀሙ።',
                      'Instantly routes to Card Room check-in, Back History, or Staff Attendance.'
                    )}
                  </span>
                </p>
              </div>
            </div>
          ) : resolution.kind === 'loading' ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-600">
              <Loader2 size={32} className="animate-spin text-[#0B1B3A]" />
              <div className="text-xs font-bold">
                {t('መረጃውን በማረጋገጥ ላይ...', 'Resolving scanned code:')}{' '}
                <span className="font-mono text-[#0B1B3A]">{resolution.query}</span>
              </div>
            </div>
          ) : resolution.kind === 'registered_patient' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-20 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                    {resolution.patient.photo_url ? (
                      <img
                        src={resolution.patient.photo_url}
                        alt={resolution.patient.full_name_am}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User size={26} className="text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                      <CheckCircle2 size={14} />
                      <span>{t('የተመዘገበ የህክምና ካርድ', 'Registered Medical Card')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-bold text-[#0B1B3A] tabular-nums">
                        #{resolution.patient.card_number}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 mt-0.5 truncate">
                      {lang === 'am'
                        ? resolution.patient.full_name_am
                        : resolution.patient.full_name_en || resolution.patient.full_name_am}
                    </h3>
                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2 mt-1">
                      <span className="font-mono">{resolution.patient.police_id_number}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t('ደም', 'Blood')}: <strong>{resolution.patient.blood_type || '-'}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t('ቤተሰብ', 'Family')}:{' '}
                        <strong className="tabular-nums">
                          {resolution.patient.family_members?.length || 0}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    const p = resolution.patient;
                    stopCamera();
                    onClose();
                    onCheckInPatient(p);
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-xs font-extrabold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <ClipboardList size={16} />
                  <span>{t('ወደ ካርድ ክፍል (Check-In)', 'Check-In to Card Room')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cardNum = resolution.patient.card_number;
                    stopCamera();
                    onClose();
                    onViewPatientHistory(cardNum);
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <History size={16} />
                  <span>{t('የህክምና ታሪክ (History)', 'View Back History')}</span>
                </button>
              </div>
            </div>
          ) : resolution.kind === 'unregistered_police' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center gap-4">
                <div className="w-16 h-20 rounded-xl bg-white border border-amber-200 overflow-hidden shrink-0 flex items-center justify-center">
                  {resolution.record.photo_url ? (
                    <img
                      src={resolution.record.photo_url}
                      alt={resolution.record.full_name_am}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User size={26} className="text-slate-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-amber-900">
                    {t(
                      'የጸደቀ የፖሊስ መታወቂያ — ገና የህክምና ካርድ አልወጣለትም',
                      'Approved Police ID — No Medical Card Yet'
                    )}
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 mt-0.5 truncate">
                    {lang === 'am'
                      ? resolution.record.full_name_am
                      : resolution.record.full_name_en || resolution.record.full_name_am}
                  </h3>
                  <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold">{resolution.record.id_number}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {lang === 'am' ? resolution.record.rank_am : resolution.record.rank_en}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t('ደም', 'Blood')}: <strong>{resolution.record.blood_type || '-'}</strong>
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const idNum = resolution.record.id_number;
                  stopCamera();
                  onClose();
                  onRegisterPoliceMember(idNum);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0B1B3A] hover:bg-[#132954] text-white text-xs font-extrabold flex items-center justify-center gap-2"
              >
                <CreditCard size={16} />
                <span>{t('አዲስ የህክምና ካርድ አውጣ (Register Card)', 'Register & Issue Medical Card')}</span>
                <ArrowRight size={15} />
              </button>
            </div>
          ) : resolution.kind === 'staff' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-xl bg-[#0B1B3A] text-[#C89B2B] flex items-center justify-center shrink-0">
                    <Stethoscope size={22} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-500">
                      {t('የክሊኒክ ባለሙያ', 'Clinic Staff')} ·{' '}
                      <span className="font-mono font-bold text-[#0B1B3A]">
                        {resolution.staff.unique_code}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900 truncate">
                      {lang === 'am'
                        ? resolution.staff.full_name_am
                        : resolution.staff.full_name_en || resolution.staff.full_name_am}
                    </h3>
                    <div className="text-xs text-slate-600">
                      {resolution.staff.room_name || resolution.staff.department} ·{' '}
                      {resolution.staff.role}
                    </div>
                  </div>
                </div>

                <div className="text-xs font-bold shrink-0">
                  {resolution.staff.is_on_duty_now ? (
                    <span className="text-emerald-700">
                      {resolution.staff.current_mode === 'duty'
                        ? t('በዲዉቲ ላይ', 'On Duty')
                        : t('በስራ ላይ', 'Clocked In')}
                    </span>
                  ) : (
                    <span className="text-slate-500">{t('ውጭ / ያልገባ', 'Off Shift')}</span>
                  )}
                </div>
              </div>

              {attendanceNotice && (
                <div
                  className={`p-3.5 rounded-xl border text-xs font-bold flex items-start gap-2 ${
                    attendanceNotice.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {attendanceNotice.ok ? (
                    <CheckCircle2 size={17} className="text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert size={17} className="text-red-600 shrink-0 mt-0.5" />
                  )}
                  <span>{attendanceNotice.msg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={attendanceBusy || resolution.staff.is_on_duty_now}
                  onClick={() => handleStaffShift(resolution.staff, 'regular', 'in')}
                  className="min-h-[48px] px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                >
                  <LogIn size={15} />
                  <span>{t('መግቢያ', 'Clock In')}</span>
                </button>
                <button
                  type="button"
                  disabled={attendanceBusy || resolution.staff.is_on_duty_now}
                  onClick={() => handleStaffShift(resolution.staff, 'duty', 'in')}
                  className="min-h-[48px] px-3 py-2 rounded-xl bg-[#C89B2B] hover:bg-[#b58922] text-[#0B1B3A] text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                >
                  <Clock size={15} />
                  <span>{t('ዲዉቲ', 'Duty Shift')}</span>
                </button>
                <button
                  type="button"
                  disabled={attendanceBusy || !resolution.staff.is_on_duty_now}
                  onClick={() =>
                    handleStaffShift(
                      resolution.staff,
                      resolution.staff.current_mode === 'duty' ? 'duty' : 'regular',
                      'out'
                    )
                  }
                  className="min-h-[48px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                >
                  <LogOut size={15} />
                  <span>{t('መዉጫ', 'Clock Out')}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onClose();
                  onOpenAttendancePage();
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <UserCheck size={14} />
                <span>{t('ሙሉ አቴንዳንስ እና የዲዉቲ ሪፖርት ክፈት', 'Open Full Attendance & Duty Roster')}</span>
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs font-bold flex items-start gap-2.5">
              <AlertTriangle size={18} className="text-red-600 shrink-0 mt-0.5" />
              <span>{t(resolution.messageAm, resolution.messageEn)}</span>
            </div>
          )}

          {resolution.kind !== 'idle' && resolution.kind !== 'loading' && (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={resetForNextScan}
                className="min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw size={14} />
                <span>{t('ሌላ QR ስካን አድርግ', 'Scan Another QR')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  onClose();
                }}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold"
              >
                {t('ዝጋ', 'Close')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
