import { z } from 'zod';

// ==========================================
// CBSE & ICSE GRADING CALCULATION UTILITIES
// ==========================================

export interface CbseGradeResult {
  grade: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'D' | 'E1' | 'E2';
  gradePoint: number;
  remarks: string;
}

export function calculateCbseGrade(marksPercentage: number): CbseGradeResult {
  if (marksPercentage >= 91) return { grade: 'A1', gradePoint: 10.0, remarks: 'Outstanding' };
  if (marksPercentage >= 81) return { grade: 'A2', gradePoint: 9.0, remarks: 'Excellent' };
  if (marksPercentage >= 71) return { grade: 'B1', gradePoint: 8.0, remarks: 'Very Good' };
  if (marksPercentage >= 61) return { grade: 'B2', gradePoint: 7.0, remarks: 'Good' };
  if (marksPercentage >= 51) return { grade: 'C1', gradePoint: 6.0, remarks: 'Fair' };
  if (marksPercentage >= 41) return { grade: 'C2', gradePoint: 5.0, remarks: 'Average' };
  if (marksPercentage >= 33) return { grade: 'D', gradePoint: 4.0, remarks: 'Pass' };
  if (marksPercentage >= 21) return { grade: 'E1', gradePoint: 0.0, remarks: 'Needs Improvement' };
  return { grade: 'E2', gradePoint: 0.0, remarks: 'Needs Improvement' };
}

export interface IcseGradeResult {
  grade: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9';
  standard: 'Very Good' | 'Good' | 'Satisfactory' | 'Pass' | 'Fail';
}

export function calculateIcseGrade(percentage: number): IcseGradeResult {
  if (percentage >= 90) return { grade: '1', standard: 'Very Good' };
  if (percentage >= 80) return { grade: '2', standard: 'Very Good' };
  if (percentage >= 70) return { grade: '3', standard: 'Good' };
  if (percentage >= 60) return { grade: '4', standard: 'Good' };
  if (percentage >= 50) return { grade: '5', standard: 'Satisfactory' };
  if (percentage >= 40) return { grade: '6', standard: 'Satisfactory' };
  if (percentage >= 35) return { grade: '7', standard: 'Pass' };
  if (percentage >= 20) return { grade: '8', standard: 'Fail' };
  return { grade: '9', standard: 'Fail' };
}

export interface TermScoreInput {
  termName: string;
  weightagePercent: number; // e.g. 50
  marksObtained: number;
  maxMarks: number;
}

export interface WeightedTermResult {
  weightedScore: number;
  maxWeightedScore: number;
  percentage: number;
  cbseGrade: CbseGradeResult;
  icseGrade: IcseGradeResult;
}

export function calculateTermWeightedResult(terms: TermScoreInput[]): WeightedTermResult {
  let totalWeightedScore = 0;
  let totalWeightage = 0;

  for (const term of terms) {
    if (term.maxMarks > 0) {
      const termPercentage = (term.marksObtained / term.maxMarks) * 100;
      totalWeightedScore += (termPercentage * term.weightagePercent) / 100;
      totalWeightage += term.weightagePercent;
    }
  }

  const finalPercentage = totalWeightage > 0 ? (totalWeightedScore / totalWeightage) * 100 : 0;
  const rounded = Math.round(finalPercentage * 100) / 100;

  return {
    weightedScore: Math.round(totalWeightedScore * 100) / 100,
    maxWeightedScore: totalWeightage,
    percentage: rounded,
    cbseGrade: calculateCbseGrade(rounded),
    icseGrade: calculateIcseGrade(rounded),
  };
}

// ==========================================
// SIBLING FEE CONCESSION CALCULATION
// ==========================================

export function calculateSiblingConcession(
  childIndex: number, // 0 for 1st child (oldest), 1 for 2nd child, 2+ for 3rd+
  tuitionFeePaise: bigint
): { discountPercent: number; discountPaise: bigint; payablePaise: bigint } {
  let discountPercent = 0;
  if (childIndex === 1) {
    discountPercent = 15; // 15% discount for 2nd child
  } else if (childIndex >= 2) {
    discountPercent = 25; // 25% discount for 3rd and subsequent children
  }

  const discountPaise = (tuitionFeePaise * BigInt(discountPercent)) / BigInt(100);
  const payablePaise = tuitionFeePaise - discountPaise;

  return {
    discountPercent,
    discountPaise,
    payablePaise,
  };
}

// ==========================================
// ZOD SCHEMAS & DTOS
// ==========================================

export const SubjectSchema = z.object({
  id: z.string().uuid(),
  code: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['SCHOLASTIC', 'CO_SCHOLASTIC']),
});

export const ExamTermSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  weightagePercent: z.number().min(0).max(100),
});

export const StudentMarksEntrySchema = z.object({
  studentId: z.string().uuid(),
  assessmentId: z.string().uuid(),
  marksObtained: z.number().min(0),
  remarks: z.string().optional(),
});

export const BulkMarksEntrySchema = z.object({
  assessmentId: z.string().uuid(),
  entries: z.array(
    z.object({
      studentId: z.string().uuid(),
      marksObtained: z.number().min(0),
      remarks: z.string().optional(),
    })
  ).min(1),
});

export const IssueTransferCertificateSchema = z.object({
  studentId: z.string().uuid(),
  leavingReason: z.string().min(3),
  conductRemarks: z.string().default('Good'),
  lastClassPassed: z.string().min(1),
  promotedToClass: z.string().optional(),
});

export const TransferCertificateResponseSchema = z.object({
  id: z.string().uuid(),
  tcNumber: z.string(),
  studentId: z.string().uuid(),
  studentName: z.string(),
  admissionNo: z.string(),
  issueDate: z.string(),
  leavingReason: z.string(),
  conductRemarks: z.string(),
  duesCleared: z.boolean(),
  lastClassPassed: z.string(),
  promotedToClass: z.string().nullable(),
  status: z.string(),
});

export const NotificationJobSchema = z.object({
  type: z.enum(['ATTENDANCE_ABSENT', 'FEE_DUE', 'REPORT_CARD_READY', 'GENERAL_ALERT']),
  recipientUserId: z.string().uuid().optional(),
  recipientPhone: z.string().optional(),
  title: z.string(),
  body: z.string(),
  metadata: z.record(z.string(), z.any()).optional(),
});

export type IssueTransferCertificateInput = z.infer<typeof IssueTransferCertificateSchema>;
export type NotificationJobInput = z.infer<typeof NotificationJobSchema>;
