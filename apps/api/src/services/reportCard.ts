import {
  calculateTermWeightedResult,
  calculateCbseGrade,
  calculateIcseGrade,
  CbseGradeResult,
  IcseGradeResult,
} from '@school-saas/contracts';
import { withTenantContext } from '@school-saas/db';

export interface SubjectReport {
  code: string;
  name: string;
  type: string;
  terms: {
    termName: string;
    weightagePercent: number;
    marksObtained: number;
    maxMarks: number;
  }[];
  weightedScore: number;
  percentage: number;
  cbseGrade: CbseGradeResult;
  icseGrade: IcseGradeResult;
}

export interface StudentReportCard {
  school: {
    id: string;
    name: string;
    code: string;
  };
  student: {
    id: string;
    admissionNo: string;
    fullName: string;
    classSection: string;
  };
  academicYear: string;
  attendance: {
    totalDays: number;
    presentDays: number;
    attendancePercentage: number;
  };
  subjects: SubjectReport[];
  overall: {
    totalMarksObtained: number;
    totalMaxMarks: number;
    overallPercentage: number;
    cbseGrade: CbseGradeResult;
    icseGrade: IcseGradeResult;
    result: 'PROMOTED' | 'NEEDS_IMPROVEMENT';
    remarks: string;
  };
  generatedAt: string;
}

export async function generateStudentReportCard(
  schoolId: string,
  studentId: string
): Promise<StudentReportCard | null> {
  // 1. Fetch student with school and academic year
  const { student, currentYear } = await withTenantContext(schoolId, async (tx) => {
    const student = await tx.student.findFirst({
      where: { id: studentId, schoolId },
      include: {
        school: true,
        studentMarks: {
          include: {
            assessment: {
              include: {
                subject: true,
                term: true,
              },
            },
          },
        },
        attendanceRecords: true,
      },
    });
    const currentYear = await tx.academicYear.findFirst({ where: { schoolId, isCurrent: true } });
    return { student, currentYear };
  });

  if (!student) return null;

  // 2. Compute Attendance stats
  const totalDays = student.attendanceRecords.length;
  const presentDays = student.attendanceRecords.filter(
    (a: { status: string }) => a.status === 'PRESENT' || a.status === 'LATE'
  ).length;
  const attendancePercentage =
    totalDays > 0 ? Math.round((presentDays / totalDays) * 1000) / 10 : 100.0;

  // 3. Aggregate marks by subject
  const subjectMap = new Map<string, {
    code: string;
    name: string;
    type: string;
    terms: {
      termName: string;
      weightagePercent: number;
      marksObtained: number;
      maxMarks: number;
    }[];
  }>();

  for (const mark of student.studentMarks) {
    const subject = mark.assessment.subject;
    const term = mark.assessment.term;

    if (!subjectMap.has(subject.id)) {
      subjectMap.set(subject.id, {
        code: subject.code,
        name: subject.name,
        type: subject.type,
        terms: [],
      });
    }

    subjectMap.get(subject.id)!.terms.push({
      termName: term.name,
      weightagePercent: term.weightagePercent,
      marksObtained: mark.marksObtained,
      maxMarks: mark.assessment.maxMarks,
    });
  }

  // 4. Compute weighted results per subject
  let cumulativeWeightedScore = 0;
  let cumulativeMaxScore = 0;
  const subjects: SubjectReport[] = [];

  for (const [, item] of subjectMap) {
    const weighted = calculateTermWeightedResult(item.terms);
    subjects.push({
      code: item.code,
      name: item.name,
      type: item.type,
      terms: item.terms,
      weightedScore: weighted.weightedScore,
      percentage: weighted.percentage,
      cbseGrade: weighted.cbseGrade,
      icseGrade: weighted.icseGrade,
    });

    cumulativeWeightedScore += weighted.weightedScore;
    cumulativeMaxScore += weighted.maxWeightedScore;
  }

  const overallPercentage =
    cumulativeMaxScore > 0
      ? Math.round((cumulativeWeightedScore / cumulativeMaxScore) * 1000) / 10
      : 0;

  const overallCbse = calculateCbseGrade(overallPercentage);
  const overallIcse = calculateIcseGrade(overallPercentage);

  return {
    school: {
      id: student.school.id,
      name: student.school.name,
      code: student.school.code,
    },
    student: {
      id: student.id,
      admissionNo: student.admissionNo,
      fullName: student.fullName,
      classSection: student.classSection,
    },
    academicYear: currentYear?.name || '2025-2026',
    attendance: {
      totalDays,
      presentDays,
      attendancePercentage,
    },
    subjects,
    overall: {
      totalMarksObtained: cumulativeWeightedScore,
      totalMaxMarks: cumulativeMaxScore,
      overallPercentage,
      cbseGrade: overallCbse,
      icseGrade: overallIcse,
      result: overallPercentage >= 33 ? 'PROMOTED' : 'NEEDS_IMPROVEMENT',
      remarks:
        overallPercentage >= 80
          ? 'Outstanding academic performance. Keep it up!'
          : overallPercentage >= 50
          ? 'Good progress. Steady effort demonstrated.'
          : 'Requires additional academic coaching in core subjects.',
    },
    generatedAt: new Date().toISOString(),
  };
}
