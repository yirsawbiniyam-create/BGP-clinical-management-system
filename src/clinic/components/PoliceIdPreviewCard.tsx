import React, { useEffect, useRef, useState } from 'react';
import { Shield, User, Lock } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ClinicAssets, ID_CARD_BACKGROUND, PoliceIDRecord } from '../types';

const ID_CARD_BASE_W = 360;
const ID_CARD_BASE_H = 227; // Exact 85.6:53.98 ratio

function ResponsivePoliceCardFrame({ children }: { children: React.ReactNode }) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setScale(Math.min(1, w / ID_CARD_BASE_W));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrapperRef} className="w-full max-w-[360px] mx-auto">
      <div
        className="relative mx-auto overflow-visible"
        style={{
          width: `${ID_CARD_BASE_W * scale}px`,
          height: `${ID_CARD_BASE_H * scale}px`
        }}
      >
        <div
          style={{
            width: `${ID_CARD_BASE_W}px`,
            height: `${ID_CARD_BASE_H}px`,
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

export function PoliceIdFrontPreview({
  record,
  assets
}: {
  record: PoliceIDRecord;
  assets: ClinicAssets;
}) {
  return (
    <ResponsivePoliceCardFrame>
      <div
        className="crisp-card-text relative rounded-xl overflow-hidden flex flex-col p-3 select-none shadow-md border border-amber-300/70"
        style={{
          width: `${ID_CARD_BASE_W}px`,
          height: `${ID_CARD_BASE_H}px`,
          background: ID_CARD_BACKGROUND
        }}
      >
        <div className="flex justify-between items-start pb-1 border-b border-black/10">
          {assets.bgr_flag ? (
            <img src={assets.bgr_flag} alt="BGR Flag" className="h-5 w-9 object-cover rounded-xs" />
          ) : (
            <div className="h-5 w-9 rounded-xs bg-emerald-700/20" />
          )}
          <div className="w-8 h-8 rounded-full overflow-hidden border border-amber-600/50 bg-white/80 flex items-center justify-center">
            {assets.police_logo ? (
              <img src={assets.police_logo} alt="Police Logo" className="w-full h-full object-cover rounded-full" />
            ) : (
              <Shield size={16} className="text-[#0B1B3A]" />
            )}
          </div>
          {assets.eth_flag ? (
            <img src={assets.eth_flag} alt="Ethiopia Flag" className="h-5 w-9 object-cover rounded-xs" />
          ) : (
            <div className="h-5 w-9 rounded-xs bg-blue-700/20" />
          )}
        </div>

        <div className="text-center my-1">
          <div className="text-[10px] font-black text-[#0B1B3A] leading-tight">
            የቤንሻንጉል ጉምዝ ክልል ፖሊስ ኮሚሽን
          </div>
          <div className="text-[8px] font-extrabold text-[#1D4ED8] uppercase tracking-tight">
            Benishangul-Gumuz Region Police Commission
          </div>
        </div>

        <div className="flex flex-1 gap-2 items-center min-h-0">
          <div className="flex-1 space-y-1 min-w-0">
            <div className="rounded px-2 py-0.5 bg-[#881337] text-[#FEF9C3] flex items-center justify-between">
              <span className="text-[8px] font-bold">ID NO</span>
              <span className="text-[10px] font-black font-mono tracking-wider">{record.id_number}</span>
            </div>
            <div className="bg-white/85 rounded px-2 py-1">
              <div className="text-[7px] font-bold text-amber-800 uppercase">ሙሉ ስም · Full Name</div>
              <div className="text-[11px] font-black text-[#0B1B3A] truncate">{record.full_name_am}</div>
              <div className="text-[9px] font-bold text-emerald-800 uppercase truncate">{record.full_name_en}</div>
            </div>
            <div className="grid grid-cols-2 gap-1 text-[9px]">
              <div className="bg-white/65 rounded px-1.5 py-0.5 truncate">
                <span className="block text-[7px] font-bold text-blue-800">ማዕረግ · Rank</span>
                <span className="font-bold text-slate-900">{record.rank_am || record.rank_en || '-'}</span>
              </div>
              <div className="bg-white/65 rounded px-1.5 py-0.5 truncate">
                <span className="block text-[7px] font-bold text-emerald-800">ኃላፊነት · Duty</span>
                <span className="font-bold text-slate-900">
                  {record.responsibility_am || record.responsibility_en || '-'}
                </span>
              </div>
            </div>
            <div className="flex justify-between text-[8px] font-bold pt-0.5 text-slate-800">
              <span>Issued: {record.issued_at || '-'}</span>
              <span className="text-red-700">Exp: {record.expires_at || '-'}</span>
            </div>
          </div>

          <div className="w-20 shrink-0 flex flex-col items-center justify-between h-full py-0.5">
            <div className="w-18 h-22 rounded-md overflow-hidden bg-white/75 border border-amber-500/40 flex items-center justify-center">
              {record.photo_url ? (
                <img src={record.photo_url} alt={record.full_name_am} className="w-full h-full object-cover" />
              ) : (
                <User size={24} className="text-slate-400" />
              )}
            </div>
            <div className="w-full bg-white/90 border border-blue-700 rounded px-1 py-0.5 text-center">
              <div className="text-[7px] font-black text-blue-900">FAYDA FIN</div>
              <div className="text-[8px] font-mono font-black text-slate-900 truncate">
                {record.fayda_number || 'N/A'}
              </div>
            </div>
          </div>
        </div>

        <div className="absolute bottom-0 left-0 right-0 h-1 flex">
          <div className="flex-1 bg-[#009a44]" />
          <div className="flex-1 bg-[#fedd00]" />
          <div className="flex-1 bg-[#ef3340]" />
        </div>
      </div>
    </ResponsivePoliceCardFrame>
  );
}

export function PoliceIdBackPreview({
  record,
  assets
}: {
  record: PoliceIDRecord;
  assets: ClinicAssets;
}) {
  return (
    <ResponsivePoliceCardFrame>
      <div
        className="crisp-card-text relative rounded-xl overflow-hidden flex flex-col justify-between p-3 select-none shadow-md border border-slate-300 bg-white"
        style={{
          width: `${ID_CARD_BASE_W}px`,
          height: `${ID_CARD_BASE_H}px`
        }}
      >
        <div className="space-y-1 border-b border-slate-200 pb-1.5">
          <div className="inline-block bg-red-600 text-white text-[8px] font-black px-2 py-0.5 rounded-xs">
            ማስታወቂያ / NOTICE
          </div>
          <p className="text-[8.5px] font-bold text-slate-900 leading-snug">
            ይህንን መታወቂያ የያዘ የፖሊስ አባል ስለሆነ ህግን የማስከበር ስልጣን ተሰጥቶታል፡፡ መታወቂያው ቢጠፋ በአቅራቢያው ለሚገኝ ፖሊስ ጣቢያ ያስረክቡ።
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-[9px] py-1 border-b border-slate-200">
          <div>
            <span className="block text-[7px] font-bold text-slate-500">ፆታ · GENDER</span>
            <span className="font-black text-slate-900">{record.gender || '-'}</span>
          </div>
          <div>
            <span className="block text-[7px] font-bold text-slate-500">ቁመት · HEIGHT</span>
            <span className="font-black text-slate-900">{record.height || '-'}</span>
          </div>
          <div>
            <span className="block text-[7px] font-bold text-slate-500">መልክ · COMPLEXION</span>
            <span className="font-black text-slate-900">{record.complexion || '-'}</span>
          </div>
          <div>
            <span className="block text-[7px] font-bold text-slate-500">ስልክ · PHONE</span>
            <span className="font-black text-blue-800 font-mono">{record.phone || '-'}</span>
          </div>
          <div>
            <span className="block text-[7px] font-bold text-slate-500">ደም · BLOOD</span>
            <span className="font-black text-red-600">{record.blood_type || '-'}</span>
          </div>
          <div>
            <span className="block text-[7px] font-bold text-slate-500">ባጅ · BADGE</span>
            <span className="font-black text-slate-900 font-mono">{record.badge_number || '-'}</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            {record.status === 'approved' && !record.deleted ? (
              <div className="p-1 border border-slate-200 rounded bg-white">
                <QRCodeSVG
                  value={`${window.location.origin}/verify/${encodeURIComponent(record.id_number)}`}
                  size={46}
                  level="M"
                />
              </div>
            ) : (
              <div className="w-12 h-12 rounded border border-red-300 bg-red-50 flex items-center justify-center text-red-700">
                <Lock size={16} />
              </div>
            )}
          </div>
          <div className="flex-1 text-right text-[8.5px]">
            <div className="font-bold text-slate-500">የአደጋ ጊዜ ተጠሪ · Emergency Contact</div>
            <div className="font-black text-slate-900">
              {record.emergency_contact_name || '-'} · {record.emergency_contact_phone || '-'}
            </div>
            {assets.police_logo && (
              <div className="text-[7px] text-emerald-700 font-bold mt-0.5">
                Verified Active Member
              </div>
            )}
          </div>
        </div>
      </div>
    </ResponsivePoliceCardFrame>
  );
}
