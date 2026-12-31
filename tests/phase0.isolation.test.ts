import dotenv from 'dotenv';
dotenv.config();

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import type { Application } from 'express';

import { createApp } from '../src/app.js';
import { School } from '../src/models/school.model.js';
import { User } from '../src/models/user.model.js';
import { Teacher } from '../src/models/teacher.model.js';
import { Session } from '../src/models/session.model.js';
import { AuditLog } from '../src/models/auditLog.model.js';
import { RefreshToken } from '../src/models/refreshToken.model.js';
import { ROLES, SESSION_STATUS } from '../src/constants/index.js';
import { config } from '../src/config/env.js';
import { migrateSchoolIds } from '../src/scripts/migrate-school-id.js';
import { StorageService } from '../src/services/storage.service.js';

dayjs.extend(utc);
dayjs.extend(timezone);

function buildTestMongoUri(baseUri: string): string {
  try {
    const parsed = new URL(baseUri);
    parsed.pathname = '/mentora_phase0_vitest';
    return parsed.toString();
  } catch {
    return 'mongodb://127.0.0.1:27017/mentora_phase0_vitest';
  }
}

describe('Phase 0: Security Hardening & Multi-Tenant Isolation', () => {
  let app: Application;
  let mongoConnected = false;

  let schoolAId: string;
  let schoolBId: string;
  let superAdminToken: string;
  let adminAToken: string;
  let adminBToken: string;
  let studentAToken: string;
  let studentAId: string;
  let studentBId: string;
  let teacherAId: string;
  let teacherBId: string;
  let sessionAId: string;
  let sessionBId: string;

  beforeAll(async () => {
    const baseUri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/teacher_booking_db';
    const testUri = buildTestMongoUri(baseUri);

    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 8000 });
    mongoConnected = true;

    if (mongoose.connection.name === 'mentora_phase0_vitest') {
      await mongoose.connection.dropDatabase();
    }

    app = createApp();

    const [schoolA, schoolB] = await Promise.all([
      School.create({
        name: 'Alpha International School',
        code: 'ALPHA01',
        board: 'CBSE',
        timezone: 'Asia/Kolkata',
        plan: 'PRO',
        status: 'ACTIVE',
      }),
      School.create({
        name: 'Beta Global Academy',
        code: 'BETA02',
        board: 'ICSE',
        timezone: 'America/New_York',
        plan: 'ENTERPRISE',
        status: 'ACTIVE',
      }),
    ]);

    schoolAId = schoolA._id.toString();
    schoolBId = schoolB._id.toString();

    await User.create({
      fullName: 'Root Super Admin',
      email: 'super@phase0.test',
      phone: '+919999000001',
      password: 'Password@123',
      role: ROLES.SUPER_ADMIN,
      schoolId: schoolA._id,
      organization: schoolA.name,
      accountStatus: 'ACTIVE',
    });

    await User.create({
      fullName: 'Admin School A',
      email: 'admin.a@phase0.test',
      phone: '+919999000002',
      password: 'Password@123',
      role: ROLES.ADMIN,
      schoolId: schoolA._id,
      organization: schoolA.name,
      accountStatus: 'ACTIVE',
    });

    await User.create({
      fullName: 'Admin School B',
      email: 'admin.b@phase0.test',
      phone: '+919999000003',
      password: 'Password@123',
      role: ROLES.ADMIN,
      schoolId: schoolB._id,
      organization: schoolB.name,
      accountStatus: 'ACTIVE',
    });

    const teacherA = await Teacher.create({
      fullName: 'Prof Alpha Physics',
      email: 'teacher.a@phase0.test',
      specialization: 'Physics',
      experience: 8,
      schoolId: schoolA._id,
      organization: schoolA.name,
    });
    teacherAId = teacherA._id.toString();

    const teacherB = await Teacher.create({
      fullName: 'Prof Beta Math',
      email: 'teacher.b@phase0.test',
      specialization: 'Mathematics',
      experience: 10,
      schoolId: schoolB._id,
      organization: schoolB.name,
    });
    teacherBId = teacherB._id.toString();

    const studentA = await User.create({
      fullName: 'Student Alpha',
      email: 'student.a@phase0.test',
      phone: '+919999000004',
      password: 'Password@123',
      role: ROLES.STUDENT,
      schoolId: schoolA._id,
      organization: schoolA.name,
      accountStatus: 'ACTIVE',
    });
    studentAId = studentA._id.toString();

    const studentB = await User.create({
      fullName: 'Student Beta',
      email: 'student.b@phase0.test',
      phone: '+919999000005',
      password: 'Password@123',
      role: ROLES.STUDENT,
      schoolId: schoolB._id,
      organization: schoolB.name,
      accountStatus: 'ACTIVE',
    });
    studentBId = studentB._id.toString();

    const slotStartA = dayjs.tz('2027-03-15 10:00', 'Asia/Kolkata').toDate();
    const slotEndA = dayjs.tz('2027-03-15 11:00', 'Asia/Kolkata').toDate();
    const sessionA = await Session.create({
      schoolId: schoolA._id,
      teacherId: teacherA._id,
      startTime: slotStartA,
      endTime: slotEndA,
      status: SESSION_STATUS.AVAILABLE,
      notes: [{ title: 'Alpha Note', content: 'Confidential School A content', authorName: 'Prof Alpha' }],
    });
    sessionAId = sessionA._id.toString();

    const slotStartB = dayjs.tz('2027-03-15 10:00', 'America/New_York').toDate();
    const slotEndB = dayjs.tz('2027-03-15 11:00', 'America/New_York').toDate();
    const sessionB = await Session.create({
      schoolId: schoolB._id,
      teacherId: teacherB._id,
      startTime: slotStartB,
      endTime: slotEndB,
      status: SESSION_STATUS.AVAILABLE,
      notes: [{ title: 'Beta Note', content: 'Confidential School B content', authorName: 'Prof Beta' }],
    });
    sessionBId = sessionB._id.toString();

    const [superRes, adminARes, adminBRes, studentARes] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'super@phase0.test', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'admin.a@phase0.test', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'admin.b@phase0.test', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'student.a@phase0.test', password: 'Password@123' }),
    ]);

    if (superRes.status !== 200) {
      throw new Error(`Login failed (${superRes.status}): ${JSON.stringify(superRes.body)}`);
    }
    superAdminToken = superRes.body.data.accessToken as string;
    adminAToken = adminARes.body.data.accessToken as string;
    adminBToken = adminBRes.body.data.accessToken as string;
    studentAToken = studentARes.body.data.accessToken as string;
  });

  afterAll(async () => {
    if (mongoConnected) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it('sets Helmet security headers and gates /seed strictly', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');

    const seedNoSecret = await request(app).post('/api/seed');
    expect(seedNoSecret.status).toBe(403);

    const origNodeEnv = config.nodeEnv;
    const origAllowDevSeed = config.allowDevSeed;
    const origSecret = config.seedSecret;

    try {
      config.nodeEnv = 'production';
      config.allowDevSeed = true;
      config.seedSecret = 'valid_secret';
      const prodSeed = await request(app).post('/api/seed').set('x-seed-secret', 'valid_secret');
      expect(prodSeed.status).toBe(403);
    } finally {
      config.nodeEnv = origNodeEnv;
      config.allowDevSeed = origAllowDevSeed;
      config.seedSecret = origSecret;
    }
  });

  it('rejects unauthenticated access on all hardened Phase 0 endpoints', async () => {
    const endpoints = [
      request(app).get('/api/admin/overview'),
      request(app).get(`/api/users/${studentAId}`),
      request(app).get(`/api/users/${studentAId}/sessions`),
      request(app).get(`/api/teachers/${teacherAId}/sessions`),
      request(app).post('/api/users').send({ fullName: 'Anon', email: 'anon@x.com', phone: '+911234567890' }),
      request(app).post('/api/teachers').send({ fullName: 'Anon T', email: 'anont@x.com', specialization: 'Math', experience: 2 }),
      request(app).get('/api/teachers'),
      request(app).get(`/api/sessions/${sessionAId}/resources`),
    ];

    const responses = await Promise.all(endpoints);
    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it('blocks School A from accessing or modifying School B data across /users, /teachers, /sessions, and /admin/*', async () => {
    // /users isolation
    const listUsersA = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(listUsersA.status).toBe(200);
    const listedUserIds = (listUsersA.body.data as Array<{ _id: string }>).map((u) => u._id);
    expect(listedUserIds).toContain(studentAId);
    expect(listedUserIds).not.toContain(studentBId);

    const readUserB = await request(app)
      .get(`/api/users/${studentBId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(readUserB.status).toBe(403);

    const readUserBSessions = await request(app)
      .get(`/api/users/${studentBId}/sessions`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(readUserBSessions.status).toBe(403);

    const createCrossSchoolUser = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        fullName: 'Cross Tenant User',
        email: 'cross.user@phase0.test',
        phone: '+919999111222',
        schoolId: schoolBId,
      });
    expect(createCrossSchoolUser.status).toBe(403);

    // /teachers isolation
    const listTeachersA = await request(app)
      .get('/api/teachers')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(listTeachersA.status).toBe(200);
    const listedTeacherIds = (listTeachersA.body.data as Array<{ _id: string }>).map((t) => t._id);
    expect(listedTeacherIds).toContain(teacherAId);
    expect(listedTeacherIds).not.toContain(teacherBId);

    const readTeacherBSessions = await request(app)
      .get(`/api/teachers/${teacherBId}/sessions`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(readTeacherBSessions.status).toBe(403);

    const createCrossSchoolTeacher = await request(app)
      .post('/api/teachers')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        fullName: 'Cross Teacher',
        email: 'cross.teacher@phase0.test',
        specialization: 'Chemistry',
        experience: 4,
        schoolId: schoolBId,
      });
    expect(createCrossSchoolTeacher.status).toBe(403);

    // /sessions isolation
    const availA = await request(app)
      .get('/api/sessions/available')
      .query({ dateTimestamp: '2027-03-15T00:00:00Z' })
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(availA.status).toBe(200);
    expect(availA.body.data.timezone).toBe('Asia/Kolkata');
    const availIds = (availA.body.data.sessions as Array<{ _id: string }>).map((s) => s._id);
    expect(availIds).toContain(sessionAId);
    expect(availIds).not.toContain(sessionBId);

    const readResB = await request(app)
      .get(`/api/sessions/${sessionBId}/resources`)
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(readResB.status).toBe(403);

    const bookSessionB = await request(app)
      .post(`/api/sessions/${sessionBId}/book`)
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({ userId: studentAId });
    expect(bookSessionB.status).toBe(403);

    // /admin/* isolation
    const adminOverviewA = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(adminOverviewA.status).toBe(200);
    const overviewUserIds = (adminOverviewA.body.data.users as Array<{ _id: string }>).map((u) => u._id);
    expect(overviewUserIds).not.toContain(studentBId);

    const crossOverviewQuery = await request(app)
      .get('/api/admin/overview')
      .query({ schoolId: schoolBId })
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(crossOverviewQuery.status).toBe(403);

    const crossSchoolOverview = await request(app)
      .get('/api/admin/school-overview')
      .query({ schoolId: schoolBId })
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(crossSchoolOverview.status).toBe(403);

    const studentOverview = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(studentOverview.status).toBe(403);

    // Super Admin CAN inspect School B via explicit schoolId
    const superSchoolB = await request(app)
      .get('/api/admin/school-overview')
      .query({ schoolId: schoolBId })
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(superSchoolB.status).toBe(200);
    expect(superSchoolB.body.data.organizationName).toBe('Beta Global Academy');

    // School B admin can inspect School B resources cleanly
    const readResBByAdminB = await request(app)
      .get(`/api/sessions/${sessionBId}/resources`)
      .set('Authorization', `Bearer ${adminBToken}`);
    expect(readResBByAdminB.status).toBe(200);
  });

  it('logs Super Admin impersonation in append-only AuditLog without mutating target lastLoginAt', async () => {
    const beforeUser = await User.findById(studentBId);
    const originalLastLoginAt = beforeUser?.lastLoginAt || null;

    const impRes = await request(app)
      .post('/api/auth/impersonate-login')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        targetUserId: studentBId,
        reason: 'Investigating fee invoice bug report',
      });

    expect(impRes.status).toBe(200);
    expect(impRes.body.data.accessToken).toBeTruthy();

    const afterUser = await User.findById(studentBId);
    expect(afterUser?.lastLoginAt ?? null).toEqual(originalLastLoginAt);

    const auditEntry = await AuditLog.findOne({
      action: 'IMPERSONATE_LOGIN',
      targetUserId: new Types.ObjectId(studentBId),
    });
    expect(auditEntry).toBeTruthy();
    expect(auditEntry?.reason).toBe('Investigating fee invoice bug report');

    await expect(
      AuditLog.updateOne({ _id: auditEntry!._id }, { $set: { reason: 'tampered' } })
    ).rejects.toThrow();

    await expect(AuditLog.deleteMany({ _id: auditEntry!._id })).rejects.toThrow();
  });

  it('enforces RefreshToken rotation, role device limits, and revoke-other-sessions', async () => {
    // Staff allows 3 active devices; 4th revokes 1st
    const d1 = await request(app).post('/api/auth/login').send({ email: 'admin.a@phase0.test', password: 'Password@123', deviceName: 'Laptop' });
    const d2 = await request(app).post('/api/auth/login').send({ email: 'admin.a@phase0.test', password: 'Password@123', deviceName: 'Tablet' });
    const d3 = await request(app).post('/api/auth/login').send({ email: 'admin.a@phase0.test', password: 'Password@123', deviceName: 'Desktop' });
    const d4 = await request(app).post('/api/auth/login').send({ email: 'admin.a@phase0.test', password: 'Password@123', deviceName: 'Phone' });

    const d1Me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${d1.body.data.accessToken}`);
    expect(d1Me.status).toBe(401);

    const d2Me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${d2.body.data.accessToken}`);
    expect(d2Me.status).toBe(200);

    // Refresh rotation on d4
    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: d4.body.data.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.refreshToken).not.toBe(d4.body.data.refreshToken);

    // Revoke other sessions from d4 keeps d4 active and revokes d2/d3
    const revokeRes = await request(app)
      .post('/api/auth/revoke-other-sessions')
      .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.revokedCount).toBeGreaterThanOrEqual(2);

    const d2AfterRevoke = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${d2.body.data.accessToken}`);
    expect(d2AfterRevoke.status).toBe(401);
    const d3AfterRevoke = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${d3.body.data.accessToken}`);
    expect(d3AfterRevoke.status).toBe(401);

    // Refresh adminAToken variable for any subsequent steps
    adminAToken = refreshed.body.data.accessToken as string;

    // Student defaults to 1 active device (exam security)
    const s1 = await request(app).post('/api/auth/login').send({ email: 'student.a@phase0.test', password: 'Password@123' });
    const s2 = await request(app).post('/api/auth/login').send({ email: 'student.a@phase0.test', password: 'Password@123' });
    const s1Me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${s1.body.data.accessToken}`);
    expect(s1Me.status).toBe(401);
    const s2Me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${s2.body.data.accessToken}`);
    expect(s2Me.status).toBe(200);
  });

  it('uses school.timezone + Day.js local boundaries in getAvailableSessions', async () => {
    // 2027-04-10T19:30:00Z is 2027-04-11 01:00 AM in Asia/Kolkata (+05:30)
    const lateUtcSlot = new Date('2027-04-10T19:30:00.000Z');
    const lateUtcEnd = new Date('2027-04-10T20:30:00.000Z');
    const istSession = await Session.create({
      schoolId: new Types.ObjectId(schoolAId),
      teacherId: new Types.ObjectId(teacherAId),
      startTime: lateUtcSlot,
      endTime: lateUtcEnd,
      status: SESSION_STATUS.AVAILABLE,
    });

    // Querying 2027-04-10 in Asia/Kolkata must NOT include 01:00 AM of Apr 11 IST
    const apr10Res = await request(app)
      .get('/api/sessions/available')
      .query({ dateTimestamp: '2027-04-10T10:00:00+05:30' })
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(apr10Res.status).toBe(200);
    expect(apr10Res.body.data.date).toBe('2027-04-10');
    expect((apr10Res.body.data.sessions as Array<{ _id: string }>).some((s) => s._id === istSession._id.toString())).toBe(false);

    // Querying 2027-04-11 in Asia/Kolkata MUST include it
    const apr11Res = await request(app)
      .get('/api/sessions/available')
      .query({ dateTimestamp: '2027-04-11T10:00:00+05:30' })
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(apr11Res.status).toBe(200);
    expect(apr11Res.body.data.date).toBe('2027-04-11');
    expect((apr11Res.body.data.sessions as Array<{ _id: string }>).some((s) => s._id === istSession._id.toString())).toBe(true);
  });

  it('validates upload MIME/size limits and blocks cross-tenant S3 object downloads', async () => {
    const badMime = await request(app)
      .post('/api/uploads/presign')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        fileName: 'malware.exe',
        mimeType: 'application/x-msdownload',
        fileSizeBytes: 1024,
      });
    expect(badMime.status).toBe(400);

    const overMaxSize = await request(app)
      .post('/api/uploads/presign')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        fileName: 'huge-lecture.mp4',
        mimeType: 'video/mp4',
        fileSizeBytes: 201 * 1024 * 1024,
      });
    expect(overMaxSize.status).toBe(400);

    await expect(
      StorageService.createPresignedDownloadUrl({
        key: `schools/${schoolBId}/documents/u1/secret.pdf`,
        actorRole: ROLES.ADMIN,
        actorSchoolId: schoolAId,
      })
    ).rejects.toThrow(/Tenant isolation error/);
  });

  it('runs migrateSchoolIds idempotently without losing existing organization data', async () => {
    const legacyUser = await User.create({
      fullName: 'Legacy User',
      email: 'legacy@phase0.test',
      phone: '+919876000011',
      role: ROLES.STUDENT,
      schoolId: null,
      organization: 'Gamma Heritage High',
    });

    const firstRun = await migrateSchoolIds();
    expect(firstRun.usersUpdated).toBeGreaterThanOrEqual(1);

    const migratedUser = await User.findById(legacyUser._id);
    const createdSchool = await School.findOne({ name: 'Gamma Heritage High' });
    expect(createdSchool).toBeTruthy();
    expect(createdSchool?.timezone).toBe('Asia/Kolkata');
    expect(migratedUser?.schoolId?.toString()).toBe(createdSchool?._id.toString());

    const secondRun = await migrateSchoolIds();
    expect(secondRun.schoolsCreated).toBe(0);
    expect(secondRun.usersUpdated).toBe(0);
  });
});
