/*
  # WebAuthn Credentials Storage

  1. New Table
    - `webauthn_credentials`
      - `id` (uuid, primary key)
      - `user_id` (uuid, references students or staff)
      - `credential_id` (text, unique)
      - `public_key` (text) - Base64url encoded public key
      - `attestation_object` (text) - Base64url encoded attestation object
      - `client_data_json` (text) - Base64url encoded client data
      - `counter` (integer) - For replay attack protection
      - `last_used` (timestamp)
      - `created_at` (timestamp)

  2. Security
    - Enable RLS on `webauthn_credentials` table
    - Add policies for users to manage their own credentials
*/

CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  user_type text NOT NULL CHECK (user_type IN ('student', 'staff')),
  credential_id text UNIQUE NOT NULL,
  public_key text NOT NULL,
  attestation_object text NOT NULL,
  client_data_json text NOT NULL,
  counter integer DEFAULT 0,
  last_used timestamptz DEFAULT NULL,
  created_at timestamptz DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE webauthn_credentials ENABLE ROW LEVEL SECURITY;

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_webauthn_user_id ON webauthn_credentials(user_id);
CREATE INDEX IF NOT EXISTS idx_webauthn_credential_id ON webauthn_credentials(credential_id);
CREATE INDEX IF NOT EXISTS idx_webauthn_user_type ON webauthn_credentials(user_type);

-- Add foreign key constraints (flexible to support both students and staff)
-- Note: We use user_type to determine which table to reference

-- Policy: Users can manage their own WebAuthn credentials
CREATE POLICY "Students can manage own webauthn credentials"
  ON webauthn_credentials
  FOR ALL
  TO authenticated
  USING (
    user_type = 'student' AND 
    user_id IN (
      SELECT id FROM students 
      WHERE email = (
        SELECT email FROM auth.users WHERE id = auth.uid()
      )
    )
  )
  WITH CHECK (
    user_type = 'student' AND 
    user_id IN (
      SELECT id FROM students 
      WHERE email = (
        SELECT email FROM auth.users WHERE id = auth.uid()
      )
    )
  );

CREATE POLICY "Staff can manage own webauthn credentials"
  ON webauthn_credentials
  FOR ALL
  TO authenticated
  USING (
    user_type = 'staff' AND 
    user_id IN (
      SELECT id FROM staff 
      WHERE email = (
        SELECT email FROM auth.users WHERE id = auth.uid()
      )
    )
  )
  WITH CHECK (
    user_type = 'staff' AND 
    user_id IN (
      SELECT id FROM staff 
      WHERE email = (
        SELECT email FROM auth.users WHERE id = auth.uid()
      )
    )
  );

-- Policy: Allow anonymous access for authentication flow
CREATE POLICY "Allow anon access for webauthn credentials"
  ON webauthn_credentials
  FOR SELECT
  TO anon
  USING (true);

-- Add constraint to ensure user_id exists in appropriate table
-- This will be checked by application logic since we can't create cross-table constraints easily

-- Function to validate user_id based on user_type
CREATE OR REPLACE FUNCTION validate_webauthn_user()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.user_type = 'student' THEN
    IF NOT EXISTS (SELECT 1 FROM students WHERE id = NEW.user_id) THEN
      RAISE EXCEPTION 'Invalid user_id for student user_type';
    END IF;
  ELSIF NEW.user_type = 'staff' THEN
    IF NOT EXISTS (SELECT 1 FROM staff WHERE id = NEW.user_id) THEN
      RAISE EXCEPTION 'Invalid user_id for staff user_type';
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to validate user_id
CREATE TRIGGER validate_webauthn_user_trigger
  BEFORE INSERT OR UPDATE ON webauthn_credentials
  FOR EACH ROW
  EXECUTE FUNCTION validate_webauthn_user();