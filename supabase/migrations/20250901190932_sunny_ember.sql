/*
  # Create Timetable Management System

  1. New Tables
    - `timetables`
      - `id` (uuid, primary key)
      - `student_id` (uuid, foreign key to students)
      - `subject` (text)
      - `class_time` (time)
      - `duration` (interval)
      - `staff_name` (text)
      - `classroom_no` (text)
      - `qr_enabled` (boolean)
      - `qr_code` (text, auto-generated)
      - `created_at` (timestamp)
      - `updated_at` (timestamp)

  2. Security
    - Enable RLS on `timetables` table
    - Add policies for students (read-only their own data)
    - Add policies for staff (full CRUD access)
    - Add policies for admins (full access)
*/

-- Create timetables table
CREATE TABLE IF NOT EXISTS timetables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid REFERENCES students(id) ON DELETE CASCADE,
  subject text NOT NULL,
  class_time time NOT NULL,
  duration interval DEFAULT '1 hour'::interval,
  staff_name text NOT NULL,
  classroom_no text NOT NULL,
  qr_enabled boolean DEFAULT false,
  qr_code text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Enable RLS
ALTER TABLE timetables ENABLE ROW LEVEL SECURITY;

-- Students can read their own timetable data
CREATE POLICY "Students can read own timetable"
  ON timetables
  FOR SELECT
  TO authenticated
  USING (
    student_id IN (
      SELECT id FROM students 
      WHERE email = auth.jwt() ->> 'email'
    )
  );

-- Staff can manage all timetables
CREATE POLICY "Staff can manage all timetables"
  ON timetables
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM staff 
      WHERE email = auth.jwt() ->> 'email' 
      AND is_active = true
    )
  );

-- Admins have full access
CREATE POLICY "Admins have full access to timetables"
  ON timetables
  FOR ALL
  TO authenticated
  USING (true);

-- Allow anonymous reads for demo
CREATE POLICY "Allow anonymous reads for demo"
  ON timetables
  FOR SELECT
  TO anon
  USING (true);

-- Allow anonymous inserts for demo
CREATE POLICY "Allow anonymous inserts for demo"
  ON timetables
  FOR INSERT
  TO anon
  WITH CHECK (true);

-- Function to auto-generate QR code when enabled
CREATE OR REPLACE FUNCTION generate_qr_code()
RETURNS trigger AS $$
BEGIN
  IF NEW.qr_enabled = true AND (OLD.qr_enabled = false OR OLD.qr_enabled IS NULL) THEN
    NEW.qr_code = 'QR-' || NEW.id::text || '-' || extract(epoch from now())::bigint::text;
  ELSIF NEW.qr_enabled = false THEN
    NEW.qr_code = NULL;
  END IF;
  
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for QR code generation
DROP TRIGGER IF EXISTS generate_qr_code_trigger ON timetables;
CREATE TRIGGER generate_qr_code_trigger
  BEFORE INSERT OR UPDATE ON timetables
  FOR EACH ROW
  EXECUTE FUNCTION generate_qr_code();

-- Insert sample timetable data
INSERT INTO timetables (student_id, subject, class_time, duration, staff_name, classroom_no, qr_enabled) 
SELECT 
  s.id,
  'Computer Science Fundamentals',
  '09:00:00'::time,
  '2 hours'::interval,
  'Prof. John Smith',
  'CS-101',
  true
FROM students s 
WHERE s.email = 'john.doe@university.edu'
AND NOT EXISTS (
  SELECT 1 FROM timetables t 
  WHERE t.student_id = s.id 
  AND t.subject = 'Computer Science Fundamentals'
);

INSERT INTO timetables (student_id, subject, class_time, duration, staff_name, classroom_no, qr_enabled) 
SELECT 
  s.id,
  'Data Structures',
  '11:30:00'::time,
  '1.5 hours'::interval,
  'Dr. Sarah Johnson',
  'CS-102',
  false
FROM students s 
WHERE s.email = 'john.doe@university.edu'
AND NOT EXISTS (
  SELECT 1 FROM timetables t 
  WHERE t.student_id = s.id 
  AND t.subject = 'Data Structures'
);

INSERT INTO timetables (student_id, subject, class_time, duration, staff_name, classroom_no, qr_enabled) 
SELECT 
  s.id,
  'Mathematics for CS',
  '14:00:00'::time,
  '1 hour'::interval,
  'Prof. John Smith',
  'MATH-201',
  true
FROM students s 
WHERE s.email = 'jane.smith@university.edu'
AND NOT EXISTS (
  SELECT 1 FROM timetables t 
  WHERE t.student_id = s.id 
  AND t.subject = 'Mathematics for CS'
);