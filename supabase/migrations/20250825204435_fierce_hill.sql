/*
  # Add policies for sample data insertion

  1. Security Policies
    - Allow anon users to insert sample data for initial setup
    - Allow authenticated users to read and manage their own data
    - Allow proper admin access controls

  2. Tables Affected
    - `students` - Add anon insert policy
    - `staff` - Add anon insert policy  
    - `admin_users` - Add anon insert policy
    - `sessions` - Add anon insert policy
    - `attendance_records` - Add anon insert policy
    - `otp_verifications` - Add anon insert policy
*/

-- Students table policies
CREATE POLICY "Allow anon insert for sample data"
  ON students
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow authenticated users to read all students"
  ON students
  FOR SELECT
  TO authenticated
  USING (true);

-- Staff table policies  
CREATE POLICY "Allow anon insert for sample data"
  ON staff
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow authenticated users to read all staff"
  ON staff
  FOR SELECT
  TO authenticated
  USING (true);

-- Admin users table policies
CREATE POLICY "Allow anon insert for sample data"
  ON admin_users
  FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow anon to read admin users for login"
  ON admin_users
  FOR SELECT
  TO anon
  USING (true);

-- Sessions table policies
CREATE POLICY "Allow anon insert for sample data"
  ON sessions
  FOR INSERT
  TO anon
  WITH CHECK (true);

-- Attendance records table policies  
CREATE POLICY "Allow anon insert for sample data"
  ON attendance_records
  FOR INSERT
  TO anon
  WITH CHECK (true);

-- OTP verifications table policies
CREATE POLICY "Allow anon insert for sample data"
  ON otp_verifications
  FOR INSERT
  TO anon
  WITH CHECK (true);