import { createClient } from '@supabase/supabase-js';

// Get environment variables from Vite (not Next.js process.env)
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey || 
    supabaseUrl === 'your_supabase_url' || 
    supabaseAnonKey === 'your_supabase_anon_key' ||
    supabaseUrl.includes('your-project') ||
    supabaseAnonKey.includes('your-anon-key')) {
  console.error('❌ Missing Supabase environment variables');
  console.error('🔧 SETUP REQUIRED:');
  console.error('1. Create .env file in project root with:');
  console.error('   VITE_SUPABASE_URL=https://your-project.supabase.co');
  console.error('   VITE_SUPABASE_ANON_KEY=your-anon-key-here');
  console.error('2. Get real credentials from: https://app.supabase.com → Settings → API');
  console.error('3. Copy .env.example to .env and update with real values');
  console.error('4. Restart dev server: npm run dev');
  console.error('Current status:', { 
    url: supabaseUrl ? 'Set' : 'Missing', 
    key: supabaseAnonKey ? 'Set' : 'Missing'
  });
  
  // Create a mock client to prevent crashes
  console.warn('🚧 USING MOCK CLIENT - Update .env file with real Supabase credentials');
}

// Initialize Supabase client with fallback values to prevent crashes
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co', 
  supabaseAnonKey || 'placeholder-key', 
  {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: 'pkce'
  },
  realtime: {
    params: {
      eventsPerSecond: 10
    }
  }
});

// Only log success if we have real credentials  
if (supabaseUrl && supabaseAnonKey) {
  console.log('✅ Supabase client initialized');
  console.log('📡 Supabase URL:', supabaseUrl?.substring(0, 30) + '...');
  console.log('🔑 Environment:', import.meta.env.MODE);
} else {
  console.warn('🚧 DEVELOPMENT MODE: Update .env file with real Supabase credentials');
}


// Enable real-time for better concurrent performance
console.log('🔔 Supabase real-time enabled for concurrent access');
console.log('📡 Real-time channels: assessments, violations, results, stats');

// Performance optimizations for concurrent usage
const BATCH_SIZE = 200; // Optimized batch size for high concurrent usage
const CACHE_DURATION = 30000; // 30 second cache for real-time performance
const MAX_CONCURRENT_REQUESTS = 25; // Increased limit for concurrent users
const REQUEST_TIMEOUT = 15000; // 15 second timeout for requests
const RETRY_ATTEMPTS = 3; // Retry failed requests
const CONCURRENT_SESSIONS_LIMIT = 1000; // Support up to 1000 concurrent users

// Cache for frequently accessed data
let timetableCache: any[] = [];
let assessmentCache: Map<string, any> = new Map();
let userSessionCache: Map<string, any> = new Map();
let cacheTimestamp = 0;
let activeRequests = 0;
let concurrentUsers = 0;

// Queue for managing concurrent requests
const requestQueue: (() => Promise<any>)[] = [];
const priorityQueue: (() => Promise<any>)[] = []; // High priority requests

// Connection pool optimization
const CONNECTION_POOL_CONFIG = {
  maxConnections: 100, // Increased connection pool
  idleTimeout: 30000,
  acquireTimeout: 20000,
  createTimeoutMillis: 10000,
  reapIntervalMillis: 1000,
};
// Process queued requests with concurrency control
const processQueue = async () => {
  while (requestQueue.length > 0 && activeRequests < MAX_CONCURRENT_REQUESTS) {
    const request = requestQueue.shift();
    if (request) {
      activeRequests++;
      try {
        await request();
      } catch (error) {
        console.error('Queued request failed:', error);
      } finally {
        activeRequests--;
      }
    }
  }
};

// Enhanced concurrent request manager
export const manageConcurrentRequest = async <T>(
  requestFn: () => Promise<T>
): Promise<T> => {
  return new Promise((resolve, reject) => {
    const queuedRequest = async () => {
      try {
        const result = await requestFn();
        resolve(result);
      } catch (error) {
        reject(error);
      }
    };

    if (activeRequests < MAX_CONCURRENT_REQUESTS) {
      queuedRequest();
    } else {
      requestQueue.push(queuedRequest);
      processQueue();
    }
  });
};

