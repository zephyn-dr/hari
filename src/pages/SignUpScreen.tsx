import { useState } from 'react';
import { useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { ArrowLeft, User, Mail, Phone, GraduationCap, Users, Crown, Hash } from 'lucide-react';
import Turnstile from 'react-turnstile';
import { supabase, sendMagicLinkEmail } from '../lib/supabase';
import { BiometricAuth } from '../components/BiometricAuth';
import { checkWebAuthnSupport } from '../lib/webauthn';
import { deviceValidation } from '../lib/deviceValidation';

export function SignUpScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { role, year: initialYear, selectedYear: passedYear } = location.state || {};
  
  const [name, setName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [section, setSection] = useState('A');
  const [section, setSection] = useState('A');
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    // Priority order: URL state > localStorage > default
    return passedYear || initialYear || 
           parseInt(localStorage.getItem('welcomePageYear') || '1') || 
           parseInt(localStorage.getItem('selectedYear') || '1') || 
           1;
  });
  const [loading, setLoading] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [showBiometricSetup, setShowBiometricSetup] = useState(false);
  const [newUserData, setNewUserData] = useState<any>(null);
  const [biometricSupport, setBiometricSupport] = useState<any>(null);

  // Check biometric support on component mount
  useState(() => {
    checkWebAuthnSupport().then(setBiometricSupport);
  }, []);

  // Update localStorage whenever year changes
  useEffect(() => {
    localStorage.setItem('selectedYear', selectedYear.toString());
    localStorage.setItem('currentYear', selectedYear.toString());
  }, [selectedYear]);

  // Debug logging to track year selection
  useEffect(() => {
    console.log('🎓 SignUpScreen year state:', {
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
        return 'Student Sign Up';
      case 'staff':
        return 'Staff Sign Up';
      default:
        return 'Sign Up';
    }
  };

  const validateInputs = () => {
    if (!name.trim()) {
      alert('Please enter your name');
      return false;
    }
    
    if (!regNo.trim()) {
      alert(role === 'student' ? 'Please enter registration number' : 'Please enter employee ID');
      return false;
    }

    if (role === 'student') {
      const regNumber = parseInt(regNo, 10);
      if (isNaN(regNumber) || regNumber.toString() !== regNo.trim()) {
        alert('Invalid Input: Registration number must be a valid number');
        return false;
      }
    }
    
    if (!email.trim() || !email.includes('@')) {
      alert('Please enter a valid email address');
      return false;
    }
    
    if (!phone.trim() || phone.length < 10) {
      alert('Please enter a valid phone number');
      return false;
    }
    
    if (!selectedYear || selectedYear < 1 || selectedYear > 4) {
      alert('Please select a valid year (1st, 2nd, 3rd, or 4th)');
      return false;
    }
    
    return true;
  };

  const handleBiometricSetup = (userData: any) => {
    setNewUserData({
      id: userData.id,
      email: userData.email,
      name: userData.name,
      role: role,
    });
    setShowBiometricSetup(true);
  };

  const handleBiometricSuccess = (result: any) => {
    console.log('✅ Biometric setup successful:', result);
    
    // Validate user data before proceeding
    if (!newUserData || !newUserData.email || !role) {
      alert('❌ Setup Error: Missing user information. Please try signing up again.');
      return;
    }
    
    localStorage.setItem('userRole', role);
    localStorage.setItem('userEmail', newUserData.email);
    localStorage.setItem('expectedRole', role);
    localStorage.setItem('authMethod', 'biometric');
    
    const message = `✅ Account Created & Biometric Setup Complete!\n\n👤 Name: ${newUserData.name}\n📧 Email: ${newUserData.email}\n🔒 Biometric: ${result.availableMethods?.join(', ') || 'Enabled'}\n\n🎯 Redirecting to login...`;
    alert(message);
    
    // Navigate to login with prefilled data
    navigate('/login', {
      state: { 
        role, 
        email: newUserData.email, 
        regNo: role === 'student' ? regNo : regNo
      }
    });
  };

  const handleBiometricSkip = () => {
    setShowBiometricSetup(false);
    
    // Navigate to login without biometric setup
    navigate('/login', {
      state: { 
        role, 
        email: email.trim(), 
        regNo: regNo.trim() 
      }
    });
  };

  const handleSignUp = async () => {
    if (!validateInputs()) return;
    
    setLoading(true);
    
    try {
      const tableName = role === 'student' ? 'students' : 'staff';
      const regField = role === 'student' ? 'reg_no' : 'employee_id';
      const regValue = role === 'student' ? parseInt(regNo) : regNo;

      // Check if email already exists
      const { data: emailCheck } = await supabase
        .from(tableName)
        .select('email')
        .eq('email', email.trim())
        .maybeSingle();


      if (emailCheck) {
        alert('Email Already Exists: This email is already registered. Please use a different email or try logging in.');
        setLoading(false);
        return;
      }

      // Check if registration number/employee ID already exists
      const { data: regCheck } = await supabase
        .from(tableName)
        .select(regField)
        .eq(regField, regValue)
        .maybeSingle();


      if (regCheck) {
        alert(
          `Already Registered: This ${role === 'student' ? 'registration number' : 'employee ID'} is already registered. Please try logging in instead.`
        );
        setLoading(false);
        return;
      }

      // Create the record
      const insertData: any = {
        name: name.trim(),
        [regField]: regValue,
        email: email.trim(),
        is_active: true,
      };

      // Add phone for staff, year for students
      if (role === 'student') {
        insertData.year = selectedYear; // Selected year during signup
        insertData.section = section; // Selected section during signup
        insertData.section = section; // Selected section during signup
      } else {
        insertData.phone = phone.trim();
        insertData.department = 'Computer Science';
        insertData.role = 'Assistant Professor';
        insertData.year_handling = selectedYear; // Year that staff handles
        insertData.section_handling = section; // Section that staff handles
        insertData.section_handling = section; // Section that staff handles
      }


      const { data, error } = await supabase
        .from(tableName)
        .insert([insertData])
        .select()
        .single();

      if (error) {
        console.error('Database insert error:', error);
        alert(`Sign Up Failed: ${error.message}`);
        setLoading(false);
        return;
      }


      console.log('Account created successfully:', data);
      
      // Register device after successful account creation
      const deviceRegistration = await deviceValidation.registerDevice(
        data.id,
        email.trim(),
        role as 'student' | 'staff'
      );
      
      if (!deviceRegistration.success) {
        console.warn('⚠️ Device registration failed:', deviceRegistration.message);
        // Don't block signup, just log the issue
      } else {
        console.log('✅ Device registered during signup');
      }
      
      // Check if biometric setup is available
      if (biometricSupport?.biometric) {
        const setupBiometric = confirm(
          `✅ Account Created Successfully!\n\n` +
          `Set up biometric authentication now?\n\n` +
          `Available methods: ${biometricSupport.methods.join(', ')}\n\n` +
          `• Click "OK" to set up biometric authentication\n` +
          `• Click "Cancel" to continue with Magic Link signup`
        );
        
        if (setupBiometric) {
          setLoading(false);
          handleBiometricSetup(data);
          return;
        }
      }
      
      // Send Magic Link for signup completion
      console.log('📧 Sending Magic Link for signup completion...');
      const emailResult = await sendMagicLinkEmail(email.trim(), role, name.trim(), captchaToken, 'signup');
      
      if (!emailResult.success) {
        alert(`📧 Magic Link Failed: Could not send signup link to ${email.trim()}. ${emailResult.error}`);
        setLoading(false);
        return;
      }
      
      // Store user role info for magic link authentication
      localStorage.setItem('userRole', role);
      localStorage.setItem('userEmail', email.trim());
      localStorage.setItem('expectedRole', role);
      
      alert(`✅ Account Created & Magic Link Sent!\n\n📧 Signup link sent to: ${email.trim()}\n👤 Name: ${name.trim()}\n📨 From: ZENIX Attendance System\n\n🔗 Click the link in your email to complete signup and login\n📱 Works on mobile browsers: Chrome, Safari, Google\n\n⚠️ Note: After clicking the email link, you'll be redirected to your dashboard automatically.`);
      
      // Stay on signup page - let user check their email
      setLoading(false);
      
    } catch (error: any) {
      setLoading(false);
      console.error('Sign up error:', error);
      alert(`Database Error: ${error.message || 'Failed to create account. Please try again.'}`);
    }
  };

  return (
    <div className="min-h-screen bg-3d-interactive flex items-center justify-center p-8 relative">
      {/* Floating Background Elements */}
      <div className="absolute top-24 right-24 w-28 h-28 bg-gradient-to-r from-yellow-400 to-orange-400 rounded-full opacity-20 floating"></div>
      <div className="absolute bottom-32 left-16 w-24 h-24 bg-gradient-to-r from-green-400 to-teal-400 rounded-full opacity-20 floating" style={{animationDelay: '1s'}}></div>
      
      <div className="max-w-md w-full">
        {/* Header */}
        <div className="flex items-center mb-8">
          <button 
            onClick={() => navigate(-1)}
            className="p-3 text-white hover:bg-white/20 rounded-xl transition-all duration-300 mr-4 backdrop-blur-sm"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <h1 className="text-3xl font-bold text-white floating">{getRoleTitle()}</h1>
        </div>

        {/* Sign Up Form */}
        <div className="card-3d p-8">
          <div className="flex items-center justify-center mb-6">
            {role === 'student' ? (
              <GraduationCap className="w-6 h-6 text-blue-600 mr-2" />
            ) : (
              <Users className="w-6 h-6 text-green-600 mr-2" />
            )}
            <span className="text-lg font-semibold text-gray-700">
              Create {role} account
            </span>
          </div>

          <div className="relative mb-6">
            <div className="absolute left-5 top-5 z-10">
              <User className="w-5 h-5 text-gray-400" />
            </div>
            <input
              type="text"
              placeholder="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-3d w-full pl-14 pr-5"
            />
          </div>

          <div className="relative mb-6">
            <div className="absolute left-5 top-5 z-10">
              <GraduationCap className="w-5 h-5 text-gray-400" />
            </div>
            <input
              type={role === 'student' ? 'number' : 'text'}
              placeholder={role === 'student' ? 'Registration Number' : 'Employee ID'}
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              className="input-3d w-full pl-14 pr-5"
            />
          </div>

          <div className="relative mb-6">
            <div className="absolute left-5 top-5 z-10">
              <Mail className="w-5 h-5 text-gray-400" />
            </div>
            <input
              type="email"
              placeholder="Email Address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-3d w-full pl-14 pr-5"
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
              className="input-3d w-full pl-14 pr-5 appearance-none"
              required
            >
              <option value={1}>1st Year</option>
              <option value={2}>2nd Year</option>
              <option value={3}>3rd Year</option>
              <option value={4}>4th Year</option>
            </select>
          </div>

          {/* Section Selection */}
          <div className="relative mb-6">
            <div className="absolute left-5 top-5 z-10">
              <Hash className="w-5 h-5 text-gray-400" />
            </div>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="input-3d w-full pl-14 pr-5 appearance-none"
              required
            >
              <option value="A">Section A</option>
              <option value="B">Section B</option>
              <option value="C">Section C</option>
              <option value="D">Section D</option>
            </select>
          </div>

          {/* Section Selection */}
          <div className="relative mb-6">
            <div className="absolute left-5 top-5 z-10">
              <Users className="w-5 h-5 text-gray-400" />
            </div>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="input-3d w-full pl-14 pr-5 appearance-none"
              required
            >
              <option value="A">Section A</option>
              <option value="B">Section B</option>
              <option value="C">Section C</option>
              <option value="D">Section D</option>
            </select>
          </div>

          <div className="relative mb-8">
            <div className="absolute left-5 top-5 z-10">
              <Phone className="w-5 h-5 text-gray-400" />
            </div>
            <input
              type="tel"
              placeholder="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="input-3d w-full pl-14 pr-5"
            />
          </div>

          {/* CAPTCHA Widget */}
          {/* Only show CAPTCHA in production or when explicitly configured */}
          {import.meta.env.PROD && import.meta.env.VITE_TURNSTILE_SITE_KEY ? (
            <div className="mb-6">
              <p className="text-gray-700 text-sm font-medium mb-3">Complete Cloudflare verification to receive signup link:</p>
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
            <div className="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-yellow-800 text-sm">
                <strong>Development Mode:</strong> CAPTCHA disabled for WebContainer environment
              </p>
            </div>
          )}

          <button
            onClick={handleSignUp}
            disabled={loading || (import.meta.env.PROD && !captchaToken)}
            className={`w-full py-4 px-6 rounded-xl font-semibold text-base transition-all duration-300 ${
              loading || (import.meta.env.PROD && !captchaToken)
                ? 'bg-gray-400 cursor-not-allowed text-white'
                : 'btn-3d btn-student text-white'
            }`}
          >
            {loading 
              ? 'Sending Magic Link...'
              : (import.meta.env.PROD && !captchaToken)
                ? 'Complete Turnstile Verification to Continue'
                : 'Create Account & Send Magic Link'
            }
          </button>
          
          {loading && (
            <div className="mt-4 p-3 bg-blue-50 rounded-lg">
              <p className="text-blue-800 text-sm text-center">
                📧 Creating account and sending magic link...
              </p>
              <p className="text-blue-600 text-xs text-center mt-1">
                Click the link in your email to complete signup
              </p>
            </div>
          )}

          <div className="text-center mt-4">
            <Link 
              to="/welcome"
              className="text-blue-600 hover:text-blue-800 text-sm font-medium"
            >
              Already have an account? Login
            </Link>
          </div>
        </div>
      </div>

      {/* Biometric Setup Modal */}
      <BiometricAuth
        isOpen={showBiometricSetup}
        onClose={() => setShowBiometricSetup(false)}
        mode="register"
        userInfo={newUserData}
        onSuccess={handleBiometricSuccess}
        onFallback={handleBiometricSkip}
      />
    </div>
  );
}