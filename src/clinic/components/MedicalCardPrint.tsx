import React, { useRef, useState } from 'react';
import { useReactToPrint } from 'react-to-print';
import html2canvas from 'html2canvas';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, Download, Shield, User, HeartPulse, CheckCircle2 } from 'lucide-react';
import {
  ClinicAssets,
  ClinicPatient,
  LangMode,
  MEDICAL_CARD_BACKGROUND
} from '../types';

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
        forPrint ? 'print-medical-card' : 'w-full max-w-[440px] aspect-[100/64]'
      }`}
      style={{
        width: forPrint ? '100mm' : undefined,
        height: forPrint ? '64mm' : undefined,
        borderRadius: '3.5mm',
        padding: '2.6mm 3mm',
        background: MEDICAL_CARD_BACKGROUND,
        border: '1.5px solid #0B1B3A',
        printColorAdjust: 'exact',
        WebkitPrintColorAdjust: 'exact'
      }}
    >
      {/* Top Header: BGR Flag + Police Logo + Ethiopia Flag */}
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
            <div className="w-7 h-7 rounded-full overflow-hidden border border-amber-600/60 bg-white flex items-center justify-center shrink-0">
              {logoSrc ? (
                <img src={logoSrc} alt="Logo" crossOrigin="anonymous" className="w-full h-full object-contain p-0.5" />
              ) : (
                <Shield size={14} className="text-[#0B1B3A]" />
              )}
            </div>
            <div className="text-left leading-tight">
              <div className="text-[7.8px] font-black text-[#0B1B3A] leading-tight">
                ቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ
              </div>
              <div className="text-[5.8px] font-extrabold text-[#1E40AF] uppercase tracking-wide">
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
          <span className="text-[7.2px] font-black tracking-wide">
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
            <span className="text-[6.2px] font-bold uppercase tracking-wider text-amber-200">
              ካርድ ቁጥር · CARD NO
            </span>
            <span className="text-[11px] font-black font-mono tracking-widest text-white">
              {patient.card_number}
            </span>
          </div>

          {/* Full Name */}
          <div className="bg-white/90 rounded-md px-2 py-1 border border-slate-300/80">
            <div className="text-[5.5px] font-bold uppercase text-amber-800">ሙሉ ስም · FULL NAME</div>
            <div className="text-[9.5px] font-black text-[#0B1B3A] leading-tight truncate">
              {patient.full_name_am}
            </div>
            <div className="text-[7.2px] font-extrabold text-emerald-800 uppercase leading-tight truncate">
              {patient.full_name_en}
            </div>
          </div>

          {/* Phone + Blood Type + Police ID Number */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="bg-white/85 rounded px-1.5 py-0.5 border border-slate-300/70">
              <div className="text-[5.2px] font-bold uppercase text-blue-800">ስልክ · PHONE</div>
              <div className="text-[7.8px] font-black font-mono text-slate-900 truncate">
                {patient.phone || 'N/A'}
              </div>
            </div>
            <div className="bg-white/85 rounded px-1.5 py-0.5 border border-slate-300/70">
              <div className="text-[5.2px] font-bold uppercase text-red-700">የደም ዓይነት · BLOOD</div>
              <div className="text-[8.2px] font-black text-red-700">{patient.blood_type || 'N/A'}</div>
            </div>
          </div>

          <div className="bg-white/85 rounded px-2 py-0.5 border border-slate-300/70 flex items-center justify-between">
            <span className="text-[5.5px] font-bold text-slate-600 uppercase">
              የፖሊስ መታወቂያ ቁጥር · POLICE ID
            </span>
            <span className="text-[7.5px] font-black font-mono text-[#0B1B3A]">
              {patient.police_id_number}
            </span>
          </div>
        </div>

        {/* Right: Member Photo + Large Verification QR Code */}
        <div className="w-[26mm] shrink-0 flex flex-col items-center justify-between gap-1">
          <div className="w-[20mm] h-[22mm] rounded-md overflow-hidden border border-amber-600/60 bg-white flex items-center justify-center shadow-xs">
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
            <QRCodeSVG value={qrValue} size={forPrint ? 64 : 58} level="H" />
            <span className="text-[4.8px] font-bold text-slate-700 mt-0.5 tracking-tight">
              SCAN HISTORY
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Copy Label + Tri-color accent */}
      <div className="pt-0.5">
        <div className="flex items-center justify-between text-[5.5px] font-bold text-slate-700 mb-0.5">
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
  lang
}: {
  patient: ClinicPatient;
  assets: ClinicAssets;
  lang: LangMode;
}) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const printSheetRef = useRef<HTMLDivElement | null>(null);
  const previewCardRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);

  const handlePrint = useReactToPrint({
    contentRef: printSheetRef,
    documentTitle: `Medical-Card-${patient.card_number}`
  });

  const handleDownloadPng = async () => {
    if (!previewCardRef.current) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(previewCardRef.current, {
        scale: 3,
        useCORS: true,
        backgroundColor: '#ffffff'
      });
      const link = document.createElement('a');
      link.download = `medical-card-${patient.card_number}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-4">
        <DigitalMedicalCardFront
          ref={previewCardRef}
          patient={patient}
          assets={assets}
          copyLabel={t('የታካሚ ቅጂ · Patient Copy', 'Patient Copy')}
        />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => handlePrint()}
            className="px-5 py-2.5 bg-[#0B1B3A] hover:bg-[#142952] text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs"
          >
            <Printer size={16} />
            {t('2 ቅጂ ፕሪንት አድርግ (ለታካሚ + ለሀርድ ፋይል)', 'Print 2 Copies (Patient + Hard File)')}
          </button>
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={downloading}
            className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Download size={16} />
            {t('PNG አውርድ', 'Download PNG')}
          </button>
        </div>
        <p className="text-xs text-slate-600 flex items-center gap-1.5 text-center">
          <CheckCircle2 size={14} className="text-emerald-700 shrink-0" />
          {t(
            'የካርዱ መጠን (100mm × 64mm) ከATM ካርድ ተለቅ ብሎ ለእይታና ለመያዝ ምቹ ሆኖ የፊት ገፅ ብቻ ተዘጋጅቷል።',
            'Front-only card (100mm × 64mm), larger than ATM size for easy handling & clear QR scanning.'
          )}
        </p>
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
