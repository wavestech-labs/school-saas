-- Add child-side indexes for every foreign key reported by Supabase's
-- unindexed_foreign_keys advisor. Existing tenant-leading indexes are kept
-- because they serve school-scoped reads; these indexes also cover FK checks
-- and joins that begin from the referenced row.
CREATE INDEX "school_memberships_user_id_idx" ON "school_memberships"("user_id");
CREATE INDEX "class_sections_class_id_idx" ON "class_sections"("class_id");
CREATE INDEX "class_sections_class_teacher_user_id_idx" ON "class_sections"("class_teacher_user_id");
CREATE INDEX "class_subjects_academic_year_id_idx" ON "class_subjects"("academic_year_id");
CREATE INDEX "class_subjects_class_id_idx" ON "class_subjects"("class_id");
CREATE INDEX "class_subjects_subject_id_idx" ON "class_subjects"("subject_id");
CREATE INDEX "class_subjects_teacher_user_id_idx" ON "class_subjects"("teacher_user_id");
CREATE INDEX "students_campus_id_idx" ON "students"("campus_id");
CREATE INDEX "students_academic_year_id_idx" ON "students"("academic_year_id");
CREATE INDEX "students_class_id_idx" ON "students"("class_id");
CREATE INDEX "students_section_id_idx" ON "students"("section_id");
CREATE INDEX "guardians_user_id_idx" ON "guardians"("user_id");
CREATE INDEX "student_guardians_guardian_user_id_idx" ON "student_guardians"("guardian_user_id");
CREATE INDEX "student_guardians_guardian_id_idx" ON "student_guardians"("guardian_id");
CREATE INDEX "student_guardians_student_id_idx" ON "student_guardians"("student_id");
CREATE INDEX "attendance_records_student_id_idx" ON "attendance_records"("student_id");
CREATE INDEX "attendance_records_marked_by_idx" ON "attendance_records"("marked_by");
CREATE INDEX "fee_invoices_student_id_idx" ON "fee_invoices"("student_id");
CREATE INDEX "fee_invoices_academic_year_id_idx" ON "fee_invoices"("academic_year_id");
CREATE INDEX "audit_logs_actor_user_id_idx" ON "audit_logs"("actor_user_id");
CREATE INDEX "exam_terms_academic_year_id_idx" ON "exam_terms"("academic_year_id");
CREATE INDEX "exam_assessments_term_id_idx" ON "exam_assessments"("term_id");
CREATE INDEX "exam_assessments_subject_id_idx" ON "exam_assessments"("subject_id");
CREATE INDEX "student_marks_student_id_idx" ON "student_marks"("student_id");
CREATE INDEX "student_marks_assessment_id_idx" ON "student_marks"("assessment_id");
CREATE INDEX "fee_invoice_items_invoice_id_idx" ON "fee_invoice_items"("invoice_id");
CREATE INDEX "fee_invoice_items_fee_head_id_idx" ON "fee_invoice_items"("fee_head_id");
CREATE INDEX "fee_structures_academic_year_id_idx" ON "fee_structures"("academic_year_id");
CREATE INDEX "fee_structures_class_id_idx" ON "fee_structures"("class_id");
CREATE INDEX "fee_structures_fee_head_id_idx" ON "fee_structures"("fee_head_id");
CREATE INDEX "fee_payments_invoice_id_idx" ON "fee_payments"("invoice_id");
CREATE INDEX "fee_payments_collected_by_idx" ON "fee_payments"("collected_by");
CREATE INDEX "student_enrollments_campus_id_idx" ON "student_enrollments"("campus_id");
CREATE INDEX "student_enrollments_student_id_idx" ON "student_enrollments"("student_id");
CREATE INDEX "student_enrollments_academic_year_id_idx" ON "student_enrollments"("academic_year_id");
CREATE INDEX "student_enrollments_class_id_idx" ON "student_enrollments"("class_id");
CREATE INDEX "student_enrollments_section_id_idx" ON "student_enrollments"("section_id");
CREATE INDEX "student_promotions_student_id_idx" ON "student_promotions"("student_id");
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");
CREATE INDEX "user_roles_campus_id_idx" ON "user_roles"("campus_id");
CREATE INDEX "user_roles_user_id_idx" ON "user_roles"("user_id");
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");
