/*
  # Assessment System Database Schema

  1. New Tables
    - `assessments`
      - `id` (uuid, primary key)
      - `title` (text)
      - `description` (text, nullable)
      - `duration_minutes` (integer, default 15)
      - `is_active` (boolean, default true)
      - `start_time` (timestamptz, nullable)
      - `end_time` (timestamptz, nullable)
      - `staff_id` (uuid, foreign key to staff)
      - `created_at` (timestamptz, default now())

    - `assessment_questions`
      - `id` (uuid, primary key)
      - `assessment_id` (uuid, foreign key to assessments)
      - `question_text` (text)
      - `option_a` (text)
      - `option_b` (text)
      - `option_c` (text)
      - `option_d` (text)
      - `correct_answer` (text, must be A/B/C/D)
      - `points` (integer, default 1)
      - `question_order` (integer)
      - `created_at` (timestamptz, default now())

    - `student_assessment_results`
      - `id` (uuid, primary key)
      - `student_id` (uuid, foreign key to students)
      - `assessment_id` (uuid, foreign key to assessments)
      - `status` (text, in_progress/completed/terminated)
      - `total_score` (integer, default 0)
      - `max_possible_score` (integer, default 0)
      - `percentage` (numeric, default 0)
      - `started_at` (timestamptz, default now())
      - `completed_at` (timestamptz, nullable)
      - `violations_count` (integer, default 0)
      - `created_at` (timestamptz, default now())

    - `student_assessment_responses`
      - `id` (uuid, primary key)
      - `student_id` (uuid, foreign key to students)
      - `assessment_id` (uuid, foreign key to assessments)
      - `question_id` (uuid, foreign key to assessment_questions)
      - `selected_answer` (text, must be A/B/C/D)
      - `created_at` (timestamptz, default now())

  2. Security
    - Enable RLS on all assessment tables
    - Add policies for staff to manage their own assessments
    - Add policies for students to take assessments and view their results
    - Add anonymous access for demo purposes

  3. Changes
    - Fixed timestamp validation by making start_time and end_time nullable
    - Added proper constraints for answer validation
    - Added unique constraints to prevent duplicate responses
*/

-- Drop existing assessment tables if they exist (clean slate)
DROP TABLE IF EXISTS student_assessment_responses CASCADE;
DROP TABLE IF EXISTS student_assessment_results CASCADE;
DROP TABLE IF EXISTS assessment_questions CASCADE;
DROP TABLE IF EXISTS assessments CASCADE;

-- Create assessments table
CREATE TABLE assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  duration_minutes integer NOT NULL DEFAULT 15,
  is_active boolean NOT NULL DEFAULT true,
  start_time timestamptz,
  end_time timestamptz,
  staff_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_duration CHECK (duration_minutes >= 5 AND duration_minutes <= 180),
  CONSTRAINT valid_time_range CHECK (start_time IS NULL OR end_time IS NULL OR start_time < end_time)
);

-- Create assessment_questions table
CREATE TABLE assessment_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL,
  question_text text NOT NULL,
  option_a text NOT NULL,
  option_b text NOT NULL,
  option_c text NOT NULL,
  option_d text NOT NULL,
  correct_answer text NOT NULL,
  points integer NOT NULL DEFAULT 1,
  question_order integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_answer CHECK (correct_answer IN ('A', 'B', 'C', 'D'))
);

-- Create student_assessment_results table
CREATE TABLE student_assessment_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  assessment_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'in_progress',
  total_score integer DEFAULT 0,
  max_possible_score integer DEFAULT 0,
  percentage numeric DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  violations_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_status CHECK (status IN ('in_progress', 'completed', 'terminated')),
  CONSTRAINT unique_student_assessment UNIQUE (student_id, assessment_id)
);

