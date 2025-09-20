import { Routes, Route, Navigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { WelcomeScreen } from './pages/WelcomeScreen';
import { LoginScreen } from './pages/LoginScreen';
import { SignUpScreen } from './pages/SignUpScreen';
import { Dashboard } from './pages/Dashboard';
import { supabase } from './lib/supabase';
import { ScreenshotBlocker } from './components/ScreenshotBlocker';

function App() {
  const location = useLocation();
  const [isLoading, setIsLoading] = useState(true);
  const [session, setSession] = useState(null);
  const [authProcessed, setAuthProcessed] = useState(false);

  useEffect(() => {
    console.log('🔄 App starting, checking auth state...');
    console.log('📍 Current location:', location.pathname);
    const currentUrl = window.location.href;
    const currentOrigin = window.location.origin;
    const isLocalhost = currentOrigin.includes('localhost') || currentOrigin.includes('127.0.0.1');
    const isVercel = currentOrigin.includes('vercel.app');
    
    console.log('🌍 Environment:', isLocalhost ? 'Development (localhost)' : isVercel ? 'Production (Vercel)' : 'Production');
    console.log('🌍 Current URL:', currentUrl);
    console.log('🔗 Current Origin:', currentOrigin);
    console.log('📍 Pathname:', window.location.pathname);
    console.log('🔍 Search Params:', window.location.search);
    console.log('🏷️ Hash:', window.location.hash);
    
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      console.log('📱 Initial session check:', session ? '✅ Logged in' : '❌ Not logged in');
      if (session) {
        console.log('👤 Session user:', session.user.email);
        console.log('🔑 Session metadata:', session.user.user_metadata);
      }
      setSession(session);
      
      // Only set loading to false if we're not processing auth
      if (!window.location.pathname.includes('/auth/callback')) {
        setIsLoading(false);
      }
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('🔐 Auth state changed:', event, session ? '✅ Session exists' : '❌ No session');
      
      if (event === 'SIGNED_IN' && session) {
        console.log('✅ Magic Link authentication successful:', session.user.email);
        console.log('🔍 Full session object:', session);
        console.log('🔍 User metadata:', session.user.user_metadata);
        console.log('🔍 Auth event type:', event);
        setSession(session);
        
        // Enhanced role extraction with multiple fallbacks and better priority
        let role = session.user.user_metadata?.role ||
                   session.user.user_metadata?.user_role ||
                   session.user.user_metadata?.login_role ||
                   session.user.user_metadata?.expected_role ||
                   localStorage.getItem('expectedRole') ||
                   localStorage.getItem('userRole') ||
                   'student'; // Default fallback
        
        console.log('👤 Setting user role:', role);
        console.log('📝 Metadata role:', session.user.user_metadata?.role);
        console.log('📝 Metadata user_role:', session.user.user_metadata?.user_role);
        console.log('📝 Metadata login_role:', session.user.user_metadata?.login_role);
        console.log('📝 Metadata expected_role:', session.user.user_metadata?.expected_role);
        console.log('💾 Storage role:', localStorage.getItem('userRole'));
        console.log('💾 Storage expectedRole:', localStorage.getItem('expectedRole'));
        
        // Validate role is correct (additional safety check)
        if (role !== 'student' && role !== 'staff' && role !== 'admin') {
          console.error('❌ Invalid role detected, defaulting to student');
          role = 'student';
        }
        
        console.log('✅ Final assigned role:', role);
        
        // Store role with multiple backup keys
        localStorage.setItem('userRole', role);
        localStorage.setItem('userEmail', session.user.email || '');
        localStorage.setItem('userSession', JSON.stringify(session));
        localStorage.setItem('currentRole', role); // Additional backup
        
        // Mark auth as processed and set loading to false
        setAuthProcessed(true);
        setIsLoading(false);
        
      } else if (event === 'TOKEN_REFRESHED' && session) {
        console.log('🔄 Token refreshed successfully');
        setSession(session);
      } else if (event === 'SIGNED_OUT') {
        console.log('👋 User signed out');
        setSession(null);
        localStorage.removeItem('userRole');
        localStorage.removeItem('userEmail');
        localStorage.removeItem('userInfo');
        localStorage.removeItem('userSession');
        localStorage.removeItem('expectedRole');
        localStorage.removeItem('currentRole');
      }
      
      // Set loading to false for all events except SIGNED_IN (which is handled above)
      if (event !== 'SIGNED_IN' && !window.location.pathname.includes('/auth/callback')) {
        setIsLoading(false);
      }
    });

    return () => subscription?.unsubscribe();
  }, []);

  // Handle magic link callback - check for auth tokens in URL
  useEffect(() => {
    const handleAuthCallback = async () => {
      // Only process auth callback on the callback route
      if (window.location.pathname === '/auth/callback') {
        console.log('🔄 Processing auth callback...');
        
        try {
          // Use Supabase's built-in session handling for magic links
          const { data, error } = await supabase.auth.getSession();
          
          if (error) {
            console.error('❌ Session retrieval failed:', error);
          } else if (data.session) {
            console.log('✅ Session found in callback');
          } else {
            console.log('ℹ️ No session found yet, waiting for auth state change...');
          }
        } catch (err) {
          console.error('❌ Auth callback error:', err);
        }
      }
    };
    
    handleAuthCallback();
  }, []);
  // Show loading spinner while checking authentication
  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Loading ZENIX Authentication...</p>
          <p className="text-sm text-gray-500 mt-2">Please wait while we verify your login...</p>
        </div>
      </div>
    );
  }

  // Check if user should be redirected to dashboard
  const userRole = localStorage.getItem('userRole');
  const userEmail = localStorage.getItem('userEmail');
  const currentPath = window.location.pathname;
  
  console.log('🔍 App routing check:', {
    session: !!session,
    userRole,
    userEmail,
    currentPath,
    authProcessed
  });
  
  // If user is logged in and not on dashboard or auth callback, redirect to dashboard
  if (session && userRole && userEmail && 
      !currentPath.includes('/dashboard') && 
      !currentPath.includes('/auth/callback') &&
      authProcessed) {
    console.log('🔄 User logged in, redirecting to dashboard...');
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <ScreenshotBlocker 
        enabled={true}
        onAttempt={() => {
          console.warn('🚫 Screenshot attempt detected and blocked');
        }}
      />
      <Routes>
        <Route path="/" element={<Navigate to="/welcome" replace />} />
        <Route path="/welcome" element={<WelcomeScreen />} />
        <Route path="/login" element={
          <LoginScreen />
        } />
        <Route path="/signup" element={
          <SignUpScreen />
        } />
        <Route path="/dashboard" element={
          session ? <Dashboard /> : <Navigate to="/welcome" replace />
        } />
        <Route path="/auth/callback" element={
          <AuthCallback />
        } />
        <Route path="*" element={<Navigate to="/welcome" replace />} />
      </Routes>
    </div>
  );
}

