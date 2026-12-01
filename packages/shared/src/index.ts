import { z } from 'zod';

export enum UserRole {
  STAFF_ZANGAO = 'STAFF_ZANGAO',
  ABELHA_RAINHA = 'ABELHA_RAINHA',
  ABELHA_PRINCESA = 'ABELHA_PRINCESA',
  ABELHA_PATRONO = 'ABELHA_PATRONO',
  ABELHA_CONSELHEIRA_REAL = 'ABELHA_CONSELHEIRA_REAL',
  ABELHA_OPERARIA = 'ABELHA_OPERARIA',
  KAKUNA = 'KAKUNA',
  CONVIDADO = 'CONVIDADO',
}

export const RoleHierarchy: Record<UserRole, number> = {
  [UserRole.STAFF_ZANGAO]: 100,
  [UserRole.ABELHA_RAINHA]: 90,
  [UserRole.ABELHA_PRINCESA]: 80,
  [UserRole.ABELHA_PATRONO]: 70,
  [UserRole.ABELHA_CONSELHEIRA_REAL]: 60,
  [UserRole.ABELHA_OPERARIA]: 50,
  [UserRole.KAKUNA]: 20,
  [UserRole.CONVIDADO]: 10,
};

export const RoleLabels: Record<UserRole, string> = {
  [UserRole.STAFF_ZANGAO]: 'Staff Zangão',
  [UserRole.ABELHA_RAINHA]: 'Abelha Rainha',
  [UserRole.ABELHA_PRINCESA]: 'Abelha Princesa',
  [UserRole.ABELHA_PATRONO]: 'Abelha Patrono',
  [UserRole.ABELHA_CONSELHEIRA_REAL]: 'Abelha Conselheira Real',
  [UserRole.ABELHA_OPERARIA]: 'Abelhas Operárias',
  [UserRole.KAKUNA]: 'Kakunas (Novatos)',
  [UserRole.CONVIDADO]: 'Convidados',
};

// --- SAFE URL HELPERS ---
export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function safeHttpUrlSchema(message = 'URL inválida. Utilize http:// ou https://') {
  return z.string({ required_error: message, invalid_type_error: message }).trim().max(2048, 'URL muito longa').refine(isSafeHttpUrl, message);
}

const isValidBirthDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime())
    && date.toISOString().slice(0, 10) === value
    && value <= new Date().toISOString().slice(0, 10);
};

export function getZodiacSignFromDate(dateOfBirth: string): string | null {
  if (!isValidBirthDate(dateOfBirth)) return null;
  const [, monthText, dayText] = dateOfBirth.split('-');
  const month = Number(monthText);
  const day = Number(dayText);

  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'Capricórnio';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'Aquário';
  if ((month === 2 && day >= 19) || (month === 3 && day <= 20)) return 'Peixes';
  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'Áries';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'Touro';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'Gêmeos';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'Câncer';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'Leão';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'Virgem';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'Libra';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'Escorpião';
  return 'Sagitário';
}

const safeOptionalHttpUrl = (message = 'URL inválida. Utilize http:// ou https://') =>
  safeHttpUrlSchema(message).optional().or(z.literal(''));

const uploadedImagePathPattern = /^uploads\/(avatars|profile|gallery|feed|events|projects)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/i;
const privateProofPathPattern = /^\/api\/uploads\/private\/proofs(?:%2F|\/)[0-9a-f-]{36}(?:%2F|\/)[0-9a-f-]{36}\.(jpg|png|webp)$/i;
const uploadedMaterialPathPattern = /^uploads\/materials\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i;
const uploadedAnyPathPattern = /^uploads\/[a-z]+\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]+$/i;

// --- AUTH ---
export const registerSchema = z.object({
  name: z.string().trim().min(3, 'Nome muito curto').max(80, 'Nome muito longo'),
  passport: z.string().trim().min(1, 'Passaporte obrigatório').max(32, 'Passaporte inválido'),
  password: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres').max(128),
  dateOfBirth: z.string().trim().refine(isValidBirthDate, 'Informe uma data de nascimento válida no passado'),
  mainCourseId: z.string().min(1, 'Curso principal obrigatório'),
});