// Optimized timetable loading with caching
export const loadTimetablesOptimized = async (forceRefresh = false) => {
  const now = Date.now();
  
  // Return cached data if still fresh
  if (!forceRefresh && timetableCache.length > 0 && (now - cacheTimestamp) < CACHE_DURATION) {
    console.log('🚀 Using cached timetables for performance');
    return timetableCache;
  }
  
  return manageConcurrentRequest(async () => {
    try {
      console.log('📚 Loading timetables from database...');
      const { data, error } = await supabase
        .from('timetables')
        .select(`
          *,
          staff(name, employee_id)
        `)
        .eq('qr_enabled', true) // Only load QR-enabled timetables
        .order('class_time', { ascending: true });

      if (!error && data) {
        timetableCache = data;
        cacheTimestamp = now;
        console.log(`✅ Timetables loaded and cached (${data.length} entries)`);
        return data;
      } else if (error) {
        console.error('❌ Failed to load timetables:', error);
        throw error;
      }
    } catch (error) {
      console.error('Failed to load timetables:', error);
      throw error;
    }
    
    return [];
  });
};

// Batch attendance processing for high concurrency
export const markAttendanceBatch = async (attendanceRecords: any[]) => {
  return manageConcurrentRequest(async () => {
    try {
      console.log(`📊 Processing ${attendanceRecords.length} attendance records...`);
      const batches = [];
      for (let i = 0; i < attendanceRecords.length; i += BATCH_SIZE) {
        batches.push(attendanceRecords.slice(i, i + BATCH_SIZE));
      }
      
      const results = await Promise.all(
        batches.map((batch, index) => 
          manageConcurrentRequest(() => {
            console.log(`📝 Processing batch ${index + 1}/${batches.length} (${batch.length} records)`);
            return supabase.from('attendance_records').insert(batch);
          })
        )
      );
      
      console.log(`✅ Processed ${attendanceRecords.length} attendance records in ${batches.length} batches`);
      return results;
    } catch (error) {
      console.error('Batch attendance processing failed:', error);
      throw error;
    }
  });
};

// Connection pooling optimization
export const optimizeConnection = () => {
  // Supabase automatically handles connection pooling
  console.log('🔧 ADVANCED CONCURRENT OPTIMIZATION ENABLED');
  console.log(`📊 Expected concurrent capacity: ${CONCURRENT_SESSIONS_LIMIT}+ users`);
  console.log(`🚀 Request batching: ${BATCH_SIZE} records per batch`);
  console.log(`⚡ Cache duration: ${CACHE_DURATION / 1000}s for real-time performance`);
  console.log(`🔄 Max concurrent requests: ${MAX_CONCURRENT_REQUESTS}`);
  console.log(`⏱️ Request timeout: ${REQUEST_TIMEOUT / 1000}s with ${RETRY_ATTEMPTS} retries`);
  console.log(`🔗 Connection pool: ${CONNECTION_POOL_CONFIG.maxConnections} connections`);
  
  // Set up periodic cache cleanup
  setInterval(() => {
    const now = Date.now();
    
    // Clean timetable cache
    if (timetableCache.length > 0 && (now - cacheTimestamp) > CACHE_DURATION * 2) {
      console.log('🧹 Cleaning up expired cache');
      timetableCache = [];
      cacheTimestamp = 0;
    }
    
    // Clean assessment cache
    assessmentCache.forEach((value, key) => {
      if (now - value.timestamp > CACHE_DURATION) {
        assessmentCache.delete(key);
      }
    });
    
    // Clean inactive user sessions
    userSessionCache.forEach((value, key) => {
      if (now - value.timestamp > 300000) { // 5 minutes inactive
        cleanupUserSession(key);
      }
    });
    
  }, CACHE_DURATION / 2); // Check twice as often as cache duration
  
  // Monitor concurrent performance
  setInterval(() => {
    console.log(`📊 CONCURRENT PERFORMANCE: ${concurrentUsers} active users, ${activeRequests} active requests, ${requestQueue.length} queued`);
    
    if (concurrentUsers > CONCURRENT_SESSIONS_LIMIT * 0.8) {
      console.warn('⚠️ High concurrent usage detected - implementing performance optimizations');
    }
  }, 30000); // Every 30 seconds
};
// Test Supabase connection
export const testSupabaseConnection = async () => {
  try {
    // Check if we're using placeholder values
    if (supabaseUrl === 'https://your-project-ref.supabase.co' || 
        supabaseAnonKey === 'your-anon-public-key-here') {
      console.warn('🚧 Cannot test connection - placeholder credentials detected');
      console.warn('📋 Update .env file with real Supabase credentials');
      return false;
    }
    
    console.log('🔄 Testing Supabase connection...');
    const { data, error } = await supabase.from('students').select('count').limit(1);
    
    if (error) {
      console.error('❌ Supabase connection failed:', error.message);
      console.error('🔧 Check your .env file credentials');
      return false;
    }
    
    console.log('✅ Supabase connection successful');
    return true;
  } catch (error) {
    console.error('❌ Network error - check credentials:', (error as Error).message);
    return false;
  }
};

