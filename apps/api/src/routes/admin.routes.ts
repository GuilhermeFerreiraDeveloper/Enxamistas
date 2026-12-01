import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { authMiddleware } from '../middlewares/auth.middleware';
import { permissionMiddleware } from '../middlewares/role.middleware';
import { UserRole } from '@enxamistas/shared';

const router = Router();
const controller = new AdminController();

router.use(authMiddleware, permissionMiddleware('admin.access', UserRole.ABELHA_PRINCESA));

router.get('/metrics', controller.metrics);
router.get('/registrations/pending', controller.pendingRegistrations);
router.put(
  '/members/:userId/registration',
  permissionMiddleware('members.moderate', UserRole.ABELHA_PRINCESA),
  controller.reviewRegistration
);
router.get('/members', controller.listMembers);
router.put('/members/:userId', controller.updateMember);
router.put(
  '/members/:userId/role',
  permissionMiddleware('roles.manage', UserRole.ABELHA_PRINCESA),
  controller.changeRole
);
router.put(
  '/members/:userId/suspend',
  permissionMiddleware('members.moderate', UserRole.ABELHA_PRINCESA),
  controller.suspendUser
);
router.put(
  '/profiles/:profileId/main-course',
  permissionMiddleware('academic.manage', UserRole.ABELHA_PRINCESA),
  controller.changeMainCourse
);
router.put(
  '/profiles/:profileId/courses/:courseId/complete',
  permissionMiddleware('academic.manage', UserRole.ABELHA_PRINCESA),
  controller.completeMemberCourse
);
router.post('/profiles/:profileId/medals', controller.grantMemberMedal);
router.delete('/profiles/:profileId/medals/:userMedalId', controller.removeMemberMedal);

router.get('/roles', controller.getRoles);
router.post(
  '/roles',
  permissionMiddleware('roles.manage', UserRole.ABELHA_PRINCESA),
  controller.createRole
);
router.put(
  '/roles/:roleId/permissions',
  permissionMiddleware('roles.manage', UserRole.ABELHA_PRINCESA),
  controller.updateRolePermissions
);

router.get('/proofs/pending', controller.pendingProofs);
router.get('/reports', controller.listReports);
router.put('/reports/:id', controller.updateReport);
router.get('/key-requests', controller.listKeyRequests);
router.get('/settings', controller.getSettings);
router.put('/settings', controller.updateSettings);
router.get('/audit-logs', controller.auditLogs);

export default router;
