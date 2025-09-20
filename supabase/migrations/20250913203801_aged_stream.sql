/*
  # Fix WebAuthn Credentials User Type Constraint

  1. Database Schema Fix
    - Update existing webauthn_credentials records to have proper user_type values
    - Ensure all records have valid user_type based on their user_id relationships

  2. Data Integrity
    - Set user_type to 'student' for records linked to students table
    - Set user_type to 'staff' for records linked to staff table
    - Remove any orphaned records without valid user relationships

  3. Constraint Validation
    - Ensure the user_type constraint is properly enforced
    - Validate that user_type matches the actual user relationship
*/

-- Update existing webauthn_credentials records to have proper user_type
-- First, update records that are linked to students
UPDATE webauthn_credentials 
SET user_type = 'student'
WHERE user_type IS NULL 
  AND user_id IN (SELECT id FROM students);

-- Update records that are linked to staff
UPDATE webauthn_credentials 
SET user_type = 'staff'
WHERE user_type IS NULL 
  AND user_id IN (SELECT id FROM staff);

-- Remove any orphaned records that don't have valid user relationships
DELETE FROM webauthn_credentials 
WHERE user_type IS NULL 
  OR (user_type = 'student' AND user_id NOT IN (SELECT id FROM students))
  OR (user_type = 'staff' AND user_id NOT IN (SELECT id FROM staff));

-- Ensure the constraint is properly enforced (recreate if needed)
DO $$
BEGIN
  -- Check if the constraint exists and recreate it to ensure it's working
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints 
    WHERE table_name = 'webauthn_credentials' 
    AND constraint_name = 'webauthn_credentials_user_type_check'
  ) THEN
    ALTER TABLE webauthn_credentials DROP CONSTRAINT webauthn_credentials_user_type_check;
  END IF;
  
  -- Add the constraint back
  ALTER TABLE webauthn_credentials 
  ADD CONSTRAINT webauthn_credentials_user_type_check 
  CHECK (user_type = ANY (ARRAY['student'::text, 'staff'::text]));
END $$;

-- Ensure user_type is not null for future inserts
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'webauthn_credentials' AND column_name = 'user_type' AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE webauthn_credentials ALTER COLUMN user_type SET NOT NULL;
  END IF;
END $$;