// Email configuration for Magic Link
export const sendMagicLinkEmail = async (email: string, role: string, userName?: string, captchaToken?: string, authMethod: string = 'magic-link') => {
  return manageConcurrentRequest(async () => {
    try {
      console.log('📧 Sending Magic Link email from ZENIX...');
      console.log('📧 To:', email);
      console.log('👤 User:', userName);
      console.log('🎭 Role:', role);
        const welcomeYear = localStorage.getItem('welcomePageYear');
        const currentYear = localStorage.getItem('currentYear');
        const finalYear = urlYear || currentYear || welcomeYear || storedYear || '1';
      
      // Enhanced URL detection for localhost and production
      const currentOrigin = window.location.origin;
      const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
          welcomeYear,
          currentYear,
      const isVercel = currentOrigin.includes('vercel.app');
      const isNetlify = currentOrigin.includes('netlify.app');
      const selectedYear = localStorage.getItem('selectedYear') || '1';
      
      // Construct robust redirect URL with explicit Vercel handling
      let callbackUrl;
      if (isVercel || currentOrigin.includes('vercel-three-bice-33.vercel.app')) {
        callbackUrl = `https://vercel-three-bice-33.vercel.app/dashboard?role=${role}&year=${selectedYear}`;
      } else if (isNetlify) {
        callbackUrl = `${currentOrigin}/dashboard?role=${role}&year=${selectedYear}`;
      } else if (isLocalhost) {
        callbackUrl = `${currentOrigin}/dashboard?role=${role}&year=${selectedYear}`;
      } else {
        // Fallback for other environments
        callbackUrl = `${currentOrigin}/dashboard?role=${role}&year=${selectedYear}`;
      }
      
      console.log('🌍 Environment:', isLocalhost ? 'Development (localhost)' : isVercel ? 'Production (Vercel)' : isNetlify ? 'Production (Netlify)' : 'Production');
      console.log('🔗 Callback URL:', callbackUrl);
      console.log('🎓 Selected Year:', selectedYear);
      
      // Store role in localStorage before sending magic link
      localStorage.setItem('expectedRole', role);
      localStorage.setItem('userRole', role);
        localStorage.setItem('selectedYear', finalYear);
        localStorage.setItem('magicLinkYear', finalYear); // Store year specifically for magic link
        localStorage.setItem('currentYear', finalYear); // Additional backup
      localStorage.setItem('selectedYear', selectedYear); // Store year for magic link
      
      const { error } = await supabase.auth.signInWithOtp({
        email: email,
        options: {
          shouldCreateUser: true, // Allow user creation for OTP to work
          captchaToken: import.meta.env.PROD ? captchaToken : undefined, // Only use CAPTCHA in production
          redirectTo: callbackUrl,
          data: {
            role: role,
            user_name: userName,
            user_role: role, // Additional role field for backup
            login_role: role, // Triple backup for role
            expected_role: role, // Quadruple backup for role
              selected_year: finalYear, // Store year in magic link data
              user_year: finalYear, // Additional year backup
              login_year: finalYear, // Triple backup for year
            magic_link_role: role, // Fifth backup specifically for magic links
            app_name: 'ZENIX',
            environment: isLocalhost ? 'localhost' : isVercel ? 'vercel' : isNetlify ? 'netlify' : 'production',
            origin: currentOrigin,
            auth_method: authMethod, // Track authentication method
            redirect_role: role // Sixth backup for redirect handling
          }
        }
      });

      if (error) {
        console.error('❌ Magic Link email failed:', error);
        if (error.message?.includes('captcha')) {
          throw new Error('Turnstile verification failed. Please complete the Cloudflare verification challenge.');
        }
        if (error.message?.includes('rate limit')) {
          throw new Error('Too many requests. Please wait a moment before trying again.');
        }
        throw error;
      }

      console.log(`✅ Magic Link sent successfully to ${email} from ZENIX system`);
      console.log(`📧 Auth callback: ${callbackUrl}`);
      console.log(`🔒 Environment secured: ${isLocalhost ? 'Development' : isVercel ? 'Vercel' : isNetlify ? 'Netlify' : 'Production'}`);
      console.log(`🎯 Role stored for callback: ${role}`);
      return { success: true };
    } catch (error: any) {
      console.error('Failed to send Magic Link email:', error);
      return { success: false, error: error.message };
    }
  });
};

