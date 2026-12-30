import { prisma } from '@school-saas/db';
import { IssueTransferCertificateInput } from '@school-saas/contracts';

export interface TransferCertificateResult {
  id: string;
  tcNumber: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  issueDate: string;
  leavingReason: string;
  conductRemarks: string;
  duesCleared: boolean;
  lastClassPassed: string;
  promotedToClass: string | null;
  status: string;
}

export async function issueTransferCertificate(
  schoolId: string,
  actorUserId: string,
  input: IssueTransferCertificateInput
): Promise<TransferCertificateResult> {
  const student = await prisma.student.findFirst({
    where: { id: input.studentId, schoolId },
    include: {
      feeInvoices: { where: { status: { not: 'CANCELLED' } } },
      transferCertificate: true,
    },
  });

  if (!student) {
    throw new Error('Student not found in this school');
  }

  if (student.status !== 'ACTIVE') {
    throw new Error(`Cannot issue a transfer certificate for a ${student.status.toLowerCase()} student`);
  }

  if (student.transferCertificate) {
    throw new Error(`Transfer Certificate already issued (TC No: ${student.transferCertificate.tcNumber})`);
  }

  // Check if dues are cleared
  const hasOutstandingDues = student.feeInvoices.some(
    (inv: { paidPaise: bigint; totalPaise: bigint; status: string }) =>
      inv.paidPaise < inv.totalPaise || inv.status !== 'PAID'
  );

  const duesCleared = !hasOutstandingDues;
  const tcNumber = `TC/${new Date().getFullYear()}/${student.admissionNo}`;

  // Execute in a transaction for atomicity & audit logging
  const result = await prisma.$transaction(async (tx: any) => {
    // 1. Create Transfer Certificate
    const tc = await tx.transferCertificate.create({
      data: {
        schoolId,
        studentId: student.id,
        tcNumber,
        leavingReason: input.leavingReason,
        conductRemarks: input.conductRemarks || 'Good',
        duesCleared,
        lastClassPassed: input.lastClassPassed,
        promotedToClass: input.promotedToClass || null,
        status: 'ISSUED',
      },
    });

    // 2. Mark student and current enrollment as transferred together.
    const updatedStudent = await tx.student.updateMany({
      where: { id: student.id, schoolId, status: 'ACTIVE' },
      data: { status: 'TRANSFERRED' },
    });
    if (updatedStudent.count !== 1) {
      throw new Error('Student status changed while issuing the transfer certificate');
    }
    await tx.studentEnrollment.updateMany({
      where: { schoolId, studentId: student.id, enrollmentStatus: 'ACTIVE' },
      data: { enrollmentStatus: 'TRANSFERRED' },
    });

    // 3. Create tamper-evident audit log
    await tx.auditLog.create({
      data: {
        schoolId,
        actorUserId,
        action: 'TRANSFER_CERTIFICATE_ISSUED',
        entityType: 'Student',
        entityId: student.id,
        details: {
          tcNumber,
          leavingReason: input.leavingReason,
          duesCleared,
          lastClassPassed: input.lastClassPassed,
          promotedToClass: input.promotedToClass || null,
        },
      },
    });

    return tc;
  });

  return {
    id: result.id,
    tcNumber: result.tcNumber,
    studentId: student.id,
    studentName: student.fullName,
    admissionNo: student.admissionNo,
    issueDate: result.issueDate.toISOString(),
    leavingReason: result.leavingReason,
    conductRemarks: result.conductRemarks,
    duesCleared: result.duesCleared,
    lastClassPassed: result.lastClassPassed,
    promotedToClass: result.promotedToClass,
    status: result.status,
  };
}
