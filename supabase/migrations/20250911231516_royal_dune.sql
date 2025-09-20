/*
  # Create device registrations table

  1. New Tables
    - `device_registrations`
      - `id` (uuid, primary key) - Unique identifier for each device registration
      - `user_id` (uuid, not null) - References the user who owns this device
      - `user_email` (text, not null) - Email address of the user
      - `user_type` (text, not null) - Type of user: student, staff, or admin
      - `device_fingerprint` (text, unique, not null) - Unique device identifier
      - `device_info` (jsonb) - Additional device information (browser, screen, etc.)
      - `is_primary` (boolean, default true) - Whether this is the primary device
      - `registered_at` (timestamptz, default now()) - When the device was registered
      - `last_login` (timestamptz, default now()) - Last time this device was used to login

  2. Security
    - Enable RLS on `device_registrations` table
    - Add policies for users to manage their own device registrations
    - Add policy for anonymous access (needed for device validation during login)

  3. Constraints
    - Unique constraint on device_fingerprint to ensure one device per user
    - Check constraint on user_type for valid values
    - Index on device_fingerprint for fast lookups
*/

-- Create the device_registrations table
CREATE TABLE IF NOT EXISTS public.device_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  user_email text NOT NULL,
  user_type text NOT NULL CHECK (user_type IN ('student', 'staff', 'admin')),
  device_fingerprint text NOT NULL UNIQUE,
  device_info jsonb DEFAULT '{}',
  is_primary boolean DEFAULT true,
  registered_at timestamptz DEFAULT now(),
  last_login timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_device_registrations_user_id ON public.device_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_device_registrations_device_fingerprint ON public.device_registrations(device_fingerprint);
CREATE INDEX IF NOT EXISTS idx_device_registrations_user_email ON public.device_registrations(user_email);
CREATE INDEX IF NOT EXISTS idx_device_registrations_user_type ON public.device_registrations(user_type);

-- Enable Row Level Security
ALTER TABLE public.device_registrations ENABLE ROW LEVEL SECURITY;

-- Create RLS policies

-- Allow anonymous read access for device validation during login
CREATE POLICY "Allow anonymous read for device validation" ON public.device_registrations
  FOR SELECT 
  TO anon
  USING (true);

-- Allow anonymous insert for device registration during signup/login
CREATE POLICY "Allow anonymous insert for device registration" ON public.device_registrations
  FOR INSERT 
  TO anon
  WITH CHECK (true);

-- Allow anonymous update for last login timestamp
CREATE POLICY "Allow anonymous update for device validation" ON public.device_registrations
  FOR UPDATE 
  TO anon
  USING (true)
  WITH CHECK (true);

-- Allow authenticated users to read their own device registrations
CREATE POLICY "Users can read own device registrations" ON public.device_registrations
  FOR SELECT 
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM auth.users 
      WHERE auth.users.id = auth.uid() 
      AND auth.users.email = device_registrations.user_email
    )
  );

-- Allow authenticated users to insert their own device registrations
CREATE POLICY "Users can insert own device registrations" ON public.device_registrations
  FOR INSERT 
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM auth.users 
      WHERE auth.users.id = auth.uid() 
      AND auth.users.email = device_registrations.user_email
    )
  );

-- Allow authenticated users to update their own device registrations
CREATE POLICY "Users can update own device registrations" ON public.device_registrations
  FOR UPDATE 
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM auth.users 
      WHERE auth.users.id = auth.uid() 
      AND auth.users.email = device_registrations.user_email
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM auth.users 
      WHERE auth.users.id = auth.uid() 
      AND auth.users.email = device_registrations.user_email
    )
  );

-- Allow authenticated users to delete their own device registrations
CREATE POLICY "Users can delete own device registrations" ON public.device_registrations
  FOR DELETE 
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM auth.users 
      WHERE auth.users.id = auth.uid() 
      AND auth.users.email = device_registrations.user_email
    )
  );

-- Create function to automatically update the updated_at column
CREATE OR REPLACE FUNCTION update_device_registrations_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to automatically update updated_at
CREATE TRIGGER update_device_registrations_updated_at_trigger
  BEFORE UPDATE ON public.device_registrations
  FOR EACH ROW
  EXECUTE FUNCTION update_device_registrations_updated_at();