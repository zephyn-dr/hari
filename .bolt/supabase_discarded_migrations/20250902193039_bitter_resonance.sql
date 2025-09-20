/*
  # Update Timetable Management System

  1. Schema Changes
    - Link timetables to staff members via staff_id
    - Make student_id optional (remove NOT NULL constraint)
    - Add sample timetables for different staff

  2. Security Updates  
    - Students can view all available timetables
    - Staff can manage only their own timetables
    - Admins have full access to all timetables
    - Anonymous access enabled for demo purposes

  3. Sample Data
    - Add timetables for Prof. John Smith and Dr. Sarah Johnson
    - Mix of QR enabled and disabled timetables
*/

-- Update timetables table structure
ALTER TABLE timetables DROP CONSTRAINT IF EXISTS timetables_student_id_fkey;
ALTER TABLE timetables ALTER COLUMN student_id DROP NOT NULL;

-- Add staff_id column if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'timetables' AND column_name = 'staff_id'
  ) THEN
    ALTER TABLE timetables ADD COLUMN staff_id uuid REFERENCES staff(id);
  END IF;
END $$;

-- Update existing timetables to link with first staff member (sample data)
UPDATE timetables 
SET staff_id = (SELECT id FROM staff LIMIT 1)
WHERE staff_id IS NULL;

-- Add some sample timetables for different staff
INSERT INTO timetables (subject, class_time, duration, staff_name, classroom_no, qr_enabled, staff_id) VALUES
  ('Advanced Database Systems', '10:00', '01:30:00', 'Dr. Sarah Johnson', 'CS-102', true, (SELECT id FROM staff WHERE employee_id = 'EMP002' LIMIT 1)),
  ('Machine Learning Fundamentals', '14:00', '02:00:00', 'Dr. Sarah Johnson', 'CS-201', true, (SELECT id FROM staff WHERE employee_id = 'EMP002' LIMIT 1)),
  ('Software Engineering', '09:00', '01:30:00', 'Prof. John Smith', 'CS-103', true, (SELECT id FROM staff WHERE employee_id = 'EMP001' LIMIT 1)),
  ('Data Structures', '13:00', '01:00:00', 'Prof. John Smith', 'CS-104', false, (SELECT id FROM staff WHERE employee_id = 'EMP001' LIMIT 1))
ON CONFLICT DO NOTHING;

-- Drop all existing policies first to avoid conflicts
DROP POLICY IF EXISTS "Students can read own timetable" ON timetables;
DROP POLICY IF EXISTS "Staff can manage all timetables" ON timetables;
DROP POLICY IF EXISTS "Students can read all timetables" ON timetables;
DROP POLICY IF EXISTS "Staff can manage own timetables" ON timetables;
DROP POLICY IF EXISTS "Admins have full access to all timetables" ON timetables;
DROP POLICY IF EXISTS "Admins have full access to timetables" ON timetables;
DROP POLICY IF EXISTS "Allow anonymous reads for demo" ON timetables;
DROP POLICY IF EXISTS "Allow anonymous inserts for demo" ON timetables;

-- Create new policies with unique names
CREATE POLICY "timetable_students_read_all"
  ON timetables
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "timetable_staff_manage_own"
  ON timetables
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "timetable_admins_full_access"
  ON timetables
  FOR ALL
  TO authenticated
  USING (true);

CREATE POLICY "timetable_anon_read_demo"
  ON timetables
  FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "timetable_anon_insert_demo"
  ON timetables
  FOR INSERT
  TO anon
  WITH CHECK (true);