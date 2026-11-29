import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
  Printer,
  Send,
  BookOpen
} from 'lucide-react';
import {
  ClinicAssets,
  ClinicAttendance,
  ClinicInventoryItem,
  ClinicPatient,
  ClinicStaff,
  ClinicUser,
  ClinicVisit,
  LangMode,
  getInventoryExpiryStatus,
  todayDateKey
} from '../types';
import { sendClinicNotification } from '../firestoreService';

interface ReportsViewProps {
  patients: ClinicPatient[];
  visits: ClinicVisit[];
  inventory: ClinicInventoryItem[];
  staffList: ClinicStaff[];
  attendanceLogs: ClinicAttendance[];
  assets: ClinicAssets;
  currentUser: ClinicUser;
  lang: LangMode;
  onOpenSystemDoc?: () => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  patients,
  visits,
  inventory,
  staffList,
  attendanceLogs,
  assets,
  currentUser,
  lang,
  onOpenSystemDoc
}) => {
  const t = (am: string, en: string) => (lang === 'am' ? am : en);
  const today = todayDateKey();

  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(today);
  const [exporting, setExporting] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const pdfContainerRef = useRef<HTMLDivElement | null>(null);

  const inRange = (isoOrDate?: string) => {
    const day = (isoOrDate || '').slice(0, 10);
    if (!day) return false;
    if (startDate && day < startDate) return false;
    if (endDate && day > endDate) return false;
    return true;
  };

  const filteredPatients = useMemo(
    () => patients.filter((p) => inRange(p.created_at)),
    [patients, startDate, endDate]
  );

  const filteredVisits = useMemo(
    () => visits.filter((v) => inRange(v.date_key || v.created_at)),
    [visits, startDate, endDate]
  );

  const filteredAttendance = useMemo(
    () => attendanceLogs.filter((a) => inRange(a.date_key || a.clock_in_at)),
    [attendanceLogs, startDate, endDate]
  );

  const stats = useMemo(() => {
    const familyCountInPeriod = filteredPatients.reduce(
      (sum, p) => sum + (p.family_members?.length || 0),
      0
    );
    const totalFamilyAll = patients.reduce(
      (sum, p) => sum + (p.family_members?.length || 0),
      0
    );
    const completedVisits = filteredVisits.filter((v) => v.current_stage === 'completed').length;
    const labOrders = filteredVisits.reduce((s, v) => s + (v.lab_orders?.length || 0), 0);
    const injectionVisits = filteredVisits.filter(
      (v) => v.visit_type === 'injection' || (v.injection_orders?.length || 0) > 0
    ).length;
    const rxGiven = filteredVisits.reduce(
      (s, v) =>
        s + (v.prescriptions || []).filter((r) => r.dispense_status === 'given').length,
      0
    );
    const rxUnavailable = filteredVisits.reduce(
      (s, v) =>
        s +
        (v.prescriptions || []).filter(
          (r) => r.dispense_status === 'out_of_stock' || r.dispense_status === 'not_registered'
        ).length,
      0
    );
    const appointmentsCount = filteredVisits.filter((v) => v.appointment?.date).length;
    const dutyMinutes = filteredAttendance
      .filter((a) => a.mode === 'duty')
      .reduce((s, a) => s + Number(a.duration_minutes || 0), 0);
    const regularMinutes = filteredAttendance
      .filter((a) => a.mode === 'regular')
      .reduce((s, a) => s + Number(a.duration_minutes || 0), 0);
    const expiredInv = inventory.filter(
      (i) => getInventoryExpiryStatus(i.expiry_date).status === 'expired'
    ).length;
    const expiringSoonInv = inventory.filter(
      (i) => getInventoryExpiryStatus(i.expiry_date).status === 'expiring_soon'
    ).length;
    const lowStockInv = inventory.filter((i) => i.quantity <= (i.min_threshold || 5)).length;

    return {
      newCards: filteredPatients.length,
      totalCards: patients.length,
      familyCountInPeriod,
      totalFamilyAll,
      visitsCount: filteredVisits.length,
      completedVisits,
      labOrders,
      injectionVisits,
      rxGiven,
      rxUnavailable,
      appointmentsCount,
      dutyHours: (dutyMinutes / 60).toFixed(1),
      regularHours: (regularMinutes / 60).toFixed(1),
      expiredInv,
      expiringSoonInv,
      lowStockInv
    };
  }, [filteredPatients, patients, filteredVisits, filteredAttendance, inventory]);

  const setPreset = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - Math.max(0, days - 1));
    setStartDate(start.toISOString().split('T')[0]);
    setEndDate(end.toISOString().split('T')[0]);
  };

  // 1. Export Word (.doc)
  const handleExportWord = () => {
    setExporting('word');
    try {
      const logoImg =
        assets.health_logo || assets.police_logo
          ? `<img src="${assets.health_logo || assets.police_logo}" width="64" height="64" style="border-radius:50%;object-fit:cover;" />`
          : '';
      const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8" />
<title>BG Police Health Dept Report ${startDate} to ${endDate}</title>
<style>
  body { font-family: 'Noto Sans Ethiopic', 'Segoe UI', Arial, sans-serif; color: #0f172a; padding: 24px; }
  h1 { color: #0B1B3A; font-size: 20px; margin: 0; }
  h2 { color: #047857; font-size: 15px; border-bottom: 2px solid #C89B2B; padding-bottom: 4px; margin-top: 20px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 11px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #0B1B3A; color: #ffffff; }
  .meta { font-size: 12px; color: #475569; margin-top: 4px; }
</style>
</head>
<body>
  <div style="text-align:center;margin-bottom:16px;">
    ${logoImg}
    <h1>የቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ጤና መምሪያ — አጠቃላይ ሪፖርት</h1>
    <div class="meta">Benishangul-Gumuz Region Police Health Department Comprehensive Report</div>
    <div class="meta"><strong>ከቀን / From:</strong> ${startDate} &nbsp;&nbsp; <strong>እስከ / To:</strong> ${endDate} &nbsp;&nbsp; <strong>አዘጋጅ / Prepared by:</strong> ${currentUser.full_name}</div>
  </div>

  <h2>1. አጠቃላይ ማጠቃለያ (Executive Summary)</h2>
  <table>
    <tr><th>መለኪያ / Metric</th><th>ውጤት / Value</th><th>መለኪያ / Metric</th><th>ውጤት / Value</th></tr>
    <tr><td>አዲስ የተመዘገቡ ካርዶች / New Cards</td><td>${stats.newCards} (ጠቅላላ: ${stats.totalCards})</td><td>የቤተሰብ ታካሚዎች / Family Dependents</td><td>${stats.familyCountInPeriod} (ጠቅላላ: ${stats.totalFamilyAll})</td></tr>
    <tr><td>ጠቅላላ የህክምና ጉብኝቶች / Total Visits</td><td>${stats.visitsCount}</td><td>የተጠናቀቁ / Completed Visits</td><td>${stats.completedVisits}</td></tr>
    <tr><td>የላቦራቶሪ ምርመራዎች / Lab Orders</td><td>${stats.labOrders}</td><td>የመርፌ አገልግሎት / Injection Visits</td><td>${stats.injectionVisits}</td></tr>
    <tr><td>የተሰጡ መድሀኒቶች / Rx Dispensed</td><td>${stats.rxGiven}</td><td>ያልተሰጡ / Unavailable Rx</td><td>${stats.rxUnavailable}</td></tr>
    <tr><td>የዲዉቲ ሰዓት / Duty Hours</td><td>${stats.dutyHours} hrs</td><td>መደበኛ የስራ ሰዓት / Regular Hours</td><td>${stats.regularHours} hrs</td></tr>
  </table>

  <h2>2. የህክምና ጉብኝቶች ዝርዝር (Clinical Visits)</h2>
  <table>
    <tr><th>ቀን / Date</th><th>ካርድ #</th><th>የታካሚ ስም / Patient</th><th>አይነት / Type</th><th>ምርመራ / Diagnosis</th><th>ሀኪም / Doctor</th><th>ደረጃ / Stage</th></tr>
    ${filteredVisits
      .map(
        (v) =>
          `<tr><td>${v.date_key}</td><td>${v.card_number}</td><td>${v.patient_name_am}</td><td>${v.visit_type}</td><td>${v.diagnosis || '-'}</td><td>${v.assigned_doctor_name}</td><td>${v.current_stage}</td></tr>`
      )
      .join('')}
  </table>

  <h2>3. የፋርማሲ ስቶር እና የአገልግሎት ጊዜ ሁኔታ (Inventory & Expiry)</h2>
  <table>
    <tr><th>መድሀኒት / Item</th><th>ምድብ / Category</th><th>ቀሪ ብዛት / Qty</th><th>የሚያበቃበት ቀን / Expiry</th><th>ሁኔታ / Status</th></tr>
    ${inventory
      .map((i) => {
        const exp = getInventoryExpiryStatus(i.expiry_date);
        return `<tr><td>${i.name_am} (${i.name_en})</td><td>${i.category}</td><td>${i.quantity} ${i.unit}</td><td>${i.expiry_date || '-'}</td><td>${exp.status}</td></tr>`;
      })
      .join('')}
  </table>

  <h2>4. የባለሙያዎች አቴንዳንስ እና ዲዉቲ (Staff Attendance & Duty)</h2>
  <table>
    <tr><th>ቀን / Date</th><th>ባለሙያ / Staff</th><th>ክፍል / Dept</th><th>አይነት / Mode</th><th>ደቂቃ / Mins</th></tr>
    ${filteredAttendance
      .map(
        (a) =>
          `<tr><td>${a.date_key}</td><td>${a.staff_name}</td><td>${a.department}</td><td>${a.mode}</td><td>${a.duration_minutes}</td></tr>`
      )
      .join('')}
  </table>
</body>
</html>`;

      const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BGR-Clinic-Report-${startDate}-to-${endDate}.doc`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(null);
    }
  };

  // 2. Export Excel (.xlsx)
  const handleExportExcel = async () => {
    setExporting('excel');
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const summarySheet = XLSX.utils.json_to_sheet([
        { Metric: 'Report Period Start', Value: startDate },
        { Metric: 'Report Period End', Value: endDate },
        { Metric: 'Prepared By', Value: currentUser.full_name },
        { Metric: 'New Medical Cards Issued', Value: stats.newCards },
        { Metric: 'Total Medical Cards', Value: stats.totalCards },
        { Metric: 'Total Family Dependents', Value: stats.totalFamilyAll },
        { Metric: 'Visits in Period', Value: stats.visitsCount },
        { Metric: 'Completed Visits', Value: stats.completedVisits },
        { Metric: 'Lab Orders', Value: stats.labOrders },
        { Metric: 'Injection Visits', Value: stats.injectionVisits },
        { Metric: 'Prescriptions Dispensed', Value: stats.rxGiven },
        { Metric: 'Prescriptions Out-of-Stock / Unregistered', Value: stats.rxUnavailable },
        { Metric: 'Duty Hours Logged', Value: Number(stats.dutyHours) },
        { Metric: 'Regular Hours Logged', Value: Number(stats.regularHours) }
      ]);
      XLSX.utils.book_append_sheet(wb, summarySheet, 'Summary');

      const visitsSheet = XLSX.utils.json_to_sheet(
        filteredVisits.map((v) => ({
          Date: v.date_key,
          CardNumber: v.card_number,
          PoliceID: v.police_id_number,
          PatientAM: v.patient_name_am,
          Relation: v.patient_relation,
          Type: v.visit_type,
          Stage: v.current_stage,
          Doctor: v.assigned_doctor_name,
          Diagnosis: v.diagnosis || '',
          LabTests: (v.lab_orders || []).length,
          Injections: (v.injection_orders || []).length,
          Prescriptions: (v.prescriptions || []).length,
          AppointmentDate: v.appointment?.date || ''
        }))
      );
      XLSX.utils.book_append_sheet(wb, visitsSheet, 'Visits');

      const patientsSheet = XLSX.utils.json_to_sheet(
        patients.map((p) => ({
          CardNumber: p.card_number,
          PoliceID: p.police_id_number,
          NameAM: p.full_name_am,
          NameEN: p.full_name_en,
          Rank: p.rank_am,
          Phone: p.phone,
          BloodType: p.blood_type,
          FamilyCount: (p.family_members || []).length,
          RegisteredAt: p.created_at.slice(0, 10)
        }))
      );
      XLSX.utils.book_append_sheet(wb, patientsSheet, 'Patients');

      const invSheet = XLSX.utils.json_to_sheet(
        inventory.map((i) => ({
          NameAM: i.name_am,
          NameEN: i.name_en,
          Category: i.category,
          Quantity: i.quantity,
          Unit: i.unit,
          Batch: i.batch_number,
          ExpiryDate: i.expiry_date,
          ExpiryStatus: getInventoryExpiryStatus(i.expiry_date).status
        }))
      );
      XLSX.utils.book_append_sheet(wb, invSheet, 'PharmacyStore');

      const attSheet = XLSX.utils.json_to_sheet(
        filteredAttendance.map((a) => ({
          Date: a.date_key,
          Staff: a.staff_name,
          Department: a.department,
          Mode: a.mode,
          ClockIn: a.clock_in_at,
          ClockOut: a.clock_out_at || '',
          DurationMinutes: a.duration_minutes
        }))
      );
      XLSX.utils.book_append_sheet(wb, attSheet, 'AttendanceDuty');

      XLSX.writeFile(wb, `BGR-Clinic-Report-${startDate}-to-${endDate}.xlsx`);
    } finally {
      setExporting(null);
    }
  };

  // 3. Export PowerPoint (.pptx)
  const handleExportPptx = async () => {
    setExporting('pptx');
    try {
      const { default: PptxGenJS } = await import('pptxgenjs');
      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_16x9';

      // Slide 1: Cover
      const s1 = pptx.addSlide();
      s1.background = { color: '0B1B3A' };
      s1.addText('Benishangul-Gumuz Police Health Department', {
        x: 0.7,
        y: 1.3,
        w: 8.6,
        fontSize: 28,
        bold: true,
        color: 'C89B2B'
      });
      s1.addText('የቤኒሻንጉል ጉሙዝ ፖሊስ ጤና መምሪያ — አጠቃላይ የአፈጻጸም ሪፖርት', {
        x: 0.7,
        y: 2.1,
        w: 8.6,
        fontSize: 20,
        bold: true,
        color: 'FFFFFF'
      });
      s1.addText(`Period: ${startDate} to ${endDate}   |   Prepared by: ${currentUser.full_name}`, {
        x: 0.7,
        y: 3.1,
        w: 8.6,
        fontSize: 13,
        color: 'CBD5E1'
      });
      s1.addText('በጀግንነት መጠበቅ በሰብዓዊነት ማገልገል', {
        x: 0.7,
        y: 4.5,
        w: 8.6,
        fontSize: 15,
        bold: true,
        color: '34D399'
      });

      // Slide 2: KPIs
      const s2 = pptx.addSlide();
      s2.addText(`Executive Summary (${startDate} → ${endDate})`, {
        x: 0.5,
        y: 0.4,
        w: 9,
        fontSize: 20,
        bold: true,
        color: '0B1B3A'
      });
      s2.addTable(
        [
          [
            { text: 'Indicator', options: { bold: true, fill: { color: '0B1B3A' }, color: 'FFFFFF' } },
            { text: 'Count / Value', options: { bold: true, fill: { color: '0B1B3A' }, color: 'FFFFFF' } }
          ],
          [{ text: 'New Medical Cards Issued (Period / Total)' }, { text: `${stats.newCards} / ${stats.totalCards}` }],
          [{ text: 'Commission-Approved Family Dependents' }, { text: `${stats.familyCountInPeriod} (Total: ${stats.totalFamilyAll})` }],
          [{ text: 'Clinical Visits (Total / Completed)' }, { text: `${stats.visitsCount} / ${stats.completedVisits}` }],
          [{ text: 'Laboratory Tests Ordered' }, { text: `${stats.labOrders}` }],
          [{ text: 'Injection Room Cases' }, { text: `${stats.injectionVisits}` }],
          [{ text: 'Prescriptions Dispensed / Unavailable' }, { text: `${stats.rxGiven} / ${stats.rxUnavailable}` }],
          [{ text: 'Staff Duty Hours / Regular Hours' }, { text: `${stats.dutyHours}h / ${stats.regularHours}h` }]
        ],
        { x: 0.5, y: 1.0, w: 9, fontSize: 12, border: { pt: 1, color: 'CBD5E1' } }
      );

      // Slide 3: Store & Expiry Overview
      const s3 = pptx.addSlide();
      s3.addText('Pharmacy Store, Expiry & Staff Duty Overview', {
        x: 0.5,
        y: 0.4,
        w: 9,
        fontSize: 20,
        bold: true,
        color: '0B1B3A'
      });
      s3.addTable(
        [
          [
            { text: 'Category', options: { bold: true, fill: { color: '047857' }, color: 'FFFFFF' } },
            { text: 'Status', options: { bold: true, fill: { color: '047857' }, color: 'FFFFFF' } }
          ],
          [{ text: 'Total Registered Pharmacy Items' }, { text: `${inventory.length}` }],
          [{ text: 'Expired Items (Blocked)' }, { text: `${stats.expiredInv}` }],
          [{ text: 'Expiring Within 30 Days (Alert)' }, { text: `${stats.expiringSoonInv}` }],
          [{ text: 'Low / Out of Stock Items' }, { text: `${stats.lowStockInv}` }],
          [{ text: 'Registered Clinic Staff' }, { text: `${staffList.length}` }],
          [{ text: 'Attendance Sessions in Period' }, { text: `${filteredAttendance.length}` }]
        ],
        { x: 0.5, y: 1.1, w: 9, fontSize: 13, border: { pt: 1, color: 'CBD5E1' } }
      );

      await pptx.writeFile({ fileName: `BGR-Clinic-Report-${startDate}-to-${endDate}.pptx` });
    } finally {
      setExporting(null);
    }
  };

  // 4. Export PDF (.pdf) via html2canvas + jspdf so Amharic Ethiopic fonts stay crisp
  const handleExportPdf = async () => {
    if (!pdfContainerRef.current) return;
    setExporting('pdf');
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf')
      ]);
      const canvas = await html2canvas(pdfContainerRef.current, {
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

      pdf.save(`BGR-Clinic-Report-${startDate}-to-${endDate}.pdf`);
    } finally {
      setExporting(null);
    }
  };

  const handleSendReportNotification = async () => {
    setExporting('notify');
    try {
      await sendClinicNotification({
        title_am: `አዲስ ሪፖርት ተዘጋጅቶ ተልኳል (${startDate} – ${endDate})`,
        title_en: `New Report Shared (${startDate} – ${endDate})`,
        message_am: `ታካሚዎች: ${stats.newCards} አዲስ (${stats.totalCards} ጠቅላላ)፣ ጉብኝቶች: ${stats.visitsCount}፣ ላብ: ${stats.labOrders}፣ መድሀኒት የተሰጠ: ${stats.rxGiven}። አዘጋጅ: ${currentUser.full_name}`,
        message_en: `Patients: ${stats.newCards} new (${stats.totalCards} total), Visits: ${stats.visitsCount}, Lab: ${stats.labOrders}, Rx Dispensed: ${stats.rxGiven}. By: ${currentUser.full_name}`,
        type: 'report',
        target_role: 'all',
        from_department: currentUser.department || currentUser.role,
        to_department: 'All Departments & Admin',
        created_by: currentUser.full_name
      });
      setReportNotice(
        t(
          'የሪፖርት ማሳወቂያ ለሁሉም ክፍሎች እና ለአድሚን በቀጥታ ተልኳል!',
          'Report notification broadcast to all clinic departments and Admin!'
        )
      );
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Controls & Export Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-black text-[#0B1B3A] flex items-center gap-2">
              <BarChart3 size={20} className="text-emerald-700" />
              <span>
                {t(
                  'አጠቃላይ የጤና መምሪያ ሪፖርት (Word, Excel, PPT, PDF)',
                  'Comprehensive Health Dept Reports (Word, Excel, PPT, PDF)'
                )}
              </span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {t(
                'የሚፈልጉትን የቀን ገደብ መርጠው በWord፣ Excel፣ PowerPoint፣ PDF ማውረድ፣ ፕሪንት ማድረግ እና ሪፖርቱን መላክ ይችላሉ።',
                'Filter by date range, export to Word, Excel, PowerPoint, PDF, print, or notify departments.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenSystemDoc && (
              <button
                type="button"
                onClick={onOpenSystemDoc}
                className="px-3.5 py-1.5 rounded-lg bg-[#0B1B3A] hover:bg-[#132954] text-[#fef08a] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen size={14} />
                {t('የሲስተሙ ሙሉ ሰነድ (PPT & PDF)', 'Full System Doc (PPT & PDF)')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setPreset(1)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800"
            >
              {t('ዛሬ', 'Today')}
            </button>
            <button
              type="button"
              onClick={() => setPreset(7)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800"
            >
              {t('7 ቀን', '7 Days')}
            </button>
            <button
              type="button"
              onClick={() => setPreset(30)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800"
            >
              {t('30 ቀን', '30 Days')}
            </button>
          </div>
        </div>

        {/* Date Pickers + Export Buttons */}
        <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                {t('ከቀን (Start Date)', 'From Date')}
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-mono font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                {t('እስከ ቀን (End Date)', 'To Date')}
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-300 text-xs font-mono font-bold"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportWord}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exporting === 'word' ? <Loader2 size={15} className="animate-spin" /> : <FileText size={15} />}
              <span>Word (.doc)</span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportExcel}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exporting === 'excel' ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}
              <span>Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportPptx}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exporting === 'pptx' ? <Loader2 size={15} className="animate-spin" /> : <Presentation size={15} />}
              <span>PPT (.pptx)</span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleExportPdf}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exporting === 'pdf' ? <Loader2 size={15} className="animate-spin" /> : <FileDown size={15} />}
              <span>PDF (.pdf)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#0B1B3A] hover:bg-[#142952] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer size={15} />
              <span>{t('ፕሪንት', 'Print')}</span>
            </button>
            <button
              type="button"
              disabled={exporting !== null}
              onClick={handleSendReportNotification}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {exporting === 'notify' ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              <span>{t('ሪፖርት ላክ (አሳውቅ)', 'Send Report Alert')}</span>
            </button>
          </div>
        </div>

        {reportNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-2">
            <Bell size={15} className="text-emerald-700 shrink-0" />
            <span>{reportNotice}</span>
          </div>
        )}
      </div>

      {/* Printable & PDF-Capturable Report Body */}
      <div
        ref={pdfContainerRef}
        className="print-full-page bg-white border border-slate-200 rounded-2xl p-5 sm:p-7 space-y-6"
      >
        {/* Report Official Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-[#0B1B3A] pb-4">
          <div className="flex items-center gap-3">
            {(assets.health_logo || assets.police_logo) && (
              <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#C89B2B] bg-white flex items-center justify-center shrink-0">
                <img
                  src={assets.health_logo || assets.police_logo}
                  alt="Logo"
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover rounded-full"
                />
              </div>
            )}
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#0B1B3A]">
                የቤኒሻንጉል ጉሙዝ ክልል ፖሊስ ጤና መምሪያ — አጠቃላይ ሪፖርት
              </h3>
              <p className="text-xs font-bold text-emerald-800">
                Benishangul-Gumuz Region Police Health Department · Comprehensive Report
              </p>
            </div>
          </div>
          <div className="text-xs text-slate-600 font-mono sm:text-right">
            <div>
              <strong>{t('ከቀን', 'From')}:</strong> {startDate}
            </div>
            <div>
              <strong>{t('እስከ', 'To')}:</strong> {endDate}
            </div>
            <div>
              <strong>{t('አዘጋጅ', 'By')}:</strong> {currentUser.full_name}
            </div>
          </div>
        </div>

        {/* Summary KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">
              {t('አዲስ / ጠቅላላ ካርዶች', 'New / Total Cards')}
            </div>
            <div className="text-xl font-black text-[#0B1B3A] tabular-nums mt-1">
              {stats.newCards}{' '}
              <span className="text-xs font-semibold text-slate-500">/ {stats.totalCards}</span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">
              {t('የህክምና ጉብኝቶች (የተጠናቀቁ)', 'Visits (Completed)')}
            </div>
            <div className="text-xl font-black text-emerald-700 tabular-nums mt-1">
              {stats.visitsCount}{' '}
              <span className="text-xs font-semibold text-slate-500">({stats.completedVisits})</span>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">
              {t('ላብራቶሪ እና መርፌ', 'Lab Tests & Injections')}
            </div>
            <div className="text-xl font-black text-purple-800 tabular-nums mt-1">
              {stats.labOrders} / {stats.injectionVisits}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">
              {t('መድሀኒት የተሰጠ / የዲዉቲ ሰዓት', 'Rx Given / Duty Hrs')}
            </div>
            <div className="text-xl font-black text-amber-700 tabular-nums mt-1">
              {stats.rxGiven} / {stats.dutyHours}h
            </div>
          </div>
        </div>

        {/* Clinical Visits Table */}
        <div className="space-y-2">
          <h4 className="text-sm font-black text-[#0B1B3A]">
            {t(
              `1. የህክምና ጉብኝቶች ዝርዝር (${filteredVisits.length})`,
              `1. Clinical Visits Detail (${filteredVisits.length})`
            )}
          </h4>
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0B1B3A] text-white">
                  <th className="px-3 py-2.5">{t('ቀን', 'Date')}</th>
                  <th className="px-3 py-2.5">{t('ካርድ #', 'Card #')}</th>
                  <th className="px-3 py-2.5">{t('ታካሚ', 'Patient')}</th>
                  <th className="px-3 py-2.5">{t('አይነት', 'Type')}</th>
                  <th className="px-3 py-2.5">{t('ምርመራ / Diagnosis', 'Diagnosis')}</th>
                  <th className="px-3 py-2.5">{t('ሀኪም', 'Doctor')}</th>
                  <th className="px-3 py-2.5">{t('ደረጃ', 'Stage')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVisits.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                      {t('በተመረጠው ቀን ውስጥ የተመዘገበ ጉብኝት የለም።', 'No visits in selected range.')}
                    </td>
                  </tr>
                ) : (
                  filteredVisits.slice(0, 100).map((v) => (
                    <tr key={v.id}>
                      <td className="px-3 py-2 font-mono">{v.date_key}</td>
                      <td className="px-3 py-2 font-mono font-bold">#{v.card_number}</td>
                      <td className="px-3 py-2 font-bold">{v.patient_name_am}</td>
                      <td className="px-3 py-2">{v.visit_type}</td>
                      <td className="px-3 py-2">{v.diagnosis || '-'}</td>
                      <td className="px-3 py-2">{v.assigned_doctor_name}</td>
                      <td className="px-3 py-2 uppercase font-bold">{v.current_stage}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pharmacy & Staff Attendance Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <h4 className="text-sm font-black text-[#0B1B3A]">
              {t('2. የፋርማሲ ስቶር እና ጊዜ ማብቂያ ማጠቃለያ', '2. Pharmacy Store & Expiry Summary')}
            </h4>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-emerald-800 text-white">
                    <th className="px-3 py-2">{t('መድሀኒት', 'Item')}</th>
                    <th className="px-3 py-2">{t('ብዛት', 'Stock')}</th>
                    <th className="px-3 py-2">{t('ማብቂያ ቀን', 'Expiry')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inventory.slice(0, 40).map((item) => {
                    const exp = getInventoryExpiryStatus(item.expiry_date);
                    const isRed = exp.status === 'expired' || exp.status === 'expiring_soon';
                    return (
                      <tr key={item.id} className={isRed ? 'bg-red-50 text-red-900 font-bold' : ''}>
                        <td className="px-3 py-2">{item.name_am}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-3 py-2 font-mono">{item.expiry_date || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-sm font-black text-[#0B1B3A]">
              {t(
                `3. የባለሙያዎች አቴንዳንስ እና ዲዉቲ (${filteredAttendance.length})`,
                `3. Staff Attendance & Duty (${filteredAttendance.length})`
              )}
            </h4>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0B1B3A] text-white">
                    <th className="px-3 py-2">{t('ቀን', 'Date')}</th>
                    <th className="px-3 py-2">{t('ባለሙያ', 'Staff')}</th>
                    <th className="px-3 py-2">{t('አይነት', 'Mode')}</th>
                    <th className="px-3 py-2">{t('ቆይታ', 'Duration')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAttendance.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-slate-400">
                        {t('በተመረጠው ቀን አቴንዳንስ የለም።', 'No attendance logs in range.')}
                      </td>
                    </tr>
                  ) : (
                    filteredAttendance.slice(0, 40).map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-mono">{a.date_key}</td>
                        <td className="px-3 py-2 font-bold">{a.staff_name}</td>
                        <td className="px-3 py-2 uppercase">{a.mode}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">
                          {Math.floor((a.duration_minutes || 0) / 60)}h {(a.duration_minutes || 0) % 60}m
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