// Auth callback component to handle magic link redirects
function AuthCallback() {
  const [status, setStatus] = useState('Processing secure login...');
  const [progress, setProgress] = useState(0);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  
  useEffect(() => {
    const handleCallback = async () => {
      try {
        console.log('🔄 Starting auth callback processing...');
        
        // Get year from URL parameters
        const urlYear = searchParams.get('year');
        const storedYear = localStorage.getItem('selectedYear');
        const welcomeYear = localStorage.getItem('welcomePageYear');
        const currentYear = localStorage.getItem('currentYear');
        const magicLinkYear = localStorage.getItem('magicLinkYear');
        const metadataYear = session.user.user_metadata?.selected_year || 
                            session.user.user_metadata?.user_year ||
                            session.user.user_metadata?.login_year;
        const finalYear = urlYear || metadataYear || currentYear || magicLinkYear || welcomeYear || userYear || storedYear || '1';
        
        console.log('🎓 Year detection in callback:', {
          urlYear,
          storedYear,
          welcomeYear,
          currentYear,
          magicLinkYear,
          metadataYear,
          finalYear
        });
        
        setStatus('Verifying authentication...');
        setProgress(25);
        
        // Use Supabase's built-in session handling for magic links
        const { data, error } = await supabase.auth.getSession();
        
        setProgress(50);
        
        if (error) {
          console.error('❌ Session error:', error);
          setStatus('Authentication session not found. Redirecting to welcome...');
          setProgress(100);
          setTimeout(() => {
            navigate('/welcome', { replace: true });
          }, 2000);
          return;
        }
        
        if (!data.session) {
          console.log('ℹ️ No session found, waiting for auth state change...');
          setStatus('Waiting for authentication...');
          // Don't redirect immediately, let the auth state change handler take over
          return;
        }
        
        const session = data.session;
        setProgress(75);
        
        console.log('✅ Auth callback successful for:', session.user.email);
        setStatus('Authentication successful! Redirecting to dashboard...');
        
        // Enhanced role extraction with better priority
        let role = session.user.user_metadata?.role ||
                   session.user.user_metadata?.user_role ||
                   session.user.user_metadata?.login_role ||
                   session.user.user_metadata?.expected_role ||
                   localStorage.getItem('expectedRole') ||
                   localStorage.getItem('userRole') ||
                   'student';
        
        // Validate role
        if (!['student', 'staff', 'admin'].includes(role)) {
          console.warn('⚠️ Invalid role detected, defaulting to student');
          role = 'student';
        }
        
        console.log('🎯 Final role for redirect:', role);
        
        localStorage.setItem('userRole', role);
        localStorage.setItem('userEmail', session.user.email || '');
        localStorage.setItem('authMethod', 'magic-link');
        localStorage.setItem('currentRole', role);
        localStorage.setItem('selectedYear', finalYear);
        localStorage.setItem('userYear', finalYear);
        localStorage.setItem('currentYear', finalYear);
        localStorage.setItem('dashboardYear', finalYear);
        
        setProgress(100);
        
        setTimeout(() => {
          navigate(`/dashboard?role=${role}&year=${finalYear}`, { replace: true });
        }, 1000);
        
      } catch (err) {
        console.error('❌ Critical callback processing error:', err);
        setStatus('Authentication processing failed. Redirecting to welcome...');
        setProgress(100);
        setTimeout(() => {
          navigate('/welcome', { replace: true });
        }, 2000);
      }
    };
    
    handleCallback();
  }, [navigate]);
  
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="text-center">
        <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-6"></div>
        <p className="text-gray-600">{status}</p>
        <div className="w-64 bg-gray-200 rounded-full h-2 mx-auto mt-4">
          <div 
            className="bg-blue-600 h-2 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          ></div>
        </div>
        <p className="text-sm text-gray-500 mt-2">{progress}% complete</p>
        
        {progress === 100 && (
          <div className="mt-4 text-xs text-gray-400">
            Redirecting in a few seconds...
          </div>
        )}
      </div>
    </div>
  );
}
export default App;