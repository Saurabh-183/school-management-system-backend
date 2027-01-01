import dotenv from 'dotenv';
dotenv.config();

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, Server as HttpServer } from 'http';
import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import { io as ioClient } from 'socket.io-client';
import type { Application } from 'express';

import { createApp } from '../src/app.js';
import { runSeed } from '../src/services/seed.service.js';
import { RealtimeService } from '../src/services/realtime.service.js';
import { QueueService } from '../src/services/queue.service.js';
import { NotificationService } from '../src/services/notification.service.js';
import { ClassSection } from '../src/models/classSection.model.js';
import { Subject } from '../src/models/subject.model.js';
import { Teacher } from '../src/models/teacher.model.js';
import { User } from '../src/models/user.model.js';
import { Session } from '../src/models/session.model.js';
import { Resource } from '../src/models/resource.model.js';
import { Attendance } from '../src/models/attendance.model.js';
import { School } from '../src/models/school.model.js';
import { ROLES } from '../src/constants/index.js';

function buildTestMongoUri(baseUri: string): string {
  try {
    const parsed = new URL(baseUri);
    parsed.pathname = '/mentora_phase2_vitest';
    return parsed.toString();
  } catch {
    return 'mongodb://127.0.0.1:27017/mentora_phase2_vitest';
  }
}

