import { Request, Response } from 'express';
import { CourseworkService } from '../services/coursework.service.js';
import { ExamService } from '../services/exam.service.js';
import { PaymentService } from '../services/payment.service.js';
import { MessagingService } from '../services/messaging.service.js';
import { ApiResponse } from '../utils/api-response.js';
import { HTTP_STATUS } from '../constants/index.js';
import { asyncHandler } from '../utils/async-handler.js';

export class Phase34Controller {
  // Coursework
  static createAssignment = asyncHandler(async (req: Request, res: Response) => {
    const doc = await CourseworkService.createAssignment(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Assignment created', doc));
  });

  static listAssignments = asyncHandler(async (req: Request, res: Response) => {
    const list = await CourseworkService.listAssignments(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      classSectionId:
        typeof req.query.classSectionId === 'string' ? req.query.classSectionId : undefined,
      subjectId: typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Assignments retrieved', list));
  });

  static submitAssignment = asyncHandler(async (req: Request, res: Response) => {
    const sub = await CourseworkService.submitAssignment(
      req.params.id as string,
      req.body,
      req.user!
    );
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Assignment submitted', sub));
  });

  static listSubmissions = asyncHandler(async (req: Request, res: Response) => {
    const list = await CourseworkService.listSubmissions(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Submissions retrieved', list));
  });

  static gradeSubmission = asyncHandler(async (req: Request, res: Response) => {
    const sub = await CourseworkService.gradeSubmission(
      req.params.id as string,
      req.body,
      req.user!
    );
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Submission graded', sub));
  });

  // Exams & Report Cards
  static createExam = asyncHandler(async (req: Request, res: Response) => {
    const exam = await ExamService.createExam(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Exam created', exam));
  });

  static listExams = asyncHandler(async (req: Request, res: Response) => {
    const list = await ExamService.listExams(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      classSectionId:
        typeof req.query.classSectionId === 'string' ? req.query.classSectionId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Exams retrieved', list));
  });

  static bulkUpsertMarks = asyncHandler(async (req: Request, res: Response) => {
    const rows = await ExamService.bulkUpsertMarks(req.params.id as string, req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Exam marks saved (DRAFT)', rows));
  });

  static submitMarks = asyncHandler(async (req: Request, res: Response) => {
    const result = await ExamService.submitMarksForApproval(
      req.params.id as string,
      (req.body as { subjectId: string }).subjectId,
      req.user!
    );
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Marks submitted for Principal approval', result));
  });

  static reviewAndPublishExam = asyncHandler(async (req: Request, res: Response) => {
    const result = await ExamService.reviewAndPublishExam(
      req.params.id as string,
      req.body,
      req.user!
    );
    res.status(HTTP_STATUS.OK).json(ApiResponse.success(`Exam workflow action '${result.action}' completed`, result));
  });

  static listExamResults = asyncHandler(async (req: Request, res: Response) => {
    const rows = await ExamService.listExamResults(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      examId: typeof req.query.examId === 'string' ? req.query.examId : undefined,
      subjectId: typeof req.query.subjectId === 'string' ? req.query.subjectId : undefined,
      workflowStatus:
        typeof req.query.workflowStatus === 'string' ? req.query.workflowStatus : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Exam results retrieved', rows));
  });

  static listReportCards = asyncHandler(async (req: Request, res: Response) => {
    const cards = await ExamService.listReportCards(req.user!, {
      schoolId: typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined,
      examId: typeof req.query.examId === 'string' ? req.query.examId : undefined,
      studentId: typeof req.query.studentId === 'string' ? req.query.studentId : undefined,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Report cards retrieved', cards));
  });

  static downloadReportCardPdf = asyncHandler(async (req: Request, res: Response) => {
    const pdfBuffer = await ExamService.generateReportCardPdfBuffer(
      req.params.id as string,
      req.user!
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="report-card-${req.params.id}.pdf"`);
    res.status(HTTP_STATUS.OK).send(pdfBuffer);
  });

  // Fees & Razorpay Payments
  static createFeeStructure = asyncHandler(async (req: Request, res: Response) => {
    const result = await PaymentService.createFeeStructure(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Fee structure created', result));
  });

  static listFeeStructures = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const list = await PaymentService.listFeeStructures(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Fee structures retrieved', list));
  });

  static getFeeCollectionOverview = asyncHandler(async (req: Request, res: Response) => {
    const schoolId = typeof req.query.schoolId === 'string' ? req.query.schoolId : undefined;
    const data = await PaymentService.getFeeCollectionOverview(req.user!, schoolId);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Fee collection overview retrieved', data));
  });

  static createPaymentOrder = asyncHandler(async (req: Request, res: Response) => {
    const { invoiceId } = req.body as { invoiceId: string };
    const order = await PaymentService.createRazorpayOrder(invoiceId, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Razorpay order created', order));
  });

  static verifyClientPayment = asyncHandler(async (req: Request, res: Response) => {
    const result = await PaymentService.verifyClientPayment(req.body, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Payment verified and settled', result));
  });

  static handleRazorpayWebhook = asyncHandler(async (req: Request, res: Response) => {
    const signature =
      typeof req.headers['x-razorpay-signature'] === 'string'
        ? req.headers['x-razorpay-signature']
        : '';
    const eventId =
      typeof req.headers['x-razorpay-event-id'] === 'string'
        ? req.headers['x-razorpay-event-id']
        : undefined;
    const rawBody =
      (req as Request & { rawBody?: Buffer }).rawBody || JSON.stringify(req.body);

    const result = await PaymentService.handleRazorpayWebhook({
      rawBody,
      signature,
      eventId,
      payload: req.body,
    });
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Webhook processed', result));
  });

  static downloadFeeReceiptPdf = asyncHandler(async (req: Request, res: Response) => {
    const pdfBuffer = await PaymentService.generateFeeReceiptPdfBuffer(
      req.params.id as string,
      req.user!
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fee-receipt-${req.params.id}.pdf"`);
    res.status(HTTP_STATUS.OK).send(pdfBuffer);
  });

  // Moderated Messaging
  static startConversation = asyncHandler(async (req: Request, res: Response) => {
    const conv = await MessagingService.startOrGetConversation(req.body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Conversation ready', conv));
  });

  static listConversations = asyncHandler(async (req: Request, res: Response) => {
    const list = await MessagingService.listConversations(req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Conversations retrieved', list));
  });

  static listMessages = asyncHandler(async (req: Request, res: Response) => {
    const msgs = await MessagingService.listMessages(req.params.id as string, req.user!);
    res.status(HTTP_STATUS.OK).json(ApiResponse.success('Messages retrieved', msgs));
  });

  static sendMessage = asyncHandler(async (req: Request, res: Response) => {
    const { body } = req.body as { body: string };
    const msg = await MessagingService.sendMessage(req.params.id as string, body, req.user!);
    res.status(HTTP_STATUS.CREATED).json(ApiResponse.success('Message sent', msg));
  });
}
