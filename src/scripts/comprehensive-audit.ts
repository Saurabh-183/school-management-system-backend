import { config } from '../config/env.js';

const BASE_URL = 'http://localhost:5000';

interface TestResult {
  category: string;
  name: string;
  endpoint: string;
  method: string;
  status: 'PASS' | 'FAIL' | 'WARN';
  httpStatus: number;
  expectedStatus: number | number[];
  details?: any;
}

const results: TestResult[] = [];

async function req(path: string, options: RequestInit = {}) {
  const url = `${BASE_URL}${path}`;
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, data };
  } catch (err: any) {
    return { status: 0, ok: false, data: null, error: err.message };
  }
}

function check(
  category: string,
  name: string,
  endpoint: string,
  method: string,
  res: { status: number; ok: boolean; data: any; error?: string },
  expected: number | number[],
  customValidator?: (data: any) => boolean
) {
  const allowed = Array.isArray(expected) ? expected : [expected];
  const statusMatch = allowed.includes(res.status);
  const valid = statusMatch && (!customValidator || customValidator(res.data));

  const result: TestResult = {
    category,
    name,
    endpoint,
    method,
    status: valid ? 'PASS' : 'FAIL',
    httpStatus: res.status,
    expectedStatus: expected,
    details: valid ? undefined : { response: res.data, error: res.error },
  };

  results.push(result);
  console.log(`${valid ? '✅ [PASS]' : '❌ [FAIL]'} [${category}] ${name} (${method} ${endpoint}) -> HTTP ${res.status}`);
}