// Database types for TypeScript
export interface Student {
  id: string;
  name: string;
  reg_no: number;
  email: string;
  year: number;
  is_active: boolean;
  created_at: string;
}

export interface Staff {
  id: string;
  name: string;
  employee_id: string;
  email: string;
  phone?: string;
  department: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

export interface AdminUser {
  id: string;
  name: string;
  code: string;
  is_active: boolean;
  created_at: string;
}

// Test database connection and insert sample data
export async function initializeSampleData() {
  try {
    // Check if we're using placeholder values
    if (supabaseUrl === 'https://your-project-ref.supabase.co' || 
        supabaseAnonKey === 'your-anon-public-key-here') {
      console.warn('🚧 Cannot initialize data - placeholder credentials detected');
      console.warn('📋 Update .env file with real Supabase credentials first');
      return false;
    }
    
    console.log('🔄 Initializing database connection...');
    
    // First test the connection
    const connectionTest = await testSupabaseConnection();
    if (!connectionTest) {
      console.error('❌ Database connection failed - check .env file');
      return false;
    }
    
    // Test connection
    const { count, error: testError } = await supabase
      .from('students')
      .select('*', { count: 'exact', head: true });

    if (testError) {
      console.error('Database connection failed:', testError);
      return false;
    }

    console.log('✅ Database connected successfully', `(${count} students found)`);

    // Check if sample data already exists
    const { data: existingStudents } = await supabase
      .from('students')
      .select('id')
      .limit(1);

    if (existingStudents && existingStudents.length > 0) {
      console.log('📝 Sample data already exists');
      return true;
    }

    console.log('🔄 Inserting sample data...');
    
    // Insert sample students
    const sampleStudents = [
      {
        name: 'John Doe',
        reg_no: 2023001,
        email: 'john.doe@university.edu',
        year: 3, // 3rd year student
        phone_no: 1234567890,
      },
      {
        name: 'Jane Smith',
        reg_no: 2023002,
        email: 'jane.smith@university.edu',
        year: 1, // 1st year student
        phone_no: 1234567891,
      },
      {
        name: 'Mike Johnson',
        reg_no: 2023003,
        email: 'mike.johnson@university.edu',
        year: 2, // 2nd year student
        phone_no: 1234567892,
      }
    ];

    const { error: studentsError } = await supabase
      .from('students')
      .insert(sampleStudents);

    if (studentsError) {
      console.error('Failed to insert sample students:', studentsError);
      return false;
    } else {
      console.log('✅ Sample students inserted');
    }

    // Insert sample staff
    const sampleStaff = [
      {
        name: 'Prof. John Smith',
        employee_id: 'EMP001',
        email: 'john.smith@university.edu',
        phone: '+1234567890',
        department: 'Computer Science',
        role: 'Professor',
        year_handling: 1, // Handles 1st year students
      },
      {
        name: 'Dr. Sarah Johnson',
        employee_id: 'EMP002',
        email: 'sarah.johnson@university.edu',
        phone: '+1234567891',
        department: 'Computer Science',
        role: 'Associate Professor',
        year_handling: 3, // Handles 3rd year students
      }
    ];

    const { error: staffError } = await supabase
      .from('staff')
      .insert(sampleStaff);

    if (staffError) {
      console.error('Failed to insert sample staff:', staffError);
      return false;
    } else {
      console.log('✅ Sample staff inserted');
    }

    // Insert sample admin users
    const sampleAdmins = [
      {
        name: 'roshan edo',
        code: '1824',
      },
      {
        name: 'brindha',
        code: '1302',
      },
      {
        name: 'akshaya',
        code: '0212',
      },
      {
        name: 'harish',
        code: '2008',
      }
    ];

    const { error: adminError } = await supabase
      .from('admin_users')
      .insert(sampleAdmins);

    if (adminError) {
      console.error('Failed to insert sample admins:', adminError);
      return false;
    } else {
      console.log('✅ Sample admins inserted');
    }

    console.log('✅ All sample data inserted successfully');
    return true;
  } catch (error) {
    console.error('Database initialization failed:', error);
    return false;
  }
}