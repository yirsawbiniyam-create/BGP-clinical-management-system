import React, { useEffect, useRef, useState } from 'react';
import { useReactToPrint } from 'react-to-print';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { QRCodeSVG } from 'qrcode.react';
import {
  Printer,
  Download,
  FileDown,
  Shield,
  User,
  HeartPulse,
  CheckCircle2,
  Loader2
} from 'lucide-react';
import {
  ClinicAssets,
  ClinicPatient,
  LangMode,
  MEDICAL_CARD_BACKGROUND
} from '../types';

const CARD_BASE_W = 420;
const CARD_BASE_H = 268.8; // Exact 100:64 ratio

function ResponsiveScaledCard({ children }: { children: React.ReactNode }) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setScale(Math.min(1, w / CARD_BASE_W));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrapperRef} className="w-full max-w-[420px] mx-auto">
      <div
        className="relative mx-auto overflow-visible"
        style={{
          width: `${CARD_BASE_W * scale}px`,
          height: `${CARD_BASE_H * scale}px`
        }}
      >
        <div
          style={{
            width: `${CARD_BASE_W}px`,
            height: `${CARD_BASE_H}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left'
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

export const DigitalMedicalCardFront = React.forwardRef<
  HTMLDivElement,
  {
    patient: ClinicPatient;
    assets: ClinicAssets;
    copyLabel?: string;
    forPrint?: boolean;
  }
>(({ patient, assets, copyLabel, forPrint = false }, ref) => {
  const qrValue = `${window.location.origin}/card/${encodeURIComponent(patient.card_number)}`;
  const logoSrc = assets.health_logo || assets.police_logo;

  return (
    <div
      ref={ref}
      className={`crisp-card-text relative select-none overflow-hidden flex flex-col justify-between box-border ${
        forPrint ? 'print-medical-card' : ''
      }`}
      style={{
        width: forPrint ? '100mm' : `${CARD_BASE_W}px`,
        height: forPrint ? '64mm' : `${CARD_BASE_H}px`,
        borderRadius: '14px',
        padding: '10px 12px',
        background: MEDICAL_CARD_BACKGROUND,
        border: '1.5px solid #0B1B3A',
        printColorAdjust: 'exact',
        WebkitPrintColorAdjust: 'exact'
      }}
    >
      {/* Top Header: BGR Flag + Circular Police/Health Logo + Ethiopia Flag */}
      <div className="flex items-center justify-between border-b border-slate-900/15 pb-1">
        <div className="flex items-center gap-1.5">
          {assets.bgr_flag ? (
            <img
              src={assets.bgr_flag}
              alt="BGR Flag"
              crossOrigin="anonymous"
              className="h-5 w-8 object-cover rounded-xs border border-black/15"
            />
          ) : (
            <div className="h-5 w-8 rounded-xs bg-emerald-700/20 border border-emerald-700/30" />
          )}
        </div>

        <div className="flex flex-col items-center text-center px-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <div className="w-7 h-7 rounded-full overflow-hidden border border-amber-600/70 bg-white flex items-center justify-center shrink-0">
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt="Logo"
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <Shield size={14} className="text-[#0B1B3A]" />
              )}
            </div>
            <div className="text-left leading-tight">
              <div className="text-[8.5px] font-black text-[#0B1B3A] leading-tight">
                ቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ
              </div>
              <div className="text-[6.2px] font-extrabold text-[#1E40AF] uppercase tracking-wide">
                Benishangul-Gumuz Police Health Dept.
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {assets.eth_flag ? (
            <img
              src={assets.eth_flag}
              alt="Ethiopia Flag"
              crossOrigin="anonymous"
              className="h-5 w-8 object-cover rounded-xs border border-black/15"
            />
          ) : (
            <div className="h-5 w-8 rounded-xs bg-blue-700/20 border border-blue-700/30" />
          )}
        </div>
      </div>

      {/* Center Official Title Banner */}
      <div className="flex items-center justify-center my-0.5">
        <div
          className="px-3 py-0.5 rounded-full flex items-center gap-1.5"
          style={{
            backgroundColor: '#0B1B3A',
            color: '#FEF9C3',
            border: '1px solid #C89B2B'
          }}
        >
          <HeartPulse size={10} className="text-emerald-400 shrink-0" />
          <span className="text-[7.4px] font-black tracking-wide">
            የፖሊስ ዲጂታል የህክምና ካርድ · POLICE DIGITAL MEDICAL CARD
          </span>
        </div>
      </div>

      {/* Main Content: Left Details + Right Photo & Large QR Code */}
      <div className="flex flex-1 items-stretch gap-2.5 min-h-0 py-0.5">
        {/* Left: Card #, Name, Phone, Blood Type, Police Digital ID # */}
        <div className="flex-1 flex flex-col justify-between min-w-0">
          {/* Card Number Crest */}
          <div
            className="flex items-center justify-between rounded-md px-2 py-1"
            style={{
              background: 'linear-gradient(135deg, #065F46 0%, #047857 100%)',
              color: '#FFFFFF',
              border: '1px solid #C89B2B'
            }}
          >
            <span className="text-[6.5px] font-bold uppercase tracking-wider text-amber-200">
              ካርድ ቁጥር · CARD NO
            </span>
            <span className="text-[11.5px] font-black font-mono tracking-widest text-white">
              {patient.card_number}
            </span>
          </div>

          {/* Full Name */}
          <div className="bg-white/90 rounded-md px-2 py-1 border border-slate-300/80">
            <div className="text-[5.8px] font-bold uppercase text-amber-800">ሙሉ ስም · FULL NAME</div>
            <div className="text-[9.8px] font-black text-[#0B1B3A] leading-tight truncate">
              {patient.full_name_am}
            </div>
            <div className="text-[7.5px] font-extrabold text-emerald-800 uppercase leading-tight truncate">
              {patient.full_name_en}
            </div>
          </div>

          {/* Phone + Blood Type + Police ID Number */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="bg-white/85 rounded px-1.5 py-0.5 border border-slate-300/70">
              <div className="text-[5.4px] font-bold uppercase text-blue-800">ስልክ · PHONE</div>
              <div className="text-[8px] font-black font-mono text-slate-900 truncate">
                {patient.phone || 'N/A'}
              </div>
            </div>
            <div className="bg-white/85 rounded px-1.5 py-0.5 border border-slate-300/70">
              <div className="text-[5.4px] font-bold uppercase text-red-700">የደም ዓይነት · BLOOD</div>
              <div className="text-[8.5px] font-black text-red-700">{patient.blood_type || 'N/A'}</div>
            </div>
          </div>

          <div className="bg-white/85 rounded px-2 py-0.5 border border-slate-300/70 flex items-center justify-between">
            <span className="text-[5.6px] font-bold text-slate-600 uppercase">
              የፖሊስ መታወቂያ ቁጥር · POLICE ID
            </span>
            <span className="text-[7.8px] font-black font-mono text-[#0B1B3A]">
              {patient.police_id_number}
            </span>
          </div>
        </div>

        {/* Right: Member Photo + Large Verification QR Code */}
        <div className="w-[100px] shrink-0 flex flex-col items-center justify-between gap-1">
          <div className="w-[74px] h-[82px] rounded-md overflow-hidden border border-amber-600/60 bg-white flex items-center justify-center shadow-xs">
            {patient.photo_url ? (
              <img
                src={patient.photo_url}
                alt={patient.full_name_am}
                crossOrigin="anonymous"
                className="w-full h-full object-cover"
              />
            ) : (
              <User size={22} className="text-slate-400" />
            )}
          </div>
          <div className="p-1 bg-white rounded-md border border-slate-400 shadow-xs flex flex-col items-center">
            <QRCodeSVG value={qrValue} size={forPrint ? 64 : 60} level="H" />
            <span className="text-[5px] font-bold text-slate-700 mt-0.5 tracking-tight">
              SCAN HISTORY
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Copy Label + Tri-color accent */}
      <div className="pt-0.5">
        <div className="flex items-center justify-between text-[5.8px] font-bold text-slate-700 mb-0.5">
          <span>
            {patient.family_members?.length > 0
              ? `Family Dependents: ${patient.family_members.length}`
              : 'Active Police Medical Card'}
          </span>
          {copyLabel && <span className="uppercase text-[#0B1B3A] font-black">{copyLabel}</span>}
        </div>
        <div className="h-1 flex rounded-full overflow-hidden">
          <div className="flex-1 bg-[#009a44]" />
          <div className="flex-1 bg-[#fedd00]" />
          <div className="flex-1 bg-[#ef3340]" />
        </div>
      </div>
    </div>
  );
});

export function MedicalCardPrintPanel({
  patient,
  assets,
  lang,
  singleCopyLabel
}: {
  patient: ClinicPatient;
  assets: ClinicAssets;
  lang: LangMode;
  singleCopyLabel?: string;
}) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const printSheetRef = useRef<HTMLDivElement | null>(null);
  const captureCardRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState<'png' | 'pdf' | null>(null);

  const handlePrint = useReactToPrint({
    contentRef: printSheetRef,
    documentTitle: `Medical-Card-${patient.card_number}`
  });

  const handleDownloadPng = async () => {
    if (!captureCardRef.current) return;
    setDownloading('png');
    try {
      const canvas = await html2canvas(captureCardRef.current, {
        scale: 3,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const link = document.createElement('a');
      link.download = `medical-card-${patient.card_number}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!captureCardRef.current) return;
    setDownloading('pdf');
    try {
      const canvas = await html2canvas(captureCardRef.current, {
        scale: 3,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      // Center 2 official 100x64mm medical cards on A4 sheet for crisp printing/downloading
      const pageW = pdf.internal.pageSize.getWidth();
      const cardW = 100;
      const cardH = 64;
      const x = (pageW - cardW) / 2;
      pdf.setFontSize(10);
      pdf.setTextColor(11, 27, 58);
      pdf.text(`BG Police Health Dept. - Medical Card #${patient.card_number}`, pageW / 2, 18, {
        align: 'center'
      });
      pdf.addImage(imgData, 'PNG', x, 26, cardW, cardH);
      pdf.setDrawColor(148, 163, 184);
      pdf.setLineDashPattern([2, 2], 0);
      pdf.line(20, 102, pageW - 20, 102);
      pdf.addImage(imgData, 'PNG', x, 112, cardW, cardH);
      pdf.save(`medical-card-${patient.card_number}.pdf`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col items-center gap-4">
        <ResponsiveScaledCard>
          <DigitalMedicalCardFront
            patient={patient}
            assets={assets}
            copyLabel={singleCopyLabel || t('የታካሚ ቅጂ · Patient Copy', 'Patient Copy')}
          />
        </ResponsiveScaledCard>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => handlePrint()}
            className="min-h-[42px] px-4 py-2 bg-[#0B1B3A] hover:bg-[#142952] text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <Printer size={15} />
            <span>{t('2 ቅጂ ፕሪንት አድርግ', 'Print 2 Copies')}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={downloading !== null}
            className="min-h-[42px] px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {downloading === 'png' ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            <span>{t('PNG አውርድ', 'Download PNG')}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading !== null}
            className="min-h-[42px] px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {downloading === 'pdf' ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
            <span>{t('PDF አውርድ', 'Download PDF')}</span>
          </button>
        </div>

        <p className="text-xs text-slate-600 flex items-center gap-1.5 text-center">
          <CheckCircle2 size={14} className="text-emerald-700 shrink-0" />
          <span>
            {t(
              'የካርዱ መጠን (100mm × 64mm) በስልክም ሆነ በኮምፒውተር ሙሉውን ያለመቆራረጥ ይታያል።',
              'Full card (100mm × 64mm) scales cleanly on all mobile & desktop screens without clipping.'
            )}
          </span>
        </p>
      </div>

      {/* Off-screen Full Resolution Node for Clean PNG/PDF Capture */}
      <div
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 pointer-events-none opacity-100"
      >
        <DigitalMedicalCardFront
          ref={captureCardRef}
          patient={patient}
          assets={assets}
          copyLabel={singleCopyLabel || 'PATIENT COPY'}
        />
      </div>

      {/* Hidden Print Sheet with 2 Copies: Patient Copy & Hard File Copy */}
      <div className="hidden">
        <div ref={printSheetRef} className="p-6 bg-white flex flex-col gap-6 items-center">
          <div className="space-y-1 text-center">
            <div className="text-[10px] font-bold text-slate-600 uppercase">
              1. ለታካሚዉ የሚሰጥ ቅጂ · PATIENT COPY
            </div>
            <DigitalMedicalCardFront
              patient={patient}
              assets={assets}
              copyLabel="PATIENT COPY"
              forPrint
            />
          </div>
          <div className="w-full border-t border-dashed border-slate-400 my-1" />
          <div className="space-y-1 text-center">
            <div className="text-[10px] font-bold text-slate-600 uppercase">
              2. ለሀርድ ፋይል የሚቀመጥ ቅጂ · HARD FILE COPY
            </div>
            <DigitalMedicalCardFront
              patient={patient}
              assets={assets}
              copyLabel="HARD FILE COPY"
              forPrint
            />
          </div>
        </div>
      </div>
    </div>
  );
}
