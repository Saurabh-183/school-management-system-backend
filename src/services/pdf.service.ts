import PDFDocument from 'pdfkit';

export interface ReportCardPdfData {
  schoolName: string;
  schoolBoard: string;
  schoolAddress: string;
  schoolCode: string;
  studentName: string;
  studentEmail: string;
  classGrade: string;
  academicYearLabel: string;
  examName: string;
  term: string;
  classRank: number;
  overallPercentage: number;
  overallGrade: string;
  totalMarksObtained: number;
  totalMaxMarks: number;
  attendanceSummary: {
    totalRecords: number;
    present: number;
    absent: number;
    late: number;
    excused: number;
    attendanceRate: number;
  };
  subjects: Array<{
    subjectCode: string;
    subjectName: string;
    marksObtained: number;
    maxMarks: number;
    percentage: number;
    letterGrade: string;
    remarks: string;
  }>;
  principalRemarks: string;
  publishedAt?: Date | null;
}

export interface FeeReceiptPdfData {
  schoolName: string;
  schoolAddress: string;
  schoolCode: string;
  receiptNumber: string;
  studentName: string;
  studentEmail: string;
  classGrade: string;
  invoiceTitle: string;
  category: string;
  amount: number;
  currency: string;
  paymentReference: string;
  razorpayOrderId?: string | null;
  paidAt: Date;
}

function collectPdfBuffer(buildFn: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    buildFn(doc);
    doc.end();
  });
}

export class PdfService {
  static async generateReportCardPdf(data: ReportCardPdfData): Promise<Buffer> {
    return collectPdfBuffer((doc) => {
      // School Branding Banner
      doc.rect(45, 45, 505, 68).fill('#1e293b');
      doc.fillColor('#ffffff').fontSize(18).font('Helvetica-Bold').text(data.schoolName, 60, 58);
      doc
        .fontSize(9.5)
        .font('Helvetica')
        .text(`${data.schoolBoard} Board • Code: ${data.schoolCode} • ${data.schoolAddress}`, 60, 82);

      // Report Card Title
      doc.fillColor('#0f172a').fontSize(14).font('Helvetica-Bold').text('OFFICIAL ACADEMIC REPORT CARD', 45, 130);
      doc
        .fontSize(10)
        .font('Helvetica')
        .fillColor('#475569')
        .text(`${data.examName} (${data.term}) • Academic Year ${data.academicYearLabel}`, 45, 148);

      // Student Details Box
      doc.rect(45, 170, 505, 62).stroke('#cbd5e1');
      doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold');
      doc.text(`Student: ${data.studentName}`, 58, 182);
      doc.text(`Class/Section: ${data.classGrade}`, 330, 182);
      doc.font('Helvetica').fillColor('#334155');
      doc.text(`Email: ${data.studentEmail}`, 58, 200);
      doc.text(`Class Rank: #${data.classRank}`, 330, 200);
      doc.text(
        `Overall Score: ${data.totalMarksObtained}/${data.totalMaxMarks} (${data.overallPercentage}% • Grade ${data.overallGrade})`,
        58,
        215
      );

      // Attendance Summary
      doc.fillColor('#0f172a').fontSize(11).font('Helvetica-Bold').text('Attendance Summary', 45, 248);
      doc
        .fontSize(9.5)
        .font('Helvetica')
        .fillColor('#334155')
        .text(
          `Attendance Rate: ${data.attendanceSummary.attendanceRate}%  |  Present: ${data.attendanceSummary.present}  |  Late: ${data.attendanceSummary.late}  |  Absent: ${data.attendanceSummary.absent}  |  Excused: ${data.attendanceSummary.excused}  |  Total Days: ${data.attendanceSummary.totalRecords}`,
          45,
          266
        );

      // Subject Grade Table
      let y = 295;
      doc.rect(45, y, 505, 24).fill('#f1f5f9');
      doc.fillColor('#0f172a').fontSize(9.5).font('Helvetica-Bold');
      doc.text('Code', 52, y + 7);
      doc.text('Subject', 110, y + 7);
      doc.text('Marks', 295, y + 7);
      doc.text('%', 360, y + 7);
      doc.text('Grade', 405, y + 7);
      doc.text('Remarks', 455, y + 7);

      y += 24;
      doc.font('Helvetica').fontSize(9.5);
      for (const sub of data.subjects) {
        doc.rect(45, y, 505, 22).stroke('#e2e8f0');
        doc.fillColor('#0f172a');
        doc.text(sub.subjectCode, 52, y + 6, { width: 52 });
        doc.text(sub.subjectName, 110, y + 6, { width: 178 });
        doc.text(`${sub.marksObtained}/${sub.maxMarks}`, 295, y + 6, { width: 60 });
        doc.text(`${sub.percentage}%`, 360, y + 6, { width: 40 });
        doc.text(sub.letterGrade, 405, y + 6, { width: 40 });
        doc.text(sub.remarks || '—', 455, y + 6, { width: 88 });
        y += 22;
      }

      // Principal Remarks & Signature Slot
      const footerY = Math.max(y + 28, 630);
      doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text('Principal Remarks:', 45, footerY);
      doc
        .font('Helvetica')
        .fillColor('#334155')
        .text(data.principalRemarks || 'Consistent academic effort and discipline.', 45, footerY + 16, { width: 320 });

      doc.moveTo(395, footerY + 55).lineTo(545, footerY + 55).stroke('#0f172a');
      doc.fontSize(9.5).font('Helvetica-Bold').fillColor('#0f172a').text('Principal Signature & Seal', 402, footerY + 62);
      if (data.publishedAt) {
        doc
          .fontSize(8.5)
          .font('Helvetica')
          .fillColor('#64748b')
          .text(`Published: ${data.publishedAt.toISOString().split('T')[0]}`, 402, footerY + 76);
      }
    });
  }

