import mongoose, { Types } from 'mongoose';
import { connectDB } from '../config/db.js';
import { School } from '../models/school.model.js';
import { User } from '../models/user.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Session } from '../models/session.model.js';
import { Notification } from '../models/notification.model.js';

function makeSchoolCode(name: string, idx: number): string {
  const clean = name
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);
  return `${clean || 'SCHOOL'}${idx + 1}`;
}

export async function runSchoolMigration() {
  const defaultOrg = 'Delhi Public School (DPS Campus)';
  const orgNames = new Set<string>([defaultOrg]);

  const [userOrgs, teacherOrgs] = await Promise.all([
    User.distinct('organization'),
    Teacher.distinct('organization'),
  ]);

  [...userOrgs, ...teacherOrgs].forEach((org) => {
    if (typeof org === 'string' && org.trim()) {
      orgNames.add(org.trim());
    }
  });

  const schoolMap = new Map<string, Types.ObjectId>();
  let idx = 0;

  for (const orgName of orgNames) {
    let school = await School.findOne({ name: orgName });
    if (!school) {
      school = await School.create({
        name: orgName,
        code: makeSchoolCode(orgName, idx),
        status: 'ACTIVE',
      });
    }
    schoolMap.set(orgName, school._id);
    idx += 1;
  }

  const defaultSchoolId = schoolMap.get(defaultOrg)!;

  let usersUpdated = 0;
  const usersWithoutSchool = await User.find({ $or: [{ schoolId: null }, { schoolId: { $exists: false } }] });
  for (const u of usersWithoutSchool) {
    const sid = (u.organization && schoolMap.get(u.organization.trim())) || defaultSchoolId;
    u.schoolId = sid;
    await u.save();
    usersUpdated += 1;
  }

  let teachersUpdated = 0;
  const teachersWithoutSchool = await Teacher.find({ $or: [{ schoolId: null }, { schoolId: { $exists: false } }] });
  for (const t of teachersWithoutSchool) {
    const sid = (t.organization && schoolMap.get(t.organization.trim())) || defaultSchoolId;
    t.schoolId = sid;
    await t.save();
    teachersUpdated += 1;
  }

  let sessionsUpdated = 0;
  const sessionsWithoutSchool = await Session.find({ $or: [{ schoolId: null }, { schoolId: { $exists: false } }] });
  for (const s of sessionsWithoutSchool) {
    const teacher = await Teacher.findById(s.teacherId).select('schoolId');
    s.schoolId = teacher?.schoolId || defaultSchoolId;
    await s.save();
    sessionsUpdated += 1;
  }

  let notificationsUpdated = 0;
  const notifsWithoutSchool = await Notification.find({ $or: [{ schoolId: null }, { schoolId: { $exists: false } }] });
  for (const n of notifsWithoutSchool) {
    const recipient = await User.findById(n.recipientId).select('schoolId');
    n.schoolId = recipient?.schoolId || defaultSchoolId;
    await n.save();
    notificationsUpdated += 1;
  }

  return {
    schoolsTotal: schoolMap.size,
    usersUpdated,
    teachersUpdated,
    sessionsUpdated,
    notificationsUpdated,
  };
}

const isDirectExecution = process.argv[1]?.includes('migrate-schools');
if (isDirectExecution) {
  (async () => {
    try {
      await connectDB();
      console.log('[Migration] Backfilling School tenants and schoolId references...');
      const summary = await runSchoolMigration();
      console.log('[Migration] Completed:', JSON.stringify(summary, null, 2));
      await mongoose.connection.close();
      process.exit(0);
    } catch (error: unknown) {
      console.error('[Migration Error]', error);
      process.exit(1);
    }
  })();
}
