import crypto from 'crypto';
import { Types } from 'mongoose';
import { FeeStructure, IFeeStructure } from '../models/feeStructure.model.js';
import { FeeInvoice } from '../models/fee.model.js';
import { Payment } from '../models/payment.model.js';
import { AcademicYear } from '../models/academicYear.model.js';
import { Enrollment } from '../models/enrollment.model.js';
import { School } from '../models/school.model.js';
import { User } from '../models/user.model.js';
import { config } from '../config/env.js';
import { FEE_STATUS, ROLES } from '../constants/index.js';
import { AppError } from '../errors/app-error.js';
import { TokenPayload } from '../utils/token.js';
import { requireTenantSchoolId } from '../middlewares/auth.middleware.js';
import { NotificationService } from './notification.service.js';
import { PdfService } from './pdf.service.js';
import { CreateFeeStructureInput, VerifyPaymentInput } from '../schemas/phase34.schema.js';

export function verifyRazorpayCheckoutSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string;
}): boolean {
  const expected = crypto
    .createHmac('sha256', params.secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(params.signature.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string | Buffer;
  signature: string;
  webhookSecret: string;
}): boolean {
  const expected = crypto
    .createHmac('sha256', params.webhookSecret)
    .update(params.rawBody)
    .digest('hex');

  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(params.signature.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function assertInvoiceOwnerAccess(studentId: Types.ObjectId, actor: TokenPayload): Promise<void> {
  if (actor.role === ROLES.STUDENT && studentId.toString() !== actor.userId) {
    throw AppError.forbidden('Students can only pay or download receipts for their own invoices');
  }
  if (actor.role === ROLES.PARENT) {
    const parentDoc = await User.findById(actor.userId).select('studentIds');
    const isChild = Boolean(parentDoc?.studentIds?.some((id) => id.toString() === studentId.toString()));
    if (!isChild) {
      throw AppError.forbidden('Parent account is not linked to this student invoice');
    }
  }
}

export class PaymentService {
  static async createFeeStructure(
    input: CreateFeeStructureInput,
    actor: TokenPayload
  ): Promise<{ feeStructure: IFeeStructure; invoicesGenerated: number }> {
    const schoolId = requireTenantSchoolId(actor, input.schoolId);

    const academicYear = input.academicYearId
      ? await AcademicYear.findOne({ _id: new Types.ObjectId(input.academicYearId), schoolId })
      : (await AcademicYear.findOne({ schoolId, isActive: true })) ||
        (await AcademicYear.findOne({ schoolId }).sort({ startDate: -1 }));

    if (!academicYear) {
      throw AppError.badRequest('No Academic Year configured for this school');
    }

    const exists = await FeeStructure.findOne({
      schoolId,
      academicYearId: academicYear._id,
      name: input.name.trim(),
    });
    if (exists) {
      throw AppError.conflict(`Fee structure '${input.name}' already exists for ${academicYear.label}`);
    }

    const feeStructure = await FeeStructure.create({
      schoolId,
      academicYearId: academicYear._id,
      classSectionId: input.classSectionId ? new Types.ObjectId(input.classSectionId) : null,
      name: input.name.trim(),
      category: input.category,
      amount: input.amount,
      frequency: input.frequency,
      dueDay: input.dueDay,
      isActive: true,
      createdBy: new Types.ObjectId(actor.userId),
    });

    let invoicesGenerated = 0;
    if (input.generateInvoicesForSection) {
      const enrollments = await Enrollment.find({
        schoolId,
        academicYearId: academicYear._id,
        status: 'ACTIVE',
        ...(input.classSectionId ? { classSectionId: new Types.ObjectId(input.classSectionId) } : {}),
      }).select('studentId');

      const now = new Date();
      const dueDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, input.dueDay));

      for (const enr of enrollments) {
        await FeeInvoice.create({
          schoolId,
          studentId: enr.studentId,
          feeStructureId: feeStructure._id,
          academicYearId: academicYear._id,
          title: feeStructure.name,
          category: feeStructure.category,
          amount: feeStructure.amount,
          dueDate,
          status: FEE_STATUS.PENDING,
          issuedBy: new Types.ObjectId(actor.userId),
        });
        invoicesGenerated += 1;
      }
    }

    return { feeStructure, invoicesGenerated };
  }

  static async listFeeStructures(actor: TokenPayload, requestedSchoolId?: string) {
    const schoolId = requireTenantSchoolId(actor, requestedSchoolId);
    return FeeStructure.find({ schoolId })
      .populate('academicYearId', 'label isActive')
      .populate('classSectionId', 'grade section')
      .sort({ createdAt: -1 });
  }

  static async getFeeCollectionOverview(actor: TokenPayload, requestedSchoolId?: string) {
    const schoolId = requireTenantSchoolId(actor, requestedSchoolId);

    const [structures, invoices, payments] = await Promise.all([
      FeeStructure.find({ schoolId }).populate('classSectionId', 'grade section').sort({ createdAt: -1 }),
      FeeInvoice.find({ schoolId })
        .populate('studentId', 'fullName email classGrade')
        .sort({ createdAt: -1 })
        .limit(200),
      Payment.find({ schoolId })
        .populate('studentId', 'fullName email')
        .populate('invoiceId', 'title category')
        .sort({ createdAt: -1 })
        .limit(100),
    ]);

    const totalBilled = invoices.reduce((s, inv) => s + inv.amount, 0);
    const totalCollected = invoices
      .filter((inv) => inv.status === FEE_STATUS.PAID)
      .reduce((s, inv) => s + inv.amount, 0);
    const pendingCount = invoices.filter((inv) => inv.status === FEE_STATUS.PENDING).length;
    const overdueCount = invoices.filter((inv) => inv.status === FEE_STATUS.OVERDUE).length;

    return {
      summary: {
        totalBilled,
        totalCollected,
        totalOutstanding: totalBilled - totalCollected,
        collectionRate: totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 100,
        pendingCount,
        overdueCount,
        totalPayments: payments.filter((p) => p.status === 'PAID').length,
      },
      structures,
      invoices,
      payments,
    };
  }

  static async createRazorpayOrder(invoiceId: string, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const invoice = await FeeInvoice.findOne({ _id: new Types.ObjectId(invoiceId), schoolId });
    if (!invoice) {
      throw AppError.notFound('Fee invoice not found in your school');
    }

    await assertInvoiceOwnerAccess(invoice.studentId, actor);

    if (invoice.status === FEE_STATUS.PAID) {
      throw AppError.conflict('This invoice has already been paid');
    }

    const amountPaise = Math.round(invoice.amount * 100);
    const receipt = `rcpt_${invoice._id.toString().slice(-10)}_${Date.now().toString().slice(-6)}`;
    let razorpayOrderId = `order_mentora_${crypto.randomBytes(8).toString('hex')}`;

    const hasLiveKeys =
      Boolean(config.razorpay.keyId) &&
      Boolean(config.razorpay.keySecret) &&
      !config.razorpay.keyId.includes('your_key_id');

    if (hasLiveKeys) {
      const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            invoiceId: invoice._id.toString(),
            schoolId: schoolId.toString(),
            studentId: invoice.studentId.toString(),
          },
        }),
      });
      if (!rzpRes.ok) {
        const errBody = await rzpRes.text();
        throw new AppError(`Razorpay order creation failed: ${errBody}`, 502);
      }
      const orderData = (await rzpRes.json()) as { id: string };
      razorpayOrderId = orderData.id;
    }

    invoice.razorpayOrderId = razorpayOrderId;
    await invoice.save();

    const payment = await Payment.create({
      schoolId,
      invoiceId: invoice._id,
      studentId: invoice.studentId,
      amount: invoice.amount,
      currency: 'INR',
      provider: 'RAZORPAY',
      razorpayOrderId,
      status: 'CREATED',
      receiptNumber: receipt,
    });

    return {
      orderId: razorpayOrderId,
      amountPaise,
      amount: invoice.amount,
      currency: 'INR',
      keyId: config.razorpay.keyId || 'rzp_test_mentora_dev',
      invoiceId: invoice._id.toString(),
      paymentRecordId: payment._id.toString(),
      receipt,
    };
  }

  static async settleInvoicePayment(params: {
    invoiceId?: string;
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature?: string;
    webhookEventId?: string;
    rawPayload?: Record<string, unknown>;
  }) {
    const existingSettled = await Payment.findOne({
      $or: [
        { razorpayPaymentId: params.razorpayPaymentId, status: 'PAID' },
        ...(params.webhookEventId ? [{ webhookEventId: params.webhookEventId, status: 'PAID' }] : []),
      ],
    });

    if (existingSettled) {
      const existingInvoice = await FeeInvoice.findById(existingSettled.invoiceId);
      return {
        idempotentReplay: true,
        alreadyPaid: true,
        payment: existingSettled,
        invoice: existingInvoice,
      };
    }

    const invoice = params.invoiceId
      ? await FeeInvoice.findById(params.invoiceId)
      : await FeeInvoice.findOne({ razorpayOrderId: params.razorpayOrderId });

    if (!invoice) {
      throw AppError.notFound('Matching FeeInvoice not found for payment settlement');
    }

    if (invoice.status === FEE_STATUS.PAID) {
      const settledPayment = await Payment.findOne({ invoiceId: invoice._id, status: 'PAID' });
      return {
        idempotentReplay: true,
        alreadyPaid: true,
        payment: settledPayment,
        invoice,
      };
    }

    const paidAt = new Date();
    const receiptNumber =
      invoice.receiptNumber || `REC-${invoice.schoolId.toString().slice(-4).toUpperCase()}-${Date.now().toString().slice(-6)}`;

    const updatedInvoice = await FeeInvoice.findOneAndUpdate(
      { _id: invoice._id, status: { $ne: FEE_STATUS.PAID } },
      {
        $set: {
          status: FEE_STATUS.PAID,
          paidAt,
          paymentReference: params.razorpayPaymentId,
          razorpayOrderId: params.razorpayOrderId,
          receiptNumber,
        },
      },
      { new: true }
    );

    if (!updatedInvoice) {
      return {
        idempotentReplay: true,
        alreadyPaid: true,
        payment: await Payment.findOne({ invoiceId: invoice._id, status: 'PAID' }),
        invoice: await FeeInvoice.findById(invoice._id),
      };
    }

    const paymentDoc = await Payment.findOneAndUpdate(
      { razorpayOrderId: params.razorpayOrderId, invoiceId: invoice._id },
      {
        $set: {
          schoolId: invoice.schoolId,
          invoiceId: invoice._id,
          studentId: invoice.studentId,
          amount: invoice.amount,
          currency: 'INR',
          provider: 'RAZORPAY',
          razorpayOrderId: params.razorpayOrderId,
          razorpayPaymentId: params.razorpayPaymentId,
          razorpaySignature: params.razorpaySignature || null,
          ...(params.webhookEventId ? { webhookEventId: params.webhookEventId } : {}),
          status: 'PAID',
          receiptNumber,
          paidAt,
          rawPayload: params.rawPayload || {},
        },
      },
      { upsert: true, new: true }
    );

    void NotificationService.createNotification({
      schoolId: invoice.schoolId,
      recipientId: invoice.studentId,
      senderName: 'Mentora Finance Desk',
      senderRole: 'ADMIN',
      title: `Fee Receipt Issued: ${receiptNumber}`,
      message: `Payment of INR ${invoice.amount} for "${invoice.title}" confirmed (Ref: ${params.razorpayPaymentId}).`,
      type: 'ADMIN_UPDATE',
      targetTab: 'fees',
    });

    return {
      idempotentReplay: false,
      alreadyPaid: false,
      payment: paymentDoc,
      invoice: updatedInvoice,
    };
  }

  static async verifyClientPayment(input: VerifyPaymentInput, actor: TokenPayload) {
    const schoolId = requireTenantSchoolId(actor);
    const invoice = await FeeInvoice.findOne({ _id: new Types.ObjectId(input.invoiceId), schoolId });
    if (!invoice) throw AppError.notFound('Fee invoice not found in your school');

    await assertInvoiceOwnerAccess(invoice.studentId, actor);

    const secret = config.razorpay.keySecret || config.razorpay.webhookSecret;
    const isValid = verifyRazorpayCheckoutSignature({
      orderId: input.razorpayOrderId,
      paymentId: input.razorpayPaymentId,
      signature: input.razorpaySignature,
      secret,
    });

    if (!isValid) {
      throw AppError.unauthorized('Invalid Razorpay checkout signature');
    }

    return PaymentService.settleInvoicePayment({
      invoiceId: invoice._id.toString(),
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      razorpaySignature: input.razorpaySignature,
    });
  }

  static async handleRazorpayWebhook(params: {
    rawBody: string | Buffer;
    signature: string;
    eventId?: string;
    payload: {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            notes?: { invoiceId?: string };
          };
        };
      };
    };
  }) {
    if (!params.signature) {
      throw AppError.unauthorized('Missing x-razorpay-signature header');
    }

    const isValid = verifyRazorpayWebhookSignature({
      rawBody: params.rawBody,
      signature: params.signature,
      webhookSecret: config.razorpay.webhookSecret,
    });

    if (!isValid) {
      throw AppError.unauthorized('Invalid Razorpay webhook signature');
    }

    const entity = params.payload?.payload?.payment?.entity;
    const razorpayPaymentId = entity?.id;
    const razorpayOrderId = entity?.order_id;
    const invoiceId = entity?.notes?.invoiceId;

    if (!razorpayPaymentId || !razorpayOrderId) {
      throw AppError.badRequest('Webhook payload missing payment entity order_id or payment id');
    }

    return PaymentService.settleInvoicePayment({
      invoiceId,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature: params.signature,
      webhookEventId: params.eventId,
      rawPayload: params.payload as unknown as Record<string, unknown>,
    });
  }

  static async generateFeeReceiptPdfBuffer(invoiceId: string, actor: TokenPayload): Promise<Buffer> {
    const schoolId = requireTenantSchoolId(actor);
    const invoice = await FeeInvoice.findOne({ _id: new Types.ObjectId(invoiceId), schoolId }).populate(
      'studentId',
      'fullName email classGrade'
    );

    if (!invoice) throw AppError.notFound('Fee invoice not found in your school');

    const stuObj = invoice.studentId as unknown as {
      _id: Types.ObjectId;
      fullName: string;
      email: string;
      classGrade?: string;
    };

    await assertInvoiceOwnerAccess(stuObj._id, actor);

    if (invoice.status !== FEE_STATUS.PAID) {
      throw AppError.badRequest('Fee receipt is only available for PAID invoices');
    }

    const school = await School.findById(schoolId);
    const receiptNumber =
      invoice.receiptNumber || `REC-${invoice._id.toString().slice(-8).toUpperCase()}`;

    return PdfService.generateFeeReceiptPdf({
      schoolName: school?.name || 'Mentora School',
      schoolAddress: school?.address || '',
      schoolCode: school?.code || 'MENTORA',
      receiptNumber,
      studentName: stuObj.fullName,
      studentEmail: stuObj.email,
      classGrade: stuObj.classGrade || 'Student',
      invoiceTitle: invoice.title,
      category: invoice.category,
      amount: invoice.amount,
      currency: 'INR',
      paymentReference: invoice.paymentReference || 'VERIFIED',
      razorpayOrderId: invoice.razorpayOrderId || null,
      paidAt: invoice.paidAt || invoice.updatedAt,
    });
  }
}
