import { prisma } from '../lib/prisma';
import {
  RoleHierarchy,
  UserRole,
  adminCourseCompletionSchema,
  adminMemberUpdateSchema,
  adminMemberMedalSchema,
  createRoleSchema,
  roleChangeSchema,
  suspendUserSchema,
  updateReportSchema,
  updateRolePermissionsSchema,
  updateSettingsSchema,
} from '@enxamistas/shared';
import { AppError } from '../errors/AppError';
import { AuditService } from './audit.service';
import { NotificationService } from './notification.service';
import { MedalService } from './medal.service';
import { getIO } from '../socket/socket';

const notificationService = new NotificationService();
const medalService = new MedalService();

export class AdminService {
  private assertCanManageTarget(actorRole: UserRole | undefined, targetRole: UserRole | undefined, message: string) {
    if (actorRole === UserRole.STAFF_ZANGAO) return;
    if (!actorRole || !targetRole) {
      throw new AppError(message, 403, 'HIERARCHY_FORBIDDEN');
    }
    const actorLevel = RoleHierarchy[actorRole] ?? 0;
    const targetLevel = RoleHierarchy[targetRole] ?? 0;
    if (targetLevel >= actorLevel) {
      throw new AppError(message, 403, 'HIERARCHY_FORBIDDEN');
    }
  }
  async getDashboardMetrics() {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalMembers,
      newMembers30d,
      suspendedMembers,
      roleDistribution,
      courses,
      totalEnrollments,
      totalCompletions,
      totalMedals,
      totalEvents,
      totalSessions,
      pendingProofs,
      pendingReports,
      pendingKeyRequests,
      recentAuditLogs,
    ] = await prisma.$transaction([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: thirtyDaysAgo } } }),
      prisma.user.count({ where: { isSuspended: true } }),
      prisma.user.groupBy({ by: ['role'], orderBy: { role: 'asc' }, _count: { role: true } }),
      prisma.course.findMany({
        select: { id: true, name: true, _count: { select: { profiles: true, enrollments: true } } },
        orderBy: { name: 'asc' },
      }),
      prisma.courseEnrollment.count(),
      prisma.courseCompletion.count({ where: { status: 'APPROVED' } }),
      prisma.userMedal.count(),
      prisma.event.count(),
      prisma.classSession.count(),
      prisma.lessonProof.count({ where: { status: 'PENDING' } }),
      prisma.report.count({ where: { status: { in: ['PENDING', 'ANALYZING'] } } }),
      prisma.mansionKeyRequest.count({ where: { status: 'PENDING' } }),
      prisma.auditLog.findMany({
        take: 15,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: { passport: true, role: true, profile: { select: { name: true } } },
          },
        },
      }),
    ]);

    return {
      totals: {
        members: totalMembers,
        newMembers30d,
        suspendedMembers,
        courses: courses.length,
        enrollments: totalEnrollments,
        completions: totalCompletions,
        medals: totalMedals,
        events: totalEvents,
        sessions: totalSessions,
        pendingProofs,
        pendingReports,
        pendingKeyRequests,
      },
      roleDistribution: roleDistribution.map((r: any) => ({
        role: r.role,
        count: typeof r._count === 'object' ? r._count?.role ?? 0 : 0,
      })),
      courseDistribution: courses.map((c) => ({
        id: c.id,
        name: c.name,
        mainCount: c._count.profiles,
        enrollmentsCount: c._count.enrollments,
      })),
      recentAuditLogs,
    };
  }

  async listMembers(q?: string) {
    return prisma.user.findMany({
      where: q
        ? {
            OR: [
              { passport: { contains: q, mode: 'insensitive' } },
              { profile: { name: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : undefined,
      select: {
        id: true,
        passport: true,
        role: true,
        isSuspended: true,
        suspendedAt: true,
        suspendedReason: true,
        createdAt: true,
        profile: {
          include: {
            mainCourse: { select: { id: true, name: true } },
            enrollments: {
              include: { course: { select: { id: true, name: true } } },
              orderBy: { createdAt: 'desc' },
            },
            courseCompletions: {
              include: { course: { select: { id: true, name: true } } },
              orderBy: { completedAt: 'desc' },
            },
            medals: {
              include: { medal: { include: { course: { select: { id: true, name: true } } } } },
              orderBy: { createdAt: 'desc' },
            },
            _count: { select: { medals: true, courseCompletions: true, achievements: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async updateMember(targetUserId: string, rawData: any, actorUserId: string, actorRole?: UserRole) {
    const data = adminMemberUpdateSchema.parse(rawData);
    const { name, passport, ...profileData } = data;
    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { profile: true },
    });
    if (!target?.profile) throw new AppError('Membro ou perfil não encontrado.', 404, 'MEMBER_NOT_FOUND');

    if (targetUserId !== actorUserId) {
      this.assertCanManageTarget(
        actorRole,
        target.role as UserRole,
        'Sem hierarquia para editar dados de um membro com cargo igual ou superior ao seu.'
      );
    }

    const normalizedProfileData = Object.fromEntries(
      Object.entries(profileData).map(([key, value]) => [key, value === '' ? null : value])
    );
    if (name !== undefined) normalizedProfileData.name = name;
    const updated = await prisma.$transaction(async (tx) => {
      if (passport !== undefined) {
        await tx.user.update({
          where: { id: targetUserId },
          data: {
            passport,
            ...(passport !== target.passport ? { tokenVersion: { increment: 1 } } : {}),
          },
        });
      }
      if (Object.keys(normalizedProfileData).length > 0) {
        await tx.profile.update({ where: { id: target.profile!.id }, data: normalizedProfileData });
      }
      return tx.user.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          passport: true,
          role: true,
          isSuspended: true,
          profile: { include: { mainCourse: { select: { id: true, name: true } } } },
        },
      });
    });

    await AuditService.log(actorUserId, 'ADMIN_EDIT_MEMBER', 'User', {
      targetUserId,
      fields: Object.keys(data),
    });
    return updated;
  }

  async changeUserRole(
    targetUserId: string,
    rawBody: any,
    actorUserId: string,
    actorRole: UserRole
  ) {
    if (targetUserId === actorUserId) {
      throw new AppError('Você não pode alterar o próprio cargo.', 403, 'SELF_ROLE_FORBIDDEN');
    }

    const { role: newRole, reason } = roleChangeSchema.parse(rawBody);
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { profile: true },
    });

    if (!targetUser) throw new AppError('Usuário não encontrado.', 404, 'USER_NOT_FOUND');

    const actorLevel = RoleHierarchy[actorRole] ?? 0;
    const targetCurrentLevel = RoleHierarchy[targetUser.role as UserRole] ?? 0;
    const newRoleLevel = RoleHierarchy[newRole] ?? 0;

    if (actorRole !== UserRole.STAFF_ZANGAO) {
      if (targetCurrentLevel >= actorLevel || newRoleLevel >= actorLevel) {
        throw new AppError(
          'Você não tem hierarquia para alterar este cargo ou conceder cargo igual/superior ao seu.',
          403,
          'HIERARCHY_FORBIDDEN'
        );
      }
    }

    const previousRole = targetUser.role;
    const updated = await prisma.$transaction(async (tx) => {
      await tx.userRoleAssignment.deleteMany({ where: { userId: targetUserId } });

      const userUpdated = await tx.user.update({
        where: { id: targetUserId },
        data: { role: newRole, tokenVersion: { increment: 1 } },
        select: { id: true, passport: true, role: true },
      });

      const roleEntity = await tx.role.findUnique({ where: { code: newRole } });
      if (roleEntity) {
        await tx.userRoleAssignment.create({
          data: { userId: targetUserId, roleId: roleEntity.id, assignedById: actorUserId },
        });
      }

      return userUpdated;
    });

    await AuditService.log(actorUserId, 'ADMIN_ROLE_CHANGE', 'User', {
      targetUserId,
      previousRole,
      newRole,
      reason,
    });

    if (targetUser.profile) {
      await notificationService.createNotification(targetUser.profile.id, {
        title: 'Atualização de cargo na Colmeia',
        content: `Seu cargo foi atualizado de ${previousRole} para ${newRole}.`,
        link: '/perfil',
        type: 'ADMIN',
      });
    }

    return updated;
  }

  async suspendUser(targetUserId: string, rawBody: any, actorUserId: string, actorRole: UserRole) {
    if (targetUserId === actorUserId) {
      throw new AppError('Você não pode suspender a si mesmo.', 403, 'SELF_SUSPEND_FORBIDDEN');
    }

    const { isSuspended, reason } = suspendUserSchema.parse(rawBody);
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { profile: { select: { id: true } } },
    });
    if (!targetUser) throw new AppError('Usuário não encontrado.', 404, 'USER_NOT_FOUND');

    this.assertCanManageTarget(
      actorRole,
      targetUser.role as UserRole,
      'Sem hierarquia para suspender este membro.'
    );

    const updated = await prisma.user.update({
      where: { id: targetUserId },
      data: {
        isSuspended,
        tokenVersion: { increment: 1 },
        suspendedAt: isSuspended ? new Date() : null,
        suspendedReason: isSuspended ? reason || 'Suspenso pela administração' : null,
      },
      select: { id: true, passport: true, isSuspended: true, suspendedReason: true },
    });

    if (isSuspended && targetUser.profile?.id) {
      getIO()?.in(`profile:${targetUser.profile.id}`).disconnectSockets(true);
    }

    await AuditService.log(
      actorUserId,
      isSuspended ? 'ADMIN_SUSPEND_USER' : 'ADMIN_REACTIVATE_USER',
      'User',
      { targetUserId, reason }
    );

    return updated;
  }

  async changeMemberMainCourse(
    targetProfileId: string,
    courseId: string,
    actorUserId: string,
    actorRole?: UserRole
  ) {
    const [course, targetProfile] = await Promise.all([
      prisma.course.findUnique({ where: { id: courseId } }),
      prisma.profile.findUnique({
        where: { id: targetProfileId },
        select: { id: true, userId: true, user: { select: { role: true } } },
      }),
    ]);
    if (!course) throw new AppError('Curso não encontrado', 404, 'COURSE_NOT_FOUND');
    if (!targetProfile) throw new AppError('Membro não encontrado.', 404, 'MEMBER_NOT_FOUND');

    if (targetProfile.userId !== actorUserId) {
      this.assertCanManageTarget(
        actorRole,
        targetProfile.user?.role as UserRole,
        'Sem hierarquia para alterar o curso principal deste membro.'
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.courseEnrollment.updateMany({
        where: { profileId: targetProfileId, type: 'MAIN' },
        data: { type: 'SECONDARY' },
      });

      await tx.courseEnrollment.upsert({
        where: { courseId_profileId: { courseId, profileId: targetProfileId } },
        update: { type: 'MAIN' },
        create: { courseId, profileId: targetProfileId, type: 'MAIN' },
      });

      return tx.profile.update({
        where: { id: targetProfileId },
        data: { mainCourseId: courseId },
      });
    });

    await AuditService.log(actorUserId, 'ADMIN_CHANGE_MAIN_COURSE', 'Profile', {
      targetProfileId,
      courseId,
    });

    return updated;
  }

  async completeMemberCourse(
    targetProfileId: string,
    courseId: string,
    rawData: any,
    actorUserId: string,
    actorProfileId: string | undefined,
    actorRole?: UserRole
  ) {
    const { status, notes, emitMedal } = adminCourseCompletionSchema.parse(rawData);
    if (status === 'REJECTED' && (!notes || notes.trim().length < 3)) {
      throw new AppError('Informe o motivo da reprovação (mínimo de 3 caracteres).', 400, 'REJECTION_REASON_REQUIRED');
    }
    const [profile, course] = await Promise.all([
      prisma.profile.findUnique({
        where: { id: targetProfileId },
        select: { id: true, name: true, mainCourseId: true, userId: true, user: { select: { role: true } } },
      }),
      prisma.course.findUnique({ where: { id: courseId }, include: { medal: true } }),
    ]);
    if (!profile) throw new AppError('Membro não encontrado.', 404, 'MEMBER_NOT_FOUND');
    if (!course) throw new AppError('Curso não encontrado.', 404, 'COURSE_NOT_FOUND');

    if (profile.userId && profile.userId !== actorUserId) {
      this.assertCanManageTarget(
        actorRole,
        profile.user?.role as UserRole,
        'Sem hierarquia para revisar curso de um membro com cargo igual ou superior ao seu.'
      );
    }

    const completion = await prisma.$transaction(async (tx) => {
      if (status === 'APPROVED') {
        await tx.courseEnrollment.upsert({
          where: { courseId_profileId: { courseId, profileId: targetProfileId } },
          update: { status: 'COMPLETED' },
          create: {
            courseId,
            profileId: targetProfileId,
            type: profile.mainCourseId === courseId ? 'MAIN' : 'SECONDARY',
            status: 'COMPLETED',
          },
        });
      } else {
        await tx.courseEnrollment.updateMany({
          where: { courseId, profileId: targetProfileId },
          data: { status: 'ACTIVE' },
        });
      }

      const reviewed = await tx.courseCompletion.upsert({
        where: { courseId_profileId: { courseId, profileId: targetProfileId } },
        update: {
          status,
          notes: notes || `Conclusão registrada pela administração.`,
          validatedById: actorProfileId || null,
          completedAt: new Date(),
        },
        create: {
          courseId,
          profileId: targetProfileId,
          status,
          notes: notes || 'Conclusão registrada pela administração.',
          validatedById: actorProfileId || null,
        },
      });

      if (status === 'APPROVED' && emitMedal) {
        const meritMedal = course.medal || await tx.courseMedal.upsert({
          where: { courseId },
          update: {},
          create: {
            courseId,
            name: `Mérito em ${course.name}`,
            description: `Reconhecimento pela conclusão aprovada do curso ${course.name}.`,
            icon: 'award',
            criteria: `Conclusão aprovada de ${course.name}`,
          },
        });
        await tx.userMedal.upsert({
          where: { medalId_profileId: { medalId: meritMedal.id, profileId: targetProfileId } },
          update: {},
          create: {
            medalId: meritMedal.id,
            profileId: targetProfileId,
            emittedById: actorProfileId || null,
            reason: notes || `Mérito pela conclusão do curso ${course.name}`,
          },
        });
      } else if (status === 'REJECTED' && course.medal) {
        await tx.userMedal.deleteMany({
          where: { medalId: course.medal.id, profileId: targetProfileId },
        });
      }
      return reviewed;
    });

    await AuditService.log(actorUserId, 'ADMIN_REVIEW_MEMBER_COURSE', 'CourseCompletion', {
      courseId,
      targetProfileId,
      status,
      emitMedal: status === 'APPROVED' && emitMedal,
      notes,
    });
    await notificationService.createNotification(targetProfileId, {
      title: status === 'APPROVED' ? `Conclusão aprovada: ${course.name}` : `Conclusão reprovada: ${course.name}`,
      content: status === 'APPROVED'
        ? `A administração aprovou sua conclusão em ${course.name} e registrou sua medalha de mérito.`
        : `A administração reprovou sua conclusão em ${course.name}. Motivo: ${notes}`,
      link: '/medalhas',
      type: 'ACADEMIC',
    });
    return completion;
  }

  async grantMemberMedal(
    targetProfileId: string,
    rawData: any,
    actorUserId: string,
    actorProfileId: string,
    actorRole?: UserRole
  ) {
    const { medalId, reason } = adminMemberMedalSchema.parse(rawData);
    if (actorRole !== UserRole.STAFF_ZANGAO) {
      const targetProfile = await prisma.profile.findUnique({
        where: { id: targetProfileId },
        select: { userId: true, user: { select: { role: true } } },
      });
      if (!targetProfile) throw new AppError('Membro não encontrado.', 404, 'MEMBER_NOT_FOUND');
      if (targetProfile.userId !== actorUserId) {
        this.assertCanManageTarget(
          actorRole,
          targetProfile.user?.role as UserRole,
          'Sem hierarquia para conceder medalha a este membro.'
        );
      }
    }
    return medalService.emitMedal(targetProfileId, medalId, actorProfileId, reason, actorUserId);
  }

  async removeMemberMedal(
    targetProfileId: string,
    userMedalId: string,
    actorUserId: string,
    actorRole?: UserRole
  ) {
    const assignedMedal = await prisma.userMedal.findFirst({
      where: { id: userMedalId, profileId: targetProfileId },
      include: {
        medal: { select: { name: true } },
        profile: { select: { userId: true, user: { select: { role: true } } } },
      },
    });
    if (!assignedMedal) throw new AppError('Medalha não encontrada para este membro.', 404, 'MEMBER_MEDAL_NOT_FOUND');

    if (assignedMedal.profile?.userId && assignedMedal.profile.userId !== actorUserId) {
      this.assertCanManageTarget(
        actorRole,
        assignedMedal.profile.user?.role as UserRole,
        'Sem hierarquia para remover medalha deste membro.'
      );
    }

    await prisma.userMedal.delete({ where: { id: userMedalId } });
    await AuditService.log(actorUserId, 'ADMIN_REMOVE_MEMBER_MEDAL', 'UserMedal', {
      targetProfileId,
      userMedalId,
      medalId: assignedMedal.medalId,
      name: assignedMedal.medal.name,
    });
    await notificationService.createNotification(targetProfileId, {
      title: 'Medalha removida',
      content: `A administração removeu a medalha "${assignedMedal.medal.name}" do seu perfil.`,
      link: '/medalhas',
      type: 'ADMIN',
    });
    return { id: userMedalId, removed: true };
  }

  // --- EXTENSIBLE RBAC ---
  async getRolesAndPermissions() {
    const [roles, permissions] = await prisma.$transaction([
      prisma.role.findMany({
        include: {
          rolePermissions: { include: { permission: true } },
          _count: { select: { userRoles: true } },
        },
        orderBy: { level: 'desc' },
      }),
      prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { code: 'asc' }] }),
    ]);

    return { roles, permissions };
  }

  async createRole(rawData: any, actorUserId: string) {
    const data = createRoleSchema.parse(rawData);
    const role = await prisma.role.create({
      data: {
        code: data.code.toUpperCase().replace(/\s+/g, '_'),
        name: data.name,
        description: data.description,
        level: data.level,
        isSystem: false,
      },
    });
    await AuditService.log(actorUserId, 'ADMIN_CREATE_ROLE', 'Role', { roleId: role.id, code: role.code });
    return role;
  }

  async setRolePermissions(roleId: string, rawBody: any, actorUserId: string) {
    const { permissionIds } = updateRolePermissionsSchema.parse(
      Array.isArray(rawBody) ? { permissionIds: rawBody } : rawBody
    );
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId } }),
      ...(permissionIds.length
        ? [
            prisma.rolePermission.createMany({
              data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
              skipDuplicates: true,
            }),
          ]
        : []),
    ]);
    await AuditService.log(actorUserId, 'ADMIN_UPDATE_ROLE_PERMISSIONS', 'Role', {
      roleId,
      permissionIds,
    });
  }

  // --- PENDING PROOFS OVERVIEW ---
  async getPendingProofs() {
    return prisma.lessonProof.findMany({
      where: { status: 'PENDING' },
      include: {
        profile: {
          select: {
            id: true,
            name: true,
            avatar: true,
            user: { select: { passport: true } },
          },
        },
        session: {
          include: { course: { select: { id: true, name: true } } },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  // --- REPORTS / MODERATION ---
  async listReports(status?: string) {
    return prisma.report.findMany({
      where: status ? { status } : undefined,
      include: {
        reporter: { select: { id: true, name: true, user: { select: { passport: true } } } },
        post: { select: { id: true, content: true, authorId: true } },
        comment: { select: { id: true, content: true, authorId: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateReport(
    reportId: string,
    rawStatus: any,
    rawResolutionNote: any,
    analystProfileId: string,
    actorUserId: string
  ) {
    const { status, resolutionNote } = updateReportSchema.parse({
      status: rawStatus,
      resolutionNote: rawResolutionNote,
    });
    const updated = await prisma.report.update({
      where: { id: reportId },
      data: { status, resolutionNote, analystId: analystProfileId },
    });
    await AuditService.log(actorUserId, 'ADMIN_MODERATE_REPORT', 'Report', {
      reportId,
      status,
      resolutionNote,
    });
    return updated;
  }

  // --- MANSION KEY REQUESTS ---
  async listKeyRequests() {
    return prisma.mansionKeyRequest.findMany({
      include: {
        album: { select: { id: true, name: true, slug: true } },
        profile: {
          select: {
            id: true,
            name: true,
            user: { select: { passport: true, role: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  // --- SETTINGS & AUDIT LOGS ---
  async getSettings() {
    return prisma.setting.findMany({ orderBy: { key: 'asc' } });
  }

  async upsertSettings(rawEntries: Record<string, unknown>, actorUserId: string) {
    const entries = updateSettingsSchema.parse(rawEntries || {});
    const validEntries = Object.entries(entries).filter(([, value]) => value !== undefined) as Array<[string, string]>;
    await Promise.all(
      validEntries.map(([key, value]) =>
        prisma.setting.upsert({
          where: { key },
          update: { value: String(value) },
          create: { key, value: String(value) },
        })
      )
    );
    await AuditService.log(actorUserId, 'ADMIN_UPDATE_SETTINGS', 'Setting', {
      keys: validEntries.map(([key]) => key),
    });
    return this.getSettings();
  }

  async listPendingRegistrations() {
    return prisma.user.findMany({
      where: { registrationStatus: 'PENDING' },
      select: {
        id: true,
        passport: true,
        createdAt: true,
        registrationStatus: true,
        profile: { select: { name: true, mainCourse: { select: { id: true, name: true } } } },
        googleAccounts: { select: { email: true, emailVerified: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async reviewRegistration(userId: string, status: 'APPROVED' | 'REJECTED', actorUserId: string, actorRole: UserRole) {
    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, registrationStatus: true, passport: true },
    });
    if (!target || target.registrationStatus !== 'PENDING') {
      throw new AppError('A candidatura não está mais pendente de revisão.', 409, 'REGISTRATION_NOT_PENDING');
    }
    this.assertCanManageTarget(actorRole, target.role as UserRole, 'Você não pode revisar esta candidatura.');

    const result = await prisma.user.updateMany({
      where: { id: userId, registrationStatus: 'PENDING' },
      data: { registrationStatus: status, ...(status === 'APPROVED' ? {} : { tokenVersion: { increment: 1 } }) },
    });
    if (result.count !== 1) {
      throw new AppError('A candidatura foi revisada por outra pessoa.', 409, 'REGISTRATION_NOT_PENDING');
    }

    await AuditService.log(actorUserId, `ADMIN_REGISTRATION_${status}`, 'User', {
      targetUserId: userId,
      passport: target.passport,
    });
    return { id: userId, registrationStatus: status };
  }

  async getAuditLogs(page = 1, limit = 30) {
    const skip = (Math.max(1, page) - 1) * limit;
    const [items, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        skip,
        take: limit,
        include: {
          user: {
            select: { passport: true, role: true, profile: { select: { name: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.auditLog.count(),
    ]);
    return { items, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }
}
