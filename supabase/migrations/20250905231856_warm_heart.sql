/*
  # Add allow_retakes column to assessments table

  1. Changes
    - Add `allow_retakes` column to `assessments` table
    - Set default value to `false` for existing records
    - Allow staff to control whether students can retake assessments

  2. Security
    - No RLS policy changes needed (inherits from existing table policies)
    - Column accessible through existing staff management permissions

  3. Notes
    - Existing assessments will have `allow_retakes = false` by default
    - Staff can update this field through Assessment Manager interface
    - Frontend queries expecting this column will now work properly
*/

-- Add allow_retakes column to assessments table if it doesn't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'assessments' AND column_name = 'allow_retakes'
  ) THEN
    ALTER TABLE assessments 
    ADD COLUMN allow_retakes BOOLEAN DEFAULT false;
    
    -- Update existing assessments to have default value
    UPDATE assessments 
    SET allow_retakes = false 
    WHERE allow_retakes IS NULL;
    
    RAISE NOTICE 'Added allow_retakes column to assessments table';
  ELSE
    RAISE NOTICE 'allow_retakes column already exists in assessments table';
  END IF;
END $$;