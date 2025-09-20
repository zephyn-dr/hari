/*
  # Add assessment_type column to assessments table

  1. New Columns
    - `assessment_type` (text, default 'test')
      - Stores the type of assessment (test, homework, assignment, important_questions)
      - Used for UI display and assessment behavior logic

  2. Data Updates
    - Sets default value 'test' for existing assessments
    - Ensures no NULL values in the column

  3. Validation
    - Adds check constraint for valid assessment types
    - Ensures data integrity for assessment types
*/

-- Add assessment_type column with default value
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'assessments' AND column_name = 'assessment_type'
  ) THEN
    ALTER TABLE assessments 
    ADD COLUMN assessment_type TEXT DEFAULT 'test';
  END IF;
END $$;

-- Update existing records to ensure no NULL values
UPDATE assessments 
SET assessment_type = 'test' 
WHERE assessment_type IS NULL;

-- Add check constraint for valid assessment types
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'assessments' AND constraint_name = 'valid_assessment_type'
  ) THEN
    ALTER TABLE assessments 
    ADD CONSTRAINT valid_assessment_type 
    CHECK (assessment_type IN ('test', 'homework', 'assignment', 'important_questions'));
  END IF;
END $$;