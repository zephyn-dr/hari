/*
  # Add year_handling column to staff table

  1. New Columns
    - `year_handling` (integer, default 1)
      - Indicates which year of students this staff member handles
      - Valid values: 1, 2, 3, 4 (representing 1st, 2nd, 3rd, 4th year)
      - Default value: 1 (1st year)

  2. Constraints
    - Check constraint to ensure valid year values (1-4)
    - Default value for existing records

  3. Updates
    - Set default year_handling for existing staff records
*/

-- Add year_handling column to staff table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'staff' AND column_name = 'year_handling'
  ) THEN
    ALTER TABLE staff ADD COLUMN year_handling integer DEFAULT 1;
  END IF;
END $$;

-- Add check constraint for valid year values
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.check_constraints
    WHERE constraint_name = 'valid_year_handling'
  ) THEN
    ALTER TABLE staff ADD CONSTRAINT valid_year_handling 
    CHECK (year_handling >= 1 AND year_handling <= 4);
  END IF;
END $$;

-- Update existing staff records with default year_handling if null
UPDATE staff 
SET year_handling = 1 
WHERE year_handling IS NULL;

-- Add comment to the column
COMMENT ON COLUMN staff.year_handling IS 'Year of students this staff member handles (1-4)';