describe('Phase 2: Timetable, Bulk Attendance, Leave Requests, Resources, Socket.io & Worker', () => {
  let app: Application;
  let httpServer: HttpServer;
  let serverUrl = '';
  let mongoConnected = false;

  let principalToken = '';
  let adminToken = '';
  let teacherToken = '';
  let studentToken = '';
  let otherStudentToken = '';

  let schoolId = '';
  let section1Id = '';
  let section2Id = '';
  let subject1Id = '';
  let subject2Id = '';
  let teacher1Id = '';
  let teacher2Id = '';
  let teacher3Id = '';
  let student1Id = '';
  let student2Id = '';
  let session1Id = '';

  beforeAll(async () => {
    const baseUri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/teacher_booking_db';
    const testUri = buildTestMongoUri(baseUri);

    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 8000 });
    mongoConnected = true;

    if (mongoose.connection.name === 'mentora_phase2_vitest') {
      await mongoose.connection.dropDatabase();
    }

    await runSeed(true);

    app = createApp();
    httpServer = createServer(app);
    RealtimeService.initRealtime(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        const port = typeof addr === 'object' && addr ? addr.port : 5099;
        serverUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });

    const [pRes, aRes, tRes, s1Res, s2Res] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'principal@dps.edu', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'prince.agnihotri@example.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'abhishek.singh@example.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'saurabh.agnihotri@example.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'anjali.verma@example.com', password: 'Password@123' }),
    ]);

    principalToken = pRes.body.data.accessToken as string;
    adminToken = aRes.body.data.accessToken as string;
    teacherToken = tRes.body.data.accessToken as string;
    studentToken = s1Res.body.data.accessToken as string;
    otherStudentToken = s2Res.body.data.accessToken as string;
    student1Id = s1Res.body.data.user._id as string;
    student2Id = s2Res.body.data.user._id as string;

    const schoolDoc = await School.findOne();
    schoolId = schoolDoc!._id.toString();

    const sections = await ClassSection.find({ schoolId: schoolDoc!._id }).sort({ grade: -1 });
    section1Id = sections[0]._id.toString();
    section2Id = sections[1]._id.toString();

    const subjects = await Subject.find({ schoolId: schoolDoc!._id }).sort({ code: 1 });
    subject1Id = subjects[0]._id.toString();
    subject2Id = subjects[1]._id.toString();

    const teachers = await Teacher.find({ schoolId: schoolDoc!._id }).sort({ fullName: 1 });
    teacher1Id = teachers[0]._id.toString();
    teacher2Id = teachers[1]._id.toString();
    teacher3Id = teachers[2]._id.toString();

    const sessionDoc = await Session.findOne({ schoolId: schoolDoc!._id });
    session1Id = sessionDoc!._id.toString();
  });

  afterAll(async () => {
    await QueueService.stopWorker();
    await RealtimeService.closeRealtime();
    if (httpServer) {
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
    }
    if (mongoConnected) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it('prevents double-booking Teacher, Substitute Teacher, Room, or ClassSection in TimetableSlot', async () => {
    const createOk = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classSectionId: section1Id,
        subjectId: subject1Id,
        teacherId: teacher1Id,
        substituteTeacherId: teacher3Id,
        dayOfWeek: 'MON',
        periodNo: 1,
        startTime: '09:00',
        endTime: '09:45',
        room: 'Room-201',
      });
    expect(createOk.status).toBe(201);

    // Same ClassSection in MON P1 -> 409
    const dupSection = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classSectionId: section1Id,
        subjectId: subject2Id,
        teacherId: teacher2Id,
        dayOfWeek: 'MON',
        periodNo: 1,
        startTime: '09:00',
        endTime: '09:45',
        room: 'Room-202',
      });
    expect(dupSection.status).toBe(409);

    // Same Teacher in section 2 at MON P1 -> 409
    const dupTeacher = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classSectionId: section2Id,
        subjectId: subject2Id,
        teacherId: teacher1Id,
        dayOfWeek: 'MON',
        periodNo: 1,
        startTime: '09:00',
        endTime: '09:45',
        room: 'Room-203',
      });
    expect(dupTeacher.status).toBe(409);

    // Same Substitute Teacher as primary teacher in section 2 at MON P1 -> 409
    const dupSub = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classSectionId: section2Id,
        subjectId: subject2Id,
        teacherId: teacher3Id,
        dayOfWeek: 'MON',
        periodNo: 1,
        startTime: '09:00',
        endTime: '09:45',
        room: 'Room-204',
      });
    expect(dupSub.status).toBe(409);

    // Same Room in section 2 at MON P1 -> 409
    const dupRoom = await request(app)
      .post('/api/timetable')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        classSectionId: section2Id,
        subjectId: subject2Id,
        teacherId: teacher2Id,
        dayOfWeek: 'MON',
        periodNo: 1,
        startTime: '09:00',
        endTime: '09:45',
        room: 'Room-201',
      });
    expect(dupRoom.status).toBe(409);
  });

  it('supports idempotent POST /attendance/bulk, student summary, and school-daily aggregation', async () => {
    const todayStr = new Date().toISOString().split('T')[0];

    const firstBulk = await request(app)
      .post('/api/attendance/bulk')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        date: todayStr,
        classSectionId: section1Id,
        periodNo: 1,
        subjectId: subject1Id,
        records: [
          { studentId: student1Id, status: 'PRESENT' },
          { studentId: student2Id, status: 'ABSENT', remarks: 'Fever' },
        ],
      });
    expect(firstBulk.status).toBe(201);
    expect(firstBulk.body.data.length).toBe(2);

    // Re-run upsert updating student1 to LATE without creating duplicates
    const secondBulk = await request(app)
      .post('/api/attendance/bulk')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        date: todayStr,
        classSectionId: section1Id,
        periodNo: 1,
        subjectId: subject1Id,
        records: [
          { studentId: student1Id, status: 'LATE' },
          { studentId: student2Id, status: 'ABSENT' },
        ],
      });
    expect(secondBulk.status).toBe(201);

    const period1Count = await Attendance.countDocuments({
      schoolId: new Types.ObjectId(schoolId),
      classSectionId: new Types.ObjectId(section1Id),
      periodNo: 1,
    });
    expect(period1Count).toBe(2);

    // Student 1 can view own summary; Student 2 cannot view Student 1's summary (403)
    const ownSummary = await request(app)
      .get(`/api/attendance/student/${student1Id}/summary`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(ownSummary.status).toBe(200);
    expect(ownSummary.body.data.summary.totalRecords).toBeGreaterThanOrEqual(1);

    const forbiddenSummary = await request(app)
      .get(`/api/attendance/student/${student1Id}/summary`)
      .set('Authorization', `Bearer ${otherStudentToken}`);
    expect(forbiddenSummary.status).toBe(403);

    // Principal school daily aggregation
    const schoolDaily = await request(app)
      .get('/api/attendance/school-daily?days=14')
      .set('Authorization', `Bearer ${principalToken}`);
    expect(schoolDaily.status).toBe(200);
    expect(schoolDaily.body.data.dailySeries.length).toBeGreaterThanOrEqual(1);
  });

  it('routes STUDENT leaves to Class Teacher, TEACHER leaves to Principal, and marks absence on approval', async () => {
    const futureDate = '2027-06-15';
    const stuLeaveRes = await request(app)
      .post('/api/leaves')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        classSectionId: section1Id,
        fromDate: futureDate,
        toDate: futureDate,
        reason: 'Attending National Robotics Finals',
        markAbsentOnApproval: true,
      });
    expect(stuLeaveRes.status).toBe(201);
    expect(stuLeaveRes.body.data.approverRole).toBe('TEACHER');

    const approveStuLeave = await request(app)
      .patch(`/api/leaves/${stuLeaveRes.body.data._id}/review`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'APPROVED', markAbsentOnApproval: true });
    expect(approveStuLeave.status).toBe(200);
    expect(approveStuLeave.body.data.status).toBe('APPROVED');

    // Verify optional ABSENT attendance record was written
    const absCount = await Attendance.countDocuments({
      studentId: new Types.ObjectId(student1Id),
      status: 'ABSENT',
    });
    expect(absCount).toBeGreaterThanOrEqual(1);

    // Teacher leave routes to PRINCIPAL; another Teacher/Admin cannot review it (403)
    const tchLeaveRes = await request(app)
      .post('/api/leaves')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        fromDate: '2027-06-20',
        toDate: '2027-06-21',
        reason: 'Academic Symposium Keynote',
      });
    expect(tchLeaveRes.status).toBe(201);
    expect(tchLeaveRes.body.data.approverRole).toBe('PRINCIPAL');

    const adminTryReview = await request(app)
      .patch(`/api/leaves/${tchLeaveRes.body.data._id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED' });
    expect(adminTryReview.status).toBe(403);

    const principalReview = await request(app)
      .patch(`/api/leaves/${tchLeaveRes.body.data._id}/review`)
      .set('Authorization', `Bearer ${principalToken}`)
      .send({ status: 'APPROVED', reviewComment: 'Approved by Principal' });
    expect(principalReview.status).toBe(200);
    expect(principalReview.body.data.status).toBe('APPROVED');
  });

  it('stores decoupled Resource documents and preserves /sessions/:id/resources filtered view', async () => {
    const objectKey = `schools/${schoolId}/documents/u1/syllabus.pdf`;
    const addDocRes = await request(app)
      .post(`/api/sessions/${session1Id}/documents`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        title: 'Decoupled Phase 2 Guide.pdf',
        fileUrl: `/uploads/presign-download?key=${encodeURIComponent(objectKey)}`,
        fileType: 'PDF',
        objectKey,
      });
    expect(addDocRes.status).toBe(200);

    const decoupledCount = await Resource.countDocuments({
      sessionId: new Types.ObjectId(session1Id),
      title: 'Decoupled Phase 2 Guide.pdf',
    });
    expect(decoupledCount).toBe(1);

    const filteredRes = await request(app)
      .get(`/api/sessions/${session1Id}/resources`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(filteredRes.status).toBe(200);
    expect(Array.isArray(filteredRes.body.data.resources)).toBe(true);
    expect(
      (filteredRes.body.data.documents as Array<{ title: string }>).some(
        (d) => d.title === 'Decoupled Phase 2 Guide.pdf'
      )
    ).toBe(true);
  });

  it('authenticates Socket.io clients via JWT and pushes notifications to user room', async () => {
    await expect(
      new Promise<void>((resolve, reject) => {
        const unauthSocket = ioClient(serverUrl, {
          path: '/socket.io',
          transports: ['websocket'],
          reconnection: false,
        });
        unauthSocket.on('connect', () => {
          unauthSocket.disconnect();
          reject(new Error('Unauthenticated socket should not connect'));
        });
        unauthSocket.on('connect_error', () => {
          unauthSocket.disconnect();
          resolve();
        });
      })
    ).resolves.toBeUndefined();

    const received = await new Promise<{ title: string }>((resolve, reject) => {
      const clientSocket = ioClient(serverUrl, {
        path: '/socket.io',
        auth: { token: studentToken },
        transports: ['websocket'],
        reconnection: false,
      });

      const timer = setTimeout(() => {
        clientSocket.disconnect();
        reject(new Error('Timed out waiting for Socket.io notification:new'));
      }, 5000);

      clientSocket.on('connect', () => {
        void NotificationService.createNotification({
          schoolId,
          recipientId: student1Id,
          senderName: 'Realtime Test',
          senderRole: ROLES.SYSTEM,
          title: 'Socket Live Ping',
          message: 'Verified real-time delivery over Socket.io',
          type: 'SYSTEM',
        });
      });

      clientSocket.on('notification:new', (payload: { title: string }) => {
        clearTimeout(timer);
        clientSocket.disconnect();
        resolve(payload);
      });

      clientSocket.on('connect_error', (err) => {
        clearTimeout(timer);
        clientSocket.disconnect();
        reject(err);
      });
    });

    expect(received.title).toBe('Socket Live Ping');
  });

  it('runs maintenance worker to expire elapsed 72h trials and emit daily attendance alerts', async () => {
    const expiredTrial = await User.create({
      fullName: 'Elapsed Trial User',
      email: 'elapsed.trial.p2@example.com',
      phone: '+919876540000',
      role: ROLES.STUDENT,
      schoolId: new Types.ObjectId(schoolId),
      isTrial: true,
      trialExpiresAt: new Date(Date.now() - 60_000),
      accountStatus: 'TRIAL',
    });

    const report = await QueueService.runMaintenanceCycle('cron-fallback');
    expect(report.expiredTrialsUpdated).toBeGreaterThanOrEqual(1);
    expect(report.lowAttendanceAlertsSent).toBeGreaterThanOrEqual(1);

    const updatedTrial = await User.findById(expiredTrial._id);
    expect(updatedTrial?.accountStatus).toBe('EXPIRED');
  });
});
