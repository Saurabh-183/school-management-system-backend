import dotenv from 'dotenv';
dotenv.config();

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import type { Application } from 'express';

import { createApp } from '../src/app.js';
import { runSeed } from '../src/services/seed.service.js';
import { ClassSection } from '../src/models/classSection.model.js';
import { Subject } from '../src/models/subject.model.js';
import { Enrollment } from '../src/models/enrollment.model.js';
import { Teacher } from '../src/models/teacher.model.js';
import { User } from '../src/models/user.model.js';
import { ROLES } from '../src/constants/index.js';

function buildTestMongoUri(baseUri: string): string {
  try {
    const parsed = new URL(baseUri);
    parsed.pathname = '/mentora_phase1_vitest';
    return parsed.toString();
  } catch {
    return 'mongodb://127.0.0.1:27017/mentora_phase1_vitest';
  }
}

describe('Phase 1: Hierarchy, Academic Models, CSV Import & Principal Overview', () => {
  let app: Application;
  let mongoConnected = false;
  let principalToken = '';
  let adminToken = '';
  let studentToken = '';

  beforeAll(async () => {
    const baseUri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/teacher_booking_db';
    const testUri = buildTestMongoUri(baseUri);

    await mongoose.connect(testUri, { serverSelectionTimeoutMS: 8000 });
    mongoConnected = true;

    if (mongoose.connection.name === 'mentora_phase1_vitest') {
      await mongoose.connection.dropDatabase();
    }

    await runSeed(true);
    app = createApp();

    const [pRes, aRes, sRes] = await Promise.all([
      request(app).post('/api/auth/login').send({ email: 'principal@dps.edu', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'prince.agnihotri@example.com', password: 'Password@123' }),
      request(app).post('/api/auth/login').send({ email: 'saurabh.agnihotri@example.com', password: 'Password@123' }),
    ]);

    principalToken = pRes.body.data.accessToken as string;
    adminToken = aRes.body.data.accessToken as string;
    studentToken = sRes.body.data.accessToken as string;
  });

  afterAll(async () => {
    if (mongoConnected) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  it('seeds 1 demo school with Principal, Admin, 3 Teachers, 2 Class Sections, 4 Subjects, and 15+ Students', async () => {
    const [teacherCount, sectionCount, subjectCount, enrollmentCount, activeStudentsCount] =
      await Promise.all([
        Teacher.countDocuments(),
        ClassSection.countDocuments(),
        Subject.countDocuments(),
        Enrollment.countDocuments(),
        User.countDocuments({ role: ROLES.STUDENT, isTrial: false }),
      ]);

    expect(teacherCount).toBe(3);
    expect(sectionCount).toBe(2);
    expect(subjectCount).toBe(4);
    expect(enrollmentCount).toBe(15);
    expect(activeStudentsCount).toBe(15);
  });

  it('enforces requirePermission across Principal, Admin, and Student roles', async () => {
    const studentTryOverview = await request(app)
      .get('/api/principal/overview')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(studentTryOverview.status).toBe(403);

    const adminTryOverview = await request(app)
      .get('/api/principal/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminTryOverview.status).toBe(403);

    const studentTryCreateYear = await request(app)
      .post('/api/academics/academic-years')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ label: '2028-2029', startDate: '2028-04-01', endDate: '2029-03-31' });
    expect(studentTryCreateYear.status).toBe(403);
  });

  it('returns activeAcademicYear, pendingApprovals, and facultyLoad on GET /principal/overview', async () => {
    const res = await request(app)
      .get('/api/principal/overview')
      .set('Authorization', `Bearer ${principalToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.activeAcademicYear?.label).toBe('2026-2027');
    expect(res.body.data.pendingApprovals).toBeTruthy();
    expect(Array.isArray(res.body.data.facultyLoad)).toBe(true);
    expect(res.body.data.facultyLoad.length).toBe(3);
    expect(res.body.data.metrics.totalClassSections).toBe(2);
    expect(res.body.data.metrics.totalSubjects).toBe(4);
    expect(res.body.data.metrics.totalEnrollments).toBe(15);
  });

  it('validates CSV rows in dry-run mode and commits clean batch via POST /admin/import/students', async () => {
    const badCsv = [
      'fullName,email,phone,rollNo,admissionNo,grade,section',
      'Bad Email,not-an-email,+919876500001,99,DPS2027-999,Class 12,A',
      'Valid Row,csv.valid@example.com,+919876500002,31,DPS2027-031,Class 12,A',
    ].join('\n');

    const dryRunRes = await request(app)
      .post('/api/admin/import/students')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ csvText: badCsv, dryRun: true });

    expect(dryRunRes.status).toBe(200);
    expect(dryRunRes.body.data.dryRun).toBe(true);
    expect(dryRunRes.body.data.validCount).toBe(1);
    expect(dryRunRes.body.data.errorCount).toBe(1);
    expect(dryRunRes.body.data.errors[0].rowNumber).toBe(2);

    const cleanCsv = [
      'fullName,email,phone,rollNo,admissionNo,grade,section,parentName,parentEmail',
      'Csv Student One,csv.one@example.com,+919876500011,41,DPS2027-041,Class 12,A,Csv Parent One,csv.parent1@example.com',
      'Csv Student Two,csv.two@example.com,+919876500012,42,DPS2027-042,Class 11,A,Csv Parent Two,csv.parent2@example.com',
    ].join('\n');

    const commitRes = await request(app)
      .post('/api/admin/import/students')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ csvText: cleanCsv, dryRun: false });

    expect(commitRes.status).toBe(201);
    expect(commitRes.body.data.committedCount).toBe(2);

    const totalEnrollmentsAfter = await Enrollment.countDocuments();
    expect(totalEnrollmentsAfter).toBe(17);
  });
});