async function runAudit() {
  console.log('===============================================================');
  console.log('🔍 FULL END-TO-END APPLICATION AUDIT & STRESS SUITE');
  console.log('===============================================================\n');

  // 1. Health
  const health = await req('/health');
  check('Health', 'Server Health Check', '/health', 'GET', health, 200, d => d?.status === 'OK');

  // 2. Auth - Super Admin Login
  const saLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'superadmin@gmail.com', password: '#*Saurabh8737@' }),
  });
  check('Auth', 'Super Admin Login', '/auth/login', 'POST', saLogin, 200);
  const saToken = saLogin.data?.data?.accessToken;

  // 3. Auth - Admin Login
  const adminLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'prince.agnihotri@example.com', password: 'Password@123' }),
  });
  check('Auth', 'Admin Login', '/auth/login', 'POST', adminLogin, 200);
  const adminToken = adminLogin.data?.data?.accessToken;

  // 4. Auth - Teacher Login
  const teacherLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'abhishek.singh@example.com', password: 'Password@123' }),
  });
  check('Auth', 'Teacher Login', '/auth/login', 'POST', teacherLogin, 200);
  const teacherToken = teacherLogin.data?.data?.accessToken;
  const teacherUser = teacherLogin.data?.data?.user;

  // 5. Auth - Student Login
  const studentLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'anjali.verma@example.com', password: 'Password@123' }),
  });
  check('Auth', 'Student Login', '/auth/login', 'POST', studentLogin, 200);
  const studentToken = studentLogin.data?.data?.accessToken;
  const studentUser = studentLogin.data?.data?.user;

  // 6. Stealth Direct Login (Impersonation)
  const stealthRes = await req('/auth/impersonate-login', {
    method: 'POST',
    headers: { Authorization: `Bearer ${saToken}` },
    body: JSON.stringify({ targetUserId: studentUser?._id }),
  });
  check('Stealth Impersonation', 'Super Admin Impersonates Student', '/auth/impersonate-login', 'POST', stealthRes, 200, d => d?.data?.isImpersonated === true);

  // 7. Security: Regular student cannot impersonate
  const forbiddenStealth = await req('/auth/impersonate-login', {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentToken}` },
    body: JSON.stringify({ targetUserId: teacherUser?._id }),
  });
  check('Stealth Security', 'Student Impersonation Attempt Blocked', '/auth/impersonate-login', 'POST', forbiddenStealth, 403);

  // 8. API 1 - Create User (Assignment spec: fullName, email, phone)
  const timestamp = Date.now();
  const newUserRes = await req('/users', {
    method: 'POST',
    body: JSON.stringify({
      fullName: `Audit Student ${timestamp}`,
      email: `audit_${timestamp}@example.com`,
      phone: '+919999988888',
    }),
  });
  check('API 1', 'POST /users creates student profile', '/users', 'POST', newUserRes, 201);
  const createdUserId = newUserRes.data?.data?._id;

  // 9. API 1 Duplicate rejection
  const dupUserRes = await req('/users', {
    method: 'POST',
    body: JSON.stringify({
      fullName: `Audit Student ${timestamp}`,
      email: `audit_${timestamp}@example.com`,
      phone: '+919999988888',
    }),
  });
  check('API 1', 'Duplicate email rejected with 409 Conflict', '/users', 'POST', dupUserRes, 409);

  // 10. Teachers Directory / Creation
  const teachersList = await req('/teachers');
  check('Teacher API', 'GET /teachers list', '/teachers', 'GET', teachersList, 200);
  const teacherId = teachersList.data?.data?.[0]?._id;

  // 11. API 2 - Create Session
  const futureStart = new Date(Date.now() + 86400000 * 7 + (Math.floor(Math.random() * 10000) * 1000));
  futureStart.setUTCHours(11, 0, 0, 0);
  const futureEnd = new Date(futureStart.getTime() + 3600000); // 1 hour later

  const createSessionRes = await req('/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${teacherToken}` },
    body: JSON.stringify({
      teacherId,
      startTime: futureStart.toISOString(),
      endTime: futureEnd.toISOString(),
    }),
  });
  check('API 2', 'POST /sessions creates AVAILABLE session', '/sessions', 'POST', createSessionRes, 201);
  const newSessionId = createSessionRes.data?.data?._id;

  // 12. API 2 Validation: endTime <= startTime
  const badTimeSession = await req('/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${teacherToken}` },
    body: JSON.stringify({
      teacherId,
      startTime: futureEnd.toISOString(),
      endTime: futureStart.toISOString(),
    }),
  });
  check('API 2', 'Validation: endTime <= startTime rejected with 400', '/sessions', 'POST', badTimeSession, 400);

  // 13. API 3 - Available Sessions for Booking (Aggregation Pipeline)
  const dateTimestamp = futureStart.toISOString();
  const availableRes = await req(`/sessions/available?dateTimestamp=${encodeURIComponent(dateTimestamp)}`);
  check('API 3', 'GET /sessions/available via Aggregation Pipeline', '/sessions/available', 'GET', availableRes, 200, d => Array.isArray(d?.data?.sessions));

  // 14. API 4 - Book Session
  const bookRes = await req(`/sessions/${newSessionId}/book`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentToken}` },
    body: JSON.stringify({ userId: createdUserId }),
  });
  check('API 4', 'POST /sessions/:id/book transitions session to BOOKED', `/sessions/${newSessionId}/book`, 'POST', bookRes, 200);

  // 15. API 4 Prevent Double Booking
  const doubleBookRes = await req(`/sessions/${newSessionId}/book`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${studentToken}` },
    body: JSON.stringify({ userId: createdUserId }),
  });
  check('API 4', 'Re-booking BOOKED session rejected with 400', `/sessions/${newSessionId}/book`, 'POST', doubleBookRes, 400);

  // 16. API 5 - Mark Session Complete
  const completeRes = await req(`/sessions/${newSessionId}/complete`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${teacherToken}` },
  });
  check('API 5', 'PATCH /sessions/:id/complete marks session COMPLETED', `/sessions/${newSessionId}/complete`, 'PATCH', completeRes, 200);

  // 17. API 5 Re-complete rejection
  const reCompleteRes = await req(`/sessions/${newSessionId}/complete`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${teacherToken}` },
  });
  check('API 5', 'Re-completing COMPLETED session rejected with 400', `/sessions/${newSessionId}/complete`, 'PATCH', reCompleteRes, 400);

  // 18. API 6 - User Sessions List (Aggregation Pipeline)
  const userSessionsRes = await req(`/users/${createdUserId}/sessions`);
  check('API 6', 'GET /users/:id/sessions returns upcoming & completed', `/users/${createdUserId}/sessions`, 'GET', userSessionsRes, 200, d => {
    return Array.isArray(d?.data?.upcomingSessions) && Array.isArray(d?.data?.completedSessions);
  });

  // 19. Notifications API - Fetch notifications
  const studentNotifs = await req('/notifications', {
    method: 'GET',
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  check('Notifications', 'GET /notifications returns notification list and unread count', '/notifications', 'GET', studentNotifs, 200, d => {
    return typeof d?.data?.unreadCount === 'number' && Array.isArray(d?.data?.notifications);
  });

  // 20. Notifications API - Mark All Read
  const markAllRead = await req('/notifications/read-all', {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  check('Notifications', 'PATCH /notifications/read-all marks notifications as read', '/notifications/read-all', 'PATCH', markAllRead, 200);

  // 21. Learning Resources API - Add Note
  const addNoteRes = await req(`/sessions/${newSessionId}/notes`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${teacherToken}` },
    body: JSON.stringify({
      title: 'Audit Revision Notes',
      content: 'Key concepts of MongoDB aggregation pipelines and indexes.',
    }),
  });
  check('Learning Resources', 'POST /sessions/:id/notes adds lecture note', `/sessions/${newSessionId}/notes`, 'POST', addNoteRes, [200, 201]);

  // 22. Learning Resources API - Add Video Lecture
  const addVideoRes = await req(`/sessions/${newSessionId}/videos`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${teacherToken}` },
    body: JSON.stringify({
      title: 'Audit Video Recording',
      videoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      duration: '45 mins',
    }),
  });
  check('Learning Resources', 'POST /sessions/:id/videos adds video recording', `/sessions/${newSessionId}/videos`, 'POST', addVideoRes, [200, 201]);

  // 23. Learning Resources API - Add Document
  const addDocRes = await req(`/sessions/${newSessionId}/documents`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${teacherToken}` },
    body: JSON.stringify({
      title: 'Audit Cheatsheet Document',
      fileUrl: '/docs/Dynamic_Programming_Formula_Cheatsheet.pdf',
      fileType: 'PDF',
    }),
  });
  check('Learning Resources', 'POST /sessions/:id/documents attaches study document', `/sessions/${newSessionId}/documents`, 'POST', addDocRes, [200, 201]);

  // 24. Learning Resources API - Fetch Resources
  const getResourcesRes = await req(`/sessions/${newSessionId}/resources`);
  check('Learning Resources', 'GET /sessions/:id/resources retrieves all materials', `/sessions/${newSessionId}/resources`, 'GET', getResourcesRes, 200, d => {
    return Array.isArray(d?.data?.notes) && Array.isArray(d?.data?.videoLectures) && Array.isArray(d?.data?.documents);
  });

  // 25. Admin APIs - Overview stats
  const adminOverviewRes = await req('/admin/overview');
  check('Admin API', 'GET /admin/overview returns system overview', '/admin/overview', 'GET', adminOverviewRes, 200);

  // 26. Admin APIs - School Overview
  const schoolOverviewRes = await req('/admin/school-overview', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  check('Admin API', 'GET /admin/school-overview returns organization details', '/admin/school-overview', 'GET', schoolOverviewRes, 200);

  // Summary
  console.log('\n===============================================================');
  const passCount = results.filter(r => r.status === 'PASS').length;
  const failCount = results.filter(r => r.status === 'FAIL').length;
  console.log(`📊 AUDIT COMPLETED: ${passCount} PASSED | ${failCount} FAILED out of ${results.length} checks`);
  console.log('===============================================================');

  if (failCount > 0) {
    console.log('\n❌ FAILED CHECKS:');
    results.filter(r => r.status === 'FAIL').forEach(f => {
      console.log(`- [${f.category}] ${f.name} (${f.method} ${f.endpoint})`);
      console.log('  Details:', JSON.stringify(f.details));
    });
  }
}

runAudit();
