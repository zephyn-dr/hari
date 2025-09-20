/*
  # Add attempt_number column to student_assessment_results

  1. Schema Changes
    - Add `attempt_number` column to `student_assessment_results` table
    - Set default value of 1 for existing records
    - Make column non-nullable

  2. Data Migration
    - Update existing records to have attempt_number = 1
    - This ensures compatibility with existing data
*/

-- Add attempt_number column with default value
ALTER TABLE student_assessment_results 
ADD COLUMN IF NOT EXISTS attempt_number integer DEFAULT 1;

-- Update existing records to have attempt_number = 1
UPDATE student_assessment_results 
SET attempt_number = 1 
WHERE attempt_number IS NULL;

-- Make the column non-nullable
ALTER TABLE student_assessment_results 
ALTER COLUMN attempt_number SET NOT NULL;