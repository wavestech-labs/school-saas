'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { fetchWithAuth, clearClientSession, getActiveRole, setActiveSchoolId } from '@/lib/api';
import { SquareHeader, UserSession } from '@/components/ui/SquareHeader';
import { SquareSidebar } from '@/components/ui/SquareSidebar';
import { SquareButton, SquareBadge } from '@/components/ui/SquarePrimitives';

interface SubjectReport {
  code: string;
  name: string;
  percentage: number;
  cbseGrade: { grade: string; remarks: string };
}

interface ReportCardData {
  school: { name: string; code: string };
  student: { admissionNo: string; fullName: string; classSection: string };
  academicYear: string;
  attendance: { totalDays: number; presentDays: number; attendancePercentage: number };
  subjects: SubjectReport[];
  overall: {
    totalMarksObtained: number;
    totalMaxMarks: number;
    overallPercentage: number;
    cbseGrade: { grade: string; remarks: string };
    result: string;
    remarks: string;
  };
  generatedAt: string;
}

function StudentReportCardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const studentId = searchParams.get('studentId');

  const [session, setSession] = useState<UserSession | null>(null);
  const [data, setData] = useState<ReportCardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      try {
        const verifyRes = await fetchWithAuth<{
          valid: boolean;
          user: { id: string; email: string; isSaasAdmin: boolean };
          school?: { id: string; name: string; code: string };
          memberships: Array<{ schoolId: string; schoolName: string; role: string }>;
        }>('/v1/session/verify');

        if (!verifyRes.valid) {
          router.push('/login');
          return;
        }

        const role = getActiveRole() || verifyRes.memberships[0]?.role || 'PARENT';
        setSession({
          email: verifyRes.user.email,
          isSaasAdmin: verifyRes.user.isSaasAdmin,
          schoolId: verifyRes.school?.id,
          schoolName: verifyRes.school?.name,
          role,
          memberships: verifyRes.memberships,
        });

        if (!studentId) {
          setError('No student ID provided in URL');
          return;
        }

        const report = await fetchWithAuth<ReportCardData>(`/v1/academics/students/${studentId}/report-card`);
        setData(report);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to generate report card';
        setError(msg);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router, studentId]);

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col font-mono text-slate-100">
      <div className="no-print">
        <SquareHeader
          session={session}
          onLogout={() => {
            clearClientSession();
            router.push('/login');
          }}
          onSwitchSchool={(schoolId) => {
            setActiveSchoolId(schoolId);
            window.location.reload();
          }}
        />
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div className="no-print">
          <SquareSidebar currentRole={session?.role} isSaasAdmin={session?.isSaasAdmin} />
        </div>

        <main className="flex-1 p-6 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3 no-print">
            <div>
              <h1 className="text-base font-bold uppercase tracking-wider text-white">
                CBSE Official Student Report Card
              </h1>
              <p className="text-xs text-slate-400">
                Continuous Comprehensive Evaluation (CCE) Formatted Academic Dossier
              </p>
            </div>
            <div className="flex gap-2">
              <SquareButton variant="outline" size="sm" onClick={() => router.back()}>
                Back
              </SquareButton>
              <SquareButton variant="primary" size="sm" onClick={() => window.print()}>
                Print / Save as PDF (Ctrl+P)
              </SquareButton>
            </div>
          </div>

          {error && (
            <div className="bg-red-950/80 border border-red-600 p-3 text-xs text-red-200 no-print">
              [REPORT CARD ERROR]: {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-slate-500 font-mono no-print">
              [ COMPILING SCHOLASTIC PERFORMANCE & ATTENDANCE RECORDS... ]
            </div>
          ) : data ? (
            <div className="bg-white text-slate-900 border-2 border-slate-900 p-8 max-w-3xl mx-auto shadow-2xl font-mono report-card-paper">
              {/* Header */}
              <div className="text-center border-b-2 border-slate-900 pb-4">
                <div className="text-2xl font-bold tracking-widest uppercase">
                  {data.school.name}
                </div>
                <div className="text-xs text-slate-600 font-semibold mt-1">
                  AFFILIATED TO CENTRAL BOARD OF SECONDARY EDUCATION (CBSE), NEW DELHI
                </div>
                <div className="text-xs font-bold text-slate-800 mt-1 uppercase tracking-wider">
                  ANNUAL ACADEMIC PROGRESS REPORT CARD // ACADEMIC YEAR {data.academicYear}
                </div>
              </div>

              {/* Student Demographics */}
              <div className="grid grid-cols-2 gap-4 py-4 border-b border-slate-300 text-xs">
                <div>
                  <span className="text-slate-500 font-bold">STUDENT NAME:</span>{' '}
                  <strong className="text-sm">{data.student.fullName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-bold">ADMISSION NUMBER:</span>{' '}
                  <strong>{data.student.admissionNo}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-bold">CLASS & SECTION:</span>{' '}
                  <strong>{data.student.classSection}</strong>
                </div>
                <div>
                  <span className="text-slate-500 font-bold">ATTENDANCE:</span>{' '}
                  <strong>
                    {data.attendance.presentDays}/{data.attendance.totalDays} Days (
                    {data.attendance.attendancePercentage.toFixed(1)}%)
                  </strong>
                </div>
              </div>

              {/* Scholastic Achievements Table */}
              <div className="py-4 border-b-2 border-slate-900">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  Part 1: Scholastic Areas (Grading on 9-Point Scale)
                </div>
                <table className="w-full text-left border-collapse text-xs border border-slate-400">
                  <thead className="bg-slate-100 border-b border-slate-400 text-slate-800">
                    <tr>
                      <th className="py-2 px-3 border-r border-slate-400">Subject Code</th>
                      <th className="py-2 px-3 border-r border-slate-400">Subject Title</th>
                      <th className="py-2 px-3 border-r border-slate-400 text-right">Weighted %</th>
                      <th className="py-2 px-3 border-r border-slate-400 text-center">CBSE Grade</th>
                      <th className="py-2 px-3">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300">
                    {data.subjects.map((sub) => (
                      <tr key={sub.code}>
                        <td className="py-2 px-3 border-r border-slate-300 font-bold text-slate-700">
                          {sub.code}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-300 font-bold">
                          {sub.name}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-300 text-right font-bold">
                          {sub.percentage.toFixed(1)}%
                        </td>
                        <td className="py-2 px-3 border-r border-slate-300 text-center font-bold">
                          <span className="inline-block px-2 py-0.5 border border-slate-400 bg-slate-50">
                            {sub.cbseGrade.grade}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-600 text-[11px]">
                          {sub.cbseGrade.remarks}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Overall Assessment Summary */}
              <div className="py-4 border-b-2 border-slate-900 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-500 font-bold">OVERALL PERCENTAGE:</div>
                  <div className="text-xl font-bold text-blue-900">
                    {data.overall.overallPercentage.toFixed(1)}%
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 font-bold">OVERALL CBSE GRADE:</div>
                  <div className="text-xl font-bold text-emerald-800">
                    {data.overall.cbseGrade.grade} ({data.overall.cbseGrade.remarks})
                  </div>
                </div>
                <div className="col-span-2 bg-slate-50 border border-slate-300 p-3">
                  <div className="flex justify-between">
                    <span>
                      <strong>RESULT STATUS:</strong>{' '}
                      <span className="text-emerald-800 font-bold uppercase">{data.overall.result}</span>
                    </span>
                    <span className="text-slate-500 text-[10px]">
                      GENERATED: {data.generatedAt.split('T')[0]}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">
                    Teacher Observation: {data.overall.remarks}
                  </p>
                </div>
              </div>

              {/* Signatures */}
              <div className="pt-10 flex justify-between text-xs text-center">
                <div>
                  <div className="border-t border-slate-400 w-36 pt-1">Class Teacher</div>
                </div>
                <div>
                  <div className="border-t border-slate-400 w-36 pt-1">Principal / Headmaster</div>
                </div>
                <div>
                  <div className="border-t border-slate-400 w-36 pt-1">Parent Signature</div>
                </div>
              </div>
            </div>
          ) : null}
        </main>
      </div>

      <style jsx global>{`
        @media print {
          body {
            background-color: white !important;
            color: black !important;
          }
          .no-print {
            display: none !important;
          }
          .report-card-paper {
            border: none !important;
            box-shadow: none !important;
            margin: 0 auto !important;
            padding: 0 !important;
            max-width: 100% !important;
          }
        }
      `}</style>
    </div>
  );
}

export default function StudentReportCardPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500 font-mono">[ COMPILING REPORT CARD... ]</div>}>
      <StudentReportCardContent />
    </Suspense>
  );
}