export const loginSchema = z.object({
  passport: z.string().trim().min(1, 'Passaporte obrigatório').max(32, 'Passaporte inválido'),
  password: z.string().min(1, 'Senha obrigatória').max(128),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Senha atual obrigatória').max(128),
  newPassword: z.string().min(8, 'Nova senha deve ter no mínimo 8 caracteres').max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// --- PROFILE ---
const profileImageSchema = z.union([
  safeHttpUrlSchema('URL de imagem inválida'),
  z.string().regex(/^uploads\/(avatars|profile)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/i, 'Caminho de imagem inválido'),
  z.literal(''),
]);

export const updateProfileSchema = z.object({
  avatar: profileImageSchema.optional(),
  banner: profileImageSchema.optional(),
  nickname: z.string().trim().max(40).optional(),
  age: z.number().int().min(1).max(120).nullable().optional(),
  dateOfBirth: z.string().trim().refine(isValidBirthDate, 'Informe uma data de nascimento válida no passado').nullable().optional(),
  birthTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Informe o horário no formato HH:MM').nullable().optional(),
  birthPlace: z.string().trim().max(120).nullable().optional(),
  birthLatitude: z.number().min(-90).max(90).nullable().optional(),
  birthLongitude: z.number().min(-180).max(180).nullable().optional(),
  showAstrologyPublic: z.boolean().optional(),
  zodiac: z.string().trim().max(30).optional(),
  bio: z.string().max(500).optional(),
  description: z.string().max(2000).optional(),
  favoriteMusic: z.string().max(150).optional(),
  favoriteFilm: z.string().max(150).optional(),
  personalQuote: z.string().max(250).optional(),
  socialLinks: z.string().max(800).optional(),
  formationArea: z.string().max(150).optional(),
  honors: z.string().max(500).optional(),
  musicGenre: z.string().max(100).optional(),
  interests: z.string().max(500).optional(),
  projects: z.string().max(1000).optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const astrologyPlaceSearchSchema = z.object({
  query: z.string().trim().min(2, 'Digite pelo menos 2 caracteres').max(100, 'Busca muito longa'),
});

export type AstrologyChart = {
  sunSign: string;
  moonSign: string;
  risingSign: string | null;
  ascendantDegree: number | null;
  placements: Array<{ key: string; name: string; sign: string; degree: number; house: number | null }>;
  houseSystem: string | null;
  timeKnown: boolean;
};

export const adminMemberUpdateSchema = updateProfileSchema.omit({
  dateOfBirth: true,
  birthTime: true,
  birthPlace: true,
  birthLatitude: true,
  birthLongitude: true,
  showAstrologyPublic: true,
}).extend({
  name: z.string().trim().min(3, 'Nome muito curto').max(80, 'Nome muito longo').optional(),
  passport: z.string().trim().min(1, 'Passaporte obrigatório').max(32, 'Passaporte inválido').optional(),
  joinDate: z.coerce.date().optional(),
});

export const adminCourseCompletionSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']).default('APPROVED'),
  notes: z.string().trim().max(500).optional(),
  emitMedal: z.boolean().default(true),
});

export const adminMemberMedalSchema = z.object({
  medalId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

const postMediaUrlSchema = z.union([
  safeHttpUrlSchema('URL de mídia inválida'),
  z.string().regex(uploadedImagePathPattern, 'Caminho de mídia inválido'),
]);

const materialUrlSchema = z.union([
  safeHttpUrlSchema('URL de material inválida'),
  z.string().regex(uploadedMaterialPathPattern, 'Caminho de material inválido'),
]);

const proofImageUrlSchema = z.union([
  safeHttpUrlSchema('URL de comprovante inválida'),
  z.string().regex(privateProofPathPattern, 'Caminho de comprovante inválido'),
]);

const attachmentUrlSchema = z.union([
  safeHttpUrlSchema('URL de anexo inválida'),
  z.string().regex(uploadedAnyPathPattern, 'Caminho de anexo inválido'),
  z.string().regex(privateProofPathPattern, 'Caminho de anexo privado inválido'),
]);

export const uuidSchema = z.string().uuid('Identificador inválido');

// --- FEED ---
export const postSchema = z.object({
  content: z.string().trim().min(1, 'Conteúdo não pode ser vazio').max(3000),
  media: z
    .array(
      z.object({
        url: postMediaUrlSchema,
        type: z.enum(['IMAGE', 'VIDEO']),
      })
    )
    .max(6)
    .optional(),
});

export const updatePostSchema = z.object({
  content: z.string().trim().min(1, 'Conteúdo não pode ser vazio').max(3000),
});

export const commentSchema = z.object({
  content: z.string().trim().min(1, 'Comentário não pode ser vazio').max(1500),
  parentId: z.string().uuid().optional(),
});

export const reportSchema = z.object({
  contentType: z.enum(['POST', 'COMMENT', 'USER', 'GUESTBOOK', 'PROJECT']).default('POST'),
  postId: z.string().uuid().optional(),
  commentId: z.string().uuid().optional(),
  targetUserId: z.string().uuid().optional(),
  reason: z.string().trim().min(3, 'Informe o motivo').max(120),
  description: z.string().trim().max(1000).optional(),
});

export const updateReportSchema = z.object({
  status: z.enum(['PENDING', 'ANALYZING', 'RESOLVED', 'REJECTED']),
  resolutionNote: z.string().trim().max(1000).optional(),
});

export type PostInput = z.infer<typeof postSchema>;
export type CommentInput = z.infer<typeof commentSchema>;
export type ReportInput = z.infer<typeof reportSchema>;

// --- EVENTS & CALENDAR ---
export const eventSchema = z.object({
  title: z.string().trim().min(3, 'Título muito curto').max(120),
  description: z.string().trim().min(10, 'Descrição muito curta').max(3000),
  date: z.string().min(1, 'Data obrigatória'),
  endDate: z.string().optional(),
  location: z.string().trim().min(3, 'Localização obrigatória').max(160),
  category: z.string().trim().min(2).max(60),
  coverImage: z.union([safeHttpUrlSchema('URL de capa inválida'), z.string().regex(uploadedImagePathPattern), z.literal('')]).optional(),
  attractions: z.string().max(1000).optional(),
  extraInfo: z.string().max(1000).optional(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PRIVATE'),
  limit: z.number().int().positive().optional(),
});

export const eventUpdateSchema = eventSchema.partial().extend({
  status: z.enum(['SCHEDULED', 'CANCELLED', 'COMPLETED']).optional(),
});

export const rsvpSchema = z.object({
  status: z.enum(['CONFIRMED', 'CANCELLED']),
});

export const commitmentSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().max(2000).optional(),
  type: z.enum(['MEETING', 'IMPORTANT_DATE', 'COMMITMENT', 'ACTIVITY']).default('MEETING'),
  startAt: z.string().min(1),
  endAt: z.string().optional(),
  location: z.string().max(160).optional(),
  visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PRIVATE'),
});

export type EventInput = z.infer<typeof eventSchema>;
export type CommitmentInput = z.infer<typeof commitmentSchema>;

// --- ACADEMIC ---
export const enrollSchema = z.object({
  courseId: z.string().uuid('Curso inválido'),
  type: z.enum(['MAIN', 'SECONDARY']).default('SECONDARY'),
});

export const sessionSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().max(1500).optional(),
  date: z.string().min(1),
  startTime: z.string().max(10).optional(),
  status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED']).default('SCHEDULED'),
  teacherNote: z.string().max(1000).optional(),
});

export const materialSchema = z.object({
  title: z.string().trim().min(2).max(120),
  url: materialUrlSchema,
  type: z.enum(['PDF', 'LINK', 'IMAGE']),
});

export const proofSchema = z.object({
  sessionId: z.string().uuid(),
  imageUrl: proofImageUrlSchema,
  observation: z.string().max(1000).optional(),
});

export const validateProofSchema = z.object({
  status: z.enum(['VALIDATED', 'REJECTED']),
  feedback: z.string().max(1000).optional(),
});

export const courseCompletionSchema = z.object({
  profileId: z.string().uuid(),
  status: z.enum(['APPROVED', 'REJECTED']).default('APPROVED'),
  notes: z.string().max(1000).optional(),
  emitMedal: z.boolean().default(true),
});

export const createMedalSchema = z.object({
  name: z.string().trim().min(2, 'Nome da medalha obrigatório').max(120),
  description: z.string().trim().min(2, 'Descrição obrigatória').max(500),
  icon: z.string().trim().max(60).optional(),
  criteria: z.string().trim().max(500).optional(),
});

export const emitMedalSchema = z.object({
  profileId: z.string().uuid('Perfil inválido'),
  medalId: z.string().uuid('Medalha inválida'),
  reason: z.string().trim().max(500).optional(),
});

export const createAchievementSchema = z.object({
  name: z.string().trim().min(2, 'Nome da conquista obrigatório').max(120),
  description: z.string().trim().min(2, 'Descrição obrigatória').max(500),
  icon: z.string().trim().max(60).optional(),
  category: z.string().trim().min(2).max(60).default('GENERAL'),
  type: z.enum(['AUTO', 'MANUAL']).default('MANUAL'),
  criteria: z.string().trim().max(500).optional(),
});

export const grantAchievementSchema = z.object({
  profileId: z.string().uuid('Perfil inválido'),
  achievementId: z.string().uuid('Conquista inválida'),
  reason: z.string().trim().max(500).optional(),
});

export type ProofInput = z.infer<typeof proofSchema>;

// --- MESSAGING ---
export const messageSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  attachments: z
    .array(
      z.object({
        url: attachmentUrlSchema,
        type: z.string().trim().min(1).max(40),
      })
    )
    .max(5)
    .optional(),
});

