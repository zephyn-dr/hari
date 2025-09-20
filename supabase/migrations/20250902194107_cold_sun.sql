/*
  # Add staff_id column to timetables table

  1. Schema Changes
    - Add staff_id column as UUID with foreign key to staff table
    - Make it nullable initially to handle existing data
    - Link existing timetables to appropriate staff members

  2. Data Migration
    - Update existing timetables to link with staff based on staff_name

  3. Security
    - Update policies for staff-specific timetable management
*/

-- Add staff_id column to timetables table
ALTER TABLE timetables 
ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES staff(id) ON DELETE SET NULL;

-- Update existing timetables to link with staff based on staff_name
UPDATE timetables 
SET staff_id = (
  SELECT staff.id 
  FROM staff 
  WHERE staff.name = timetables.staff_name 
  LIMIT 1
)
WHERE staff_id IS NULL;

-- If no matching staff found, link to first available staff
UPDATE timetables 
SET staff_id = (SELECT id FROM staff LIMIT 1)
WHERE staff_id IS NULL;

-- Drop and recreate policies for staff-specific access
DROP POLICY IF EXISTS "Staff can manage all timetables" ON timetables;

CREATE POLICY "Staff can manage own timetables only"
  ON timetables
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM staff 
      WHERE staff.email = (SELECT email FROM auth.users WHERE id = auth.uid())
      AND staff.id = timetables.staff_id
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM staff 
      WHERE staff.email = (SELECT email FROM auth.users WHERE id = auth.uid())
      AND staff.id = timetables.staff_id
    )
  );

-- Ensure students can still read all timetables
DROP POLICY IF EXISTS "Students can read own timetable" ON timetables;

CREATE POLICY "Students can read all timetables"
  ON timetables
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM students 
      WHERE students.email = (SELECT email FROM auth.users WHERE id = auth.uid())
    )
  );

-- Ensure existing policies remain intact
-- (keeping other existing policies as they are)