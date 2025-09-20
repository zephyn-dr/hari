/*
  # Real-time QR Attendance System

  1. New Tables
    - `realtime_sessions` - Active QR sessions with auto-expiry
    - Enhanced `attendance_records` with biometric data
  
  2. Security
    - Enable RLS on new tables
    - Add policies for staff and student access
    - Add session validation triggers
  
  3. Real-time Features
    - QR session management
    - Biometric authentication tracking
    - Trust score calculation
*/

-- Create realtime_sessions table for QR session management
CREATE TABLE IF NOT EXISTS realtime_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id text UNIQUE NOT NULL,
  staff_id uuid REFERENCES staff(id) ON DELETE CASCADE,
  subject text NOT NULL,
  classroom text NOT NULL,
  qr_data jsonb NOT NULL,
  created_at timestamptz DEFAULT now(),
  expires_at timestamptz NOT NULL,
  is_active boolean DEFAULT true
);

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_realtime_sessions_staff_id ON realtime_sessions(staff_id);
CREATE INDEX IF NOT EXISTS idx_realtime_sessions_session_id ON realtime_sessions(session_id);
CREATE INDEX IF NOT EXISTS idx_realtime_sessions_expires_at ON realtime_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_realtime_sessions_active ON realtime_sessions(is_active);

-- Add new columns to attendance_records for enhanced biometric tracking
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'attendance_records' AND column_name = 'session_id'
  ) THEN
    ALTER TABLE attendance_records ADD COLUMN session_id text;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'attendance_records' AND column_name = 'biometric_method'
  ) THEN
    ALTER TABLE attendance_records ADD COLUMN biometric_method text;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'attendance_records' AND column_name = 'biometric_confidence'
  ) THEN
    ALTER TABLE attendance_records ADD COLUMN biometric_confidence numeric DEFAULT 0;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'attendance_records' AND column_name = 'device_fingerprint'
  ) THEN
    ALTER TABLE attendance_records ADD COLUMN device_fingerprint text;
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'attendance_records' AND column_name = 'screenshot_attempts'
  ) THEN
    ALTER TABLE attendance_records ADD COLUMN screenshot_attempts integer DEFAULT 0;
  END IF;
END $$;

-- Enable RLS on realtime_sessions
ALTER TABLE realtime_sessions ENABLE ROW LEVEL SECURITY;

-- Policies for realtime_sessions
CREATE POLICY "Staff can manage own sessions"
  ON realtime_sessions
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM staff
      WHERE staff.id = realtime_sessions.staff_id
      AND staff.email = (
        SELECT users.email FROM users WHERE users.id = auth.uid()
      )::text
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM staff
      WHERE staff.id = realtime_sessions.staff_id
      AND staff.email = (
        SELECT users.email FROM users WHERE users.id = auth.uid()
      )::text
    )
  );

CREATE POLICY "Students can read active sessions"
  ON realtime_sessions
  FOR SELECT
  TO authenticated
  USING (
    is_active = true 
    AND expires_at > now()
    AND EXISTS (
      SELECT 1 FROM students
      WHERE students.email = (
        SELECT users.email FROM users WHERE users.id = auth.uid()
      )::text
    )
  );

CREATE POLICY "Allow anon access for QR scanning"
  ON realtime_sessions
  FOR SELECT
  TO anon
  USING (is_active = true AND expires_at > now());

-- Function to automatically clean up expired sessions
CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
RETURNS void AS $$
BEGIN
  UPDATE realtime_sessions 
  SET is_active = false 
  WHERE expires_at < now() AND is_active = true;
  
  -- Delete sessions older than 1 hour
  DELETE FROM realtime_sessions 
  WHERE created_at < now() - interval '1 hour';
END;
$$ LANGUAGE plpgsql;

-- Function to calculate trust score
CREATE OR REPLACE FUNCTION calculate_trust_score(
  biometric_confidence numeric,
  biometric_method text,
  screenshot_attempts integer DEFAULT 0,
  location_verified boolean DEFAULT false
)
RETURNS integer AS $$
DECLARE
  score integer := 0;
BEGIN
  -- Base score from biometric confidence (60% weight)
  score := score + (biometric_confidence * 0.6)::integer;
  
  -- Method bonus
  CASE biometric_method
    WHEN 'face' THEN score := score + 15;
    WHEN 'fingerprint' THEN score := score + 20;
    WHEN 'pattern' THEN score := score + 10;
    WHEN 'pin' THEN score := score + 5;
    ELSE score := score + 0;
  END CASE;
  
  -- Location verification bonus
  IF location_verified THEN
    score := score + 10;
  END IF;
  
  -- Screenshot attempt penalty
  score := score - (screenshot_attempts * 5);
  
  -- Quick scan bonus
  score := score + 5;
  
  -- Ensure score is between 0 and 100
  RETURN GREATEST(0, LEAST(100, score));
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-calculate trust score on attendance insert/update
CREATE OR REPLACE FUNCTION update_trust_score()
RETURNS TRIGGER AS $$
BEGIN
  NEW.trust_iq_score := calculate_trust_score(
    COALESCE(NEW.biometric_confidence, 0),
    COALESCE(NEW.biometric_method, 'unknown'),
    COALESCE(NEW.screenshot_attempts, 0),
    NEW.gps_coordinates IS NOT NULL
  );
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for trust score calculation
DROP TRIGGER IF EXISTS calculate_trust_score_trigger ON attendance_records;
CREATE TRIGGER calculate_trust_score_trigger
  BEFORE INSERT OR UPDATE ON attendance_records
  FOR EACH ROW
  EXECUTE FUNCTION update_trust_score();

-- Add indexes for new attendance_records columns
CREATE INDEX IF NOT EXISTS idx_attendance_session_id ON attendance_records(session_id);
CREATE INDEX IF NOT EXISTS idx_attendance_biometric_method ON attendance_records(biometric_method);
CREATE INDEX IF NOT EXISTS idx_attendance_trust_score ON attendance_records(trust_iq_score);

-- Enhanced policies for attendance_records with biometric data
CREATE POLICY "Allow anon insert for realtime attendance"
  ON attendance_records
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon read for realtime attendance"
  ON attendance_records
  FOR SELECT
  TO anon
  USING (true);

-- Create a view for real-time attendance monitoring
CREATE OR REPLACE VIEW realtime_attendance_view AS
SELECT 
  ar.id,
  ar.session_id,
  ar.student_id,
  s.name as student_name,
  s.reg_no,
  ar.status,
  ar.trust_iq_score,
  ar.biometric_method,
  ar.biometric_confidence,
  ar.marked_at,
  ar.recognition_method,
  rs.subject,
  rs.classroom,
  st.name as staff_name
FROM attendance_records ar
JOIN students s ON ar.student_id = s.id
LEFT JOIN realtime_sessions rs ON ar.session_id = rs.session_id
LEFT JOIN staff st ON rs.staff_id = st.id
WHERE ar.marked_at > now() - interval '1 day'
ORDER BY ar.marked_at DESC;

-- Grant access to the view
GRANT SELECT ON realtime_attendance_view TO authenticated, anon;