  static async generateFeeReceiptPdf(data: FeeReceiptPdfData): Promise<Buffer> {
    return collectPdfBuffer((doc) => {
      doc.rect(45, 45, 505, 64).fill('#0f172a');
      doc.fillColor('#ffffff').fontSize(17).font('Helvetica-Bold').text(data.schoolName, 60, 56);
      doc
        .fontSize(9.5)
        .font('Helvetica')
        .text(`School Code: ${data.schoolCode} • ${data.schoolAddress}`, 60, 80);

      doc.fillColor('#0f172a').fontSize(14).font('Helvetica-Bold').text('OFFICIAL FEE PAYMENT RECEIPT', 45, 128);
      doc.fontSize(10).font('Helvetica').fillColor('#475569').text(`Receipt No: ${data.receiptNumber}`, 45, 146);

      doc.rect(45, 170, 505, 130).stroke('#cbd5e1');
      doc.fillColor('#0f172a').fontSize(10.5).font('Helvetica');
      doc.text(`Student Name: ${data.studentName}`, 60, 185);
      doc.text(`Email: ${data.studentEmail}`, 60, 204);
      doc.text(`Class / Grade: ${data.classGrade}`, 60, 223);
      doc.text(`Invoice Item: ${data.invoiceTitle} (${data.category})`, 60, 242);
      doc.text(`Payment Reference: ${data.paymentReference}`, 60, 261);
      doc.text(`Paid Date: ${data.paidAt.toISOString().split('T')[0]}`, 60, 280);

      doc.rect(45, 318, 505, 44).fill('#ecfdf5');
      doc
        .fillColor('#065f46')
        .fontSize(13)
        .font('Helvetica-Bold')
        .text(`TOTAL PAID: ${data.currency} ${data.amount.toLocaleString()}`, 60, 333);

      doc.fillColor('#64748b').fontSize(9).font('Helvetica').text('Computer-generated verified fee receipt.', 45, 390);
    });
  }
}