export const createConversationSchema = z.object({
  profileIds: z.array(z.string().uuid('Participante inválido')).min(1, 'Selecione pelo menos um participante').max(50),
  name: z.string().trim().max(80).optional(),
  isGroup: z.boolean().optional(),
});

export type MessageInput = z.infer<typeof messageSchema>;

// --- INSTITUTIONAL / ADMIN ---
export const announcementSchema = z.object({
  title: z.string().trim().min(3).max(140),
  content: z.string().trim().min(5).max(5000),
  category: z.enum(['GENERAL', 'ACADEMIC', 'EVENT', 'INSTITUTIONAL', 'ADMIN']).default('GENERAL'),
  priority: z.number().int().min(0).max(10).default(0),
  isPinned: z.boolean().default(false),
  expiresAt: z.string().optional().nullable(),
  courseId: z.string().uuid().optional().nullable(),
});

export const projectSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(3000),
  imageUrl: z.union([safeHttpUrlSchema('URL de imagem inválida'), z.string().regex(uploadedImagePathPattern), z.literal('')]).optional(),
  category: z.string().trim().min(2).max(60),
  link: safeOptionalHttpUrl('Link do projeto inválido'),
  status: z.enum(['ACTIVE', 'COMPLETED', 'PAUSED']).default('ACTIVE'),
});

