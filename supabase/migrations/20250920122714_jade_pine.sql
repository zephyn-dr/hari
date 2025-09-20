/*
  # Add year handling to staff table

  1. Changes
    - Add `year_handling` column to staff table to specify which year they handle (1-4)
    - Add `year` column to timetables table to associate timetables with specific years
    - Update existing staff to handle 1st year by default
    - Update existing timetables to be associated with 1st year by default

  2. Security
    - No changes to RLS policies needed as existing policies will work with new columns
*/

-- Add year_handling column to staff table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'staff' AND column_name = 'year_handling'
  ) THEN
    ALTER TABLE staff ADD COLUMN year_handling integer DEFAULT 1 CHECK (year_handling >= 1 AND year_handling <= 4);
  END IF;
END $$;

-- Add year column to timetables table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'timetables' AND column_name = 'year'
  ) THEN
    ALTER TABLE timetables ADD COLUMN year integer DEFAULT 1 CHECK (year >= 1 AND year <= 4);
  END IF;
END $$;

-- Update existing staff to handle 1st year by default
UPDATE staff SET year_handling = 1 WHERE year_handling IS NULL;

-- Update existing timetables to be associated with 1st year by default
UPDATE timetables SET year = 1 WHERE year IS NULL;

-- Update existing students to ensure they have valid years (1-4)
UPDATE students SET year = 1 WHERE year IS NULL OR year < 1 OR year > 4;

-- Add some sample data for different years
INSERT INTO students (name, reg_no, email, year, phone_no) VALUES
  ('Alice Johnson', 2024001, 'alice.johnson@university.edu', 1, 1234567893),
  ('Bob Wilson', 2023005, 'bob.wilson@university.edu', 2, 1234567894),
  ('Carol Davis', 2022010, 'carol.davis@university.edu', 3, 1234567895),
  ('David Brown', 2021015, 'david.brown@university.edu', 4, 1234567896)
ON CONFLICT (reg_no) DO NOTHING;

INSERT INTO staff (name, employee_id, email, phone, department, role, year_handling) VALUES
  ('Dr. Emily Chen', 'EMP003', 'emily.chen@university.edu', '+1234567892', 'Computer Science', 'Associate Professor', 2),
  ('Prof. Michael Lee', 'EMP004', 'michael.lee@university.edu', '+1234567893', 'Computer Science', 'Professor', 3),
  ('Dr. Sarah Kim', 'EMP005', 'sarah.kim@university.edu', '+1234567894', 'Computer Science', 'Assistant Professor', 4)
ON CONFLICT (employee_id) DO NOTHING;