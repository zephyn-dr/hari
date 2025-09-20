/*
  # Add section columns to students and staff tables

  1. New Columns
    - `students.section` (text) - Student's section (A, B, C, D)
    - `staff.section_handling` (text) - Section that staff handles (A, B, C, D)

  2. Updates
    - Add section column to students table with default 'A'
    - Add section_handling column to staff table with default 'A'
    - Update existing records to have default section values

  3. Constraints
    - Section values must be A, B, C, or D
    - Default section is 'A' for both students and staff
*/

-- Add section column to students table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'students' AND column_name = 'section'
  ) THEN
    ALTER TABLE students ADD COLUMN section text DEFAULT 'A';
  END IF;
END $$;

-- Add section_handling column to staff table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'staff' AND column_name = 'section_handling'
  ) THEN
    ALTER TABLE staff ADD COLUMN section_handling text DEFAULT 'A';
  END IF;
END $$;

-- Add check constraints for valid section values
DO $$
BEGIN
  -- Check if constraint exists for students table
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'students' AND constraint_name = 'valid_student_section'
  ) THEN
    ALTER TABLE students ADD CONSTRAINT valid_student_section 
    CHECK (section IN ('A', 'B', 'C', 'D'));
  END IF;
  
  -- Check if constraint exists for staff table
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'staff' AND constraint_name = 'valid_staff_section'
  ) THEN
    ALTER TABLE staff ADD CONSTRAINT valid_staff_section 
    CHECK (section_handling IN ('A', 'B', 'C', 'D'));
  END IF;
END $$;

-- Update existing records to have default section 'A'
UPDATE students SET section = 'A' WHERE section IS NULL;
UPDATE staff SET section_handling = 'A' WHERE section_handling IS NULL;