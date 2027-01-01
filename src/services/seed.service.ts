import { User } from '../models/user.model.js';
import { Teacher } from '../models/teacher.model.js';
import { Session } from '../models/session.model.js';
import { Notification } from '../models/notification.model.js';
import { School } from '../models/school.model.js';
import { Classroom } from '../models/classroom.model.js';
import { Subject } from '../models/subject.model.js';
import { AcademicYear } from '../models/academicYear.model.js';
import { ClassSection } from '../models/classSection.model.js';
import { SubjectAllocation } from '../models/subjectAllocation.model.js';
import { Enrollment } from '../models/enrollment.model.js';
import { RefreshToken } from '../models/refreshToken.model.js';
import { Attendance } from '../models/attendance.model.js';
import { Grade } from '../models/grade.model.js';
import { FeeInvoice } from '../models/fee.model.js';
import { Announcement } from '../models/announcement.model.js';
import { ATTENDANCE_STATUS, FEE_STATUS, SESSION_STATUS, ROLES } from '../constants/index.js';

export interface SeedResult {
  success: boolean;
  message: string;
  counts: {
    schools: number;
    superAdmins: number;
    principals: number;
    admins: number;
    parents: number;
    teachers: number;
    users: number;
    sessions: number;
  };
  demoAccounts: Array<{
    name: string;
    role: string;
    email: string;
    organization?: string;
  }>;
  credentialsSummary: string;
}

