import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { RegisterInput, LoginInput, getZodiacSignFromDate } from '@enxamistas/shared';
import { AppError } from '../errors/AppError';
import { AuditService } from './audit.service';

export class AuthService {
  async register(data: RegisterInput) {
    const existingUser = await prisma.user.findUnique({
      where: { passport: data.passport },
    });

    if (existingUser) {
      throw new AppError('Passaporte já cadastrado', 409, 'PASSPORT_EXISTS');
    }

    const mainCourse = await prisma.course.findUnique({
      where: { id: data.mainCourseId },
    });

    if (!mainCourse) {
      throw new AppError('Curso principal não encontrado', 400, 'COURSE_NOT_FOUND');
    }

    const hashedPassword = await argon2.hash(data.password);

    const user = await prisma.user.create({
      data: {
        passport: data.passport,
        password: hashedPassword,
        registrationStatus: 'PENDING',
        profile: {
          create: {
            name: data.name,
            dateOfBirth: new Date(`${data.dateOfBirth}T00:00:00.000Z`),
            zodiac: getZodiacSignFromDate(data.dateOfBirth),
            mainCourseId: data.mainCourseId,
            enrollments: {
              create: {
                courseId: data.mainCourseId,
                type: 'MAIN',
              },
            },
          },
        },
      },
      include: {
        profile: true,
      },
    });

    await AuditService.log(user.id, 'AUTH_REGISTER', 'User', {
      passport: user.passport,
      mainCourseId: data.mainCourseId,
    });

    return { message: 'Candidatura enviada para aprovação da administração.' };
  }

  async login(data: LoginInput) {
    const user = await prisma.user.findUnique({
      where: { passport: data.passport },
    });

    if (!user) {
      throw new AppError('Credenciais inválidas', 401, 'INVALID_CREDENTIALS');
    }

    if (user.registrationStatus === 'PENDING') {
      throw new AppError('Sua candidatura aguarda aprovação da administração.', 403, 'REGISTRATION_PENDING');
    }
    if (user.registrationStatus === 'REJECTED') {
      throw new AppError('Sua candidatura não foi aprovada.', 403, 'REGISTRATION_REJECTED');
    }

    if (user.isSuspended) {
      throw new AppError(
        user.suspendedReason
          ? `Conta suspensa: ${user.suspendedReason}`
          : 'Sua conta está suspensa e impedida de acessar o portal.',
        403,
        'ACCOUNT_SUSPENDED'
      );
    }

    const isValidPassword = await argon2.verify(user.password, data.password);

    if (!isValidPassword) {
      throw new AppError('Credenciais inválidas', 401, 'INVALID_CREDENTIALS');
    }

    await AuditService.log(user.id, 'AUTH_LOGIN', 'User', { passport: user.passport });

    return this.generateToken(user.id, user.tokenVersion ?? 0);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await argon2.verify(user.password, currentPassword))) {
      throw new AppError('Senha atual incorreta.', 400, 'CURRENT_PASSWORD_INVALID');
    }

    const password = await argon2.hash(newPassword);
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { password, tokenVersion: { increment: 1 } },
      select: { id: true, tokenVersion: true },
    });
    return this.generateToken(updated.id, updated.tokenVersion);
  }

  private generateToken(userId: string, tokenVersion: number) {
    return jwt.sign({ userId, tokenVersion }, env.JWT_SECRET, { expiresIn: '7d' });
  }
}
