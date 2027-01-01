import { Router } from 'express';
import { AcademicController } from '../controllers/academic.controller.js';
import { authenticateUser, requirePermission } from '../middlewares/auth.middleware.js';
import { validateRequest } from '../middlewares/validate.middleware.js';
import { PERMISSIONS } from '../constants/index.js';
import {
  academicIdParamSchema,
  academicYearCreateSchema,
  academicYearUpdateSchema,
  classSectionCreateSchema,
  classSectionUpdateSchema,
  enrollmentCreateSchema,
  enrollmentUpdateSchema,
  subjectAllocationCreateSchema,
  subjectAllocationUpdateSchema,
  subjectCatalogCreateSchema,
  subjectCatalogUpdateSchema,
} from '../schemas/academic.schema.js';

const router = Router();

router.use(authenticateUser);

// Academic Years
router.get(
  '/academic-years',
  requirePermission(PERMISSIONS.ACADEMICS_READ),
  AcademicController.listAcademicYears
);
router.post(
  '/academic-years',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ body: academicYearCreateSchema }),
  AcademicController.createAcademicYear
);
router.patch(
  '/academic-years/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema, body: academicYearUpdateSchema }),
  AcademicController.updateAcademicYear
);
router.delete(
  '/academic-years/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema }),
  AcademicController.deleteAcademicYear
);

// Class Sections
router.get(
  '/class-sections',
  requirePermission(PERMISSIONS.ACADEMICS_READ),
  AcademicController.listClassSections
);
router.post(
  '/class-sections',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ body: classSectionCreateSchema }),
  AcademicController.createClassSection
);
router.patch(
  '/class-sections/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema, body: classSectionUpdateSchema }),
  AcademicController.updateClassSection
);
router.delete(
  '/class-sections/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema }),
  AcademicController.deleteClassSection
);

// Subject Catalog
router.get(
  '/subjects',
  requirePermission(PERMISSIONS.ACADEMICS_READ),
  AcademicController.listSubjects
);
router.post(
  '/subjects',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ body: subjectCatalogCreateSchema }),
  AcademicController.createSubject
);
router.patch(
  '/subjects/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema, body: subjectCatalogUpdateSchema }),
  AcademicController.updateSubject
);
router.delete(
  '/subjects/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema }),
  AcademicController.deleteSubject
);

// Subject Allocations (ClassSection + Subject + Teacher)
router.get(
  '/allocations',
  requirePermission(PERMISSIONS.ACADEMICS_READ),
  AcademicController.listSubjectAllocations
);
router.post(
  '/allocations',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ body: subjectAllocationCreateSchema }),
  AcademicController.createSubjectAllocation
);
router.patch(
  '/allocations/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema, body: subjectAllocationUpdateSchema }),
  AcademicController.updateSubjectAllocation
);
router.delete(
  '/allocations/:id',
  requirePermission(PERMISSIONS.ACADEMICS_MANAGE),
  validateRequest({ params: academicIdParamSchema }),
  AcademicController.deleteSubjectAllocation
);

// Enrollments
router.get(
  '/enrollments',
  requirePermission(PERMISSIONS.ENROLLMENTS_READ),
  AcademicController.listEnrollments
);
router.post(
  '/enrollments',
  requirePermission(PERMISSIONS.ENROLLMENTS_MANAGE),
  validateRequest({ body: enrollmentCreateSchema }),
  AcademicController.createEnrollment
);
router.patch(
  '/enrollments/:id',
  requirePermission(PERMISSIONS.ENROLLMENTS_MANAGE),
  validateRequest({ params: academicIdParamSchema, body: enrollmentUpdateSchema }),
  AcademicController.updateEnrollment
);
router.delete(
  '/enrollments/:id',
  requirePermission(PERMISSIONS.ENROLLMENTS_MANAGE),
  validateRequest({ params: academicIdParamSchema }),
  AcademicController.deleteEnrollment
);

export default router;