export const runSeed = async (forceClear = false): Promise<SeedResult> => {
  const existingCount = await User.countDocuments();

  if (!forceClear && existingCount > 0) {
    return {
      success: true,
      message: `Database already contains ${existingCount} users. Auto-seed skipped.`,
      counts: {
        schools: await School.countDocuments(),
        superAdmins: await User.countDocuments({ role: ROLES.SUPER_ADMIN }),
        principals: await User.countDocuments({ role: ROLES.PRINCIPAL }),
        admins: await User.countDocuments({ role: ROLES.ADMIN }),
        parents: await User.countDocuments({ role: ROLES.PARENT }),
        teachers: await Teacher.countDocuments(),
        users: existingCount,
        sessions: await Session.countDocuments(),
      },
      demoAccounts: [
        { name: 'Saurabh Agnihotri (Super Admin)', role: 'SUPER_ADMIN', email: 'superadmin@gmail.com', organization: 'Mentora Central Education Council' },
        { name: 'Dr. Meera Kulkarni (Principal)', role: 'PRINCIPAL', email: 'principal@dps.edu', organization: 'Delhi Public School (DPS Campus)' },
        { name: 'Prince Agnihotri (School Admin)', role: 'ADMIN', email: 'prince.agnihotri@example.com', organization: 'Delhi Public School (DPS Campus)' },
        { name: 'Abhishek Singh', role: 'TEACHER', email: 'abhishek.singh@example.com', organization: 'Delhi Public School (DPS Campus)' },
        { name: 'Manas Tiwari', role: 'TEACHER', email: 'manas.tiwari@example.com', organization: 'Delhi Public School (DPS Campus)' },
        { name: 'Saurabh Agnihotri', role: 'STUDENT', email: 'saurabh.agnihotri@example.com', organization: 'Delhi Public School (DPS Campus)' },
        { name: 'Anjali Verma', role: 'STUDENT', email: 'anjali.verma@example.com', organization: 'Delhi Public School (DPS Campus)' },
        { name: 'Rajesh Agnihotri (Parent)', role: 'PARENT', email: 'parent.agnihotri@example.com', organization: 'Delhi Public School (DPS Campus)' },
      ],
      credentialsSummary: 'Super Admin: superadmin@gmail.com / #*Saurabh8737@ | Principal/Admin/Teacher/Student/Parent: Password@123',
    };
  }

  // Clear existing collections if forced or if empty (AuditLog is intentionally append-only)
  await Promise.all([
    School.deleteMany({}),
    AcademicYear.deleteMany({}),
    ClassSection.deleteMany({}),
    Classroom.deleteMany({}),
    Subject.deleteMany({}),
    SubjectAllocation.deleteMany({}),
    Enrollment.deleteMany({}),
    Attendance.deleteMany({}),
    Grade.deleteMany({}),
    FeeInvoice.deleteMany({}),
    Announcement.deleteMany({}),
    RefreshToken.deleteMany({}),
    User.deleteMany({}),
    Teacher.deleteMany({}),
    Session.deleteMany({}),
    Notification.deleteMany({}),
  ]);

  const schoolOrg = 'Delhi Public School (DPS Campus)';
  const primarySchool = await School.create({
    name: schoolOrg,
    code: 'DPSMAIN',
    board: 'CBSE',
    timezone: 'Asia/Kolkata',
    plan: 'ENTERPRISE',
    address: 'Sector 12, R.K. Puram, New Delhi',
    phone: '+911126174235',
    email: 'office@dps.edu',
    status: 'ACTIVE',
  });

  const activeAcademicYear = await AcademicYear.create({
    schoolId: primarySchool._id,
    label: '2026-2027',
    startDate: new Date('2026-04-01T00:00:00.000Z'),
    endDate: new Date('2027-03-31T23:59:59.000Z'),
    isActive: true,
  });

  primarySchool.currentAcademicYearId = activeAcademicYear._id;
  await primarySchool.save();

  // 1. Create Teachers scoped to primarySchool
  const teachers = await Teacher.create([
    {
      fullName: 'Abhishek Singh',
      email: 'abhishek.singh@example.com',
      specialization: 'Full Stack Web Development & Node.js',
      experience: 8,
      schoolId: primarySchool._id,
      organization: schoolOrg,
      assignedClasses: ['Class 11-A', 'Class 12-A'],
    },
    {
      fullName: 'Manas Tiwari',
      email: 'manas.tiwari@example.com',
      specialization: 'Data Structures & Algorithms',
      experience: 6,
      schoolId: primarySchool._id,
      organization: schoolOrg,
      assignedClasses: ['Class 10-B', 'Class 12-A'],
    },
    {
      fullName: 'Saurabh Agnihotri',
      email: 'saurabh.mentor@example.com',
      specialization: 'System Architecture & Cloud Backend',
      experience: 10,
      schoolId: primarySchool._id,
      organization: schoolOrg,
      assignedClasses: ['Class 12-A'],
    },
  ]);

  // 2. Create Users across Principal -> Admin -> Teacher -> Student -> Parent hierarchy
  const defaultPassword = 'Password@123';
  const superAdminPassword = '#*Saurabh8737@';

  const superAdminUser = await User.create({
    fullName: 'Saurabh Agnihotri (Super Admin)',
    email: 'superadmin@gmail.com',
    phone: '+919876543200',
    password: superAdminPassword,
    plainPassword: superAdminPassword,
    role: ROLES.SUPER_ADMIN,
    schoolId: null,
    organization: 'Mentora Central Education Council',
    classGrade: 'System Super Admin',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: true,
    lastLoginAt: new Date(),
    lastActiveAt: new Date(),
    createdByName: 'Root System Initializer',
    createdByRole: 'ROOT',
  });

  const principalUser = await User.create({
    fullName: 'Dr. Meera Kulkarni',
    email: 'principal@dps.edu',
    phone: '+919876543201',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.PRINCIPAL,
    schoolId: primarySchool._id,
    organization: schoolOrg,
    classGrade: 'School Principal',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: false,
    createdBy: superAdminUser._id,
    createdByName: superAdminUser.fullName,
    createdByRole: ROLES.SUPER_ADMIN,
  });

  primarySchool.principalId = principalUser._id;
  await primarySchool.save();

  const schoolAdminUser = await User.create({
    fullName: 'Prince Agnihotri',
    email: 'prince.agnihotri@example.com',
    phone: '+919876543212',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.ADMIN,
    schoolId: primarySchool._id,
    organization: schoolOrg,
    classGrade: 'Head of Administration',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: false,
    lastLoginAt: new Date(Date.now() - 3600000 * 3),
    lastLogoutAt: new Date(Date.now() - 3600000 * 2),
    lastActiveAt: new Date(Date.now() - 3600000 * 2),
    createdBy: principalUser._id,
    createdByName: principalUser.fullName,
    createdByRole: ROLES.PRINCIPAL,
  });

  const teacherUser1 = await User.create({
    fullName: 'Abhishek Singh',
    email: 'abhishek.singh@example.com',
    phone: '+919876543213',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.TEACHER,
    schoolId: primarySchool._id,
    teacherId: teachers[0]._id,
    organization: schoolOrg,
    classGrade: 'Senior Mentor',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: false,
    lastLoginAt: new Date(Date.now() - 3600000 * 5),
    lastActiveAt: new Date(Date.now() - 3600000 * 4),
    createdBy: schoolAdminUser._id,
    createdByName: schoolAdminUser.fullName,
    createdByRole: ROLES.ADMIN,
  });

  const teacherUser2 = await User.create({
    fullName: 'Manas Tiwari',
    email: 'manas.tiwari@example.com',
    phone: '+919876543214',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.TEACHER,
    schoolId: primarySchool._id,
    teacherId: teachers[1]._id,
    organization: schoolOrg,
    classGrade: 'Senior Mentor',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: false,
    lastLoginAt: new Date(Date.now() - 3600000 * 6),
    lastActiveAt: new Date(Date.now() - 3600000 * 5),
    createdBy: schoolAdminUser._id,
    createdByName: schoolAdminUser.fullName,
    createdByRole: ROLES.ADMIN,
  });

  const teacherUser3 = await User.create({
    fullName: 'Saurabh Agnihotri (Faculty)',
    email: 'saurabh.mentor@example.com',
    phone: '+919876543215',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.TEACHER,
    schoolId: primarySchool._id,
    teacherId: teachers[2]._id,
    organization: schoolOrg,
    classGrade: 'Principal Architect Mentor',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: false,
    createdBy: schoolAdminUser._id,
    createdByName: schoolAdminUser.fullName,
    createdByRole: ROLES.ADMIN,
  });

  await Teacher.updateMany({}, { createdBy: schoolAdminUser._id, createdByName: schoolAdminUser.fullName });

  const studentUser1 = await User.create({
    fullName: 'Saurabh Agnihotri',
    email: 'saurabh.agnihotri@example.com',
    phone: '+919876543210',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.STUDENT,
    schoolId: primarySchool._id,
    organization: schoolOrg,
    classGrade: 'Class 12-A',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: true,
    lastLoginAt: new Date(Date.now() - 1800000),
    lastActiveAt: new Date(Date.now() - 300000),
    createdBy: teacherUser1._id,
    createdByName: teacherUser1.fullName,
    createdByRole: ROLES.TEACHER,
  });

  const studentUser2 = await User.create({
    fullName: 'Anjali Verma',
    email: 'anjali.verma@example.com',
    phone: '+919876543211',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.STUDENT,
    schoolId: primarySchool._id,
    organization: schoolOrg,
    classGrade: 'Class 12-A',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: false,
    lastLoginAt: new Date(Date.now() - 3600000 * 8),
    lastActiveAt: new Date(Date.now() - 3600000 * 7),
    createdBy: teacherUser1._id,
    createdByName: teacherUser1.fullName,
    createdByRole: ROLES.TEACHER,
  });

  const parentUser = await User.create({
    fullName: 'Rajesh Agnihotri',
    email: 'parent.agnihotri@example.com',
    phone: '+919876543250',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.PARENT,
    schoolId: primarySchool._id,
    studentIds: [studentUser1._id, studentUser2._id],
    organization: schoolOrg,
    classGrade: 'Parent / Guardian',
    accountStatus: 'ACTIVE',
    isTrial: false,
    isOnline: false,
    createdBy: schoolAdminUser._id,
    createdByName: schoolAdminUser.fullName,
    createdByRole: ROLES.ADMIN,
  });

  const trialStudent = await User.create({
    fullName: 'Kavita Sharma',
    email: 'kavita.sharma@example.com',
    phone: '+919876543288',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.STUDENT,
    schoolId: primarySchool._id,
    organization: schoolOrg,
    classGrade: 'Class 11-B (Trial)',
    accountStatus: 'TRIAL',
    isTrial: true,
    trialExpiresAt: new Date(Date.now() + 48 * 3600 * 1000),
    isOnline: true,
    lastLoginAt: new Date(Date.now() - 600000),
    lastActiveAt: new Date(),
    createdByName: 'Public Web Portal Self-Registration',
    createdByRole: 'SELF_TRIAL',
  });

  const expiredStudent = await User.create({
    fullName: 'Rahul Joshi',
    email: 'rahul.joshi@example.com',
    phone: '+919876543299',
    password: defaultPassword,
    plainPassword: defaultPassword,
    role: ROLES.STUDENT,
    schoolId: primarySchool._id,
    organization: schoolOrg,
    classGrade: 'Class 10-A (Trial)',
    accountStatus: 'EXPIRED',
    isTrial: true,
    trialExpiresAt: new Date(Date.now() - 2 * 3600 * 1000),
    isOnline: false,
    lastLoginAt: new Date(Date.now() - 75 * 3600 * 1000),
    lastLogoutAt: new Date(Date.now() - 74 * 3600 * 1000),
    createdByName: 'Public Web Portal Self-Registration',
    createdByRole: 'SELF_TRIAL',
  });

  const extraStudentProfiles = [
    { fullName: 'Aarav Sharma', email: 'aarav.sharma@example.com', phone: '+919876543301', classGrade: 'Class 12-A' },
    { fullName: 'Diya Nair', email: 'diya.nair@example.com', phone: '+919876543302', classGrade: 'Class 12-A' },
    { fullName: 'Rohan Mehta', email: 'rohan.mehta@example.com', phone: '+919876543303', classGrade: 'Class 12-A' },
    { fullName: 'Ishita Kapoor', email: 'ishita.kapoor@example.com', phone: '+919876543304', classGrade: 'Class 12-A' },
    { fullName: 'Vikramaditya Rao', email: 'vikram.rao@example.com', phone: '+919876543305', classGrade: 'Class 12-A' },
    { fullName: 'Sneha Kulkarni', email: 'sneha.kulkarni@example.com', phone: '+919876543306', classGrade: 'Class 12-A' },
    { fullName: 'Arjun Deshmukh', email: 'arjun.deshmukh@example.com', phone: '+919876543307', classGrade: 'Class 11-A' },
    { fullName: 'Meera Iyer', email: 'meera.iyer@example.com', phone: '+919876543308', classGrade: 'Class 11-A' },
    { fullName: 'Kabir Malhotra', email: 'kabir.malhotra@example.com', phone: '+919876543309', classGrade: 'Class 11-A' },
    { fullName: 'Tanvi Joshi', email: 'tanvi.joshi@example.com', phone: '+919876543310', classGrade: 'Class 11-A' },
    { fullName: 'Nikhil Bansal', email: 'nikhil.bansal@example.com', phone: '+919876543311', classGrade: 'Class 11-A' },
    { fullName: 'Pooja Chauhan', email: 'pooja.chauhan@example.com', phone: '+919876543312', classGrade: 'Class 11-A' },
    { fullName: 'Siddharth Verma', email: 'siddharth.verma@example.com', phone: '+919876543313', classGrade: 'Class 11-A' },
  ];

  const extraStudents = await User.create(
    extraStudentProfiles.map((profile) => ({
      fullName: profile.fullName,
      email: profile.email,
      phone: profile.phone,
      password: defaultPassword,
      plainPassword: defaultPassword,
      role: ROLES.STUDENT,
      schoolId: primarySchool._id,
      organization: schoolOrg,
      classGrade: profile.classGrade,
      accountStatus: 'ACTIVE',
      isTrial: false,
      isOnline: false,
      createdBy: schoolAdminUser._id,
      createdByName: schoolAdminUser.fullName,
      createdByRole: ROLES.ADMIN,
    }))
  );

  const allEnrolledStudents = [studentUser1, studentUser2, ...extraStudents];

  await User.updateOne(
    { _id: parentUser._id },
    { $set: { studentIds: [studentUser1._id, studentUser2._id, extraStudents[0]._id] } }
  );

  const users = [
    superAdminUser,
    schoolAdminUser,
    teacherUser1,
    teacherUser2,
    studentUser1,
    studentUser2,
    trialStudent,
    expiredStudent,
    principalUser,
    parentUser,
    teacherUser3,
    ...extraStudents,
  ];

  // 3. Create Sessions for Today & Tomorrow dynamically
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  const today9am = new Date(today);
  today9am.setUTCHours(9, 0, 0, 0);
  const today10am = new Date(today);
  today10am.setUTCHours(10, 0, 0, 0);

  const today11am = new Date(today);
  today11am.setUTCHours(11, 0, 0, 0);
  const today12pm = new Date(today);
  today12pm.setUTCHours(12, 0, 0, 0);

  const today2pm = new Date(today);
  today2pm.setUTCHours(14, 0, 0, 0);
  const today3pm = new Date(today);
  today3pm.setUTCHours(15, 0, 0, 0);

  const today4pm = new Date(today);
  today4pm.setUTCHours(16, 0, 0, 0);
  const today5pm = new Date(today);
  today5pm.setUTCHours(17, 0, 0, 0);

  const tomorrow = new Date(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrow10am = new Date(tomorrow);
  tomorrow10am.setUTCHours(10, 0, 0, 0);
  const tomorrow11am = new Date(tomorrow);
  tomorrow11am.setUTCHours(11, 0, 0, 0);

  const sessions = await Session.create([
    {
      teacherId: teachers[0]._id, // Abhishek Singh
      userId: users[4]._id,       // Saurabh Agnihotri (Student)
      startTime: today9am,
      endTime: today10am,
      status: SESSION_STATUS.COMPLETED,
      completedAt: new Date(today10am),
      notes: [
        {
          title: 'Advanced Data Structures: Binary Search Trees & AVL Rotations',
          content: '### Core Academic Summary:\n1. **Binary Search Tree Property**: For every node $X$, all keys in the left subtree are $< X$, and all keys in the right subtree are $> X$.\n2. **AVL Rebalancing**: Calculated via Balance Factor `BF = height(left) - height(right)`. If `|BF| > 1`, invoke Single (LL, RR) or Double (LR, RL) rotations.\n3. **Practical Exam Takeaways**: In-order traversal of a BST yields elements in monotonically increasing sorted order.',
          authorName: 'Abhishek Singh',
          createdAt: new Date(today10am),
        },
      ],
      videoLectures: [
        {
          title: 'Class 12-A Masterclass: Tree Traversals & Recursion Demystified',
          videoUrl: 'https://www.youtube-nocookie.com/embed/gcULXE7ViZw',
          duration: '48 mins',
          description: 'Live whiteboard lecture recording covering recursive stack traces, rotation mechanics, and time complexities.',
          uploadedAt: new Date(today9am),
        },
      ],
      documents: [
        {
          title: 'Class_12A_Data_Structures_Lecture_Notes_Unit_3.pdf',
          fileUrl: '/docs/Dynamic_Programming_Formula_Cheatsheet.pdf',
          fileType: 'PDF',
          fileSize: '2.8 MB',
          uploadedAt: new Date(today9am),
        },
      ],
    },
    {
      teacherId: teachers[1]._id, // Manas Tiwari
      userId: users[4]._id,       // Saurabh Agnihotri (Student)
      startTime: today11am,
      endTime: today12pm,
      status: SESSION_STATUS.BOOKED,
      completedAt: null,
      notes: [
        {
          title: 'System Architecture: High-Throughput Node.js Microservices',
          content: '### Session Highlights:\n- Event loop phases: Timers, Pending I/O callbacks, Idle/Prepare, Poll, Check (setImmediate), Close.\n- Microtask queues: `process.nextTick` executes before Promise microtasks.\n- Clustering & horizontal scaling with PM2 and containerization.',
          authorName: 'Manas Tiwari',
          createdAt: new Date(today11am),
        },
      ],
      videoLectures: [
        {
          title: 'System Design Lecture: Distributed Systems & Caching Layers',
          videoUrl: 'https://www.youtube-nocookie.com/embed/bBTPZ946NnI',
          duration: '55 mins',
          description: 'Deep dive into Redis caching strategies, Write-through vs Write-back, and CAP theorem trade-offs.',
          uploadedAt: new Date(today11am),
        },
      ],
      documents: [
        {
          title: 'Distributed_Systems_Architecture_Blueprint_v2.pdf',
          fileUrl: '/docs/FullStack_NodeJS_Architecture_Handbook.pdf',
          fileType: 'PDF',
          fileSize: '4.1 MB',
          uploadedAt: new Date(today11am),
        },
      ],
    },
    {
      teacherId: teachers[0]._id, // Abhishek Singh
      userId: null,
      startTime: today2pm,
      endTime: today3pm,
      status: SESSION_STATUS.AVAILABLE,
      completedAt: null,
      notes: [
        {
          title: 'Syllabus Prep Notes: Dynamic Programming & Memoization',
          content: '### Pre-Session Reading:\n- Optimal substructure and overlapping subproblems.\n- Top-down Memoization vs Bottom-up Tabulation.\n- Classic problems: 0/1 Knapsack, Longest Common Subsequence (LCS).',
          authorName: 'Abhishek Singh',
          createdAt: new Date(today2pm),
        },
      ],
      videoLectures: [
        {
          title: 'Introductory Video: Approaching Dynamic Programming Problems',
          videoUrl: 'https://www.youtube-nocookie.com/embed/oBt53YbR9Kk',
          duration: '42 mins',
          description: 'Step-by-step framework to identify state variables and recurrence relations.',
          uploadedAt: new Date(today2pm),
        },
      ],
      documents: [
        {
          title: 'Dynamic_Programming_Formula_Cheatsheet.pdf',
          fileUrl: '/docs/Dynamic_Programming_Formula_Cheatsheet.pdf',
          fileType: 'PDF',
          fileSize: '1.9 MB',
          uploadedAt: new Date(today2pm),
        },
      ],
    },
    {
      teacherId: teachers[1]._id, // Manas Tiwari
      userId: null,
      startTime: today4pm,
      endTime: today5pm,
      status: SESSION_STATUS.AVAILABLE,
      completedAt: null,
      notes: [
        {
          title: 'Database Architecture: MongoDB Indexing & Query Optimization',
          content: '### Key Concepts:\n- Single-field vs Compound Indexes with Equality-Sort-Range (ESR) rule.\n- Execution plans: IXSCAN vs COLLSCAN analysis using `explain("executionStats")`.\n- Aggregation Pipeline stages: `$match`, `$lookup`, `$project`, `$facet`.',
          authorName: 'Manas Tiwari',
          createdAt: new Date(today4pm),
        },
      ],
      videoLectures: [
        {
          title: 'Architecture Lab: Index Optimization & Profiling in MongoDB',
          videoUrl: 'https://www.youtube-nocookie.com/embed/ofme2o29ngU',
          duration: '60 mins',
          description: 'Hands-on terminal session demonstrating query plan debugging and compound index prefix rules.',
          uploadedAt: new Date(today4pm),
        },
      ],
      documents: [
        {
          title: 'MongoDB_Query_Optimization_Field_Guide.pdf',
          fileUrl: '/docs/MongoDB_Query_Optimization_Field_Guide.pdf',
          fileType: 'PDF',
          fileSize: '3.6 MB',
          uploadedAt: new Date(today4pm),
        },
      ],
    },
    {
      teacherId: teachers[2]._id, // Saurabh Agnihotri
      userId: null,
      startTime: tomorrow10am,
      endTime: tomorrow11am,
      status: SESSION_STATUS.AVAILABLE,
      completedAt: null,
    },
  ]);

  // 4. Create Contextual RBAC Notifications
  await Notification.create([
    // Student 1 (Saurabh Agnihotri)
    {
      recipientId: users[4]._id,
      senderId: users[2]._id,
      senderName: 'Abhishek Singh (Teacher)',
      senderRole: 'TEACHER',
      title: '📹 New Video Lecture: Tree Traversals & Recursion Demystified',
      message: 'Mentor Abhishek Singh uploaded a 48-min whiteboard lecture on Tree Traversals for Class 12-A. Click to start in-app video playback.',
      type: 'ACADEMIC_RESOURCE',
      relatedSessionId: sessions[0]._id,
      relatedResourceType: 'video',
      targetTab: 'videos',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 18), // 18 mins ago
    },
    {
      recipientId: users[4]._id,
      senderId: users[2]._id,
      senderName: 'Abhishek Singh (Teacher)',
      senderRole: 'TEACHER',
      title: '📑 New Subject Document: Dynamic Programming Formula Cheatsheet',
      message: 'Teacher Abhishek Singh attached the official DP recurrence relations reference cheatsheet. Click to review in the in-app document viewer.',
      type: 'ACADEMIC_RESOURCE',
      relatedSessionId: sessions[2]._id,
      relatedResourceType: 'document',
      targetTab: 'documents',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 45), // 45 mins ago
    },
    {
      recipientId: users[4]._id,
      senderId: users[3]._id,
      senderName: 'Manas Tiwari (Teacher)',
      senderRole: 'TEACHER',
      title: '📝 New Lecture Notes: High-Throughput Node.js Microservices',
      message: 'Mentor Manas Tiwari posted detailed study notes on Libuv event loop phases and microtasks priority queues.',
      type: 'ACADEMIC_RESOURCE',
      relatedSessionId: sessions[1]._id,
      relatedResourceType: 'notes',
      targetTab: 'notes',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 120), // 2 hours ago
    },
    {
      recipientId: users[4]._id,
      senderId: users[3]._id,
      senderName: 'Manas Tiwari (Teacher)',
      senderRole: 'TEACHER',
      title: '✅ Session Reservation Confirmed: System Architecture',
      message: 'Your mentorship slot with Manas Tiwari on High-Throughput Node.js is confirmed for 11:00 AM UTC.',
      type: 'SESSION_BOOKED',
      relatedSessionId: sessions[1]._id,
      targetTab: 'available',
      isRead: true,
      readAt: new Date(Date.now() - 1000 * 60 * 100),
      createdAt: new Date(Date.now() - 1000 * 60 * 140),
    },

    // Student 2 (Anjali Verma)
    {
      recipientId: users[5]._id,
      senderId: users[2]._id,
      senderName: 'Abhishek Singh (Teacher)',
      senderRole: 'TEACHER',
      title: '📹 New Video Lecture: Tree Traversals & Recursion Demystified',
      message: 'Mentor Abhishek Singh uploaded a 48-min whiteboard lecture on Tree Traversals for Class 12-A.',
      type: 'ACADEMIC_RESOURCE',
      relatedSessionId: sessions[0]._id,
      relatedResourceType: 'video',
      targetTab: 'videos',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 20),
    },
    {
      recipientId: users[5]._id,
      senderId: users[2]._id,
      senderName: 'Abhishek Singh (Teacher)',
      senderRole: 'TEACHER',
      title: '📑 New Subject Document: Dynamic Programming Formula Cheatsheet',
      message: 'Teacher Abhishek Singh attached the official DP recurrence relations reference cheatsheet. Click to view.',
      type: 'ACADEMIC_RESOURCE',
      relatedSessionId: sessions[2]._id,
      relatedResourceType: 'document',
      targetTab: 'documents',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 50),
    },
    {
      recipientId: users[5]._id,
      senderId: users[1]._id,
      senderName: 'Prince Agnihotri (Admin)',
      senderRole: 'ADMIN',
      title: '🎓 Class 12-A Academic Enrollment Confirmed',
      message: 'Welcome to Mentora! Administration has enrolled you in Class 12-A under Delhi Public School (DPS Campus).',
      type: 'ADMIN_UPDATE',
      targetTab: 'available',
      isRead: true,
      readAt: new Date(Date.now() - 1000 * 60 * 200),
      createdAt: new Date(Date.now() - 1000 * 60 * 240),
    },

    // Teacher 1 (Abhishek Singh)
    {
      recipientId: users[2]._id,
      senderId: users[1]._id,
      senderName: 'Prince Agnihotri (Admin)',
      senderRole: 'ADMIN',
      title: '🏛️ Admin Update: Teaching Allocation Confirmed',
      message: 'School Administrator Prince Agnihotri allocated Class 11-A and Class 12-A Web Development teaching modules to your profile.',
      type: 'ADMIN_UPDATE',
      targetTab: 'schedule',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 30),
    },
    {
      recipientId: users[2]._id,
      senderId: users[0]._id,
      senderName: 'Saurabh Agnihotri (Super Admin)',
      senderRole: 'SUPER_ADMIN',
      title: '🏛️ Academic Resource Upload Permissions Verified',
      message: 'Super Admin Council has enabled drag-and-drop lecture recordings (up to 200MB) and document viewer access for your faculty account.',
      type: 'ADMIN_UPDATE',
      targetTab: 'schedule',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 90),
    },

    // Teacher 2 (Manas Tiwari)
    {
      recipientId: users[3]._id,
      senderId: users[1]._id,
      senderName: 'Prince Agnihotri (Admin)',
      senderRole: 'ADMIN',
      title: '🏛️ Admin Update: Faculty Curriculum Assigned',
      message: 'Admin Prince Agnihotri assigned Data Structures & Algorithms (Class 10-B, Class 12-A) to your teaching schedule.',
      type: 'ADMIN_UPDATE',
      targetTab: 'schedule',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 40),
    },
    {
      recipientId: users[3]._id,
      senderId: users[4]._id,
      senderName: 'Saurabh Agnihotri (Student)',
      senderRole: 'STUDENT',
      title: '📅 New Session Booking: Saurabh Agnihotri',
      message: 'Student Saurabh Agnihotri booked your upcoming slot: System Architecture & Microservices for 11:00 AM UTC.',
      type: 'SESSION_BOOKED',
      relatedSessionId: sessions[1]._id,
      targetTab: 'schedule',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 140),
    },

    // School Admin (Prince Agnihotri)
    {
      recipientId: users[1]._id,
      senderId: users[0]._id,
      senderName: 'Saurabh Agnihotri (Super Admin)',
      senderRole: 'SUPER_ADMIN',
      title: '🏛️ Organization Authority Verified',
      message: 'Super Admin Council verified your administrative jurisdiction over Delhi Public School (DPS Campus) faculty & students.',
      type: 'ADMIN_UPDATE',
      targetTab: 'teachers',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 60),
    },

    // Super Admin (Saurabh Agnihotri)
    {
      recipientId: users[0]._id,
      senderName: 'System Security Watchdog',
      senderRole: 'SYSTEM',
      title: '🛡️ Platform Telemetry & RBAC Audit',
      message: 'Single-session integrity active, 6 REST API endpoints verified, 4 faculty members registered across 2 organizations.',
      type: 'SYSTEM',
      targetTab: 'activity-logs',
      isRead: false,
      createdAt: new Date(Date.now() - 1000 * 60 * 10),
    },
  ]);

  // 4b. Seed School ERP Academic Structure (ClassSections, Classrooms, 4 Subjects, Allocations, 15 Enrollments)
  const classSections = await ClassSection.create([
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      grade: 'Class 12',
      section: 'A',
      classTeacherId: teachers[0]._id,
      room: 'Block-A 201',
      capacity: 40,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      grade: 'Class 11',
      section: 'A',
      classTeacherId: teachers[1]._id,
      room: 'Block-A 104',
      capacity: 40,
      createdBy: schoolAdminUser._id,
    },
  ]);

  const classrooms = await Classroom.create([
    {
      schoolId: primarySchool._id,
      name: 'Class 12',
      section: 'A',
      academicYear: '2026-2027',
      classTeacherId: teachers[0]._id,
      capacity: 40,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      name: 'Class 11',
      section: 'A',
      academicYear: '2026-2027',
      classTeacherId: teachers[1]._id,
      capacity: 40,
      createdBy: schoolAdminUser._id,
    },
  ]);

  await User.updateMany(
    { _id: { $in: allEnrolledStudents.slice(0, 8).map((s) => s._id) } },
    { classroomId: classrooms[0]._id }
  );
  await User.updateMany(
    { _id: { $in: allEnrolledStudents.slice(8).map((s) => s._id) } },
    { classroomId: classrooms[1]._id }
  );

  const subjects = await Subject.create([
    {
      schoolId: primarySchool._id,
      name: 'Full Stack Web Development',
      code: 'CS401',
      department: 'Computer Science',
      classroomId: classrooms[0]._id,
      teacherId: teachers[0]._id,
      credits: 4,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      name: 'Data Structures & Algorithms',
      code: 'CS302',
      department: 'Computer Science',
      classroomId: classrooms[0]._id,
      teacherId: teachers[1]._id,
      credits: 4,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      name: 'Cloud & System Architecture',
      code: 'CS405',
      department: 'Computer Science',
      classroomId: classrooms[0]._id,
      teacherId: teachers[2]._id,
      credits: 4,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      name: 'Applied Discrete Mathematics',
      code: 'MA301',
      department: 'Mathematics',
      classroomId: classrooms[1]._id,
      teacherId: teachers[1]._id,
      credits: 4,
      createdBy: schoolAdminUser._id,
    },
  ]);

  await SubjectAllocation.create([
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      classSectionId: classSections[0]._id,
      subjectId: subjects[0]._id,
      teacherId: teachers[0]._id,
      weeklyPeriods: 6,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      classSectionId: classSections[0]._id,
      subjectId: subjects[1]._id,
      teacherId: teachers[1]._id,
      weeklyPeriods: 5,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      classSectionId: classSections[0]._id,
      subjectId: subjects[2]._id,
      teacherId: teachers[2]._id,
      weeklyPeriods: 4,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      classSectionId: classSections[1]._id,
      subjectId: subjects[1]._id,
      teacherId: teachers[1]._id,
      weeklyPeriods: 5,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      classSectionId: classSections[1]._id,
      subjectId: subjects[3]._id,
      teacherId: teachers[1]._id,
      weeklyPeriods: 5,
      createdBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      academicYearId: activeAcademicYear._id,
      classSectionId: classSections[1]._id,
      subjectId: subjects[0]._id,
      teacherId: teachers[0]._id,
      weeklyPeriods: 4,
      createdBy: schoolAdminUser._id,
    },
  ]);

  await Enrollment.create(
    allEnrolledStudents.map((student, idx) => {
      const isSection12A = idx < 8;
      const targetSection = isSection12A ? classSections[0] : classSections[1];
      const rollNum = isSection12A ? idx + 1 : idx - 7;
      return {
        schoolId: primarySchool._id,
        academicYearId: activeAcademicYear._id,
        classSectionId: targetSection._id,
        studentId: student._id,
        rollNo: String(rollNum).padStart(2, '0'),
        admissionNo: `DPS2026-${String(idx + 1).padStart(3, '0')}`,
        parentIds: idx < 3 ? [parentUser._id] : [],
        status: 'ACTIVE',
        createdBy: schoolAdminUser._id,
      };
    })
  );

  await Attendance.create([
    {
      schoolId: primarySchool._id,
      studentId: studentUser1._id,
      classroomId: classrooms[0]._id,
      subjectId: subjects[0]._id,
      date: today,
      status: ATTENDANCE_STATUS.PRESENT,
      remarks: 'Active participation',
      markedBy: teacherUser1._id,
    },
    {
      schoolId: primarySchool._id,
      studentId: studentUser2._id,
      classroomId: classrooms[0]._id,
      subjectId: subjects[0]._id,
      date: today,
      status: ATTENDANCE_STATUS.PRESENT,
      remarks: 'On time',
      markedBy: teacherUser1._id,
    },
  ]);

  await Grade.create([
    {
      schoolId: primarySchool._id,
      studentId: studentUser1._id,
      subjectId: subjects[0]._id,
      classroomId: classrooms[0]._id,
      title: 'Midterm Node.js Architecture Exam',
      assessmentType: 'EXAM',
      score: 92,
      maxScore: 100,
      letterGrade: 'A+',
      remarks: 'Excellent API & aggregation design',
      term: 'Term 1 (2026-27)',
      gradedBy: teacherUser1._id,
    },
    {
      schoolId: primarySchool._id,
      studentId: studentUser2._id,
      subjectId: subjects[1]._id,
      classroomId: classrooms[0]._id,
      title: 'Dynamic Programming Quiz',
      assessmentType: 'QUIZ',
      score: 44,
      maxScore: 50,
      letterGrade: 'A',
      remarks: 'Strong recurrence derivation',
      term: 'Term 1 (2026-27)',
      gradedBy: teacherUser2._id,
    },
  ]);

  await FeeInvoice.create([
    {
      schoolId: primarySchool._id,
      studentId: studentUser1._id,
      title: 'Term 1 Tuition Fee (2026-27)',
      category: 'TUITION',
      amount: 18500,
      dueDate: new Date(Date.now() + 14 * 86400 * 1000),
      status: FEE_STATUS.PAID,
      paidAt: new Date(Date.now() - 2 * 86400 * 1000),
      paymentReference: 'TXN-DPS-2026-101',
      issuedBy: schoolAdminUser._id,
    },
    {
      schoolId: primarySchool._id,
      studentId: studentUser2._id,
      title: 'Term 1 Tuition Fee (2026-27)',
      category: 'TUITION',
      amount: 18500,
      dueDate: new Date(Date.now() + 10 * 86400 * 1000),
      status: FEE_STATUS.PENDING,
      issuedBy: schoolAdminUser._id,
    },
  ]);

  await Announcement.create([
    {
      schoolId: primarySchool._id,
      title: 'Term 1 Parent-Teacher Review Schedule',
      content: 'Parents and students of Class 12-A can review attendance and midterm grades directly from the Parent and Student portals this Friday.',
      priority: 'IMPORTANT',
      targetRoles: [ROLES.PRINCIPAL, ROLES.ADMIN, ROLES.TEACHER, ROLES.STUDENT, ROLES.PARENT],
      authorId: principalUser._id,
      authorName: principalUser.fullName,
      authorRole: ROLES.PRINCIPAL,
    },
  ]);

  await Session.updateMany({}, { schoolId: primarySchool._id });
  await Notification.updateMany({}, { schoolId: primarySchool._id });

  return {
    success: true,
    message: 'Database seeded successfully with School, Principal, Admin, Teachers, Students, Parent, ERP Modules, and Sessions!',
    counts: {
      schools: 1,
      superAdmins: 1,
      principals: 1,
      admins: 1,
      parents: 1,
      teachers: teachers.length,
      users: users.length,
      sessions: sessions.length,
    },
    demoAccounts: [
      { name: 'Saurabh Agnihotri (Super Admin)', role: 'SUPER_ADMIN', email: 'superadmin@gmail.com', organization: 'Mentora Central Education Council' },
      { name: 'Dr. Meera Kulkarni (Principal)', role: 'PRINCIPAL', email: 'principal@dps.edu', organization: schoolOrg },
      { name: 'Prince Agnihotri (School Admin)', role: 'ADMIN', email: 'prince.agnihotri@example.com', organization: schoolOrg },
      { name: 'Abhishek Singh', role: 'TEACHER', email: 'abhishek.singh@example.com', organization: schoolOrg },
      { name: 'Manas Tiwari', role: 'TEACHER', email: 'manas.tiwari@example.com', organization: schoolOrg },
      { name: 'Saurabh Agnihotri', role: 'STUDENT', email: 'saurabh.agnihotri@example.com', organization: schoolOrg },
      { name: 'Anjali Verma', role: 'STUDENT', email: 'anjali.verma@example.com', organization: schoolOrg },
      { name: 'Rajesh Agnihotri (Parent)', role: 'PARENT', email: 'parent.agnihotri@example.com', organization: schoolOrg },
    ],
    credentialsSummary: 'Super Admin: superadmin@gmail.com / #*Saurabh8737@ | Principal/Admin/Teacher/Student/Parent: Password@123',
  };
};