export const guestbookSchema = z.object({
  content: z.string().trim().min(3, 'Mensagem muito curta').max(400, 'Máximo de 400 caracteres'),
  authorName: z.string().trim().min(2).max(60).optional(),
});

export const monthlyHighlightSchema = z.object({
  profileId: z.string().uuid(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2024).max(2100),
  description: z.string().max(1500).optional(),
  reason: z.string().trim().min(5).max(500),
  contributions: z.string().max(1500).optional(),
  imageUrl: safeOptionalHttpUrl('URL de imagem inválida'),
});

export const mansionKeyRequestSchema = z.object({
  reason: z.string().trim().min(5, 'Explique o motivo da solicitação').max(500),
});

export const reviewKeyRequestSchema = z.object({
  status: z.enum(['APPROVED', 'REJECTED']),
  responseNote: z.string().trim().max(500).optional(),
});

export const updateMansionSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(3000).optional(),
  coverImage: z.union([safeHttpUrlSchema('URL de capa inválida'), z.string().regex(uploadedImagePathPattern), z.literal('')]).nullable().optional(),
  tourVideoUrl: safeOptionalHttpUrl('URL de vídeo inválida').nullable().optional(),
  location: z.string().trim().max(160).optional(),
  typeLabel: z.string().trim().max(60).optional(),
  features: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
});

export const addAlbumMediaSchema = z.object({
  url: z.union([safeHttpUrlSchema('URL de mídia inválida'), z.string().regex(uploadedImagePathPattern)]),
  type: z.enum(['IMAGE', 'VIDEO']).default('IMAGE'),
  title: z.string().trim().max(140).optional(),
  description: z.string().trim().max(1000).optional(),
  environmentCategory: z.string().trim().max(60).optional(),
  order: z.coerce.number().int().min(0).max(10000).optional(),
});

export const radioTrackSchema = z.object({
  title: z.string().trim().min(2).max(120),
  artist: z.string().trim().min(2).max(120),
  sourceType: z.enum(['AUDIO', 'YOUTUBE']).default('AUDIO'),
  url: safeOptionalHttpUrl('URL de áudio inválida'),
  youtubeUrl: safeOptionalHttpUrl('URL do YouTube inválida'),
  duration: z.number().int().positive().optional(),
  playlistId: z.string().uuid().optional(),
});