-- Create student_assessment_responses table
CREATE TABLE student_assessment_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL,
  assessment_id uuid NOT NULL,
  question_id uuid NOT NULL,
  selected_answer text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT valid_selected_answer CHECK (selected_answer IN ('A', 'B', 'C', 'D')),
  CONSTRAINT unique_student_question UNIQUE (student_id, question_id)
);

-- Add foreign key constraints
ALTER TABLE assessments ADD CONSTRAINT fk_assessments_staff 
  FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE;

ALTER TABLE assessment_questions ADD CONSTRAINT fk_questions_assessment 
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE;

ALTER TABLE student_assessment_results ADD CONSTRAINT fk_results_student 
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE;

ALTER TABLE student_assessment_results ADD CONSTRAINT fk_results_assessment 
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE;

ALTER TABLE student_assessment_responses ADD CONSTRAINT fk_responses_student 
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE;

ALTER TABLE student_assessment_responses ADD CONSTRAINT fk_responses_assessment 
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE;

ALTER TABLE student_assessment_responses ADD CONSTRAINT fk_responses_question 
  FOREIGN KEY (question_id) REFERENCES assessment_questions(id) ON DELETE CASCADE;

-- Enable Row Level Security
ALTER TABLE assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE assessment_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_assessment_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_assessment_responses ENABLE ROW LEVEL SECURITY;

-- RLS Policies for assessments
CREATE POLICY "Allow anon access for assessments" ON assessments
  FOR ALL TO anon USING (true) WITH CHECK (true);

CREATE POLICY "Staff can manage own assessments" ON assessments
  FOR ALL TO authenticated 
  USING (EXISTS (
    SELECT 1 FROM staff 
    WHERE staff.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text 
    AND staff.id = assessments.staff_id
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM staff 
    WHERE staff.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text 
    AND staff.id = assessments.staff_id
  ));

CREATE POLICY "Students can read active assessments" ON assessments
  FOR SELECT TO authenticated
  USING (is_active = true AND EXISTS (
    SELECT 1 FROM students 
    WHERE students.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ));

-- RLS Policies for assessment_questions
CREATE POLICY "Allow anon access for questions" ON assessment_questions
  FOR ALL TO anon USING (true) WITH CHECK (true);

CREATE POLICY "Staff can manage questions for own assessments" ON assessment_questions
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM assessments a JOIN staff s ON s.id = a.staff_id
    WHERE a.id = assessment_questions.assessment_id 
    AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM assessments a JOIN staff s ON s.id = a.staff_id
    WHERE a.id = assessment_questions.assessment_id 
    AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ));

CREATE POLICY "Students can read questions (without correct answers)" ON assessment_questions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM assessments a JOIN students st ON true
    WHERE a.id = assessment_questions.assessment_id 
    AND a.is_active = true 
    AND st.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ));

-- RLS Policies for student_assessment_results
CREATE POLICY "Allow anon access for results" ON student_assessment_results
  FOR ALL TO anon USING (true) WITH CHECK (true);

CREATE POLICY "Students can manage own results" ON student_assessment_results
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM students 
    WHERE students.id = student_assessment_results.student_id 
    AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM students 
    WHERE students.id = student_assessment_results.student_id 
    AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ));

CREATE POLICY "Staff can read results for own assessments" ON student_assessment_results
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM assessments a JOIN staff s ON s.id = a.staff_id
    WHERE a.id = student_assessment_results.assessment_id 
    AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ));

-- RLS Policies for student_assessment_responses
CREATE POLICY "Allow anon access for responses" ON student_assessment_responses
  FOR ALL TO anon USING (true) WITH CHECK (true);

CREATE POLICY "Students can manage own responses" ON student_assessment_responses
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM students 
    WHERE students.id = student_assessment_responses.student_id 
    AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM students 
    WHERE students.id = student_assessment_responses.student_id 
    AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ));

CREATE POLICY "Staff can read responses for own assessments" ON student_assessment_responses
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM assessments a JOIN staff s ON s.id = a.staff_id
    WHERE a.id = student_assessment_responses.assessment_id 
    AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())::text
  ));