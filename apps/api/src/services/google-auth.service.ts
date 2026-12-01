import argon2 from 'argon2';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { RegisterInput, getZodiacSignFromDate } from '@enxamistas/shared';
import { env } from '../config/env';
import { AppError } from '../errors/AppError';
import { prisma } from '../lib/prisma';
import { AuditService } from './audit.service';

type GoogleIntent = 'login' | 'signup' | 'link';
type GoogleState = JwtPayload & { purpose: 'google_oauth'; intent: GoogleIntent; userId?: string };
type GoogleSignupTicket = JwtPayload & {
  purpose: 'google_signup';
  googleSubject: string;
  email: string;
  name: string;
  emailVerified: true;
};

const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID || undefined);

export class GoogleAuthService {
  private assertConfigured() {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
      throw new AppError('O login Google ainda não está configurado neste ambiente.', 503, 'GOOGLE_AUTH_NOT_CONFIGURED');
    }
  }

  beginAuthorization(intent: GoogleIntent, userId?: string) {
    this.assertConfigured();
    if (intent === 'link' && !userId) {
      throw new AppError('É necessário entrar na conta antes de vincular o Google.', 401, 'AUTH_REQUIRED');
    }

    const state = jwt.sign(
      { purpose: 'google_oauth', intent, ...(userId ? { userId } : {}) },
      env.JWT_SECRET,
      { expiresIn: '10m' }
    );
    const query = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.GOOGLE_REDIRECT_URI,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return { state, authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}` };
  }

  async completeAuthorization(code: string, state: string, stateCookie: string | undefined) {
    this.assertConfigured();
    if (!state || !stateCookie || state !== stateCookie) {
      throw new AppError('A validação da autorização Google expirou. Tente novamente.', 400, 'GOOGLE_STATE_INVALID');
    }

    let statePayload: GoogleState;
    try {
      statePayload = jwt.verify(state, env.JWT_SECRET) as GoogleState;
    } catch {
      throw new AppError('A validação da autorização Google expirou. Tente novamente.', 400, 'GOOGLE_STATE_INVALID');
    }
    if (statePayload.purpose !== 'google_oauth' || !['login', 'signup', 'link'].includes(statePayload.intent)) {
      throw new AppError('Solicitação de autorização Google inválida.', 400, 'GOOGLE_STATE_INVALID');
    }

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenResponse.json() as { id_token?: string };
    if (!tokenResponse.ok || !tokenData.id_token) {
      throw new AppError('Não foi possível validar a resposta do Google. Tente novamente.', 401, 'GOOGLE_TOKEN_INVALID');
    }

    const ticket = await googleClient.verifyIdToken({
      idToken: tokenData.id_token,
      audience: env.GOOGLE_CLIENT_ID,
    });
    const googleProfile = ticket.getPayload();
    if (!googleProfile?.sub || !googleProfile.email || googleProfile.email_verified !== true) {
      throw new AppError('O Google precisa confirmar o e-mail desta conta.', 400, 'GOOGLE_EMAIL_UNVERIFIED');
    }

    if (statePayload.intent === 'signup') {
      const existingGoogleAccount = await prisma.googleAccount.findUnique({
        where: { googleSubject: googleProfile.sub },
        select: { userId: true },
      });
      if (existingGoogleAccount) {
        throw new AppError('Esta conta Google já está vinculada. Entre com Google ou use a conta vinculada.', 409, 'GOOGLE_ACCOUNT_ALREADY_LINKED');
      }

      const signupTicket = jwt.sign({
        purpose: 'google_signup',
        googleSubject: googleProfile.sub,
        email: googleProfile.email,
        name: googleProfile.name || '',
        emailVerified: true,
      }, env.JWT_SECRET, { expiresIn: '15m' });
      return { type: 'signup' as const, ticket: signupTicket };
    }

    if (statePayload.intent === 'link') {
      if (!statePayload.userId) {
        throw new AppError('Não foi possível validar a conta que solicitou o vínculo.', 400, 'GOOGLE_STATE_INVALID');
      }
      const user = await prisma.user.findUnique({
        where: { id: statePayload.userId },
        select: { id: true, passport: true, registrationStatus: true, isSuspended: true },
      });
      if (!user || user.registrationStatus !== 'APPROVED' || user.isSuspended) {
        throw new AppError('A conta Enxamistas não pode vincular um Google neste momento.', 403, 'ACCOUNT_NOT_AVAILABLE');
      }

      const [existingGoogle, existingLink] = await Promise.all([
        prisma.googleAccount.findUnique({ where: { googleSubject: googleProfile.sub }, select: { userId: true } }),
        prisma.googleAccount.findUnique({ where: { userId: user.id }, select: { googleSubject: true } }),
      ]);
      if (existingGoogle && existingGoogle.userId !== user.id) {
        throw new AppError('Esta conta Google já está vinculada a outro passaporte.', 409, 'GOOGLE_ACCOUNT_ALREADY_LINKED');
      }
      if (existingLink && existingLink.googleSubject !== googleProfile.sub) {
        throw new AppError('Já existe uma conta Google vinculada a este passaporte.', 409, 'GOOGLE_LINK_EXISTS');
      }
      if (!existingGoogle) {
        await prisma.googleAccount.create({
          data: {
            userId: user.id,
            googleSubject: googleProfile.sub,
            email: googleProfile.email,
            emailVerified: true,
          },
        });
      }
      await AuditService.log(user.id, 'AUTH_GOOGLE_LINK', 'GoogleAccount', { email: googleProfile.email });
      return { type: 'linked' as const };
    }

    const account = await prisma.googleAccount.findUnique({
      where: { googleSubject: googleProfile.sub },
      include: { user: true },
    });
    if (!account) {
      throw new AppError('Esta conta Google não está vinculada a um passaporte. Entre com sua conta para vinculá-la.', 404, 'GOOGLE_ACCOUNT_NOT_LINKED');
    }
    if (account.user.registrationStatus === 'PENDING') {
      throw new AppError('Sua candidatura aguarda aprovação da administração.', 403, 'REGISTRATION_PENDING');
    }
    if (account.user.registrationStatus === 'REJECTED') {
      throw new AppError('Sua candidatura não foi aprovada.', 403, 'REGISTRATION_REJECTED');
    }
    if (account.user.isSuspended) {
      throw new AppError('Sua conta está suspensa e impedida de acessar o portal.', 403, 'ACCOUNT_SUSPENDED');
    }

    await AuditService.log(account.user.id, 'AUTH_GOOGLE_LOGIN', 'User', { passport: account.user.passport });
    return {
      type: 'login' as const,
      token: jwt.sign({ userId: account.user.id, tokenVersion: account.user.tokenVersion }, env.JWT_SECRET, { expiresIn: '7d' }),
    };
  }

  async registerWithGoogle(data: RegisterInput, signupTicket: string | undefined) {
    if (!signupTicket) {
      throw new AppError('Inicie o cadastro pelo botão do Google antes de enviar a candidatura.', 400, 'GOOGLE_SIGNUP_REQUIRED');
    }

    let claims: GoogleSignupTicket;
    try {
      claims = jwt.verify(signupTicket, env.JWT_SECRET) as GoogleSignupTicket;
    } catch {
      throw new AppError('A autorização Google expirou. Inicie o cadastro novamente.', 401, 'GOOGLE_SIGNUP_EXPIRED');
    }
    if (claims.purpose !== 'google_signup' || claims.emailVerified !== true || !claims.googleSubject || !claims.email) {
      throw new AppError('A autorização Google é inválida. Inicie o cadastro novamente.', 401, 'GOOGLE_SIGNUP_INVALID');
    }

    const [existingPassport, existingGoogleAccount, course] = await Promise.all([
      prisma.user.findUnique({ where: { passport: data.passport }, select: { id: true } }),
      prisma.googleAccount.findUnique({ where: { googleSubject: claims.googleSubject }, select: { userId: true } }),
      prisma.course.findUnique({ where: { id: data.mainCourseId }, select: { id: true } }),
    ]);
    if (existingPassport) {
      throw new AppError('Passaporte já cadastrado. Entre na conta existente para vincular o Google.', 409, 'PASSPORT_EXISTS');
    }
    if (existingGoogleAccount) {
      throw new AppError('Esta conta Google já está vinculada a outro cadastro.', 409, 'GOOGLE_ACCOUNT_ALREADY_LINKED');
    }
    if (!course) {
      throw new AppError('Curso principal não encontrado.', 400, 'COURSE_NOT_FOUND');
    }

    const password = await argon2.hash(data.password);
    const user = await prisma.user.create({
      data: {
        passport: data.passport,
        password,
        registrationStatus: 'PENDING',
        profile: {
          create: {
            name: data.name,
            dateOfBirth: new Date(`${data.dateOfBirth}T00:00:00.000Z`),
            zodiac: getZodiacSignFromDate(data.dateOfBirth),
            mainCourseId: data.mainCourseId,
            enrollments: { create: { courseId: data.mainCourseId, type: 'MAIN' } },
          },
        },
        googleAccounts: {
          create: {
            googleSubject: claims.googleSubject,
            email: claims.email,
            emailVerified: true,
          },
        },
      },
      select: { id: true, passport: true },
    });

    await AuditService.log(user.id, 'AUTH_GOOGLE_REGISTER', 'User', {
      passport: user.passport,
      googleEmail: claims.email,
      mainCourseId: data.mainCourseId,
    });
    return { message: 'Candidatura enviada para aprovação da administração.' };
  }

  async getGoogleLinkStatus(userId: string) {
    const linked = await prisma.googleAccount.findUnique({
      where: { userId },
      select: { email: true, createdAt: true },
    });
    return { linked: Boolean(linked), email: linked?.email || null, linkedAt: linked?.createdAt || null };
  }
}
