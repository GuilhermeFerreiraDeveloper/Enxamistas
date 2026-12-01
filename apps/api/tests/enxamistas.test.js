const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const argon2 = require('argon2');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHmac } = require('node:crypto');

const shared = require('@enxamistas/shared');
const { prisma } = require('../dist/lib/prisma.js');
const { AuthService } = require('../dist/services/auth.service.js');
const { GoogleAuthService } = require('../dist/services/google-auth.service.js');
const { AdminService } = require('../dist/services/admin.service.js');
const { AcademicService } = require('../dist/services/academic.service.js');
const { EventService } = require('../dist/services/event.service.js');
const { ChatService } = require('../dist/services/chat.service.js');
const { StorageService, storageService } = require('../dist/services/storage.service.js');
const { CinematicService, extractYoutubeId } = require('../dist/services/cinematic.service.js');
const { InstitutionalService } = require('../dist/services/institutional.service.js');
const { ProfileService } = require('../dist/services/profile.service.js');
const { AstrologyService } = require('../dist/services/astrology.service.js');
const { roleMiddleware, permissionMiddleware } = require('../dist/middlewares/role.middleware.js');
const { rateLimit } = require('../dist/middlewares/rateLimit.middleware.js');
const { authMiddleware } = require('../dist/middlewares/auth.middleware.js');
const { csrfMiddleware } = require('../dist/middlewares/csrf.middleware.js');
const { env } = require('../dist/config/env.js');
const jwt = require('jsonwebtoken');
const { parseCookies } = require('../dist/socket/socket.js');
const { isPrivateProofKey } = require('../dist/routes/upload.routes.js');