export const radioRequestSchema = z.object({
  title: z.string({ required_error: 'Título da música é obrigatório.', invalid_type_error: 'Título da música deve ser um texto.' }).trim().min(2, 'Título da música deve ter pelo menos 2 caracteres.').max(120),
  artist: z.string({ required_error: 'Artista é obrigatório.', invalid_type_error: 'Artista deve ser um texto.' }).trim().min(2, 'Artista deve ter pelo menos 2 caracteres.').max(120),
  referenceUrl: z.preprocess(
    (value) => value === '' ? undefined : value,
    safeHttpUrlSchema('URL válida: informe um link http:// ou https://.').optional()
  ),
});

// --- RÁDIO: ÁUDIO ENVIADO DO DISPOSITIVO ---

export const AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/mp4',
  'audio/aac',
] as const;

export function audioMimeToExt(mime: string): string {
  switch (mime) {
    case 'audio/mpeg':
      return 'mp3';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/wav':
      return 'wav';
    case 'audio/mp4':
      return 'm4a';
    case 'audio/aac':
      return 'aac';
    default:
      return 'bin';
  }
}

export const radioAudioMetadataSchema = z.object({
  title: z.string().trim().min(2, 'Título muito curto').max(120, 'Título muito longo'),
  artist: z.string().trim().min(2, 'Artista muito curto').max(120, 'Artista muito longo'),
  duration: z.number().int().positive().optional(),
});

export type RadioAudioMetadataInput = z.infer<typeof radioAudioMetadataSchema>;

export const roleChangeSchema = z.object({
  role: z.nativeEnum(UserRole),
  reason: z.string().max(500).optional(),
});

export const suspendUserSchema = z.object({
  isSuspended: z.boolean(),
  reason: z.string().max(500).optional(),
});

export const createRoleSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Código obrigatório')
    .max(50, 'Código muito longo')
    .regex(/^[A-Za-z0-9_\s-]+$/, 'Código deve conter apenas letras, números, espaços ou _/-'),
  name: z.string().trim().min(2, 'Nome obrigatório').max(80, 'Nome muito longo'),
  description: z.string().trim().max(300).optional(),
  level: z.coerce.number().int().min(1).max(99).default(15),
});

export const updateRolePermissionsSchema = z.object({
  permissionIds: z.array(z.string().uuid('Permissão inválida')).max(100),
});

export const ALLOWED_SETTING_KEYS = [
  'guestbook_public',
  'social_instagram',
  'social_discord',
  'social_twitter',
  'lore_origin',
  'lore_philosophy',
  'lore_culture',
  'lore_objectives',
] as const;

export const updateSettingsSchema = z
  .object({
    guestbook_public: z.enum(['true', 'false']).optional(),
    social_instagram: safeOptionalHttpUrl('URL do Instagram inválida'),
    social_discord: safeOptionalHttpUrl('URL do Discord inválida'),
    social_twitter: safeOptionalHttpUrl('URL do Twitter/X inválida'),
    lore_origin: z.string().max(5000).optional(),
    lore_philosophy: z.string().max(5000).optional(),
    lore_culture: z.string().max(5000).optional(),
    lore_objectives: z.string().max(5000).optional(),
  })
  .strict('Chave de configuração não permitida');

// --- CINEMATICS & FRATERNITY RULES ---
export const cinematicYoutubeSchema = z.object({
  title: z.string().trim().min(2, 'Informe um título para a cinemática').max(140),
  description: z.string().trim().max(1500).optional().or(z.literal('')),
  category: z.string().trim().min(2).max(60).default('Fraternidade'),
  youtubeUrl: z.string().trim().min(8, 'Informe uma URL válida do YouTube').max(500),
});

export type CinematicYoutubeInput = z.infer<typeof cinematicYoutubeSchema>;

