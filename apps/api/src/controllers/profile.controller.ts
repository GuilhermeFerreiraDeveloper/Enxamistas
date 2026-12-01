import { NextFunction, Request, Response } from 'express';
import { ProfileService } from '../services/profile.service';
import { astrologyPlaceSearchSchema, updateProfileSchema } from '@enxamistas/shared';
import { AppError } from '../errors/AppError';
import { astrologyService } from '../services/astrology.service';

const profileService = new ProfileService();

export class ProfileController {
  async searchAstrologyPlaces(req: any, res: Response, next: NextFunction) {
    try {
      const { query } = astrologyPlaceSearchSchema.parse({ query: req.query.q });
      const places = await astrologyService.searchPlaces(query);
      res.status(200).json({ places });
    } catch (error) {
      next(error);
    }
  }

  async getMe(req: any, res: Response, next: NextFunction) {
    try {
      const profile = await profileService.getProfile(req.user.id);
      res.status(200).json(profile);
    } catch (error) {
      next(error);
    }
  }

  async updateMe(req: any, res: Response, next: NextFunction) {
    try {
      const validated = updateProfileSchema.parse(req.body);
      const profile = await profileService.updateProfile(req.user.id, validated);
      res.status(200).json(profile);
    } catch (error) {
      next(error);
    }
  }

  async getPublicMembers(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await profileService.getPublicMembers(req.query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async getPublicMember(req: Request, res: Response, next: NextFunction) {
    try {
      const profile = await profileService.getPublicMember(req.params.profileId);
      if (!profile) throw new AppError('Membro não encontrado ou indisponível.', 404, 'PROFILE_NOT_FOUND');
      res.status(200).json(profile);
    } catch (error) {
      next(error);
    }
  }

  async getMembers(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await profileService.getMembers(req.query);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  }

  async getProfileByPassport(req: Request, res: Response, next: NextFunction) {
    try {
      const { passport } = req.params;
      const profile = await profileService.getProfileByPassport(passport);
      if (!profile) {
        throw new AppError('Perfil não encontrado', 404, 'PROFILE_NOT_FOUND');
      }
      res.status(200).json(profile);
    } catch (error) {
      next(error);
    }
  }
}
