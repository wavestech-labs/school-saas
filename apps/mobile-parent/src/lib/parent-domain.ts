export function getParentStudentPaths(studentId: string) {
  const safeId = encodeURIComponent(studentId);
  return {
    fees: `/v1/parent/children/${safeId}/fees`,
    attendance: `/v1/parent/children/${safeId}/attendance`,
    reportCard: `/v1/academics/students/${safeId}/report-card`,
  };
}
