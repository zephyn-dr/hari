@@ .. @@
-- Allow anonymous access for demo purposes
+DROP POLICY IF EXISTS "Allow anonymous reads for demo" ON timetables;
+DROP POLICY IF EXISTS "Allow anonymous inserts for demo" ON timetables;
+
 CREATE POLICY "Allow anonymous reads for demo"
   ON timetables
   FOR SELECT
   TO anon
   USING (true);

 CREATE POLICY "Allow anonymous inserts for demo"
   ON timetables
   FOR INSERT
   TO anon
   WITH CHECK (true);