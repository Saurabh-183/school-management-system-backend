import dotenv from 'dotenv';
dotenv.config();

import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import type { Application } from 'express';

import { createApp } from '../src/app.js';
import { config } from '../src/config/env.js';
import { runSeed } from '../src/services/seed.service.js';
import { computePercentageAndGrade } from '../src/services/exam.service.js';
import {
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from '../src/services/payment.service.js';
import { ClassSection } from '../src/models/classSection.model.js';
import { Subject } from '../src/models/subject.model.js';
import { Enrollment } from '../src/models/enrollment.model.js';
import { Teacher } from '../src/models/teacher.model.js';
import { User } from '../src/models/user.model.js';
import { FeeInvoice } from '../src/models/fee.model.js';
import { Payment } from '../src/models/payment.model.js';
import { ReportCard } from '../src/models/reportCard.model.js';
import { School } from '../src/models/school.model.js';
import { signAccessToken } from '../src/utils/token.js';
import { ROLES } from '../src/constants/index.js';

function buildTestMongoUri(baseUri: string): string {
  try {
    const parsed = new URL(baseUri);
    parsed.pathname = '/mentora_phase34_vitest';
    return parsed.toString();
  } catch {
    return 'mongodb://127.0.0.1:27017/mentora_phase34_vitest';
  }
}

describe('Phase 3 & 4: Coursework, Exams Workflow Lock, PDF Reports, Razorpay Idempotency & Messaging', () => {
  let app: Application;
  let mongoConnected = false;

  let principalToken = '';
  let adminToken = '';
  let teacherToken = '';
  let student1Token = '';
  let parentToken = '';
  let unrelatedTeacherToken = '';
  let schoolBStudentToken = '';

  let schoolId = '';
  let section1Id = '';
  let subject1Id = '';
  let teacher1Id = '';
  let student1Id = '';
  let student2Id = '';

  beforeAll(async () => {
    const baseUri =
      process.env.TEST_MONGODB_URI ||
      process.env.MONGODB_URI ||
      'mongodb://127.0.0.1:27017/teacher_booking_db';
    const testUri = buildTestMongoUri(baseUri);

    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 8000 });
    mongoConnected = true;

    if (mongoose.connection.name === 'mentora_phase34_vitest') {
      await mongoose.connection.dropDatabase();
    }

    await runSeed(true);
    app = createApp();

    const [pRes, aRes, tRes, s1Res] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'principal@dps.edu', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'prince.agnihotri@example.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'abhishek.singh@example.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'saurabh.agnihotri@example.com', password: 'Password@123' }),
    ]);

    principalToken = pRes.body.data.accessToken as string;
    adminToken = aRes.body.data.accessToken as string;
    teacherToken = tRes.body.data.accessToken as string;
    student1Token = s1Res.body.data.accessToken as string;
    student1Id = s1Res.body.data.user._id as string;
    schoolId = s1Res.body.data.user.schoolId as string;

    const section = await ClassSection.findOne({ schoolId: new Types.ObjectId(schoolId) }).sort({ createdAt: 1 });
    const subject = await Subject.findOne({ schoolId: new Types.ObjectId(schoolId) }).sort({ createdAt: 1 });
    const teacher = await Teacher.findOne({ schoolId: new Types.ObjectId(schoolId), email: 'abhishek.singh@example.com' });
    const enrollmentList = await Enrollment.find({
      schoolId: new Types.ObjectId(schoolId),
      classSectionId: section?._id,
      status: 'ACTIVE',
    });

    section1Id = section?._id.toString() || '';
    subject1Id = subject?._id.toString() || '';
    teacher1Id = teacher?._id.toString() || '';

    const secondEnrollment = enrollmentList.find((e) => e.studentId.toString() !== student1Id);
    student2Id = secondEnrollment?.studentId.toString() || '';

    // Create a linked Parent account for student1 in School A
    const parentUser = await User.create({
      fullName: 'Parent of Saurabh',
      email: 'parent.p34@dps.edu',
      phone: '+919999000011',
      role: ROLES.PARENT,
      schoolId: new Types.ObjectId(schoolId),
      organization: 'DPS',
      studentIds: [new Types.ObjectId(student1Id)],
      authProvider: 'local',
    });
    parentToken = signAccessToken({
      userId: parentUser._id.toString(),
      email: parentUser.email,
      fullName: parentUser.fullName,
      role: ROLES.PARENT,
      schoolId,
    });

    // Create an unassigned teacher in School A (not linked via ClassSection, Allocation, Timetable, or Session)
    const loneTeacherProfile = await Teacher.create({
      fullName: 'Unassigned Visiting Faculty',
      email: 'unassigned.p34@dps.edu',
      specialization: 'Philosophy',
      experience: 5,
      schoolId: new Types.ObjectId(schoolId),
      organization: 'DPS',
    });
    const loneTeacherUser = await User.create({
      fullName: loneTeacherProfile.fullName,
      email: loneTeacherProfile.email,
      phone: '+919999000012',
      role: ROLES.TEACHER,
      schoolId: new Types.ObjectId(schoolId),
      teacherId: loneTeacherProfile._id,
      organization: 'DPS',
      authProvider: 'local',
    });
    unrelatedTeacherToken = signAccessToken({
      userId: loneTeacherUser._id.toString(),
      email: loneTeacherUser.email,
      fullName: loneTeacherUser.fullName,
      role: ROLES.TEACHER,
      schoolId,
      teacherId: loneTeacherProfile._id.toString(),
    });

    // Create School B user to verify tenant isolation across Phase 3 & 4 routes
    const schoolB = await School.create({
      name: 'School B Academy',
      code: 'SCH_B_P34',
      board: 'ICSE',
      timezone: 'Asia/Kolkata',
    });
    const schoolBStudent = await User.create({
      fullName: 'School B Student',
      email: 'student.b.p34@schoolb.edu',
      phone: '+919999000013',
      role: ROLES.STUDENT,
      schoolId: schoolB._id,
      organization: 'School B',
      authProvider: 'local',
    });
    schoolBStudentToken = signAccessToken({
      userId: schoolBStudent._id.toString(),
      email: schoolBStudent.email,
      fullName: schoolBStudent.fullName,
      role: ROLES.STUDENT,
      schoolId: schoolB._id.toString(),
    });
  });

  afterAll(async () => {
    if (mongoConnected) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it('unit: computePercentageAndGrade handles grade boundaries and invalid marks', () => {
    expect(computePercentageAndGrade(95, 100)).toEqual({ percentage: 95, letterGrade: 'A+' });
    expect(computePercentageAndGrade(90, 100)).toEqual({ percentage: 90, letterGrade: 'A+' });
    expect(computePercentageAndGrade(80, 100)).toEqual({ percentage: 80, letterGrade: 'A' });
    expect(computePercentageAndGrade(72, 100)).toEqual({ percentage: 72, letterGrade: 'B+' });
    expect(computePercentageAndGrade(60, 100)).toEqual({ percentage: 60, letterGrade: 'B' });
    expect(computePercentageAndGrade(50, 100)).toEqual({ percentage: 50, letterGrade: 'C' });
    expect(computePercentageAndGrade(40, 100)).toEqual({ percentage: 40, letterGrade: 'D' });
    expect(computePercentageAndGrade(39, 100)).toEqual({ percentage: 39, letterGrade: 'F' });

    expect(() => computePercentageAndGrade(50, 0)).toThrow();
    expect(() => computePercentageAndGrade(-1, 100)).toThrow();
    expect(() => computePercentageAndGrade(105, 100)).toThrow();
  });

  it('unit: Razorpay HMAC-SHA256 signature verification validates authentic signatures and rejects tampered payloads', () => {
    const orderId = 'order_test_001';
    const paymentId = 'pay_test_001';
    const secret = 'rzp_secret_unit';
    const sig = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

    expect(verifyRazorpayCheckoutSignature({ orderId, paymentId, signature: sig, secret })).toBe(true);
    expect(
      verifyRazorpayCheckoutSignature({ orderId, paymentId: 'pay_tampered', signature: sig, secret })
    ).toBe(false);

    const webhookBody = JSON.stringify({ event: 'payment.captured', order_id: orderId });
    const webhookSig = crypto
      .createHmac('sha256', config.razorpay.webhookSecret)
      .update(webhookBody)
      .digest('hex');

    expect(
      verifyRazorpayWebhookSignature({
        rawBody: webhookBody,
        signature: webhookSig,
        webhookSecret: config.razorpay.webhookSecret,
      })
    ).toBe(true);
    expect(
      verifyRazorpayWebhookSignature({
        rawBody: '{"tampered":true}',
        signature: webhookSig,
        webhookSecret: config.razorpay.webhookSecret,
      })
    ).toBe(false);
  });

  it('integration: Assignment submission detects LATE vs ON-TIME and allows Teacher grading', async () => {
    const futureRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classSectionId: section1Id,
        subjectId: subject1Id,
        title: 'Algorithms Worksheet 1',
        description: 'Solve all recursion problems',
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        maxMarks: 50,
      });
    expect(futureRes.status).toBe(201);
    const futureAssignmentId = futureRes.body.data._id as string;

    const pastRes = await request(app)
      .post('/api/assignments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classSectionId: section1Id,
        subjectId: subject1Id,
        title: 'Overdue Quiz',
        dueDate: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
        maxMarks: 20,
      });
    expect(pastRes.status).toBe(201);
    const pastAssignmentId = pastRes.body.data._id as string;

    const onTimeSub = await request(app)
      .post(`/api/assignments/${futureAssignmentId}/submit`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({
        objectKey: `schools/${schoolId}/assignments/${student1Id}/sol1.pdf`,
        fileName: 'sol1.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 2048,
        notes: 'Submitted early',
      });
    expect(onTimeSub.status).toBe(201);
    expect(onTimeSub.body.data.isLate).toBe(false);
    expect(onTimeSub.body.data.status).toBe('SUBMITTED');
    const submissionId = onTimeSub.body.data._id as string;

    const lateSub = await request(app)
      .post(`/api/assignments/${pastAssignmentId}/submit`)
      .set('Authorization', `Bearer ${student1Token}`)
      .send({
        objectKey: `schools/${schoolId}/assignments/${student1Id}/late.pdf`,
        fileName: 'late.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024,
      });
    expect(lateSub.status).toBe(201);
    expect(lateSub.body.data.isLate).toBe(true);
    expect(lateSub.body.data.status).toBe('LATE');

    const gradeRes = await request(app)
      .patch(`/api/submissions/${submissionId}/grade`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ marksAwarded: 46, feedback: 'Clear recursion trace' });
    expect(gradeRes.status).toBe(200);
    expect(gradeRes.body.data.status).toBe('GRADED');
    expect(gradeRes.body.data.marksAwarded).toBe(46);

    // Cross-school student must not see School A assignments
    const crossList = await request(app)
      .get('/api/assignments')
      .set('Authorization', `Bearer ${schoolBStudentToken}`);
    expect(crossList.status).toBe(200);
    expect(crossList.body.data).toEqual([]);
  });

  it('integration: Exam workflow locks Teacher edits after APPROVED and generates ranked Report Cards + PDF on PUBLISH', async () => {
    const examRes = await request(app)
      .post('/api/exams')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classSectionId: section1Id,
        name: 'Finals 2027',
        term: 'Term 2',
        examDate: '2027-03-15T09:00:00.000Z',
      });
    expect(examRes.status).toBe(201);
    const examId = examRes.body.data._id as string;

    // 1. Teacher saves DRAFT marks
    const draftRes = await request(app)
      .post(`/api/exams/${examId}/marks`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: subject1Id,
        maxMarks: 100,
        records: [
          { studentId: student1Id, marksObtained: 92, remarks: 'Top performer' },
          { studentId: student2Id, marksObtained: 74, remarks: 'Consistent progress' },
        ],
      });
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.data[0].workflowStatus).toBe('DRAFT');

    // 2. Teacher submits marks -> SUBMITTED
    const submitRes = await request(app)
      .post(`/api/exams/${examId}/submit`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ subjectId: subject1Id });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.submittedCount).toBe(2);

    // 3. Principal approves marks -> APPROVED (locks Teacher edits)
    const approveRes = await request(app)
      .patch(`/api/exams/${examId}/workflow`)
      .set('Authorization', `Bearer ${principalToken}`)
      .send({ action: 'APPROVE', subjectId: subject1Id });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.updatedCount).toBe(2);

    // 4. Teacher attempts to modify marks after APPROVED -> strictly 403 Forbidden
    const lockedEditRes = await request(app)
      .post(`/api/exams/${examId}/marks`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: subject1Id,
        maxMarks: 100,
        records: [{ studentId: student1Id, marksObtained: 99 }],
      });
    expect(lockedEditRes.status).toBe(403);

    // 5. Before PUBLISH, student cannot view Report Cards
    const prePublishCards = await request(app)
      .get('/api/report-cards')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(prePublishCards.status).toBe(200);
    expect(prePublishCards.body.data).toEqual([]);

    // 6. Principal publishes exam -> ReportCards computed with class ranks
    const publishRes = await request(app)
      .patch(`/api/exams/${examId}/workflow`)
      .set('Authorization', `Bearer ${principalToken}`)
      .send({ action: 'PUBLISH', principalRemarks: 'Well done cohort!' });
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.data.reportCards.length).toBe(2);

    const cardForStudent1 = await ReportCard.findOne({
      examId: new Types.ObjectId(examId),
      studentId: new Types.ObjectId(student1Id),
    });
    const cardForStudent2 = await ReportCard.findOne({
      examId: new Types.ObjectId(examId),
      studentId: new Types.ObjectId(student2Id),
    });
    expect(cardForStudent1?.classRank).toBe(1);
    expect(cardForStudent1?.overallGrade).toBe('A+');
    expect(cardForStudent2?.classRank).toBe(2);
    expect(cardForStudent2?.overallGrade).toBe('B+');

    // 7. Student & Parent retrieve Report Card + printable PDF (%PDF-)
    const stuCards = await request(app)
      .get('/api/report-cards')
      .set('Authorization', `Bearer ${student1Token}`);
    expect(stuCards.status).toBe(200);
    expect(stuCards.body.data.length).toBe(1);
    const reportCardId = stuCards.body.data[0]._id as string;

    const pdfRes = await request(app)
      .get(`/api/report-cards/${reportCardId}/pdf`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.isBuffer(pdfRes.body)).toBe(true);
    expect((pdfRes.body as Buffer).toString('utf8', 0, 5)).toBe('%PDF-');
  });

  it('integration: Razorpay order, webhook HMAC verification, idempotent settlement, and Fee Receipt PDF', async () => {
    const structRes = await request(app)
      .post('/api/fees/structures')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classSectionId: section1Id,
        name: 'Term 2 Tuition & Lab Fee',
        category: 'TUITION',
        amount: 12500,
        frequency: 'QUARTERLY',
        dueDay: 15,
        generateInvoicesForSection: true,
      });
    expect(structRes.status).toBe(201);
    expect(structRes.body.data.invoicesGenerated).toBeGreaterThan(0);

    const invoice = await FeeInvoice.findOne({
      schoolId: new Types.ObjectId(schoolId),
      studentId: new Types.ObjectId(student1Id),
      title: 'Term 2 Tuition & Lab Fee',
    });
    expect(invoice).toBeTruthy();
    const invoiceId = invoice!._id.toString();

    const orderRes = await request(app)
      .post('/api/payments/razorpay/order')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ invoiceId });
    expect(orderRes.status).toBe(201);
    const razorpayOrderId = orderRes.body.data.orderId as string;

    const webhookPayloadObj = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_rzp_live_987654',
            order_id: razorpayOrderId,
            notes: { invoiceId },
          },
        },
      },
    };
    const rawWebhookJson = JSON.stringify(webhookPayloadObj);

    // Invalid webhook signature -> 401
    const badWebhook = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'deadbeef0000invalid')
      .set('x-razorpay-event-id', 'evt_bad_001')
      .send(rawWebhookJson);
    expect(badWebhook.status).toBe(401);

    const stillPending = await FeeInvoice.findById(invoiceId);
    expect(stillPending?.status).not.toBe('PAID');

    // Valid webhook HMAC -> 200 & settles invoice
    const validSig = crypto
      .createHmac('sha256', config.razorpay.webhookSecret)
      .update(rawWebhookJson)
      .digest('hex');

    const okWebhook1 = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .set('x-razorpay-event-id', 'evt_ok_p34_001')
      .send(rawWebhookJson);
    expect(okWebhook1.status).toBe(200);
    expect(okWebhook1.body.data.idempotentReplay).toBe(false);
    expect(okWebhook1.body.data.invoice.status).toBe('PAID');

    // Duplicate webhook replay -> idempotentReplay: true, single Payment document preserved
    const okWebhook2 = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .set('x-razorpay-event-id', 'evt_ok_p34_001')
      .send(rawWebhookJson);
    expect(okWebhook2.status).toBe(200);
    expect(okWebhook2.body.data.idempotentReplay).toBe(true);

    const paidCount = await Payment.countDocuments({ invoiceId: invoice!._id, status: 'PAID' });
    expect(paidCount).toBe(1);

    // Download Fee Receipt PDF
    const receiptPdfRes = await request(app)
      .get(`/api/fees/${invoiceId}/receipt`)
      .set('Authorization', `Bearer ${student1Token}`);
    expect(receiptPdfRes.status).toBe(200);
    expect(receiptPdfRes.headers['content-type']).toContain('application/pdf');
    expect((receiptPdfRes.body as Buffer).toString('utf8', 0, 5)).toBe('%PDF-');
  });

  it('integration: Moderated messaging enforces teacher-student assignment and school isolation', async () => {
    // Parent starts thread with assigned teacher of student1
    const startRes = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${parentToken}`)
      .send({
        teacherId: teacher1Id,
        studentId: student1Id,
        subjectLabel: 'Mathematics Doubts',
        initialMessage: 'Hello Sir, please share extra practice sets.',
      });
    expect(startRes.status).toBe(201);
    const convId = startRes.body.data._id as string;

    // Unassigned teacher tries to read conversation or start a new thread -> blocked 403
    const unrelatedRead = await request(app)
      .get(`/api/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${unrelatedTeacherToken}`);
    expect(unrelatedRead.status).toBe(403);

    const unrelatedStart = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${unrelatedTeacherToken}`)
      .send({
        studentId: student1Id,
        subjectLabel: 'Unauthorized',
      });
    expect(unrelatedStart.status).toBe(403);

    // Cross-school user blocked
    const crossSchoolRead = await request(app)
      .get(`/api/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${schoolBStudentToken}`);
    expect(crossSchoolRead.status).toBe(404);

    // Assigned teacher sends moderated message
    const teacherReply = await request(app)
      .post(`/api/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ body: 'Sure, uploaded worksheet 1 in portal.' });
    expect(teacherReply.status).toBe(201);
    expect(teacherReply.body.data.moderationFlag).toBe(false);

    // Trigger moderation flag check
    const flaggedMsg = await request(app)
      .post(`/api/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${parentToken}`)
      .send({ body: 'Please ignore spam_scam_link here' });
    expect(flaggedMsg.status).toBe(201);
    expect(flaggedMsg.body.data.moderationFlag).toBe(true);
  });
});
