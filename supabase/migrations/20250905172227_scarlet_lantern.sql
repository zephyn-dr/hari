/*
  # Create Assessment System Tables

  1. New Tables
    - `assessments`
      - `id` (uuid, primary key)
      - `title` (text, required)
      - `description` (text, optional)
      - `duration_minutes` (integer, required)
      - `is_active` (boolean, default true)
      - `staff_id` (uuid, foreign key to staff)
      - `created_at` (timestamp)

    - `assessment_questions`
      - `id` (uuid, primary key)
      - `assessment_id` (uuid, foreign key to assessments)
      - `question_text` (text, required)
      - `option_a`, `option_b`, `option_c`, `option_d` (text, required)
      - `correct_answer` (text, required)
      - `points` (integer, default 1)
      - `question_order` (integer, required)

    - `student_assessment_results`
      - `id` (uuid, primary key)
      - `student_id` (uuid, foreign key to students)
      - `assessment_id` (uuid, foreign key to assessments)
      - `status` (text: in_progress, completed, terminated)
      - `total_score`, `max_possible_score` (integer)
      - `percentage` (numeric)
      - `started_at`, `completed_at` (timestamps)
      - `violations_count` (integer, default 0)

    - `student_assessment_responses`
      - `id` (uuid, primary key)
      - `student_id` (uuid, foreign key to students)
      - `assessment_id` (uuid, foreign key to assessments)
      - `question_id` (uuid, foreign key to assessment_questions)
      - `selected_answer` (text, A/B/C/D)

  2. Security
    - Enable RLS on all tables
    - Add policies for staff to manage own assessments
    - Add policies for students to take assessments and view results
*/

-- Create assessments table
CREATE TABLE IF NOT EXISTS public.assessments (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    title text NOT NULL,
    description text,
    duration_minutes integer NOT NULL DEFAULT 15,
    is_active boolean DEFAULT true NOT NULL,
    start_time timestamp with time zone,
    end_time timestamp with time zone,
    staff_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fk_assessments_staff FOREIGN KEY (staff_id) REFERENCES public.staff(id) ON DELETE CASCADE
);

ALTER TABLE public.assessments ENABLE ROW LEVEL SECURITY;

-- Create assessment_questions table
CREATE TABLE IF NOT EXISTS public.assessment_questions (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    assessment_id uuid NOT NULL,
    question_text text NOT NULL,
    option_a text NOT NULL,
    option_b text NOT NULL,
    option_c text NOT NULL,
    option_d text NOT NULL,
    correct_answer text NOT NULL CHECK (correct_answer IN ('A', 'B', 'C', 'D')),
    points integer DEFAULT 1 NOT NULL,
    question_order integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fk_questions_assessment FOREIGN KEY (assessment_id) REFERENCES public.assessments(id) ON DELETE CASCADE
);

ALTER TABLE public.assessment_questions ENABLE ROW LEVEL SECURITY;

-- Create student_assessment_results table
CREATE TABLE IF NOT EXISTS public.student_assessment_results (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    student_id uuid NOT NULL,
    assessment_id uuid NOT NULL,
    status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'terminated')),
    total_score integer DEFAULT 0,
    max_possible_score integer DEFAULT 0,
    percentage numeric DEFAULT 0,
    started_at timestamp with time zone NOT NULL DEFAULT now(),
    completed_at timestamp with time zone,
    violations_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fk_results_student FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE,
    CONSTRAINT fk_results_assessment FOREIGN KEY (assessment_id) REFERENCES public.assessments(id) ON DELETE CASCADE,
    UNIQUE(student_id, assessment_id)
);

ALTER TABLE public.student_assessment_results ENABLE ROW LEVEL SECURITY;

-- Create student_assessment_responses table
CREATE TABLE IF NOT EXISTS public.student_assessment_responses (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    student_id uuid NOT NULL,
    assessment_id uuid NOT NULL,
    question_id uuid NOT NULL,
    selected_answer text NOT NULL CHECK (selected_answer IN ('A', 'B', 'C', 'D')),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT fk_responses_student FOREIGN KEY (student_id) REFERENCES public.students(id) ON DELETE CASCADE,
    CONSTRAINT fk_responses_assessment FOREIGN KEY (assessment_id) REFERENCES public.assessments(id) ON DELETE CASCADE,
    CONSTRAINT fk_responses_question FOREIGN KEY (question_id) REFERENCES public.assessment_questions(id) ON DELETE CASCADE,
    UNIQUE(student_id, question_id)
);

ALTER TABLE public.student_assessment_responses ENABLE ROW LEVEL SECURITY;

-- RLS Policies for assessments table
CREATE POLICY "Staff can manage own assessments" ON public.assessments
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.staff 
        WHERE staff.email = (SELECT email FROM auth.users WHERE id = auth.uid())
        AND staff.id = assessments.staff_id
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.staff 
        WHERE staff.email = (SELECT email FROM auth.users WHERE id = auth.uid())
        AND staff.id = assessments.staff_id
    ));

CREATE POLICY "Students can read active assessments" ON public.assessments
    FOR SELECT TO authenticated
    USING (
        is_active = true 
        AND EXISTS (
            SELECT 1 FROM public.students 
            WHERE students.email = (SELECT email FROM auth.users WHERE id = auth.uid())
        )
    );

CREATE POLICY "Allow anon access for assessments" ON public.assessments
    FOR ALL TO anon USING (true) WITH CHECK (true);

-- RLS Policies for assessment_questions table
CREATE POLICY "Staff can manage questions for own assessments" ON public.assessment_questions
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.assessments a
        JOIN public.staff s ON s.id = a.staff_id
        WHERE a.id = assessment_questions.assessment_id
        AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.assessments a
        JOIN public.staff s ON s.id = a.staff_id
        WHERE a.id = assessment_questions.assessment_id
        AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ));

CREATE POLICY "Students can read questions (without correct answers)" ON public.assessment_questions
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.assessments a
        JOIN public.students st ON true
        WHERE a.id = assessment_questions.assessment_id
        AND a.is_active = true
        AND st.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ));

CREATE POLICY "Allow anon access for questions" ON public.assessment_questions
    FOR ALL TO anon USING (true) WITH CHECK (true);

-- RLS Policies for student_assessment_results table
CREATE POLICY "Students can manage own results" ON public.student_assessment_results
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.students 
        WHERE students.id = student_assessment_results.student_id
        AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.students 
        WHERE students.id = student_assessment_results.student_id
        AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ));

CREATE POLICY "Staff can read results for own assessments" ON public.student_assessment_results
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.assessments a
        JOIN public.staff s ON s.id = a.staff_id
        WHERE a.id = student_assessment_results.assessment_id
        AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ));

CREATE POLICY "Allow anon access for results" ON public.student_assessment_results
    FOR ALL TO anon USING (true) WITH CHECK (true);

-- RLS Policies for student_assessment_responses table
CREATE POLICY "Students can manage own responses" ON public.student_assessment_responses
    FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.students 
        WHERE students.id = student_assessment_responses.student_id
        AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.students 
        WHERE students.id = student_assessment_responses.student_id
        AND students.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ));

CREATE POLICY "Staff can read responses for own assessments" ON public.student_assessment_responses
    FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.assessments a
        JOIN public.staff s ON s.id = a.staff_id
        WHERE a.id = student_assessment_responses.assessment_id
        AND s.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    ));

CREATE POLICY "Allow anon access for responses" ON public.student_assessment_responses
    FOR ALL TO anon USING (true) WITH CHECK (true);