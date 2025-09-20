/*
  # Create student violation reports table

  1. New Tables
    - `student_violation_reports`
      - `id` (uuid, primary key)
      - `student_id` (uuid, foreign key to students)
      - `assessment_id` (uuid, foreign key to assessments)  
      - `staff_id` (uuid, foreign key to staff)
      - `violation_type` (text, type of violation)
      - `violation_reason` (text, detailed reason)
      - `student_name` (text, student name for display)
      - `assessment_title` (text, assessment title for display)
      - `staff_decision` (text, pending/allow_retake/deny_retake)
      - `created_at` (timestamp)
      - `resolved_at` (timestamp, nullable)

  2. Security
    - Enable RLS on `student_violation_reports` table
    - Add policy for staff to read/update their violation reports
    - Add policy for students to read their own violation reports
    - Add policy for authenticated users to insert violation reports
*/

CREATE TABLE IF NOT EXISTS public.student_violation_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    assessment_id uuid NOT NULL REFERENCES public.assessments(id) ON DELETE CASCADE,
    staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
    violation_type text NOT NULL,
    violation_reason text NOT NULL,
    student_name text NOT NULL,
    assessment_title text NOT NULL,
    staff_decision text NOT NULL DEFAULT 'pending',
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    CONSTRAINT valid_staff_decision CHECK (staff_decision IN ('pending', 'allow_retake', 'deny_retake'))
);

ALTER TABLE public.student_violation_reports ENABLE ROW LEVEL SECURITY;

-- Staff can read and update violation reports for their assessments
CREATE POLICY "Staff can manage own violation reports" ON public.student_violation_reports
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.staff
      WHERE staff.email = (SELECT users.email FROM auth.users WHERE users.id = auth.uid())
      AND staff.id = student_violation_reports.staff_id
    )
  );

-- Students can read their own violation reports  
CREATE POLICY "Students can read own violation reports" ON public.student_violation_reports
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.students
      WHERE students.email = (SELECT users.email FROM auth.users WHERE users.id = auth.uid())
      AND students.id = student_violation_reports.student_id
    )
  );

-- Allow authenticated users to insert violation reports (for system to create violations)
CREATE POLICY "Allow authenticated users to insert violation reports" ON public.student_violation_reports
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');

-- Allow anonymous access for demo purposes
CREATE POLICY "Allow anon access for violation reports" ON public.student_violation_reports
  FOR ALL TO anon USING (true) WITH CHECK (true);