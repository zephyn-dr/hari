import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Shield, MapPin, Smartphone, User, Mail, GraduationCap, Users, Crown } from 'lucide-react';
import { initializeSampleData, testSupabaseConnection } from '../lib/supabase';
import { DatabaseStatus } from '../components/DatabaseStatus';

export function WelcomeScreen() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [regNo, setRegNo] = useState('');
  const [selectedYear, setSelectedYear] = useState<number>(1);
  const [dbReady, setDbReady] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'testing' | 'connected' | 'failed'>('testing');

  useEffect(() => {
    console.log('🏠 Welcome screen loaded');
    
    // Don't auto-redirect here, let App.tsx handle it
    // This prevents conflicts with the main auth flow
    
    // Test connection first
    testSupabaseConnection().then((connected) => {
      if (connected) {
        setConnectionStatus('connected');
        // Initialize database and sample data
        initializeSampleData().then((success) => {
          setDbReady(success);
        });
      } else {
        setConnectionStatus('failed');
      }
    });
  }, []);

  const handleLogin = (role: 'student' | 'staff' | 'admin') => {
    console.log('🎯 WelcomeScreen: Navigating to login with:', { role, email, regNo, year: selectedYear });
    
    if (role === 'admin') {
      // Admin login doesn't need email/regNo validation
      navigate('/login', { state: { role } });
    } else {
      if (!email || !regNo) {
        alert('Please fill in both email and registration number');
        return;
      }
      
      // Store selected year before navigation
      localStorage.setItem('selectedYear', selectedYear.toString());
      localStorage.setItem('welcomePageYear', selectedYear.toString());
      localStorage.setItem('currentYear', selectedYear.toString());
      
      navigate('/login', { 
        state: { 
          role, 
          email, 
          regNo, 
          year: selectedYear, 
          selectedYear: selectedYear,
          initialYear: selectedYear
        }
      });
    }
  };

  const handleSignUp = (role: 'student' | 'staff') => {
    console.log('🎯 WelcomeScreen: Navigating to signup with:', { role, year: selectedYear });
    
    // Store selected year before navigation
    localStorage.setItem('selectedYear', selectedYear.toString());
    localStorage.setItem('welcomePageYear', selectedYear.toString());
    localStorage.setItem('currentYear', selectedYear.toString());
    
    navigate('/signup', { 
      state: { 
        role, 
        year: selectedYear, 
        selectedYear: selectedYear,
        initialYear: selectedYear
      }
    });
  };

  return (
    <div className="min-h-screen bg-3d-interactive flex items-center justify-center p-8 relative">
      {/* Floating Background Elements */}
      <div className="absolute top-20 left-20 w-32 h-32 bg-gradient-to-r from-purple-400 to-pink-400 rounded-full opacity-20 floating"></div>
      <div className="absolute top-40 right-32 w-24 h-24 bg-gradient-to-r from-blue-400 to-cyan-400 rounded-full opacity-20 floating" style={{animationDelay: '2s'}}></div>
      <div className="absolute bottom-32 left-32 w-20 h-20 bg-gradient-to-r from-green-400 to-blue-400 rounded-full opacity-20 floating" style={{animationDelay: '4s'}}></div>
      
      <div className="max-w-md w-full">
        {/* Header */}
        <div className="text-center mb-8 floating">
          <h1 className="text-6xl font-bold text-white mb-4 pulse-3d" style={{
            background: 'linear-gradient(135deg, #fff 0%, #f0f9ff 50%, #e0f2fe 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            textShadow: '0 0 30px rgba(255, 255, 255, 0.5)'
          }}>ZENIX</h1>
          <p className="text-blue-100 text-lg">
            GeoFence Device-Verified Attendance System
          </p>
        </div>

        {/* Database Status */}
        <DatabaseStatus className="mb-6" />

        {/* Features */}
        <div className="mb-8 space-y-6">
          <div className="flex items-center text-white group">
            <div className="feature-icon mr-4">
              <Shield className="w-6 h-6 text-blue-600" />
            </div>
            <span className="text-lg font-medium">Biometric Security</span>
          </div>
          <div className="flex items-center text-white group">
            <div className="feature-icon mr-4">
              <MapPin className="w-6 h-6 text-green-600" />
            </div>
            <span className="text-lg font-medium">Location Verified</span>
          </div>
          <div className="flex items-center text-white group">
            <div className="feature-icon mr-4">
              <Smartphone className="w-6 h-6 text-purple-600" />
            </div>
            <span className="text-lg font-medium">Device Binding</span>
          </div>
        </div>

        {/* Login Form */}
        <div className="card-3d p-8">
          <h2 className="text-xl font-bold text-gray-900 text-center mb-6">
            Login to Continue
          </h2>
          
          {/* Email Input */}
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

          {/* Registration Number Input */}
          <div className="relative mb-8">
            <div className="absolute left-5 top-5 z-10">
              <User className="w-5 h-5 text-gray-400" />
            </div>
            <input
              type="text"
              placeholder="Registration Number"
              value={regNo}
              onChange={(e) => setRegNo(e.target.value)}
              className="input-3d w-full pl-14 pr-5"
            />
          </div>

          {/* Year Selection */}
          <div className="relative mb-8">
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

          <p className="text-center text-gray-700 font-semibold mb-4">
            Select Login Type:
          </p>

          {/* Role Buttons */}
          <div className="space-y-4">
            <button
              onClick={() => handleLogin('student')}
              className="btn-3d btn-student w-full flex items-center justify-center py-4 px-6 text-lg"
              disabled={!dbReady}
            >
              <GraduationCap className="w-6 h-6 mr-2" />
              Student Login
            </button>

            <button
              onClick={() => handleSignUp('student')}
              className="w-full flex items-center justify-center bg-white/20 backdrop-blur-sm hover:bg-white/30 text-white py-4 px-6 rounded-xl font-semibold border border-white/30 transition-all duration-300"
              disabled={!dbReady}
            >
              <GraduationCap className="w-6 h-6 mr-2" />
              Student Sign Up
            </button>

            <button
              onClick={() => handleLogin('staff')}
              className="btn-3d btn-staff w-full flex items-center justify-center py-4 px-6 text-lg"
              disabled={!dbReady}
            >
              <Users className="w-6 h-6 mr-2" />
              Staff Login
            </button>

            <button
              onClick={() => handleSignUp('staff')}
              className="w-full flex items-center justify-center bg-white/20 backdrop-blur-sm hover:bg-white/30 text-white py-4 px-6 rounded-xl font-semibold border border-white/30 transition-all duration-300"
              disabled={!dbReady}
            >
              <Users className="w-6 h-6 mr-2" />
              Staff Sign Up
            </button>

            <button
              onClick={() => handleLogin('admin')}
              className="btn-3d btn-admin w-full flex items-center justify-center py-4 px-6 text-lg"
              disabled={!dbReady}
            >
              <Crown className="w-6 h-6 mr-2" />
              Admin Login
            </button>
          </div>
        </div>

        {/* Sample Credentials */}
        {dbReady && (
          <div className="mt-6 card-3d p-4">
            <p className="text-white text-sm font-semibold mb-2">Sample Credentials:</p>
            <div className="text-blue-100 text-xs space-y-1">
              <p><strong>Student:</strong> john.doe@university.edu / 2023001 / 3rd Year</p>
              <p><strong>Staff:</strong> john.smith@university.edu / EMP001 / 1st Year</p>
              <p><strong>Admin:</strong> Available after clicking Admin Login</p>
              <p><strong>Note:</strong> Select the correct year for your class</p>
            </div>
          </div>
        )}

        {/* Terms */}
        <div className="mt-6">
          <p className="text-blue-100 text-sm text-center leading-relaxed">
            By continuing, you agree to our Terms & Conditions and Privacy Policy
          </p>
        </div>
      </div>
    </div>
  );
}