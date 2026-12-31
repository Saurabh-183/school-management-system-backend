import mongoose, { Types } from 'mongoose';
import { connectDB } from '../config/db.js';
import { School } from '../models/school.model.js';
import { User } from '../models/user.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Session } from '../models/session.model.js';
import { Notification } from '../models/notification.model.js';

function makeSchoolCode(name: string, index: number): string {
  const clean = name
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  return `${clean || 'SCHOOL'}${index + 1}`;
}

export interface SchoolMigrationSummary {
  schoolsTotal: number;
  schoolsCreated: number;
  usersUpdated: number;
  teachersUpdated: number;
  sessionsUpdated: number;
  notificationsUpdated: number;
}

/**
 * Idempotent migration that converts string `organization` values into
 * normalized `School` documents and backfills `schoolId` on User, Teacher,
 * Session, and Notification without mutating or deleting existing data.
 */
export async function migrateSchoolIds(): Promise<SchoolMigrationSummary> {
  const defaultOrg = 'Delhi Public School (DPS Campus)';
  const orgNames = new Set<string>([defaultOrg]);

  const [userOrgs, teacherOrgs] = await Promise.all([
    User.distinct('organization'),
    Teacher.distinct('organization'),
  ]);

  for (const org of [...userOrgs, ...teacherOrgs]) {
    if (typeof org === 'string' && org.trim().length >= 2) {
      orgNames.add(org.trim());
    }
  }

  const schoolMap = new Map<string, Types.ObjectId>();
  let schoolsCreated = 0;
  let index = 0;

  for (const orgName of orgNames) {
    let school = await School.findOne({ name: orgName });
    if (!school) {
      let candidateCode = makeSchoolCode(orgName, index);
      const codeCollision = await School.exists({ code: candidateCode });
      if (codeCollision) {
        candidateCode = `${candidateCode}_${Date.now().toString().slice(-4)}`;
      }
      school = await School.create({
        name: orgName,
        code: candidateCode,
        board: 'CBSE',
        timezone: 'Asia/Kolkata',
        status: 'ACTIVE',
        plan: 'STARTER',
      });
      schoolsCreated += 1;
    }
    schoolMap.set(orgName, school._id);
    index += 1;
  }

  const defaultSchoolId = schoolMap.get(defaultOrg)!;

  let usersUpdated = 0;
  const usersMissingSchool = await User.find({
    $or: [{ schoolId: null }, { schoolId: { $exists: false } }],
  }).select('_id organization');

  for (const userDoc of usersMissingSchool) {
    const resolvedId =
      (userDoc.organization && schoolMap.get(userDoc.organization.trim())) || defaultSchoolId;
    await User.updateOne({ _id: userDoc._id }, { $set: { schoolId: resolvedId } });
    usersUpdated += 1;
  }

  let teachersUpdated = 0;
  const teachersMissingSchool = await Teacher.find({
    $or: [{ schoolId: null }, { schoolId: { $exists: false } }],
  }).select('_id organization');

  for (const teacherDoc of teachersMissingSchool) {
    const resolvedId =
      (teacherDoc.organization && schoolMap.get(teacherDoc.organization.trim())) || defaultSchoolId;
    await Teacher.updateOne({ _id: teacherDoc._id }, { $set: { schoolId: resolvedId } });
    teachersUpdated += 1;
  }

  let sessionsUpdated = 0;
  const sessionsMissingSchool = await Session.find({
    $or: [{ schoolId: null }, { schoolId: { $exists: false } }],
  }).select('_id teacherId');

  for (const sessionDoc of sessionsMissingSchool) {
    const teacher = await Teacher.findById(sessionDoc.teacherId).select('schoolId');
    const resolvedId = teacher?.schoolId || defaultSchoolId;
    await Session.updateOne({ _id: sessionDoc._id }, { $set: { schoolId: resolvedId } });
    sessionsUpdated += 1;
  }

  let notificationsUpdated = 0;
  const notificationsMissingSchool = await Notification.find({
    $or: [{ schoolId: null }, { schoolId: { $exists: false } }],
  }).select('_id recipientId');

  for (const notifDoc of notificationsMissingSchool) {
    const recipient = await User.findById(notifDoc.recipientId).select('schoolId');
    const resolvedId = recipient?.schoolId || defaultSchoolId;
    await Notification.updateOne({ _id: notifDoc._id }, { $set: { schoolId: resolvedId } });
    notificationsUpdated += 1;
  }

  return {
    schoolsTotal: schoolMap.size,
    schoolsCreated,
    usersUpdated,
    teachersUpdated,
    sessionsUpdated,
    notificationsUpdated,
  };
}

const isDirectExecution = process.argv[1]?.includes('migrate-school-id');
if (isDirectExecution) {
  (async () => {
    try {
      await connectDB();
      console.log('[Migration] Running idempotent School & schoolId backfill...');
      const summary = await migrateSchoolIds();
      console.log('[Migration] Completed successfully:', summary);
      await mongoose.connection.close();
      process.exit(0);
    } catch (error: unknown) {
      console.error('[Migration Error]', error);
      process.exit(1);
    }
  })();
}
