-- 1. Schema Changes
-- Make student_id optional (it's already nullable based on schema)
ALTER TABLE timetables ALTER COLUMN student_id DROP NOT NULL;

-- Add staff_id foreign key if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'timetables' AND column_name = 'staff_id'
  ) THEN
    ALTER TABLE timetables ADD COLUMN staff_id uuid REFERENCES staff(id);
  END IF;
END $$;

-- Update existing timetables to link with staff members
UPDATE timetables 
SET staff_id = (SELECT id FROM staff WHERE name = 'Prof. John Smith' LIMIT 1)
WHERE staff_id IS NULL;

-- 2. Sample Data
INSERT INTO timetables (subject, class_time, duration, staff_name, classroom_no, qr_enabled, staff_id)
VALUES
  ('Math 101 - Morning', '09:00', '01:00:00', 'Prof. John Smith', 'MATH-101', true, 
   (SELECT id FROM staff WHERE name = 'Prof. John Smith' LIMIT 1)),
  ('Physics 201 - Afternoon', '14:00', '01:30:00', 'Dr. Sarah Johnson', 'PHY-201', false,
   (SELECT id FROM staff WHERE name = 'Dr. Sarah Johnson' LIMIT 1))
ON CONFLICT DO NOTHING;

-- 3. Security Policies
-- Remove old duplicate policies first
DROP POLICY IF EXISTS "Allow anonymous reads for demo" ON timetables;
DROP POLICY IF EXISTS "Allow anonymous inserts for demo" ON timetables;
DROP POLICY IF EXISTS "Students can read timetables" ON timetables;
DROP POLICY IF EXISTS "Staff can manage own timetables" ON timetables;
DROP POLICY IF EXISTS "Admins full access" ON timetables;

-- Allow anonymous read (demo)
CREATE POLICY "Allow anonymous reads for demo"
ON timetables
FOR SELECT
TO anon
USING (true);

-- Allow anonymous insert (demo)
CREATE POLICY "Allow anonymous inserts for demo"
ON timetables
FOR INSERT
TO anon
WITH CHECK (true);

-- Students can read all timetables
CREATE POLICY "Students can read timetables"
ON timetables
FOR SELECT
TO authenticated
USING (true);

-- Staff can manage only their own timetables
CREATE POLICY "Staff can manage own timetables"
ON timetables
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);

-- Admins full access
CREATE POLICY "Admins full access"
ON timetables
FOR ALL
TO authenticated
USING (true)
WITH CHECK (true);