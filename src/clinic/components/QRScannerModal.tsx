import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Upload, X, QrCode, Loader2 } from 'lucide-react';
import { LangMode, extractIdFromScannedText } from '../types';

interface QRScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (value: string) => void;
  titleAm?: string;
  titleEn?: string;
  lang: LangMode;
}

export function QRScannerModal({
  open,
  onClose,
  onDetected,
  titleAm = 'QR ኮድ ስካን ያድርጉ',
  titleEn = 'Scan QR Code',
  lang
}: QRScannerModalProps) {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [starting, setStarting] = useState(false);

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

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError('');
    setStarting(true);

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            t(
              'ካሜራ በዚህ ብራውዘር አይደገፍም። እባክዎ ከጋለሪ ፎቶ ይምረጡ ወይም ቁጥሩን በእጅ ያስገቡ።',
              'Camera is not supported in this browser. Upload a QR photo or type the code.'
            )
          );
          setStarting(false);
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
        setStarting(false);

        const scanLoop = () => {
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
                  const extracted = extractIdFromScannedText(code.data);
                  if (extracted) {
                    stopCamera();
                    onDetected(extracted);
                    onClose();
                    return;
                  }
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanLoop);
        };
        rafRef.current = requestAnimationFrame(scanLoop);
      } catch (err: any) {
        setStarting(false);
        setCameraError(
          t(
            'ካሜራውን መክፈት አልተቻለም። ፈቃድ ይስጡ ወይም QR ፎቶ ከጋለሪ ይምረጡ።',
            'Unable to access camera. Grant permission or upload a QR image.'
          )
        );
      }
    };

    start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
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
          const extracted = extractIdFromScannedText(code.data);
          if (extracted) {
            stopCamera();
            onDetected(extracted);
            onClose();
            return;
          }
        }
        setCameraError(
          t('በምስሉ ላይ የQR ኮድ ማንበብ አልተቻለም።', 'Could not detect a valid QR code in that image.')
        );
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 bg-[#0B1B3A] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <QrCode size={18} className="text-[#E5C158]" />
            <h3 className="text-sm font-bold">{t(titleAm, titleEn)}</h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-square w-full bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <canvas ref={canvasRef} className="hidden" />
            <div className="absolute inset-8 border-2 border-[#E5C158]/80 rounded-xl pointer-events-none" />
            {starting && (
              <div className="absolute inset-0 bg-slate-950/70 flex flex-col items-center justify-center text-white gap-2">
                <Loader2 className="animate-spin text-[#E5C158]" size={28} />
                <span className="text-xs font-semibold">{t('ካሜራ በመክፈት ላይ...', 'Opening camera...')}</span>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
              {cameraError}
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <label className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer">
              <Upload size={15} />
              {t('ከጋለሪ QR ምረጥ', 'Upload QR Image')}
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="py-2.5 px-4 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              {t('ዝጋ', 'Close')}
            </button>
          </div>
          <p className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5">
            <Camera size={13} />
            {t(
              'የፖሊስ መታወቂያውን ወይም የህክምና ካርዱን QR ኮድ ከካሜራው ፊት ያድርጉ።',
              'Point the camera at the Police ID or Medical Card QR code.'
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
