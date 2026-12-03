export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY';

export interface AttendanceStudentRef { id: string; }
export type AttendanceCounts = Record<AttendanceStatus, number>;

const STATUS_CYCLE: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY'];

export function nextAttendanceStatus(current: AttendanceStatus): AttendanceStatus {
  return STATUS_CYCLE[(STATUS_CYCLE.indexOf(current) + 1) % STATUS_CYCLE.length];
}

export function summarizeAttendance(statuses: Record<string, AttendanceStatus>): AttendanceCounts {
  return Object.values(statuses).reduce<AttendanceCounts>((counts, status) => {
    counts[status] += 1;
    return counts;
  }, { PRESENT: 0, ABSENT: 0, LATE: 0, HALF_DAY: 0 });
}

export function buildAttendancePayload(
  students: AttendanceStudentRef[],
  date: string,
  statuses: Record<string, AttendanceStatus>,
  idempotencyKey: string,
) {
  return {
    date,
    records: students.map((student) => ({ studentId: student.id, status: statuses[student.id] || 'PRESENT' as AttendanceStatus })),
    idempotencyKey,
  };
}