describe('Enxamistas Critical Suite', () => {
  const authService = new AuthService();
  const adminService = new AdminService();
  const academicService = new AcademicService();
  const eventService = new EventService();
  const chatService = new ChatService();
  const institutionalService = new InstitutionalService();

  beforeEach(() => {
    prisma.auditLog.create = async () => ({ id: 'audit-1' });
    prisma.notification.create = async () => ({ id: 'notif-1' });
    prisma.notificationPreference.findUnique = async () => null;
    prisma.profile.findMany = async () => [];
    prisma.achievement.findUnique = async () => null;
  });

  it('Shared Zod schemas enforce mandatory mainCourseId and guestbook limit', () => {
    assert.throws(() =>
      shared.registerSchema.parse({
        name: 'John',
        passport: '101',
        password: 'password123',
        mainCourseId: '',
      })
    );

    assert.throws(() =>
      shared.guestbookSchema.parse({
        content: 'a'.repeat(401),
      })
    );

    const valid = shared.registerSchema.parse({
      name: 'John Maverick',
      passport: '101',
      password: 'password123',
      dateOfBirth: '1995-08-25',
      mainCourseId: 'course-1',
    });
    assert.equal(valid.passport, '101');
    assert.equal(shared.getZodiacSignFromDate('1995-08-25'), 'Virgem');
    assert.equal(shared.getZodiacSignFromDate('2000-01-19'), 'Capricórnio');
    assert.equal(shared.getZodiacSignFromDate('2000-01-20'), 'Aquário');
    assert.equal(shared.getZodiacSignFromDate('2000-02-30'), null);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    assert.throws(() => shared.registerSchema.parse({ ...valid, dateOfBirth: tomorrow }));
    assert.throws(() => shared.updateProfileSchema.parse({ avatar: 'javascript:alert(1)' }));
    assert.throws(() => shared.postSchema.parse({ content: 'post', media: [{ url: 'data:text/html,hi', type: 'VIDEO' }] }));
    assert.throws(() => shared.materialSchema.parse({ title: 'Link', url: 'javascript:alert(1)', type: 'LINK' }));

    const publicProfile = shared.updateProfileSchema.parse({
      nickname: 'Abelha Neon',
      age: 24,
      zodiac: 'Leão',
      banner: 'uploads/profile/123e4567-e89b-12d3-a456-426614174000/123e4567-e89b-12d3-a456-426614174001.webp',
      favoriteFilm: 'Filme favorito',
      personalQuote: 'Cooperação sempre.',
      socialLinks: 'https://example.com/profile',
      formationArea: 'Comunicação',
      honors: 'Título da comunidade',
    });
    assert.equal(publicProfile.nickname, 'Abelha Neon');
    assert.equal(Object.prototype.hasOwnProperty.call(publicProfile, 'dateOfBirth'), false);
    assert.equal(shared.updateProfileSchema.parse({ dateOfBirth: '1990-04-25' }).dateOfBirth, '1990-04-25');
    assert.throws(() => shared.updateProfileSchema.parse({ dateOfBirth: '1990-02-30' }));
    assert.throws(() => shared.updateProfileSchema.parse({ age: 150 }));
    assert.throws(() => shared.updateProfileSchema.parse({ banner: 'uploads/profile/other/image.png' }));
  });

  it('Members can update their private birth date and zodiac while other-profile responses omit the date', async () => {
    const profileService = new ProfileService();
    const originals = {
      findUnique: prisma.profile.findUnique,
      findFirst: prisma.profile.findFirst,
      update: prisma.profile.update,
    };
    let updateArgs;
    prisma.profile.findUnique = async () => ({
      id: 'profile-self',
      avatar: null,
      banner: null,
      dateOfBirth: new Date('1995-08-25T00:00:00.000Z'),
    });
    prisma.profile.update = async (args) => { updateArgs = args; return args.data; };
    prisma.profile.findFirst = async () => ({
      id: 'profile-other',
      dateOfBirth: new Date('1990-04-25T00:00:00.000Z'),
      birthTime: '08:30',
      birthPlace: 'Lisbon, Lisboa, Portugal',
      birthLatitude: 38.7223,
      birthLongitude: -9.1393,
      birthTimezone: 'Europe/Lisbon',
      showAstrologyPublic: true,
      astrologyChart: { sunSign: 'Touro', placements: [] },
      avatar: null,
      banner: null,
      user: { passport: 'private-passport', role: shared.UserRole.ABELHA_OPERARIA },
    });

    try {
      const input = shared.updateProfileSchema.parse({ dateOfBirth: '1990-04-25' });
      await profileService.updateProfile('user-self', input);
      assert.equal(updateArgs.data.dateOfBirth.toISOString(), '1990-04-25T00:00:00.000Z');
      assert.equal(updateArgs.data.zodiac, 'Touro');

      const otherProfile = await profileService.getProfileByPassport('other-passport');
      assert.equal(Object.prototype.hasOwnProperty.call(otherProfile, 'dateOfBirth'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(otherProfile, 'birthTime'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(otherProfile, 'birthPlace'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(otherProfile, 'birthLatitude'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(otherProfile, 'birthLongitude'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(otherProfile, 'birthTimezone'), false);
      assert.deepEqual(otherProfile.astrologyChart, { sunSign: 'Touro', placements: [] });
    } finally {
      prisma.profile.findUnique = originals.findUnique;
      prisma.profile.findFirst = originals.findFirst;
      prisma.profile.update = originals.update;
    }
  });

  it('Astrology charts calculate planetary placements and hide the ascendant without a birth time', () => {
    const astrologyService = new AstrologyService();
    const withoutTime = astrologyService.calculateBirthChart({
      dateOfBirth: '1995-08-25',
      birthTime: null,
      latitude: 38.7223,
      longitude: -9.1393,
    });
    const withTime = astrologyService.calculateBirthChart({
      dateOfBirth: '1995-08-25',
      birthTime: '08:30',
      latitude: 38.7223,
      longitude: -9.1393,
    });

    assert.equal(withoutTime.chart.sunSign, 'Virgem');
    assert.equal(withoutTime.chart.timeKnown, false);
    assert.equal(withoutTime.chart.risingSign, null);
    assert.equal(withoutTime.chart.houseSystem, null);
    assert.equal(withoutTime.chart.placements.length, 10);
    assert.equal(withTime.chart.timeKnown, true);
    assert.ok(withTime.chart.risingSign);
    assert.equal(withTime.chart.placements.length, 10);
  });

  it('Public member directory exposes profile fields but not passport identifiers', async () => {
    const profileService = new ProfileService();
    const originalTransaction = prisma.$transaction;
    const originalFindMany = prisma.profile.findMany;
    const originalCount = prisma.profile.count;
    prisma.$transaction = async (queries) => Promise.all(queries);
    prisma.profile.findMany = async () => [{
      id: 'profile-public-1',
      name: 'Alex Member',
      avatar: null,
      banner: null,
      nickname: 'Bee',
      age: 25,
      dateOfBirth: new Date('2000-05-01T00:00:00.000Z'),
      zodiac: 'Touro',
      showAstrologyPublic: false,
      astrologyChart: { sunSign: 'Touro', placements: [] },
      bio: 'A member bio',
      description: null,
      favoriteMusic: 'Jazz',
      favoriteFilm: 'Film',
      personalQuote: 'Together.',
      socialLinks: null,
      formationArea: 'Arts',
      honors: null,
      musicGenre: null,
      interests: null,
      joinDate: new Date('2024-01-01T00:00:00.000Z'),
      user: { role: shared.UserRole.ABELHA_OPERARIA, passport: 'private-passport' },
      mainCourse: { id: 'course-1', name: 'Communication' },
      medals: [],
    }];
    prisma.profile.count = async ({ where }) =>
      where.user.role.in.includes(shared.UserRole.ABELHA_OPERARIA) ? 1 : 0;

    try {
      const result = await profileService.getPublicMembers({ page: '1', limit: '24' });
      assert.equal(result.total, 1);
      assert.equal(result.items[0].nickname, 'Bee');
      assert.equal(result.items[0].role, shared.UserRole.ABELHA_OPERARIA);
      assert.equal(Object.prototype.hasOwnProperty.call(result.items[0], 'passport'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(result.items[0], 'dateOfBirth'), false);
      assert.equal(Object.prototype.hasOwnProperty.call(result.items[0], 'showAstrologyPublic'), false);
      assert.equal(result.items[0].astrologyChart, null);
      assert.equal(JSON.stringify(result.items).includes('private-passport'), false);
    } finally {
      prisma.$transaction = originalTransaction;
      prisma.profile.findMany = originalFindMany;
      prisma.profile.count = originalCount;
    }
  });

  it('Public directory shows Staff Zangão as an ordinary member in public rank order', async () => {
    const profileService = new ProfileService();
    const originalTransaction = prisma.$transaction;
    const originalFindMany = prisma.profile.findMany;
    const originalCount = prisma.profile.count;
    const makeProfile = (id, name, role) => ({
      id,
      name,
      avatar: null,
      banner: null,
      nickname: null,
      age: null,
      zodiac: null,
      bio: null,
      description: null,
      favoriteMusic: null,
      favoriteFilm: null,
      personalQuote: null,
      socialLinks: null,
      formationArea: null,
      honors: null,
      musicGenre: null,
      interests: null,
      joinDate: new Date('2024-01-01T00:00:00.000Z'),
      user: { role },
      mainCourse: null,
      medals: [],
    });
    prisma.$transaction = async (queries) => Promise.all(queries);
    const profiles = [
      makeProfile('operator', 'Zoe Operaria', shared.UserRole.ABELHA_OPERARIA),
      makeProfile('staff', 'Zangao', shared.UserRole.STAFF_ZANGAO),
      makeProfile('queen', 'Abelha Rainha', shared.UserRole.ABELHA_RAINHA),
    ];
    prisma.profile.findMany = async ({ where }) => profiles
      .filter((profile) => where.user.role.in.includes(profile.user.role))
      .sort((a, b) => a.name.localeCompare(b.name));
    prisma.profile.count = async ({ where }) => profiles
      .filter((profile) => where.user.role.in.includes(profile.user.role)).length;

    try {
      const result = await profileService.getPublicMembers({ page: '1', limit: '24' });
      assert.deepEqual(result.items.map((profile) => profile.id), ['queen', 'staff', 'operator']);
      assert.deepEqual(result.items.map((profile) => profile.role), [
        shared.UserRole.ABELHA_RAINHA,
        shared.UserRole.ABELHA_OPERARIA,
        shared.UserRole.ABELHA_OPERARIA,
      ]);
      assert.equal(JSON.stringify(result.items).includes('STAFF_ZANGAO'), false);
    } finally {
      prisma.$transaction = originalTransaction;
      prisma.profile.findMany = originalFindMany;
      prisma.profile.count = originalCount;
    }
  });

  it('Admin can edit member identity and profile fields with an audit record', async () => {
    const originals = {
      transaction: prisma.$transaction,
      findUser: prisma.user.findUnique,
      updateUser: prisma.user.update,
      profileUpdate: prisma.profile.update,
    };
    let profileUpdate;
    let userUpdate;
    const member = {
      id: 'member-user',
      passport: '101',
      profile: { id: 'member-profile', name: 'Old Name' },
    };
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.user.findUnique = async () => member;
    prisma.user.update = async (args) => { userUpdate = args; return member; };
    prisma.profile.update = async (args) => { profileUpdate = args; return args; };

    try {
      const result = await adminService.updateMember('member-user', {
        name: 'New Member Name',
        passport: '202',
        bio: 'Updated by staff',
        favoriteFilm: '',
      }, 'staff-user', shared.UserRole.STAFF_ZANGAO);
      assert.equal(result.id, 'member-user');
      assert.equal(userUpdate.data.passport, '202');
      assert.equal(profileUpdate.data.name, 'New Member Name');
      assert.equal(profileUpdate.data.bio, 'Updated by staff');
      assert.equal(profileUpdate.data.favoriteFilm, null);
    } finally {
      prisma.$transaction = originals.transaction;
      prisma.user.findUnique = originals.findUser;
      prisma.user.update = originals.updateUser;
      prisma.profile.update = originals.profileUpdate;
    }
  });

  it('Admin can complete a member course and grant its medal without attendance checks', async () => {
    const originals = {
      transaction: prisma.$transaction,
      findProfile: prisma.profile.findUnique,
      findCourse: prisma.course.findUnique,
      enrollmentUpsert: prisma.courseEnrollment.upsert,
      completionUpsert: prisma.courseCompletion.upsert,
      courseMedalUpsert: prisma.courseMedal.upsert,
      medalUpsert: prisma.userMedal.upsert,
    };
    let enrollmentArgs;
    let completionArgs;
    let courseMedalArgs;
    let medalArgs;
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.profile.findUnique = async () => ({ id: 'member-profile', name: 'Member', mainCourseId: null });
    prisma.course.findUnique = async () => ({ id: 'course-1', name: 'Course', medal: null });
    prisma.courseEnrollment.upsert = async (args) => { enrollmentArgs = args; return args; };
    prisma.courseCompletion.upsert = async (args) => { completionArgs = args; return { id: 'completion-1', ...args.update }; };
    prisma.courseMedal.upsert = async (args) => { courseMedalArgs = args; return { id: 'merit-medal' }; };
    prisma.userMedal.upsert = async (args) => { medalArgs = args; return args; };

    try {
      const result = await adminService.completeMemberCourse(
        'member-profile', 'course-1', { notes: 'Approved by admin', emitMedal: true }, 'staff-user', 'staff-profile', shared.UserRole.STAFF_ZANGAO
      );
      assert.equal(result.status, 'APPROVED');
      assert.equal(enrollmentArgs.create.status, 'COMPLETED');
      assert.equal(completionArgs.create.validatedById, 'staff-profile');
      assert.match(courseMedalArgs.create.name, /Mérito em Course/);
      assert.equal(medalArgs.create.medalId, 'merit-medal');
    } finally {
      prisma.$transaction = originals.transaction;
      prisma.profile.findUnique = originals.findProfile;
      prisma.course.findUnique = originals.findCourse;
      prisma.courseEnrollment.upsert = originals.enrollmentUpsert;
      prisma.courseCompletion.upsert = originals.completionUpsert;
      prisma.courseMedal.upsert = originals.courseMedalUpsert;
      prisma.userMedal.upsert = originals.medalUpsert;
    }
  });

  it('Admin can reject a member course, restore active enrollment, and remove its merit medal', async () => {
    const originals = {
      transaction: prisma.$transaction,
      findProfile: prisma.profile.findUnique,
      findCourse: prisma.course.findUnique,
      enrollmentUpdateMany: prisma.courseEnrollment.updateMany,
      completionUpsert: prisma.courseCompletion.upsert,
      medalDeleteMany: prisma.userMedal.deleteMany,
    };
    let enrollmentArgs;
    let completionArgs;
    let medalArgs;
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.profile.findUnique = async () => ({ id: 'member-profile', name: 'Member', mainCourseId: null });
    prisma.course.findUnique = async () => ({ id: 'course-1', name: 'Course', medal: { id: 'course-medal' } });
    prisma.courseEnrollment.updateMany = async (args) => { enrollmentArgs = args; return { count: 1 }; };
    prisma.courseCompletion.upsert = async (args) => { completionArgs = args; return { id: 'completion-1', ...args.update }; };
    prisma.userMedal.deleteMany = async (args) => { medalArgs = args; return { count: 1 }; };

    try {
      await assert.rejects(
        () => adminService.completeMemberCourse('member-profile', 'course-1', { status: 'REJECTED' }, 'staff-user', 'staff-profile', shared.UserRole.STAFF_ZANGAO),
        /motivo da reprovação/
      );
      const result = await adminService.completeMemberCourse(
        'member-profile', 'course-1', { status: 'REJECTED', notes: 'Presença insuficiente' }, 'staff-user', 'staff-profile', shared.UserRole.STAFF_ZANGAO
      );
      assert.equal(result.status, 'REJECTED');
      assert.equal(enrollmentArgs.data.status, 'ACTIVE');
      assert.equal(completionArgs.update.status, 'REJECTED');
      assert.equal(medalArgs.where.medalId, 'course-medal');
    } finally {
      prisma.$transaction = originals.transaction;
      prisma.profile.findUnique = originals.findProfile;
      prisma.course.findUnique = originals.findCourse;
      prisma.courseEnrollment.updateMany = originals.enrollmentUpdateMany;
      prisma.courseCompletion.upsert = originals.completionUpsert;
      prisma.userMedal.deleteMany = originals.medalDeleteMany;
    }
  });

  it('Admin can grant and remove medals from a member profile', async () => {
    const originals = {
      medalFindUnique: prisma.userMedal.findUnique,
      medalCreate: prisma.userMedal.create,
      medalFindFirst: prisma.userMedal.findFirst,
      medalDelete: prisma.userMedal.delete,
    };
    let createArgs;
    let deleteArgs;
    prisma.userMedal.findUnique = async () => null;
    prisma.userMedal.create = async (args) => {
      createArgs = args;
      return { id: 'user-medal-1', ...args.data, medal: { name: 'Mérito', description: 'Mérito' } };
    };
    prisma.userMedal.findFirst = async () => ({ id: 'user-medal-1', medalId: 'medal-1', medal: { name: 'Mérito' } });
    prisma.userMedal.delete = async (args) => { deleteArgs = args; return args; };

    try {
      const memberProfileId = '123e4567-e89b-12d3-a456-426614174001';
      const granted = await adminService.grantMemberMedal(
        memberProfileId,
        { medalId: '123e4567-e89b-12d3-a456-426614174000', reason: 'Grande contribuição' },
        'staff-user',
        'staff-profile',
        shared.UserRole.STAFF_ZANGAO
      );
      assert.equal(granted.id, 'user-medal-1');
      assert.equal(createArgs.data.profileId, memberProfileId);
      assert.equal(createArgs.data.reason, 'Grande contribuição');

      const removed = await adminService.removeMemberMedal(memberProfileId, 'user-medal-1', 'staff-user', shared.UserRole.STAFF_ZANGAO);
      assert.equal(removed.removed, true);
      assert.equal(deleteArgs.where.id, 'user-medal-1');
    } finally {
      prisma.userMedal.findUnique = originals.medalFindUnique;
      prisma.userMedal.create = originals.medalCreate;
      prisma.userMedal.findFirst = originals.medalFindFirst;
      prisma.userMedal.delete = originals.medalDelete;
    }
  });

  it('AuthService blocks duplicate passport and invalid mainCourseId', async () => {
    prisma.user.findUnique = async () => ({ id: 'u1', passport: '101' });
    await assert.rejects(
      () =>
        authService.register({
            name: 'Maverick',
            passport: '101',
            password: 'password123',
            dateOfBirth: '1995-08-25',
            mainCourseId: 'c1',
          }),
          /Passaporte já cadastrado/
    );

    prisma.user.findUnique = async () => null;
    prisma.course.findUnique = async () => null;
    await assert.rejects(
      () =>
        authService.register({
          name: 'Maverick',
          passport: '102',
          password: 'password123',
          dateOfBirth: '1995-08-25',
          mainCourseId: 'non-existent',
        }),
      /Curso principal não encontrado/
    );
  });

  it('AuthService hashes passwords, creates pending applications, and blocks login until approval', async () => {
    let createdPayload = null;
    prisma.user.findUnique = async () => null;
    prisma.course.findUnique = async () => ({ id: 'c1', name: 'Espionagem' });
    prisma.user.create = async (args) => {
      createdPayload = args.data;
      return { id: 'u2', passport: args.data.passport, role: 'CONVIDADO', profile: { id: 'p2' } };
    };

    const result = await authService.register({
      name: 'New Recruit',
      passport: '200',
      password: 'secretPassword',
      dateOfBirth: '1995-08-25',
      mainCourseId: 'c1',
    });

    assert.match(result.message, /aprovação/);
    assert.equal(Object.hasOwn(result, 'token'), false);
    assert.equal(createdPayload.registrationStatus, 'PENDING');
    assert.notEqual(createdPayload.password, 'secretPassword');
    assert.ok(createdPayload.password.startsWith('$argon2'));
    assert.equal(createdPayload.profile.create.dateOfBirth.toISOString(), '1995-08-25T00:00:00.000Z');
    assert.equal(createdPayload.profile.create.zodiac, 'Virgem');
    assert.equal(createdPayload.profile.create.enrollments.create.type, 'MAIN');

    const hash = await argon2.hash('secretPassword');
    prisma.user.findUnique = async () => ({
      id: 'u2',
      passport: '200',
      password: hash,
      registrationStatus: 'PENDING',
      isSuspended: true,
      suspendedReason: 'Conduta inadequada',
    });

    await assert.rejects(
      () => authService.login({ passport: '200', password: 'secretPassword' }),
      (error) => error.code === 'REGISTRATION_PENDING'
    );
    prisma.user.findUnique = async () => ({
      id: 'u2',
      passport: '200',
      password: hash,
      registrationStatus: 'APPROVED',
      isSuspended: true,
      suspendedReason: 'Conduta inadequada',
    });
    await assert.rejects(
      () => authService.login({ passport: '200', password: 'secretPassword' }),
      /Conta suspensa/
    );
  });

  it('Password change verifies the current secret and rotates the JWT session version', async () => {
    const originals = { findUnique: prisma.user.findUnique, update: prisma.user.update };
    const oldHash = await argon2.hash('old-password');
    let updateArgs;
    prisma.user.findUnique = async () => ({ id: 'password-user', password: oldHash, tokenVersion: 4 });
    prisma.user.update = async (args) => { updateArgs = args; return { id: 'password-user', tokenVersion: 5 }; };
    try {
      await assert.rejects(() => authService.changePassword('password-user', 'wrong-password', 'new-password-123'), /Senha atual incorreta/);
      const token = await authService.changePassword('password-user', 'old-password', 'new-password-123');
      assert.equal(updateArgs.data.tokenVersion.increment, 1);
      assert.equal(await argon2.verify(updateArgs.data.password, 'new-password-123'), true);
      assert.equal(jwt.verify(token, env.JWT_SECRET).tokenVersion, 5);
    } finally {
      prisma.user.findUnique = originals.findUnique;
      prisma.user.update = originals.update;
    }
  });

  it('RBAC middleware blocks CONVIDADO from leadership routes and AdminService blocks self-role alteration', async () => {
    const middleware = roleMiddleware(shared.UserRole.ABELHA_PRINCESA);
    let statusCode = 200;
    let passed = false;

    middleware(
      { user: { id: 'u1', role: shared.UserRole.CONVIDADO } },
      {
        status(code) {
          statusCode = code;
          return { json() {} };
        },
      },
      () => {
        passed = true;
      }
    );

    assert.equal(passed, false);
    assert.equal(statusCode, 403);

    await assert.rejects(
      () =>
        adminService.changeUserRole(
          'u1',
          { role: shared.UserRole.STAFF_ZANGAO },
          'u1',
          shared.UserRole.ABELHA_RAINHA
        ),
      /próprio cargo/
    );
  });

  it('Uses database RBAC when roles are seeded and rate-limits logins by passport across IPs', async () => {
    const originals = {
      roleFind: prisma.role.findUnique,
      permissionFind: prisma.rolePermission.findFirst,
      roleCount: prisma.role.count,
    };
    prisma.role.findUnique = async () => ({ id: 'seeded-role' });
    prisma.rolePermission.findFirst = async () => null;
    prisma.role.count = async () => 1;
    let deniedStatus = null;
    let passed = false;
    try {
      await permissionMiddleware('radio.manage', shared.UserRole.ABELHA_PRINCESA)(
        { user: { id: 'role-user', role: shared.UserRole.ABELHA_RAINHA, permissions: [] } },
        { status(code) { deniedStatus = code; return { json() {} }; } },
        () => { passed = true; }
      );
      assert.equal(deniedStatus, 403);
      assert.equal(passed, false);

      const limiter = rateLimit({ windowMs: 60_000, max: 1, keyPrefix: 'test_passport', passportField: 'passport' });
      let firstPassed = false;
      limiter({ ip: '192.0.2.1', body: { passport: '12345' }, socket: {} }, { status() { return this; }, json() {} }, () => { firstPassed = true; });
      assert.equal(firstPassed, true);
      let limitedStatus = null;
      limiter({ ip: '198.51.100.2', body: { passport: '12345' }, socket: {} }, { setHeader() {}, status(code) { limitedStatus = code; return this; }, json() {} }, () => {});
      assert.equal(limitedStatus, 429);
    } finally {
      prisma.role.findUnique = originals.roleFind;
      prisma.rolePermission.findFirst = originals.permissionFind;
      prisma.role.count = originals.roleCount;
    }
  });

  it('AcademicService enforces proof privacy, rejection reason, and prevents duplicate medals', async () => {
    let capturedWhere = null;
    prisma.classSession.findMany = async (args) => {
      capturedWhere = args.include.proofs.where;
      return [];
    };

    await academicService.getSessions('c1', 'prof-1', shared.UserRole.CONVIDADO);
    assert.deepEqual(capturedWhere, { profileId: 'prof-1' });

    await academicService.getSessions('c1', 'prof-admin', shared.UserRole.ABELHA_PRINCESA);
    assert.equal(capturedWhere, undefined);

    await assert.rejects(
      () => academicService.validateProof('proof-1', 'REJECTED', '', 'rev-1', 'u-rev'),
      /motivo/
    );

    prisma.course.findUnique = async () => ({ id: 'c1', name: 'Dança', requiredAttendance: 2, medal: { id: 'm1' } });
    prisma.courseEnrollment.findUnique = async () => ({ id: 'en1', status: 'ACTIVE' });
    prisma.lessonProof.count = async () => 1;

    await assert.rejects(
      () => academicService.completeCourse('c1', 'prof-1', 'APPROVED', '', true, 'rev-1', 'u-rev'),
      /presença\(s\) validada\(s\)/
    );
  });

  it('EventService blocks duplicate RSVP, capacity overflow, and cancelled events', async () => {
    prisma.$transaction = async (fn) => fn(prisma);

    prisma.event.findUnique = async () => ({ id: 'e1', status: 'CANCELLED', limit: 10 });
    prisma.eventAttendee.findUnique = async () => null;
    await assert.rejects(() => eventService.rsvp('e1', 'p1', 'CONFIRMED'), /cancelado/);

    prisma.event.findUnique = async () => ({ id: 'e1', status: 'SCHEDULED', limit: 1 });
    prisma.eventAttendee.findUnique = async () => ({ id: 'r1', status: 'CONFIRMED' });
    await assert.rejects(() => eventService.rsvp('e1', 'p1', 'CONFIRMED'), /já está confirmada/);

    prisma.eventAttendee.findUnique = async () => null;
    prisma.eventAttendee.count = async () => 1;
    await assert.rejects(() => eventService.rsvp('e1', 'p2', 'CONFIRMED'), /Limite de participantes/);
  });

  it('ChatService prevents IDOR cross-access for non-participants', async () => {
    prisma.conversationMember.findUnique = async () => null;
    await assert.rejects(() => chatService.getMessages('conv-secret', 'intruder-profile'), /não tem acesso/);
    await assert.rejects(
      () => chatService.sendMessage('conv-secret', 'intruder-profile', { content: 'hi' }),
      /não tem acesso/
    );
  });

  it('StorageService validates file types/magic bytes and reports clearly when S3 is unconfigured', async () => {
    const storage = new StorageService();
    assert.throws(
      () => storage.validateFile('proofs', 'text/plain', Buffer.from('not-an-image')),
      /Tipo de arquivo não permitido/
    );
    assert.throws(
      () => storage.validateFile('proofs', 'image/png', Buffer.from('fake-png-bytes')),
      /PNG válido/
    );
    const validAudioSignatures = [
      ['feed', 'image/webp', Buffer.from('RIFF0000WEBP')],
      ['feed', 'image/gif', Buffer.from('GIF89a')],
      ['audios', 'audio/mpeg', Buffer.from('ID3\u0004\u0000\u0000')],
      ['audios', 'audio/ogg', Buffer.from('OggSdata')],
      ['audios', 'audio/wav', Buffer.from('RIFF0000WAVE')],
      ['audios', 'audio/mp4', Buffer.from('0000ftyp')],
      ['audios', 'audio/aac', Buffer.from([0xff, 0xf1, 0x50, 0x80])],
    ];
    for (const [scope, type, buffer] of validAudioSignatures) storage.validateFile(scope, type, buffer);
    for (const [scope, type] of validAudioSignatures) {
      const invalid = Buffer.from('not-a-valid-file-signature');
      assert.throws(() => storage.validateFile(scope, type, invalid), /válido/);
    }

    await assert.rejects(
      () =>
        storage.uploadBuffer({
          scope: 'proofs',
          mimeType: 'image/png',
          buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          ownerId: 'p1',
        }),
      /Armazenamento externo S3 não configurado/
    );
  });

  it('StorageService stores radio files in the S3-compatible musicas prefix', async () => {
    const storage = new StorageService();
    const commands = [];
    const originalIsConfigured = storage.isConfigured;
    storage.isConfigured = () => true;
    storage.s3Client = {
      send: async (command) => {
        commands.push(command);
        if (command.constructor.name === 'HeadObjectCommand') {
          const error = new Error('not found');
          error.name = 'NotFound';
          error.$metadata = { httpStatusCode: 404 };
          throw error;
        }
        if (command.constructor.name === 'ListObjectsV2Command') {
          return {
            Contents: [
              { Key: 'musicas/123456/song.mp3' },
              { Key: 'musicas/123456/readme.txt' },
            ],
            IsTruncated: false,
          };
        }
        return {};
      },
    };

    try {
      await storage.uploadRadioFile('123456/song.mp3', Buffer.from('ID3\u0004\u0000\u0000'));
      assert.deepEqual(await storage.listRadioFiles(), ['123456/song.mp3']);
      await storage.deleteRadioFile('123456/song.mp3');
      assert.equal(commands.find((command) => command.constructor.name === 'PutObjectCommand').input.Key, 'musicas/123456/song.mp3');
      assert.equal(commands.find((command) => command.constructor.name === 'ListObjectsV2Command').input.Prefix, 'musicas/');
      assert.equal(commands.find((command) => command.constructor.name === 'DeleteObjectCommand').input.Key, 'musicas/123456/song.mp3');
      await assert.rejects(() => storage.deleteRadioFile('../outside.mp3'), /Caminho da música inválido/);
    } finally {
      storage.isConfigured = originalIsConfigured;
      storage.s3Client = null;
    }
  });

  it('Radio service uses R2 for catalog, upload, playback and deletion when configured', async () => {
    const originalIsConfigured = storageService.isConfigured;
    const originalListRadioFiles = storageService.listRadioFiles;
    const originalUploadRadioFile = storageService.uploadRadioFile;
    const originalAssertRadioFileExists = storageService.assertRadioFileExists;
    const originalGetRadioFileUrl = storageService.getRadioFileUrl;
    const originalDeleteRadioFile = storageService.deleteRadioFile;
    const previousMusicDir = process.env.RADIO_MUSIC_DIR;
    const musicRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'enxamistas-radio-r2-'));
    process.env.RADIO_MUSIC_DIR = musicRoot;
    const remoteFiles = ['7654/R2 Song.mp3'];
    const uploaded = [];
    const deleted = [];
    storageService.isConfigured = () => true;
    storageService.listRadioFiles = async () => remoteFiles;
    storageService.uploadRadioFile = async (relativePath) => { uploaded.push(relativePath); };
    storageService.assertRadioFileExists = async () => {};
    storageService.getRadioFileUrl = async () => 'https://r2.example/signed-audio';
    storageService.deleteRadioFile = async (relativePath) => { deleted.push(relativePath); };
    prisma.radioTrack.findMany = async () => [];

    try {
      const library = await institutionalService.getRadioData();
      assert.deepEqual(library.tracks.map((track) => track.filePath), remoteFiles);
      assert.equal(fs.readdirSync(musicRoot).length, 0);

      await institutionalService.uploadRadioLibraryFile(
        'R2 Song.mp3', '7654', Buffer.from('ID3\u0004\u0000\u0000'), 'staff-user'
      );
      assert.deepEqual(uploaded, remoteFiles);
      assert.deepEqual(await institutionalService.getRadioLibraryPlayback(remoteFiles[0]), {
        url: 'https://r2.example/signed-audio',
      });

      prisma.radioTrack.findMany = async () => [];
      await institutionalService.deleteRadioLibraryFile(remoteFiles[0], 'staff-user');
      assert.deepEqual(deleted, remoteFiles);
    } finally {
      storageService.isConfigured = originalIsConfigured;
      storageService.listRadioFiles = originalListRadioFiles;
      storageService.uploadRadioFile = originalUploadRadioFile;
      storageService.assertRadioFileExists = originalAssertRadioFileExists;
      storageService.getRadioFileUrl = originalGetRadioFileUrl;
      storageService.deleteRadioFile = originalDeleteRadioFile;
      if (previousMusicDir === undefined) delete process.env.RADIO_MUSIC_DIR;
      else process.env.RADIO_MUSIC_DIR = previousMusicDir;
      fs.rmSync(musicRoot, { recursive: true, force: true });
    }
  });

  it('Radio request service binds the authenticated profile/passport and rejects invalid URLs', async () => {
    const musicRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'enxamistas-radio-request-'));
    const previousMusicDir = process.env.RADIO_MUSIC_DIR;
    process.env.RADIO_MUSIC_DIR = musicRoot;

    try {
      await assert.rejects(
        () => institutionalService.createRadioRequest({ title: 12, artist: 'Artista' }, 'profile-1', 'user-1'),
        /Título da música/
      );
      await assert.rejects(
        () => institutionalService.createRadioRequest({ title: 'Música', artist: 'Artista', referenceUrl: 12 }, 'profile-1', 'user-1'),
        /URL válida/
      );

      prisma.profile.findUnique = async () => ({
        id: 'profile-1',
        user: { passport: '123456' },
      });
      prisma.radioPlaylist.findUnique = async () => ({ id: 'playlist-1', profileId: 'profile-1' });
      let created = null;
      prisma.radioTrack.create = async (args) => {
        created = args.data;
        return { id: 'track-1', ...args.data };
      };

      await institutionalService.createRadioRequest(
        { title: 'Musica Teste', artist: 'Artista Teste', referenceUrl: 'https://music.example.com/song' },
        'profile-1',
        'user-1'
      );

      assert.equal(created.authorId, 'profile-1');
      assert.equal(created.passport, '123456');
      assert.equal(created.status, 'SOLICITADA');
      assert.equal(fs.existsSync(path.join(musicRoot, '123456')), false);

      await assert.rejects(
        () => institutionalService.createRadioRequest(
          { title: 'Musica Teste', artist: 'Artista Teste', referenceUrl: 'ftp://example.com/song' },
          'profile-1',
          'user-1'
        ),
        /URL válida/
      );
    } finally {
      if (previousMusicDir === undefined) delete process.env.RADIO_MUSIC_DIR;
      else process.env.RADIO_MUSIC_DIR = previousMusicDir;
      fs.rmSync(musicRoot, { recursive: true, force: true });
    }
  });

  it('Radio member request history excludes accepted tracks moved to the playlist', async () => {
    let query;
    prisma.radioTrack.findMany = async (args) => {
      query = args;
      return [];
    };

    await institutionalService.getMyRadioRequests('profile-1');

    assert.equal(query.where.authorId, 'profile-1');
    assert.deepEqual(query.where.status, { not: 'ADICIONADA_PLAYLIST' });
  });

  it('Radio staff decisions link a selected library MP3 and notify only its member', async () => {
    const musicRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'enxamistas-radio-approval-'));
    const previousMusicDir = process.env.RADIO_MUSIC_DIR;
    process.env.RADIO_MUSIC_DIR = musicRoot;
    const selectedFilePath = '123456/Sunflower.mp3';
    fs.mkdirSync(path.dirname(path.join(musicRoot, selectedFilePath)), { recursive: true });
    fs.writeFileSync(path.join(musicRoot, selectedFilePath), 'audio');

    try {
      let requestStatus = 'SOLICITADA';
      let updated = null;
      let playlistEntry = null;
      const notifications = [];
      prisma.radioTrack.findUnique = async () => ({
        id: 'track-1',
        passport: '123456',
        authorId: 'profile-1',
        status: requestStatus,
        title: 'Musica Teste',
        artist: 'Artista Teste',
        author: { id: 'profile-1', name: 'Membro', user: { passport: '123456' } },
      });
      prisma.radioTrack.update = async (args) => {
        updated = args.data;
        requestStatus = args.data.status;
        return {
          id: 'track-1',
          authorId: 'profile-1',
          title: 'Musica Teste',
          artist: 'Artista Teste',
          ...args.data,
        };
      };
      prisma.radioPlaylist.findUnique = async () => ({ id: 'playlist-1', profileId: 'profile-1' });
      prisma.radioPlaylistTrack.findFirst = async () => null;
      prisma.radioPlaylistTrack.upsert = async (args) => {
        playlistEntry = args.create;
        return { id: 'playlist-track-1' };
      };
      prisma.notification.create = async (args) => {
        notifications.push(args.data);
        return { id: `notif-${notifications.length}` };
      };

      await assert.rejects(
        () => institutionalService.updateRadioRequestStatus(
          'track-1', 'ADICIONADA_PLAYLIST', 'staff-profile', 'staff-user'
        ),
        /Selecione um arquivo MP3/
      );
      assert.equal(requestStatus, 'SOLICITADA');

      await institutionalService.updateRadioRequestStatus(
        'track-1', 'ADICIONADA_PLAYLIST', 'staff-profile', 'staff-user', undefined, selectedFilePath
      );
      assert.equal(updated.reviewedById, 'staff-profile');
      assert.equal(updated.status, 'ADICIONADA_PLAYLIST');
      assert.equal(updated.filePath, selectedFilePath);
      assert.equal(playlistEntry.trackId, 'track-1');
      assert.equal(notifications[0].profileId, 'profile-1');
      assert.match(notifications[0].title, /aceito/);

      prisma.radioTrack.findMany = async () => [{
        title: 'Musica Teste',
        artist: 'Artista Teste',
        filePath: selectedFilePath,
        passport: '123456',
        author: { id: 'profile-1', name: 'Membro' },
      }];
      const radioLibrary = await institutionalService.getRadioData();
      const approvedRadioTrack = radioLibrary.tracks.find((item) => item.filePath === selectedFilePath);
      assert.equal(approvedRadioTrack.title, 'Musica Teste');
      assert.equal(approvedRadioTrack.artist, 'Artista Teste');
      assert.match(approvedRadioTrack.url, /radio\/public\/stream\/[a-f0-9]{64}/);

      requestStatus = 'SOLICITADA';
      await institutionalService.updateRadioRequestStatus(
        'track-1', 'RECUSADA', 'staff-profile', 'staff-user', 'Direitos autorais'
      );
      assert.equal(updated.status, 'RECUSADA');
      assert.equal(updated.rejectionReason, 'Direitos autorais');
      assert.equal(notifications[1].profileId, 'profile-1');
      assert.match(notifications[1].content, /Direitos autorais/);

      await assert.rejects(
        () => institutionalService.updateRadioRequestStatus(
          'track-1', 'RECUSADA', 'staff-profile', 'staff-user'
        ),
        /já foi decidido/
      );
    } finally {
      if (previousMusicDir === undefined) delete process.env.RADIO_MUSIC_DIR;
      else process.env.RADIO_MUSIC_DIR = previousMusicDir;
      fs.rmSync(musicRoot, { recursive: true, force: true });
    }
  });

  it('Radio staff can manage MP3 files under musicas/passaporte safely', async () => {
    const musicRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'enxamistas-radio-management-'));
    const previousMusicDir = process.env.RADIO_MUSIC_DIR;
    process.env.RADIO_MUSIC_DIR = musicRoot;
    const validMp3 = Buffer.from('ID3\u0004\u0000\u0000');
    prisma.radioTrack.findFirst = async () => null;

    try {
      await assert.rejects(
        () => institutionalService.uploadRadioLibraryFile('../escape.mp3', '123456', validMp3, 'staff-user'),
        /nome válido/
      );
      await assert.rejects(
        () => institutionalService.uploadRadioLibraryFile('not-mp3.mp3', '123456', Buffer.from('not audio'), 'staff-user'),
        /MP3 válido/
      );

      const result = await institutionalService.uploadRadioLibraryFile(
        'Sunflower.mp3', '123456', validMp3, 'staff-user'
      );
      const savedPath = path.join(musicRoot, '123456', 'Sunflower.mp3');
      assert.equal(result.filePath, '123456/Sunflower.mp3');
      assert.equal(fs.existsSync(savedPath), true);

      await assert.rejects(
        () => institutionalService.uploadRadioLibraryFile('Sunflower.mp3', '123456', validMp3, 'staff-user'),
        /Já existe/
      );

      let detachedTrackIds = [];
      prisma.radioTrack.findMany = async () => [{ id: 'approved-track' }];
      prisma.radioPlaylistTrack.deleteMany = async (args) => {
        detachedTrackIds = args.where.trackId.in;
        return { count: detachedTrackIds.length };
      };
      prisma.radioTrack.updateMany = async () => ({ count: detachedTrackIds.length });
      await institutionalService.deleteRadioLibraryFile(result.filePath, 'staff-user');
      assert.equal(fs.existsSync(savedPath), false);
      assert.deepEqual(detachedTrackIds, ['approved-track']);
    } finally {
      if (previousMusicDir === undefined) delete process.env.RADIO_MUSIC_DIR;
      else process.env.RADIO_MUSIC_DIR = previousMusicDir;
      fs.rmSync(musicRoot, { recursive: true, force: true });
    }
  });

  it('Radio staff can clear every passport folder and detach all playlist tracks', async () => {
    const musicRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'enxamistas-radio-clear-'));
    const previousMusicDir = process.env.RADIO_MUSIC_DIR;
    process.env.RADIO_MUSIC_DIR = musicRoot;
    const relativePaths = ['123456/one.mp3', '654321/two.mp3'];
    for (const relativePath of relativePaths) {
      const absolutePath = path.join(musicRoot, relativePath);
      fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
      fs.writeFileSync(absolutePath, 'audio');
    }

    let detachedTrackIds = [];
    prisma.radioTrack.findMany = async (args) => {
      if (args.where.filePath) return relativePaths.map((_, index) => ({ id: `track-${index + 1}` }));
      return [];
    };
    prisma.radioPlaylistTrack.deleteMany = async (args) => {
      detachedTrackIds = args.where.trackId.in;
      return { count: detachedTrackIds.length };
    };
    prisma.radioTrack.updateMany = async () => ({ count: detachedTrackIds.length });
    prisma.auditLog.create = async () => ({ id: 'audit-1' });

    try {
      const deletedCount = await institutionalService.deleteAllRadioLibraryFiles('staff-user');
      assert.equal(deletedCount, 2);
      assert.deepEqual(detachedTrackIds, ['track-1', 'track-2']);
      for (const relativePath of relativePaths) {
        assert.equal(fs.existsSync(path.join(musicRoot, relativePath)), false);
      }
    } finally {
      if (previousMusicDir === undefined) delete process.env.RADIO_MUSIC_DIR;
      else process.env.RADIO_MUSIC_DIR = previousMusicDir;
      fs.rmSync(musicRoot, { recursive: true, force: true });
    }
  });

  it('Radio library recursively lists MP3 files and rejects paths outside its root', async () => {
    const musicRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'enxamistas-radio-'));
    const previousMusicDir = process.env.RADIO_MUSIC_DIR;
    process.env.RADIO_MUSIC_DIR = musicRoot;
    fs.mkdirSync(path.join(musicRoot, '4796'), { recursive: true });
    fs.mkdirSync(path.join(musicRoot, 'outro-membro'), { recursive: true });
    fs.writeFileSync(path.join(musicRoot, '4796', 'Sunflower.mp3'), 'audio');
    fs.writeFileSync(path.join(musicRoot, 'outro-membro', 'outra.MP3'), 'audio');
    fs.writeFileSync(path.join(musicRoot, 'nao-audio.txt'), 'ignored');
    prisma.radioTrack.findMany = async () => [];

    try {
      const result = await institutionalService.getRadioData();
      assert.deepEqual(result.tracks.map((track) => track.filePath), [
        '4796/Sunflower.mp3',
        'outro-membro/outra.MP3',
      ]);
      assert.match(result.tracks[0].url, /radio\/public\/stream\/[a-f0-9]{64}/);
      assert.equal(
        await institutionalService.getRadioLibraryFile('4796/Sunflower.mp3'),
        path.join(musicRoot, '4796', 'Sunflower.mp3')
      );
      await assert.rejects(
        () => institutionalService.getRadioLibraryFile('../secret.mp3'),
        /Caminho da música inválido/
      );
    } finally {
      if (previousMusicDir === undefined) delete process.env.RADIO_MUSIC_DIR;
      else process.env.RADIO_MUSIC_DIR = previousMusicDir;
      fs.rmSync(musicRoot, { recursive: true, force: true });
    }
  });

  it('Public radio catalog omits member identifiers and provides playable opaque stream tokens', async () => {
    const musicRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'enxamistas-public-radio-'));
    const previousMusicDir = process.env.RADIO_MUSIC_DIR;
    process.env.RADIO_MUSIC_DIR = musicRoot;
    fs.mkdirSync(path.join(musicRoot, 'passport-private'), { recursive: true });
    fs.writeFileSync(path.join(musicRoot, 'passport-private', 'Public Song.mp3'), 'audio');
    prisma.radioTrack.findMany = async () => [];

    try {
      const result = await institutionalService.getPublicRadioData();
      assert.equal(result.tracks.length, 1);
      assert.equal(result.tracks[0].title, 'Public Song');
      assert.equal(result.tracks[0].artist, 'Biblioteca da rádio');
      assert.equal('passport' in result.tracks[0], false);
      assert.equal('filePath' in result.tracks[0], false);
      assert.equal('author' in result.tracks[0], false);
      assert.match(result.tracks[0].id, /^[a-f0-9]{64}$/);
      assert.equal(result.tracks[0].url, `/radio/public/stream/${result.tracks[0].id}`);
      assert.deepEqual(
        await institutionalService.getPublicRadioLibraryFile(result.tracks[0].id),
        { filePath: path.join(musicRoot, 'passport-private', 'Public Song.mp3') }
      );
      await assert.rejects(
        () => institutionalService.getPublicRadioLibraryFile('../secret.mp3'),
        /Faixa de rádio não encontrada/
      );
    } finally {
      if (previousMusicDir === undefined) delete process.env.RADIO_MUSIC_DIR;
      else process.env.RADIO_MUSIC_DIR = previousMusicDir;
      fs.rmSync(musicRoot, { recursive: true, force: true });
    }
  });

  it('CinematicService validates YouTube links, video signatures, and 20 fraternity rules', async () => {
    const cinematicService = new CinematicService();

    assert.equal(shared.FRATERNITY_RULES.length, 20);
    assert.equal(shared.isLeadershipOrStaff(shared.UserRole.STAFF_ZANGAO), true);
    assert.equal(shared.isLeadershipOrStaff(shared.UserRole.ABELHA_PRINCESA), true);
    assert.equal(shared.isLeadershipOrStaff(shared.UserRole.ABELHA_OPERARIA), false);

    assert.equal(extractYoutubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYoutubeId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
    assert.equal(extractYoutubeId('https://example.com/video.mp4'), null);

    await assert.rejects(
      () =>
        cinematicService.createYoutubeCinematic('prof-1', 'user-1', {
          title: 'Teste YouTube',
          youtubeUrl: 'https://vimeo.com/123456',
        }),
      /URL do YouTube inválida/
    );

    await assert.rejects(
      () =>
        cinematicService.createUploadedCinematic({
          authorProfileId: 'prof-1',
          actorUserId: 'user-1',
          title: 'Arquivo Falso',
          mimeType: 'video/mp4',
          buffer: Buffer.from('not-an-mp4-video-header'),
        }),
      /MP4\/MOV válido/
    );
  });

  it('Clears previous role assignments when changing a user role', async () => {
    const originals = {
      findUnique: prisma.user.findUnique,
      transaction: prisma.$transaction,
      userUpdate: prisma.user.update,
      assignmentDelete: prisma.userRoleAssignment.deleteMany,
      roleFind: prisma.role.findUnique,
    };
    let deletedAssignments;
    const transactionOrder = [];
    prisma.user.findUnique = async () => ({ id: 'target-user', passport: '123', role: shared.UserRole.CONVIDADO, profile: null });
    prisma.$transaction = async (callback) => callback(prisma);
    prisma.user.update = async (args) => { transactionOrder.push('user.update'); return { id: 'target-user', passport: '123', role: args.data.role }; };
    prisma.userRoleAssignment.deleteMany = async (args) => { transactionOrder.push('assignments.delete'); deletedAssignments = args; return { count: 1 }; };
    prisma.role.findUnique = async () => null;
    try {
      await adminService.changeUserRole('target-user', { role: shared.UserRole.ABELHA_OPERARIA }, 'staff-user', shared.UserRole.STAFF_ZANGAO);
      assert.deepEqual(deletedAssignments, { where: { userId: 'target-user' } });
      assert.deepEqual(transactionOrder.slice(0, 2), ['assignments.delete', 'user.update']);
    } finally {
      prisma.user.findUnique = originals.findUnique;
      prisma.$transaction = originals.transaction;
      prisma.user.update = originals.userUpdate;
      prisma.userRoleAssignment.deleteMany = originals.assignmentDelete;
      prisma.role.findUnique = originals.roleFind;
    }
  });

  it('Blocks lower-ranked administrators from changing equal-or-higher-ranked members', async () => {
    const originalFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = async () => ({ id: 'member-user', role: shared.UserRole.ABELHA_RAINHA, profile: { id: 'member-profile' } });
    try {
      await assert.rejects(
        () => adminService.updateMember('member-user', { bio: 'forbidden' }, 'staff-user', shared.UserRole.ABELHA_OPERARIA),
        (error) => error.code === 'HIERARCHY_FORBIDDEN'
      );
    } finally {
      prisma.user.findUnique = originalFindUnique;
    }
  });

  it('Validates private proof paths and tolerates malformed socket cookies', () => {
    assert.equal(isPrivateProofKey('proofs/123e4567-e89b-12d3-a456-426614174000/123e4567-e89b-12d3-a456-426614174001.webp'), true);
    assert.equal(isPrivateProofKey('proofs/123e4567-e89b-12d3-a456-426614174000/../payload.webp'), false);
    assert.deepEqual(parseCookies('token=%E0%A4%A; theme=dark'), { theme: 'dark' });
  });

  it('Blocks password login until a Google applicant is approved', async () => {
    const originalFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = async () => ({
      id: 'pending-google-user',
      passport: 'bee-101',
      registrationStatus: 'PENDING',
      isSuspended: false,
    });
    try {
      await assert.rejects(
        () => authService.login({ passport: 'bee-101', password: 'a-valid-password' }),
        (error) => error.code === 'REGISTRATION_PENDING'
      );
    } finally {
      prisma.user.findUnique = originalFindUnique;
    }
  });

  it('Creates Google registrations as pending applications with the submitted passport and course', async () => {
    const originals = {
      userFind: prisma.user.findUnique,
      googleFind: prisma.googleAccount.findUnique,
      courseFind: prisma.course.findUnique,
      userCreate: prisma.user.create,
    };
    let createArgs;
    prisma.user.findUnique = async () => null;
    prisma.googleAccount.findUnique = async () => null;
    prisma.course.findUnique = async () => ({ id: 'course-main' });
    prisma.user.create = async (args) => { createArgs = args; return { id: 'new-google-user', passport: args.data.passport }; };
    const ticket = jwt.sign({
      purpose: 'google_signup',
      googleSubject: 'google-subject-1',
      email: 'member@example.com',
      name: 'Google Member',
      emailVerified: true,
    }, env.JWT_SECRET, { expiresIn: '15m' });
    try {
      const result = await new GoogleAuthService().registerWithGoogle({
        name: 'Google Member',
        passport: 'bee-202',
        password: 'strong-password-123',
        dateOfBirth: '1990-04-25',
        mainCourseId: 'course-main',
      }, ticket);
      assert.match(result.message, /aprovação/);
      assert.equal(createArgs.data.passport, 'bee-202');
      assert.equal(createArgs.data.registrationStatus, 'PENDING');
      assert.equal(createArgs.data.googleAccounts.create.googleSubject, 'google-subject-1');
      assert.equal(createArgs.data.profile.create.mainCourseId, 'course-main');
      assert.equal(createArgs.data.profile.create.dateOfBirth.toISOString(), '1990-04-25T00:00:00.000Z');
      assert.equal(createArgs.data.profile.create.zodiac, 'Touro');
    } finally {
      prisma.user.findUnique = originals.userFind;
      prisma.googleAccount.findUnique = originals.googleFind;
      prisma.course.findUnique = originals.courseFind;
      prisma.user.create = originals.userCreate;
    }
  });

  it('Allows staff to approve a pending registration once and audits the decision', async () => {
    const originals = { userFind: prisma.user.findUnique, updateMany: prisma.user.updateMany };
    let updateArgs;
    let registrationStatus = 'PENDING';
    prisma.user.findUnique = async () => ({
      id: 'pending-user',
      role: shared.UserRole.CONVIDADO,
      registrationStatus,
      passport: 'bee-203',
    });
    prisma.user.updateMany = async (args) => {
      updateArgs = args;
      if (registrationStatus !== 'PENDING') return { count: 0 };
      registrationStatus = args.data.registrationStatus;
      return { count: 1 };
    };
    try {
      const result = await adminService.reviewRegistration(
        'pending-user',
        'APPROVED',
        'staff-user',
        shared.UserRole.STAFF_ZANGAO
      );
      assert.deepEqual(updateArgs.where, { id: 'pending-user', registrationStatus: 'PENDING' });
      assert.equal(result.registrationStatus, 'APPROVED');
      await assert.rejects(
        () => adminService.reviewRegistration('pending-user', 'REJECTED', 'staff-user', shared.UserRole.STAFF_ZANGAO),
        (error) => error.code === 'REGISTRATION_NOT_PENDING'
      );
    } finally {
      prisma.user.findUnique = originals.userFind;
      prisma.user.updateMany = originals.updateMany;
    }
  });

  it('Signs Google OAuth state and rejects callbacks with a mismatched state cookie', async () => {
    const originalGoogleConfig = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: env.GOOGLE_REDIRECT_URI,
    };
    env.GOOGLE_CLIENT_ID = 'google-client-id-for-test';
    env.GOOGLE_CLIENT_SECRET = 'google-client-secret-for-test';
    env.GOOGLE_REDIRECT_URI = 'https://portal.example/api/auth/google/callback';
    try {
      const googleAuthService = new GoogleAuthService();
      const authorization = googleAuthService.beginAuthorization('signup');
      const url = new URL(authorization.authorizationUrl);
      assert.equal(url.origin, 'https://accounts.google.com');
      assert.equal(url.searchParams.get('redirect_uri'), env.GOOGLE_REDIRECT_URI);
      assert.equal(jwt.verify(authorization.state, env.JWT_SECRET).intent, 'signup');
      await assert.rejects(
        () => googleAuthService.completeAuthorization('code', authorization.state, 'different-state'),
        (error) => error.code === 'GOOGLE_STATE_INVALID'
      );
    } finally {
      env.GOOGLE_CLIENT_ID = originalGoogleConfig.clientId;
      env.GOOGLE_CLIENT_SECRET = originalGoogleConfig.clientSecret;
      env.GOOGLE_REDIRECT_URI = originalGoogleConfig.redirectUri;
    }
  });

  it('Rejects stale JWT token versions and enforces production CSRF origins', async () => {
    const originalFindUnique = prisma.user.findUnique;
    const previousNodeEnv = env.NODE_ENV;
    let statusCode = null;
    let passed = false;
    const token = jwt.sign({ userId: 'user-1', tokenVersion: 1 }, env.JWT_SECRET);
    prisma.user.findUnique = async () => ({ id: 'user-1', tokenVersion: 2 });
    try {
      await authMiddleware(
        { cookies: { token } },
        { status(code) { statusCode = code; return { json() {} }; } },
        () => { passed = true; }
      );
      assert.equal(statusCode, 401);
      assert.equal(passed, false);

      env.NODE_ENV = 'production';
      let csrfStatus = null;
      let csrfPassed = false;
      csrfMiddleware(
        { method: 'POST', cookies: { token: 'present' }, get: (name) => name === 'origin' ? 'https://evil.example' : undefined },
        { status(code) { csrfStatus = code; return { json() {} }; } },
        () => { csrfPassed = true; }
      );
      assert.equal(csrfStatus, 403);
      assert.equal(csrfPassed, false);
      let googleSignupCsrfStatus = null;
      csrfMiddleware(
        { method: 'POST', cookies: { google_signup_ticket: 'present' }, get: (name) => name === 'origin' ? 'https://evil.example' : undefined },
        { status(code) { googleSignupCsrfStatus = code; return { json() {} }; } },
        () => { csrfPassed = true; }
      );
      assert.equal(googleSignupCsrfStatus, 403);
      assert.equal(csrfPassed, false);
      const trustedOrigin = new URL(env.FRONTEND_URL.split(',')[0]).origin;
      let trustedRequestPassed = false;
      csrfMiddleware(
        { method: 'PUT', cookies: { token: 'present' }, get: (name) => name === 'referer' ? `${trustedOrigin}/profile` : undefined },
        { status(code) { csrfStatus = code; return { json() {} }; } },
        () => { trustedRequestPassed = true; }
      );
      assert.equal(trustedRequestPassed, true);
    } finally {
      prisma.user.findUnique = originalFindUnique;
      env.NODE_ENV = previousNodeEnv;
    }
  });
});
