import { useState } from 'react';
import { useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Lock, User, ArrowLeft, Crown, Chrome, GraduationCap } from 'lucide-react';
import Turnstile from 'react-turnstile';
import { supabase, sendMagicLinkEmail } from '../lib/supabase';
import { BiometricAuth } from '../components/BiometricAuth';
import { checkWebAuthnSupport } from '../lib/webauthn';
import { deviceValidation } from '../lib/deviceValidation';

export function LoginScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { role, email: initialEmail, regNo: initialRegNo, year: initialYear, selectedYear: passedYear } = location.state || {};
  
  const [adminName, setAdminName] = useState('');
  const [adminCode, setAdminCode] = useState('');
  const [collegeId, setCollegeId] = useState(initialRegNo || '');
  const [emailOrPhone, setEmailOrPhone] = useState(initialEmail || '');
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    // Priority order: URL state > localStorage > default
    return passedYear || initialYear || 
           parseInt(localStorage.getItem('welcomePageYear') || '1') || 
           parseInt(localStorage.getItem('selectedYear') || '1') || 
           1;
  });
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [showBiometricAuth, setShowBiometricAuth] = useState(false);
  const [biometricMode, setBiometricMode] = useState<'login' | 'register'>('login');
  const [userInfo, setUserInfo] = useState<any>(null);
  const [biometricSupport, setBiometricSupport] = useState<any>(null);
  const [showOAuthOptions, setShowOAuthOptions] = useState(false);

  // Check biometric support on component mount
  useState(() => {
    checkWebAuthnSupport().then(setBiometricSupport);
  }, []);

  // Update localStorage whenever year changes
  useEffect(() => {
    localStorage.setItem('selectedYear', selectedYear.toString());
    localStorage.setItem('currentYear', selectedYear.toString());
    console.log('🎓 LoginScreen: Year updated to:', selectedYear);
  }, [selectedYear]);

  // Debug logging to track year selection
  useEffect(() => {
    console.log('🎓 LoginScreen mounted with role:', role);
    console.log('🎓 LoginScreen location state:', location.state);
    console.log('🎓 LoginScreen year state:', {
      passedYear,
      initialYear,
      selectedYear,
      welcomePageYear: localStorage.getItem('welcomePageYear'),
      storedYear: localStorage.getItem('selectedYear')
    });
  }, [selectedYear, passedYear, initialYear]);
  const getRoleTitle = () => {
    switch (role) {
      case 'student':
        return 'Student Sign In';
      case 'staff':
        return 'Staff Sign In';
      case 'admin':
        return 'Admin Sign In';
      default:
        return 'Sign In';
    }
  };

  const handleBiometricLogin = async (userData: any, mode: 'login' | 'register' = 'login') => {
    setUserInfo({
      id: userData.id,
      email: userData.email,
      name: userData.name,
      role: role,
    });
    setBiometricMode(mode);
    setShowBiometricAuth(true);
  };

  const handleBiometricSuccess = async (result: any) => {
    console.log('✅ Biometric authentication successful:', result);
    
    // Store user role info with proper validation
    if (!userInfo || !userInfo.email || !role) {
      alert('❌ Authentication Error: Missing user information. Please try logging in again.');
      return;
    }
    
    localStorage.setItem('userRole', role);
    localStorage.setItem('userEmail', userInfo.email);
    localStorage.setItem('expectedRole', role);
    localStorage.setItem('authMethod', 'biometric');
    
    const message = `✅ Biometric ${biometricMode} Successful!\n\n👤 User: ${userInfo.name}\n🔒 Method: ${result.availableMethods?.join(', ') || 'Biometric'}\n\n🎯 Redirecting to dashboard...`;
    alert(message);
    navigate('/dashboard');
  };

  const handleBiometricFallback = () => {
    setShowBiometricAuth(false);
    // Continue with regular password/magic link flow
    console.log('📧 Falling back to Magic Link authentication');
  };

  const handleGoogleLogin = async () => {
    try {
      console.log('🔄 Starting Google OAuth login...');
      console.log('🎓 Current selected year for OAuth:', selectedYear);
      
      // Get current origin for redirect
      const currentOrigin = window.location.origin;
      const callbackUrl = `${currentOrigin}/auth/callback?role=${role}&year=${selectedYear}`;
      
      console.log('🔗 OAuth callback URL:', callbackUrl);
      
      // Store role before OAuth to preserve it
      localStorage.setItem('expectedRole', role);
      localStorage.setItem('userRole', role);
      localStorage.setItem('selectedYear', selectedYear.toString());
      localStorage.setItem('oauthYear', selectedYear.toString());
      
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl,
          queryParams: {
            role: role,
            year: selectedYear.toString(),
            access_type: 'offline',
            prompt: 'consent',
          },
          data: {
            role: role,
            user_role: role,
            login_role: role,
            expected_role: role,
            selected_year: selectedYear,
            user_year: selectedYear,
            login_year: selectedYear
          }
        }
      });
      
      if (error) {
        console.error('❌ Google OAuth failed:', error);
        alert(`Google login failed: ${error.message}`);
        return;
      }
      
      console.log('✅ Google OAuth initiated - redirecting...');
      
    } catch (error: any) {
      console.error('❌ Google OAuth error:', error);
      alert(`Google login error: ${error.message}`);
    }
  };

  const handleLogin = async () => {
    console.log('🔄 Starting login with year:', selectedYear);
    
    if (role === 'admin') {
      if (!adminName || !adminCode) {
        alert('Please fill in both name and code');
        return;
      }
    } else {
      if (!collegeId || !emailOrPhone) {
        alert('Please fill in all fields');
        return;
      }
    }

    setLoading(true);
    
    try {
      if (role === 'admin') {
        // Admin login with name and code
        const { data: admin, error } = await supabase
          .from('admin_users')
          .select('*')
          .eq('name', adminName.toLowerCase().trim())
          .eq('code', adminCode.trim())
          .eq('is_active', true)
          .maybeSingle();

        if (error) {
          console.error('Admin lookup error:', error);
          alert('Database Error: Failed to check admin records. Please try again.');
          setLoading(false);
          return;
        }

        if (!admin) {
          alert('Invalid Credentials: The name or code you entered is incorrect. Please try again.');
          setLoading(false);
          return;
        }

        // Direct admin login - no magic link needed
        console.log('✅ Admin login successful:', admin.name);
        localStorage.setItem('userRole', 'admin');
        localStorage.setItem('userInfo', JSON.stringify(admin));
        localStorage.setItem('userEmail', admin.name + '@zenix-admin.com'); // Dummy email for consistency
        
        // Admin doesn't need device validation
        
        alert(`✅ Admin Login Successful!\n\nWelcome ${admin.name}!\nRedirecting to Admin Dashboard...`);
        navigate('/dashboard');
        setLoading(false);
        return;
      }
      
      console.log('🎓 Validating user with year:', selectedYear);
      
      if (role === 'student') {
        // Validate registration number is numeric
        const regNumber = parseInt(collegeId, 10);
        if (isNaN(regNumber) || regNumber.toString() !== collegeId.trim()) {
          alert('Invalid Input: Registration number must be a valid number');
          setLoading(false);
          return;
        }

        // Check if student exists by reg_no and year
        const { data: student, error } = await supabase
          .from('students')
          .select('*')
          .eq('reg_no', parseInt(collegeId))
          .eq('year', selectedYear)
          .maybeSingle();

        if (error) {
          console.error('Student lookup error:', error);
          alert('Database Error: Failed to check student records. Please try again.');
          setLoading(false);
          return;
        }

        // If student not found, show error
        if (!student) {
          alert(`Student Not Found: No ${getYearText(selectedYear)} student found with registration number ${regNumber}. Please check your year selection or contact admin.`);
          setLoading(false);
          return;
        }

        // Check if the email matches the student record
        if (student.email !== emailOrPhone) {
          alert('Email Mismatch: The email address does not match the registration number. Please use the correct email.');
          setLoading(false);
          return;
        }

        // Check if student is active
        if (!student.is_active) {
          alert('Account Inactive: Your student account is inactive. Please contact admin.');
          setLoading(false);
          return;
        }

        console.log('Student found and verified:', student.name);
        
        // Validate device before proceeding
        const deviceValidationResult = await deviceValidation.validateDeviceLogin(
          student.id,
          emailOrPhone,
          'student'
        );
        
        if (!deviceValidationResult.isValid) {
          if (deviceValidationResult.requiresRegistration) {
            // Register device automatically
            const registration = await deviceValidation.registerDevice(
              student.id,
              emailOrPhone,
              'student'
            );
            
            if (!registration.success) {
              alert(`Device Registration Required: ${registration.message}`);
              setLoading(false);
              return;
            }
            console.log('✅ Device auto-registered for student');
          } else {
            alert(`Device Access Denied: ${deviceValidationResult.message}`);
            setLoading(false);
            return;
          }
        }

      } else if (role === 'staff') {
        // Check if staff exists by employee_id and year_handling
        const { data: staff, error } = await supabase
          .from('staff')
          .select('*')
          .eq('employee_id', collegeId)
          .eq('email', emailOrPhone)
          .eq('year_handling', selectedYear)
          .eq('is_active', true)
          .maybeSingle();

        if (error) {
          console.error('Staff lookup error:', error);
          alert('Database Error: Failed to check staff records. Please try again.');
          setLoading(false);
          return;
        }

        if (!staff) {
          alert(`Authentication Failed: No ${getYearText(selectedYear)} staff found with these credentials. Please check your year selection and credentials.`);
          setLoading(false);
          return;
        }

        console.log('Staff found and verified:', staff.name);
        
        // Validate device before proceeding
        const deviceValidationResult = await deviceValidation.validateDeviceLogin(
          staff.id,
          emailOrPhone,
          'staff'
        );
        
        if (!deviceValidationResult.isValid) {
          if (deviceValidationResult.requiresRegistration) {
            // Register device automatically
            const registration = await deviceValidation.registerDevice(
              staff.id,
              emailOrPhone,
              'staff'
            );
            
            if (!registration.success) {
              alert(`Device Registration Required: ${registration.message}`);
              setLoading(false);
              return;
            }
            console.log('✅ Device auto-registered for staff');
          } else {
            alert(`Device Access Denied: ${deviceValidationResult.message}`);
            setLoading(false);
            return;
          }
        }
      }

      // Get user name for personalized email
      let userName = '';
      let verifiedUser = null;
      
      if (role === 'student') {
        const { data: studentData } = await supabase
          .from('students')
          .select('name')
          .eq('reg_no', parseInt(collegeId))
          .eq('year', selectedYear)
          .single();
        userName = studentData?.name || '';
        verifiedUser = studentData;
      } else if (role === 'staff') {
        const { data: staffData } = await supabase
          .from('staff')
          .select('name')
          .eq('employee_id', collegeId)
          .eq('year_handling', selectedYear)
          .single();
        userName = staffData?.name || '';
        verifiedUser = staffData;
      }

      if (!verifiedUser) {
        alert(`User Not Found: No ${role} found with the provided credentials. Please check your details.`);
        setLoading(false);
        return;
      }

      // Send OTP email with ZENIX branding
      console.log('📧 Sending Magic Link to verified user:', { email: emailOrPhone, name: userName, role, year: selectedYear });
      const emailResult = await sendMagicLinkEmail(emailOrPhone, role, userName, captchaToken);
      
      if (!emailResult.success) {
        // Reset CAPTCHA on email failure
        setCaptchaToken('');
        alert(`📧 Magic Link Email Failed: Could not send login link to ${emailOrPhone}. ${emailResult.error}`);
        setLoading(false);
        return;
      }

      // Store user role info BEFORE showing success message
      localStorage.setItem('userRole', role);
      localStorage.setItem('userEmail', emailOrPhone);
      localStorage.setItem('expectedRole', role); // Additional role backup
      localStorage.setItem('selectedYear', selectedYear.toString()); // Store selected year
      localStorage.setItem('loginYear', selectedYear.toString()); // Additional backup
      
      // Show success message and stay on login page
      alert(`📧 Magic Link Sent!\n\n✅ Login link sent to: ${emailOrPhone}\n👤 Recipient: ${userName}\n📨 From: ZENIX Attendance System\n\n🔗 Click the link in your email to login\n📱 Works on mobile browsers: Chrome, Safari, Google\n\n⚠️ Note: After clicking the email link, you'll be redirected to your dashboard automatically.`);
      
      // Don't navigate away - let user check their email
      setLoading(false);
    } catch (error: any) {
      setLoading(false);
      
      console.error('Login error:', error);
      alert(`Error: Login failed: ${error.message || 'Please try again.'}`);
    }
  };

  const getYearText = (year: number): string => {
    switch (year) {
      case 1: return '1st Year';
      case 2: return '2nd Year';
      case 3: return '3rd Year';
      case 4: return '4th Year';
      default: return `${year} Year`;
    }
  };

  return (
    <div className="min-h-screen bg-3d-interactive flex items-center justify-center p-8 relative">
      {/* Debug Info */}
      {import.meta.env.DEV && (
        <div className="fixed top-4 left-4 bg-black/80 text-white p-2 rounded text-xs z-50">
          <p>Role: {role || 'undefined'}</p>
          <p>Year: {selectedYear}</p>
          <p>Email: {initialEmail || 'none'}</p>
          <p>RegNo: {initialRegNo || 'none'}</p>
        </div>
      )}
      
      {/* Floating Background Elements */}
      <div className="absolute top-32 left-16 w-20 h-20 bg-gradient-to-r from-pink-400 to-purple-400 rounded-full opacity-20 floating"></div>
      <div className="absolute bottom-40 right-20 w-16 h-16 bg-gradient-to-r from-cyan-400 to-blue-400 rounded-full opacity-20 floating" style={{animationDelay: '3s'}}></div>
      
      <div className="max-w-md w-full">
        <div className="flex items-center mb-8">
          <button 
            onClick={() => navigate('/')}
            className="p-3 text-white hover:bg-white/20 rounded-xl transition-all duration-300 mr-4 backdrop-blur-sm"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-3xl font-bold text-white floating">{getRoleTitle()}</h1>
        </div>

        {/* OAuth Options for Student/Staff */}
        {role !== 'admin' && (
          <div className="mb-6">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-300" />
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-2 bg-white text-gray-500">Or continue with</span>
              </div>
            </div>
            
            <div className="mt-6">
              <button
                onClick={handleGoogleLogin}
                disabled={loading}
                className="w-full flex items-center justify-center px-6 py-4 border border-white/30 rounded-xl shadow-sm bg-white/20 backdrop-blur-sm text-white font-medium hover:bg-white/30 disabled:bg-gray-100 disabled:cursor-not-allowed transition-all duration-300"
              >
                <Chrome className="w-5 h-5 mr-3 text-white" />
                Sign in with Google
              </button>
            </div>
          </div>
        )}

        {/* Login Form */}
        <div className="card-3d p-8">
          {/* Admin Login Fields */}
          {role === 'admin' ? (
            <>
              <div className="text-center mb-6">
                <Crown className="w-8 h-8 text-red-600 mx-auto mb-2" />
                <h2 className="text-xl font-bold text-gray-900">Admin Access</h2>
                <p className="text-gray-600">Enter your admin credentials</p>
              </div>
              
              <div className="relative mb-6">
                <div className="absolute left-5 top-5 z-10">
                  <User className="w-5 h-5 text-gray-400" />
                </div>
                <input
                  type="text"
                  placeholder="Admin Name"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="input-3d w-full pl-14 pr-5"
                />
              </div>
              
              <div className="relative mb-8">
                <div className="absolute left-5 top-5 z-10">
                  <Lock className="w-5 h-5 text-gray-400" />
                </div>
                <input
                  type="password"
                  placeholder="Admin Code"
                  value={adminCode}
                  onChange={(e) => setAdminCode(e.target.value)}
                  className="input-3d w-full pl-14 pr-5"
                />
              </div>
              
            </>
          ) : (
            /* Student/Staff Login Fields */
            <>
              <div className="text-center mb-6">
                <h2 className="text-xl font-bold text-gray-900">
                  {role === 'student' ? 'Student' : 'Staff'} Login
                </h2>
                <p className="text-gray-600">Enter your credentials to continue</p>
              </div>
              
              <div className="relative mb-6">
                <div className="absolute left-5 top-5 z-10">
                  <User className="w-5 h-5 text-gray-400" />
                </div>
                <input
                  type="email"
                  placeholder="Email Address"
                  value={emailOrPhone || ''}
                  readOnly
                  className="w-full pl-14 pr-5 py-4 bg-gray-100 border border-gray-200 rounded-xl text-base text-gray-600"
                />
              </div>
              
              {/* Year Selection */}
              <div className="relative mb-6">
                <div className="absolute left-5 top-5 z-10">
                  <GraduationCap className="w-5 h-5 text-gray-400" />
                </div>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                  className="w-full pl-14 pr-5 py-4 border border-gray-300 rounded-xl text-base focus:ring-2 focus:ring-blue-500 focus:border-transparent appearance-none"
                  required
                >
                  <option value={1}>1st Year {role === 'student' ? 'Student' : 'Staff'}</option>
                  <option value={2}>2nd Year {role === 'student' ? 'Student' : 'Staff'}</option>
                  <option value={3}>3rd Year {role === 'student' ? 'Student' : 'Staff'}</option>
                  <option value={4}>4th Year {role === 'student' ? 'Student' : 'Staff'}</option>
                </select>
              </div>
              
              <div className="relative mb-8">
                <div className="absolute left-5 top-5 z-10">
                  <Lock className="w-5 h-5 text-gray-400" />
                </div>
                <input
                  type="text"
                  placeholder={role === 'student' ? 'Registration Number' : 'Employee ID'}
                  value={collegeId || ''}
                  readOnly
                  className="w-full pl-14 pr-5 py-4 bg-gray-100 border border-gray-200 rounded-xl text-base text-gray-600"
                />
              </div>
              
              <div className="mb-4 p-3 bg-blue-50 rounded-lg">
                <p className="text-blue-800 text-sm font-medium">Sample Credentials:</p>
                {role === 'student' && (
                  <div className="text-blue-700 text-xs mt-1 space-y-1">
                    <p><strong>Email:</strong> john.doe@university.edu</p>
                    <p><strong>Reg No:</strong> 2023001</p>
                    <p><strong>Year:</strong> Select your current year</p>
                  </div>
                )}
                {role === 'staff' && (
                  <div className="text-blue-700 text-xs mt-1 space-y-1">
                    <p><strong>Email:</strong> john.smith@university.edu</p>
                    <p><strong>Employee ID:</strong> EMP001</p>
                    <p><strong>Year:</strong> Select year you handle</p>
                  </div>
                )}
              </div>
            </>
          )}

          {/* CAPTCHA Widget for Student/Staff Login */}
          {role !== 'admin' && (
            <>
              {/* Only show CAPTCHA in production or when explicitly configured */}
              {import.meta.env.PROD && import.meta.env.VITE_TURNSTILE_SITE_KEY ? (
                <div className="mb-8">
                  <p className="text-gray-700 text-sm font-medium mb-3">Complete Cloudflare verification to receive login link:</p>
                  <div className="flex justify-center">
                    <Turnstile
                      sitekey={import.meta.env.VITE_TURNSTILE_SITE_KEY}
                      onSuccess={(token) => {
                        console.log('🤖 Turnstile CAPTCHA verified:', token);
                        setCaptchaToken(token);
                      }}
                      onExpire={() => {
                        console.log('🤖 Turnstile CAPTCHA expired');
                        setCaptchaToken('');
                      }}
                      onError={(err) => {
                        console.error('🤖 Turnstile CAPTCHA error code:', err);
                        console.error('🤖 Current domain:', window.location.hostname);
                        console.error('🤖 Using sitekey:', import.meta.env.VITE_TURNSTILE_SITE_KEY);
                        setCaptchaToken('');
                      }}
                      theme="light"
                      size="normal"
                    />
                  </div>
                </div>
              ) : (
                <div className="mb-8 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                  <p className="text-yellow-800 text-sm">
                    <strong>Development Mode:</strong> CAPTCHA disabled for WebContainer environment
                  </p>
                </div>
              )}
            </>
          )}

          <button
            onClick={handleLogin}
            disabled={loading || (role !== 'admin' && import.meta.env.PROD && !captchaToken)}
            className={`w-full py-4 px-6 rounded-xl font-semibold text-white transition-all duration-300 ${
              loading || (role !== 'admin' && import.meta.env.PROD && !captchaToken)
                ? 'bg-gray-400 cursor-not-allowed'
                : role === 'admin' 
                ? 'btn-3d btn-admin' 
                : role === 'student' 
                  ? 'btn-3d btn-student' 
                  : 'btn-3d btn-staff'
            }`}
          >
            {loading 
              ? (role === 'admin' ? 'Logging in...' : 'Sending Magic Link...')
              : (role !== 'admin' && import.meta.env.PROD && !captchaToken) 
                ? 'Complete Turnstile Verification to Continue'
                : (role === 'admin' ? 'Login to Dashboard' : 'Send Magic Link Email')
            }
          </button>
          
          {loading && role !== 'admin' && (
            <div className="mt-4 p-3 bg-blue-50 rounded-lg">
              <p className="text-blue-800 text-sm text-center">
                📧 Sending magic link to your email...
              </p>
              <p className="text-blue-600 text-xs text-center mt-1">
                Click the magic link in your email to login automatically
              </p>
            </div>
          )}
        </div>
        

      {/* Biometric Authentication Modal */}
      <BiometricAuth
        isOpen={showBiometricAuth}
        onClose={() => setShowBiometricAuth(false)}
        mode={biometricMode}
        userInfo={userInfo}
        onSuccess={handleBiometricSuccess}
        onFallback={handleBiometricFallback}
      />
        {loading && role === 'admin' && (
          <div className="mt-4 p-3 bg-red-50 rounded-lg">
            <p className="text-red-800 text-sm text-center">
              🔐 Verifying admin credentials...
            </p>
          </div>
        )}
      </div>
    </div>
  );
}