export function extractYoutubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

    let candidate: string | null = null;
    if (host === 'youtu.be') {
      candidate = parsed.pathname.split('/').filter(Boolean)[0] || null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (parsed.pathname === '/watch') {
        candidate = parsed.searchParams.get('v');
      } else {
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (['embed', 'shorts', 'live', 'v'].includes(segments[0])) {
          candidate = segments[1] || null;
        }
      }
    }

    if (candidate && /^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

export function isLeadershipOrStaff(role?: string | null): boolean {
  if (!role) return false;
  return (RoleHierarchy[role as UserRole] ?? 0) >= RoleHierarchy[UserRole.ABELHA_PRINCESA];
}

export const FRATERNITY_RULES: ReadonlyArray<{ number: number; title: string; text: string }> = [
  {
    number: 1,
    title: 'Zero Preconceito e Bullying',
    text: 'Não será tolerado nenhum tipo de preconceito, discriminação ou bullying entre os membros e não membros da fraternidade.',
  },
  {
    number: 2,
    title: 'Uniforme no Campus e Eventos',
    text: 'No campus da Universidade de RUA2, será obrigatório o uso do uniforme da fraternidade, e também durante eventos oficiais e atividades organizadas.',
  },
  {
    number: 3,
    title: 'Diretrizes da Universidade',
    text: 'Todos os membros devem respeitar e seguir as diretrizes e regulamentos estabelecidos pela universidade.',
  },
  {
    number: 4,
    title: 'Serviço Comunitário',
    text: 'A participação em atividades comunitárias e de serviço é encorajada para todos os membros da fraternidade.',
  },
  {
    number: 5,
    title: 'Álcool e Substâncias Controladas',
    text: 'O consumo de álcool e outras substâncias controladas é estritamente proibido nas instalações da fraternidade, a menos que autorizado em eventos específicos.',
  },
  {
    number: 6,
    title: 'Limpeza e Organização',
    text: 'Manter as áreas comuns da fraternidade limpas e organizadas é responsabilidade de todos os membros.',
  },
  {
    number: 7,
    title: 'Privacidade e Espaço Pessoal',
    text: 'Respeitar a privacidade e o espaço pessoal dos colegas de fraternidade é fundamental.',
  },
  {
    number: 8,
    title: 'Segurança e Bem-Estar',
    text: 'Qualquer comportamento que coloque em risco a segurança ou bem-estar dos membros será punido de acordo com as regras estabelecidas.',
  },
  {
    number: 9,
    title: 'Proibição de Atividades Ilegais',
    text: 'A participação em atividades ilegais é estritamente proibida e resultará em expulsão imediata da fraternidade.',
  },
  {
    number: 10,
    title: 'Ambiente Livre de Conteúdo Impróprio',
    text: 'Não será permitido nenhum tipo de conteúdo adulto ou de cunho preconceituoso nem que seja por "brincadeira" neste Discord e portal.',
  },
  {
    number: 11,
    title: 'Diversidade e Inclusão',
    text: 'Respeitar e promover a diversidade e inclusão é um princípio fundamental da fraternidade.',
  },
  {
    number: 12,
    title: 'Apoio Mútuo e Camaradagem',
    text: 'Promover um ambiente de apoio mútuo e camaradagem entre os membros é essencial.',
  },
  {
    number: 13,
    title: 'Linguagem Respeitosa',
    text: 'O uso de linguagem ofensiva ou inadequada não será tolerado em nenhum contexto.',
  },
  {
    number: 14,
    title: 'Respeito às Propriedades',
    text: 'Respeitar os espaços e propriedades dos outros membros da fraternidade é obrigatório.',
  },
  {
    number: 15,
    title: 'Conduta Ética e Moral',
    text: 'Manter uma conduta ética e moral em todas as interações é esperado de cada membro.',
  },
  {
    number: 16,
    title: 'Participação em Reuniões e Eventos',
    text: 'Participar ativamente das reuniões e eventos da fraternidade é encorajado.',
  },
  {
    number: 17,
    title: 'Liderança e Responsabilidade',
    text: 'Demonstrar liderança e responsabilidade em todas as atividades relacionadas à fraternidade é valorizado.',
  },
  {
    number: 18,
    title: 'Apoio à Liderança da Colmeia',
    text: 'Respeitar e apoiar as decisões e iniciativas dos líderes da fraternidade é importante para manter a coesão do grupo.',
  },
  {
    number: 19,
    title: 'Aprendizado e Crescimento',
    text: 'Promover um ambiente de aprendizado e crescimento pessoal é um objetivo compartilhado por todos os membros.',
  },
  {
    number: 20,
    title: 'Resolução Pacífica de Conflitos',
    text: 'Sempre buscar resolver conflitos de forma pacífica e construtiva, priorizando a harmonia e o bem-estar da fraternidade como um todo.',
  },
];
