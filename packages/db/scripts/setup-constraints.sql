-- -------------------------------------------------------------
-- PostgreSQL Integrity & Financial CHECK Constraints (P0)
-- Idempotent script safe to re-run on live databases
-- -------------------------------------------------------------

-- 1. Only ONE current academic year per school
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_current_academic_year_per_school
  ON academic_years (school_id)
  WHERE is_current = true;

-- 2. Financial Integrity CHECK constraints (Integer Paise)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fee_invoices_amounts') THEN
    ALTER TABLE fee_invoices
      ADD CONSTRAINT chk_fee_invoices_amounts
      CHECK (total_paise >= 0 AND paid_paise >= 0 AND paid_paise <= total_paise);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fee_invoice_items_amounts') THEN
    ALTER TABLE fee_invoice_items
      ADD CONSTRAINT chk_fee_invoice_items_amounts
      CHECK (amount_paise >= 0 AND discount_paise >= 0 AND discount_paise <= amount_paise);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fee_structures_amount') THEN
    ALTER TABLE fee_structures
      ADD CONSTRAINT chk_fee_structures_amount
      CHECK (amount_paise >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fee_payments_amount') THEN
    ALTER TABLE fee_payments
      ADD CONSTRAINT chk_fee_payments_amount
      CHECK (amount_paise > 0);
  END IF;

  -- 3. Examination Marks Bounds CHECK constraints
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_exam_assessments_marks') THEN
    ALTER TABLE exam_assessments
      ADD CONSTRAINT chk_exam_assessments_marks
      CHECK (max_marks > 0 AND passing_marks >= 0 AND passing_marks <= max_marks);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_student_marks_non_negative') THEN
    ALTER TABLE student_marks
      ADD CONSTRAINT chk_student_marks_non_negative
      CHECK (marks_obtained >= 0);
  END IF;
END
$$;
