import { useState, useEffect } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useRef } from 'react';
import { Users, GraduationCap, Calendar, TrendingUp, LogOut, Crown, Activity, BarChart3, Shield, MapPin, Clock, QrCode, Scan, FileText, ArrowLeft, X, Fingerprint, Key, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { QRScanner } from '../components/QRScanner';
import { TimetableManager } from '../components/TimetableManager';
import { AssessmentManager } from '../components/AssessmentManager';
import { AssessmentStudent } from '../components/AssessmentStudent';
import { StudentAnalyzer } from '../components/StudentAnalyzer';
import { BiometricAuth } from '../components/BiometricAuth';
import { RealtimeQRGenerator } from '../components/RealtimeQRGenerator';
import { BiometricQRScanner } from '../components/BiometricQRScanner';
import { loadTimetablesOptimized, optimizeConnection } from '../lib/supabase';
import { getUserWebAuthnCredentials, removeWebAuthnCredential } from '../lib/webauthn';
import { MiniAI } from '../components/MiniAI';
import { deviceValidation } from '../lib/deviceValidation';

export function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [userRole, setUserRole] = useState<string | null>(null);
  const [userInfo, setUserInfo] = useState<any>(null);
  const [userData, setUserData] = useState<any>(null);
  const [stats, setStats] = useState({
    totalStudents: 0,
    totalStaff: 0,
    totalSessions: 0,
    activeUsers: 0,
  });
  const [showBiometricSetup, setShowBiometricSetup] = useState(false);
  const [biometricCredentials, setBiometricCredentials] = useState<any[]>([]);
  const [authMethod, setAuthMethod] = useState<string>('');
  const [aiEnabled, setAiEnabled] = useState(false);
  const [activeAssessments, setActiveAssessments] = useState<any[]>([]);
  const [studentAiEnabled, setStudentAiEnabled] = useState(false);
  const [error, setError] = useState<string>('');
  // Real-time subscription refs
  const statsSubscription = useRef<any>(null);

  useEffect(() => {
    // Optimize for concurrent usage
    optimizeConnection();
    
    // Get user info from localStorage
    const storedRole = localStorage.getItem('userRole');
    const currentRole = localStorage.getItem('currentRole');
    const expectedRole = localStorage.getItem('expectedRole');
    const magicLinkRole = localStorage.getItem('magicLinkRole');
    const storedEmail = localStorage.getItem('userEmail');
    const storedInfo = localStorage.getItem('userInfo'); // For admin users
    
    // Check URL parameters for role (magic link redirects)
    const urlRole = searchParams.get('role');
    
    // Enhanced role detection with URL parameter as highest priority
    const finalRole = urlRole || expectedRole || magicLinkRole || currentRole || storedRole;
    
    console.log('🎯 Dashboard role detection:', {
      urlRole,
      storedRole,
      currentRole, 
      expectedRole,
      magicLinkRole,
      finalRole,
      email: storedEmail
    });
    
    if (!finalRole) {
      console.error('❌ No role found in dashboard');
      navigate('/welcome');
      return;
    }
    
    // Additional role validation
    if (!['student', 'staff', 'admin'].includes(finalRole)) {
      console.error('❌ Invalid role in dashboard:', finalRole);
      navigate('/welcome');
      return;
    }
    
    setUserRole(finalRole);
    
    // Ensure role consistency in localStorage
    localStorage.setItem('userRole', finalRole);
    localStorage.setItem('currentRole', finalRole);
    localStorage.setItem('expectedRole', finalRole);
    
    // Check authentication method
    const method = localStorage.getItem('authMethod') || 'magic-link';
    setAuthMethod(method);
    
    // Set user info based on role
    if (finalRole === 'admin' && storedInfo) {
      setUserInfo(JSON.parse(storedInfo));
    } else if (storedEmail) {
      // For student/staff, we'll load from database
      loadUserByEmail(finalRole, storedEmail);
    }
    
    loadStats();
    setupRealtimeStatsSubscription();
    
    // Load biometric credentials if user is authenticated
    if (finalRole !== 'admin' && userData) {
      loadBiometricCredentials();
    }
    
    // Validate device on dashboard load
    validateDeviceAccess();
    
    // Load active assessments to determine AI availability
    loadActiveAssessments();
    
    // Cleanup subscription on unmount
    return () => {
      cleanupStatsSubscription();
    };
  }, [searchParams]);

  const validateDeviceAccess = async () => {
    const storedRole = localStorage.getItem('userRole');
    const storedEmail = localStorage.getItem('userEmail');
    
    if (!storedRole || !storedEmail || storedRole === 'admin') return;
    
    try {
      // Get user ID based on role
      let userId = '';
      if (storedRole === 'student') {
        const { data } = await supabase
          .from('students')
          .select('id')
          .eq('email', storedEmail)
          .single();
        userId = data?.id || '';
      } else if (storedRole === 'staff') {
        const { data } = await supabase
          .from('staff')
          .select('id')
          .eq('email', storedEmail)
          .single();
        userId = data?.id || '';
      }
      
      if (userId) {
        const validation = await deviceValidation.validateDeviceLogin(
          userId, 
          storedEmail, 
          storedRole as any
        );
        
        if (!validation.isValid) {
          if (validation.requiresRegistration) {
            // Auto-register device
            const registration = await deviceValidation.registerDevice(
              userId, 
              storedEmail, 
              storedRole as any
            );
            
            if (!registration.success) {
              alert(`Device Registration Failed: ${registration.message}`);
              handleLogout();
              return;
            } else {
              console.log('✅ Device auto-registered successfully');
            }
          } else {
            alert(`Device Access Denied: ${validation.message}`);
            handleLogout();
            return;
          }
        }
        
        console.log('✅ Device validation successful');
      }
    } catch (error) {
      console.error('Device validation error:', error);
    }
  };

  const loadActiveAssessments = async () => {
    try {
      const { data, error } = await supabase
        .from('assessments')
        .select('id, title, is_active')
        .eq('is_active', true);
      
      if (!error && data) {
        setActiveAssessments(data);
        // Enable AI when no active assessments OR when user is staff
        setAiEnabled(data.length === 0 || userRole === 'staff');
        // Enable AI for students only when no active assessments
        setStudentAiEnabled(data.length === 0);
      }
    } catch (error) {
      console.error('Failed to load active assessments:', error);
    }
  };

  const setupRealtimeStatsSubscription = () => {
    console.log('🔔 Setting up real-time stats subscription');
    
    // Subscribe to changes in all relevant tables for stats
    statsSubscription.current = supabase
      .channel('dashboard-stats')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'students' },
        () => {
          console.log('👥 Students table updated - refreshing stats');
          loadStats();
        }
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'staff' },
        () => {
          console.log('👨‍🏫 Staff table updated - refreshing stats');
          loadStats();
        }
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'sessions' },
        () => {
          console.log('📅 Sessions table updated - refreshing stats');
          loadStats();
        }
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'attendance_records' },
        () => {
          console.log('📊 Attendance updated - refreshing stats');
          loadStats();
        }
      )
      .subscribe();
  };

  const cleanupStatsSubscription = () => {
    console.log('🧹 Cleaning up dashboard stats subscription');
    
    if (statsSubscription.current) {
      supabase.removeChannel(statsSubscription.current);
      statsSubscription.current = null;
    }
  };

  const loadUserByEmail = async (role: string, email: string) => {
    try {
      const tableName = role === 'student' ? 'students' : 'staff';
      
      const { data, error } = await supabase
        .from(tableName)
        .select('*')
        .eq('email', email)
        .eq('is_active', true)
        .single();
      
      if (!error && data) {
        setUserInfo(data);
        setUserData(data);
        console.log(`✅ User loaded:`, data.name, `(${getYearText(data.year || data.year_handling || 1)} - Section ${data.section || data.section_handling || 'A'})`);
      } else {
        console.error(`❌ Failed to load ${role}:`, error);
        setError(`Failed to load user data: ${error?.message || 'Unknown error'}`);
      }
    } catch (error) {
      console.error('Failed to load user by email:', error);
      setError(`Network error: ${(error as Error).message}`);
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

  const loadUserData = async () => {
    try {
      if (userRole === 'student' && userInfo?.email) {
        const { data, error } = await supabase
          .from('students')
          .select('*')
          .eq('email', userInfo.email)
          .single();
        
        if (!error) setUserData(data);
      } else if (userRole === 'staff' && userInfo?.email) {
        const { data, error } = await supabase
          .from('staff')
          .select('*')
          .eq('email', userInfo.email)
          .single();
        
        if (!error) setUserData(data);
      } else if (userRole === 'admin') {
        setUserData(userInfo);
      }
    } catch (error) {
      console.error('Failed to load user data:', error);
    }
  };

  const loadStats = async () => {
    try {
      // Get students count
      const { count: studentsCount } = await supabase
        .from('students')
        .select('*', { count: 'exact', head: true });

      // Get staff count
      const { count: staffCount } = await supabase
        .from('staff')
        .select('*', { count: 'exact', head: true });

      // Get sessions count
      const { count: sessionsCount } = await supabase
        .from('sessions')
        .select('*', { count: 'exact', head: true });

      // Get active users (students + staff who are active)
      const { count: activeStudents } = await supabase
        .from('students')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', true);

      const { count: activeStaff } = await supabase
        .from('staff')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', true);

      setStats({
        totalStudents: studentsCount || 0,
        totalStaff: staffCount || 0,
        totalSessions: sessionsCount || 0,
        activeUsers: (activeStudents || 0) + (activeStaff || 0),
      });
    } catch (error) {
      console.error('Failed to load stats:', error);
    }
  };

  const loadBiometricCredentials = async () => {
    if (!userData) return;

    try {
      const result = await getUserWebAuthnCredentials(userData.id);
      if (result.success) {
        setBiometricCredentials(result.credentials);
      }
    } catch (error) {
      console.error('Failed to load biometric credentials:', error);
    }
  };

  const handleBiometricSetupSuccess = (result: any) => {
    console.log('✅ Biometric setup successful from dashboard:', result);
    
    // Show detailed success message
    const message = `✅ Biometric Authentication Setup Complete!\n\n` +
      `👤 User: ${userInfo?.name || 'User'}\n` +
      `🔒 Method: ${result.availableMethods?.join(', ') || 'Biometric'}\n` +
      `🆔 Credential ID: ${result.credentialId?.substring(0, 8)}...\n\n` +
      `✨ Your biometric data has been securely stored in the database.\n` +
      `🚀 You can now use biometric authentication for future logins!`;
    
    alert(message);
    setShowBiometricSetup(false);
    loadBiometricCredentials(); // Refresh credentials list
  };

  const handleRemoveBiometric = async (credentialId: string) => {
    if (!userData || !confirm('Remove this biometric credential? You will need to set it up again to use biometric login.')) {
      return;
    }

    try {
      const result = await removeWebAuthnCredential(userData.id, credentialId);
      if (result.success) {
        alert('✅ Biometric credential removed successfully');
        loadBiometricCredentials();
      } else {
        alert(`❌ Failed to remove biometric credential: ${result.error}`);
      }
    } catch (error: any) {
      alert(`❌ Error: ${error.message}`);
    }
  };

  const handleLogout = async () => {
    if (confirm('Are you sure you want to logout?')) {
      // Clear all stored session data
      localStorage.removeItem('userRole');
      localStorage.removeItem('userEmail'); 
      localStorage.removeItem('userInfo');
      localStorage.removeItem('authMethod');
      
      // Clear device validation
      deviceValidation.clearDeviceValidation();
      
      await supabase.auth.signOut();
      navigate('/welcome');
    }
  };

  const getRoleColor = () => {
    switch (userRole) {
      case 'student':
        return 'from-blue-600 to-blue-800';
      case 'staff':
        return 'from-green-600 to-green-800';
      case 'admin':
        return 'from-red-600 to-red-800';
      default:
        return 'from-gray-600 to-gray-800';
    }
  };

  const handleAIAssessmentCreation = (assessment: any) => {
    console.log('🤖 AI Assessment created:', assessment);
    // You could navigate to the assessment manager or directly create the assessment
    // For now, we'll just log it - this will be handled by the AssessmentManager
  };

  return (
    <div className="min-h-screen bg-dashboard">
      {/* Header */}
      <div className="dashboard-card mx-4 mt-4 mb-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex justify-between items-center">
            <div className="flex items-center">
              {userRole === 'admin' && <Crown className="w-8 h-8 text-red-600 mr-3" />}
              <div>
                <h1 className="text-2xl font-bold text-gray-900">
                  {userRole === 'admin' ? 'Admin' : userRole === 'student' ? 'Student' : 'Staff'} Dashboard
                </h1>
                <p className="text-gray-600">
                  Welcome back, {userInfo?.name || 'User'}
                  {authMethod === 'biometric' && (
                    <span className="ml-2 px-2 py-1 bg-green-100 text-green-800 text-xs rounded-full">
                      🔒 Biometric Login
                    </span>
                  )}
                  {stats.activeUsers > 1 && (
                    <span className="ml-2 px-2 py-1 bg-green-100 text-green-800 text-xs rounded-full">
                      {stats.activeUsers} users online
                    </span>
                  )}
                </p>
                {error && (
                  <p className="text-red-600 text-sm mt-1">⚠️ {error}</p>
                )}
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="btn-3d btn-admin flex items-center px-6 py-3"
            >
              <LogOut className="w-4 h-4 mr-2" />
              Logout
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Admin can access everything */}
        {userRole === 'admin' && (
          <div className="mb-8">
            <div className="bg-blue-50 border-l-4 border-blue-400 p-4">
              <div className="flex">
                <div className="flex-shrink-0">
                  <Crown className="h-5 w-5 text-blue-400" />
                </div>
                <div className="ml-3">
                  <p className="text-sm text-blue-700">
                    <strong>Admin Access:</strong> You can view and manage all students, staff, and sessions across the entire system.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Database Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-10">
          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-500 text-sm">Total Students</p>
                <p className="text-2xl font-bold text-blue-600">{stats.totalStudents}</p>
              </div>
              <Users className="w-8 h-8 text-blue-600" />
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-500 text-sm">Total Staff</p>
                <p className="text-2xl font-bold text-green-600">{stats.totalStaff}</p>
              </div>
              <Shield className="w-8 h-8 text-green-600" />
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-500 text-sm">Total Sessions</p>
                <p className="text-2xl font-bold text-purple-600">{stats.totalSessions}</p>
              </div>
              <Calendar className="w-8 h-8 text-purple-600" />
            </div>
          </div>

          <div className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-gray-500 text-sm">Active Users</p>
                <p className="text-2xl font-bold text-orange-600">{stats.activeUsers}</p>
              </div>
              <Activity className="w-8 h-8 text-orange-600" />
            </div>
          </div>
        </div>

        {/* Biometric Authentication Section (for non-admin users) */}
        {userRole !== 'admin' && (
          <div className="dashboard-card mb-10">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-xl font-semibold flex items-center">
                  <Fingerprint className="w-6 h-6 mr-2 text-blue-600" />
                  Biometric Authentication
                </h3>
                <p className="text-gray-600 text-sm mt-1">
                  Secure your account with fingerprint, face recognition, or Windows Hello
                </p>
              </div>
              {biometricCredentials.length === 0 && (
                <button
                  onClick={() => setShowBiometricSetup(true)}
                  className="btn-3d btn-student flex items-center px-6 py-3"
                >
                  <Plus className="w-4 h-4 mr-2" />
                  Setup Biometric
                </button>
              )}
            </div>

            {biometricCredentials.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center text-green-600 mb-3">
                  <Shield className="w-5 h-5 mr-2" />
                  <span className="font-medium">Biometric authentication is active</span>
                </div>
                
                {biometricCredentials.map((credential) => (
                  <div key={credential.credential_id} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                    <div>
                      <p className="font-medium text-gray-900">
                        Biometric Credential
                      </p>
                      <p className="text-sm text-gray-600">
                        Registered: {new Date(credential.created_at).toLocaleDateString()}
                        {credential.last_used && (
                          <> • Last used: {new Date(credential.last_used).toLocaleDateString()}</>
                        )}
                      </p>
                    </div>
                    <button
                      onClick={() => handleRemoveBiometric(credential.credential_id)}
                      className="px-3 py-1 text-red-600 hover:bg-red-50 rounded text-sm font-medium transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                
                <button
                  onClick={() => setShowBiometricSetup(true)}
                  className="w-full py-3 text-blue-600 hover:bg-blue-50 rounded-xl font-medium transition-colors"
                >
                  Add Additional Biometric Method
                </button>
              </div>
            ) : (
              <div className="text-center py-6">
                <Key className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500 mb-3">No biometric authentication set up</p>
                <p className="text-gray-400 text-sm">
                  Set up biometric authentication for faster and more secure logins
                </p>
              </div>
            )}
          </div>
        )}

        {/* Error Display */}
        {error && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-4">
            <div className="bg-red-50 border-l-4 border-red-400 p-4">
              <p className="text-red-700">⚠️ {error}</p>
              <button
                onClick={() => {
                  setError('');
                  window.location.reload();
                }}
                className="mt-2 px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {/* Role-specific Content */}
        {userRole === 'student' && <StudentDashboard userData={userData} />}
        {userRole === 'staff' && <StaffDashboard userData={userData} />}
        {userRole === 'admin' && <AdminDashboard userData={userData} />}
        
        {/* Biometric Setup Modal */}
        {userRole !== 'admin' && userData && userRole && (
          <BiometricAuth
            isOpen={showBiometricSetup}
            onClose={() => setShowBiometricSetup(false)}
            mode="register"
            userInfo={{
              id: userData.id,
              email: userData.email || userInfo?.email || '',
              name: userData.name || userInfo?.name || 'User',
              role: userRole,
            }}
            onSuccess={handleBiometricSetupSuccess}
            onFallback={() => setShowBiometricSetup(false)}
          />
        )}
        
        {/* Mini AI Assistant */}
        <MiniAI 
          userRole={userRole as 'student' | 'staff'} 
          isEnabled={aiEnabled && userRole !== 'admin'}
          userInfo={userInfo}
          onCreateAssessment={userRole === 'staff' ? handleAIAssessmentCreation : undefined}
        />
      </div>
    </div>
  );
}

function StudentDashboard({ userData }: { userData: any }) {
  const [attendance, setAttendance] = useState<any[]>([]);
  const [timetables, setTimetables] = useState<any[]>([]);
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [showBiometricQRScanner, setShowBiometricQRScanner] = useState(false);
  const [selectedTimetable, setSelectedTimetable] = useState<any>(null);
  const [activeAssessments, setActiveAssessments] = useState<any[]>([]);
  const [studentAiEnabled, setStudentAiEnabled] = useState(false);

  useEffect(() => {
    loadAttendance();
    loadTimetables();
    loadActiveAssessments();
  }, [userData]);

  // Update AI availability based on assessment completion
  useEffect(() => {
    checkAssessmentCompletion();
  }, []);

  const loadActiveAssessments = async () => {
    try {
      const { data, error } = await supabase
        .from('assessments')
        .select('id, title, is_active')
        .eq('is_active', true);
      
      if (!error && data) {
        setActiveAssessments(data);
        // Enable AI for students only when no active assessments
        setStudentAiEnabled(data.length === 0);
        console.log(`📚 Found ${data.length} active assessments - AI ${data.length === 0 ? 'enabled' : 'disabled'}`);
      }
    } catch (error) {
      console.error('Failed to load active assessments:', error);
    }
  };

  const checkAssessmentCompletion = async () => {
    if (!userData) return;
    
    try {
      // Check if student has completed any assessments recently
      const { data } = await supabase
        .from('student_assessment_results')
        .select('*')
        .eq('student_id', userData.id)
        .eq('status', 'completed')
        .gte('completed_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()); // Last 24 hours
      
      // AI is enabled if student completed assessments recently or no active assessments
      console.log('📊 Recent assessment completions:', data?.length || 0);
    } catch (error) {
      console.error('Failed to check assessment completion:', error);
    }
  };

  const loadAttendance = async () => {
    try {
      if (!userData) return;

      const { data, error } = await supabase
        .from('attendance_records')
        .select(`
          *,
          sessions(subject, room, start_time)
        `)
        .eq('student_id', userData.id)
        .order('created_at', { ascending: false })
        .limit(5);

      if (!error) {
        setAttendance(data || []);
      }
    } catch (error) {
      console.error('Failed to load attendance:', error);
    }
  };

  const loadTimetables = async () => {
    try {
      // Use optimized loading for better concurrent performance
      const allData = await loadTimetablesOptimized();
      
      // Filter timetables by student's year
      const studentYear = userData?.year || 1;
      const filteredData = allData.filter(timetable => 
        timetable.year === studentYear || !timetable.year // Include timetables without year for backward compatibility
      );
      
      setTimetables(filteredData);
      console.log(`📚 Loaded ${filteredData.length} timetables for ${getYearText(studentYear)} students`);
    } catch (error) {
      console.error('Failed to load timetables:', error);
    }
  };

  const handleQRScan = (timetable: any) => {
    setShowBiometricQRScanner(true);
  };

  const handleBiometricScanSuccess = (result: any) => {
    console.log('✅ Biometric attendance successful:', result);
    alert(`✅ Attendance Marked Successfully!\n\n👤 Student: ${result.student.name}\n📚 Subject: ${result.session.subject}\n🔒 Method: ${result.biometric.method}\n📊 Trust Score: ${result.trustScore}/100`);
    setShowBiometricQRScanner(false);
  };

  const formatTime = (timeString: string) => {
    return new Date(`2000-01-01T${timeString}`).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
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
    <div className="space-y-6">
      {/* All Available Timetables */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4 flex items-center">
          <Calendar className="w-6 h-6 mr-2 text-blue-600" />
          Available Timetables - {getYearText(userData?.year || 1)}
        </h3>
        
        {timetables.length === 0 ? (
          <p className="text-gray-500 text-center py-4">
            No timetable entries found for {getYearText(userData?.year || 1)} students
          </p>
        ) : (
          <div className="space-y-4">
            {timetables.map((timetable) => (
              <div key={timetable.id} className="border border-gray-200 rounded-lg p-4">
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h4 className="font-semibold text-gray-900">{timetable.subject}</h4>
                    <p className="text-sm text-gray-600">
                      {userData?.name || 'Student'} • {getYearText(userData?.year || 1)} Class
                    </p>
                  </div>
                  {timetable.qr_enabled && (
                    <button
                      onClick={() => handleQRScan(timetable)}
                      className="flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                    >
                      <Scan className="w-4 h-4 mr-1" />
                      Scan Attendance
                    </button>
                  )}
                </div>
                
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div className="flex items-center text-gray-600">
                    <Clock className="w-4 h-4 mr-2" />
                    <span>{formatTime(timetable.class_time)} ({timetable.duration})</span>
                  </div>
                  <div className="flex items-center text-gray-600">
                    <Users className="w-4 h-4 mr-2" />
                    <span>{timetable.staff_name}</span>
                  </div>
                  <div className="flex items-center text-gray-600">
                    <MapPin className="w-4 h-4 mr-2" />
                    <span>{timetable.classroom_no}</span>
                  </div>
                  <div className="flex items-center">
                    <QrCode className="w-4 h-4 mr-2 text-gray-600" />
                    <span className={`text-xs font-medium px-2 py-1 rounded-full ${
                      timetable.qr_enabled
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-600'
                    }`}>
                      {timetable.qr_enabled ? 'QR Available' : 'QR Disabled'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4 flex items-center">
          <BarChart3 className="w-6 h-6 mr-2 text-blue-600" />
          My Attendance Overview
        </h3>
        
        <div className="grid grid-cols-2 gap-4">
          <div className="text-center">
            <p className="text-3xl font-bold text-blue-600">87%</p>
            <p className="text-gray-500">Overall Attendance</p>
          </div>
          <div className="text-center">
            <p className="text-3xl font-bold text-green-600">92%</p>
            <p className="text-gray-500">This Month</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4 flex items-center">
          <Clock className="w-6 h-6 mr-2 text-blue-600" />
          Recent Attendance
        </h3>
        
        {attendance.length === 0 ? (
          <p className="text-gray-500 text-center py-4">No attendance records found</p>
        ) : (
          <div className="space-y-3">
            {attendance.map((record) => (
              <div key={record.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <div>
                  <p className="font-medium">{record.sessions?.subject || 'Unknown Subject'}</p>
                  <p className="text-sm text-gray-500">{record.sessions?.room}</p>
                </div>
                <div className="text-right">
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    record.status === 'present' 
                      ? 'bg-green-100 text-green-800' 
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {record.status}
                  </span>
                  <p className="text-xs text-gray-500 mt-1">
                    Trust Score: {record.trust_iq_score}/100
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* QR Scanner Modal */}
      <BiometricQRScanner
        isOpen={showBiometricQRScanner}
        onClose={() => setShowBiometricQRScanner(false)}
        onSuccess={handleBiometricScanSuccess}
      />

      {/* Legacy QR Scanner Modal (kept for compatibility) */}
      {showQRScanner && selectedTimetable && (
        <QRScanner
          isOpen={showQRScanner}
          onClose={() => setShowQRScanner(false)}
          qrCode={selectedTimetable.qr_code || 'QR-DEFAULT-CODE'}
          subject={selectedTimetable.subject}
          onScanSuccess={(qrCode) => {
            console.log('Legacy QR scan:', qrCode);
            alert(`Legacy attendance marked for ${selectedTimetable.subject}!`);
          }}
        />
      )}

      {/* Assessment Section for Students */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4 flex items-center">
          <FileText className="w-6 h-6 mr-2 text-purple-600" />
          Available Assessments
        </h3>
        
        <AssessmentStudent />
      </div>

      {/* Mini AI Assistant for Students */}
      <MiniAI 
        userRole="student" 
        isEnabled={studentAiEnabled}
        userInfo={userData}
      />
    </div>
  );
}

function StaffDashboard({ userData }: { userData: any }) {
  const [sessions, setSessions] = useState<any[]>([]);
  const [showRealtimeQR, setShowRealtimeQR] = useState(false);
  const [showTimetableManager, setShowTimetableManager] = useState(false);
  const [showAssessmentManager, setShowAssessmentManager] = useState(false);
  const [showStudentAnalyzer, setShowStudentAnalyzer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');
  const [pendingAIAssessment, setPendingAIAssessment] = useState<any>(null);

  useEffect(() => {
    if (userData) {
      loadSessions();
    }
  }, [userData]);

  const loadSessions = async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error } = await supabase
        .from('sessions')
        .select('*')
        .eq('staff_id', userData.id)
        .order('start_time', { ascending: false })
        .limit(5);

      if (!error) {
        setSessions(data || []);
      } else {
        console.error('Failed to load sessions:', error);
        setError('Failed to load sessions');
      }
    } catch (error) {
      console.error('Failed to load sessions:', error);
      setError('Network error loading sessions');
    }
    setLoading(false);
  };

  const handleAssessmentToggle = () => {
    console.log('🎯 Toggling Assessment Manager:', !showAssessmentManager);
    setShowAssessmentManager(!showAssessmentManager);
    // Close other panels when opening this one
    if (!showAssessmentManager) {
      setShowTimetableManager(false);
      setShowStudentAnalyzer(false);
    }
    setError(''); // Clear any previous errors
  };

  const handleTimetableToggle = () => {
    setShowTimetableManager(!showTimetableManager);
    // Close other panels when opening this one
    if (!showTimetableManager) {
      setShowAssessmentManager(false);
      setShowStudentAnalyzer(false);
    }
    setError('');
  };

  const handleAnalyzerToggle = () => {
    setShowStudentAnalyzer(!showStudentAnalyzer);
    // Close other panels when opening this one
    if (!showStudentAnalyzer) {
      setShowTimetableManager(false);
      setShowAssessmentManager(false);
    }
    setError(''); // Clear any previous errors
  };

  const handleRealtimeQRToggle = () => {
    setShowRealtimeQR(!showRealtimeQR);
    // Close other panels when opening this one
    if (!showRealtimeQR) {
      setShowTimetableManager(false);
      setShowAssessmentManager(false);
      setShowStudentAnalyzer(false);
    }
    setError('');
  };

  const handleAIAssessmentSuggestion = (assessment: any) => {
    console.log('🤖 AI suggested assessment:', assessment);
    setPendingAIAssessment(assessment);
    // Auto-expand assessment manager to show the new assessment
    setShowAssessmentManager(true);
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
    <div className="space-y-6">
      {/* Staff Info */}
      <div className="bg-green-50 border-l-4 border-green-400 p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <Users className="h-5 w-5 text-green-400" />
          </div>
          <div className="ml-3">
            <p className="text-sm text-green-700">
              <strong>Staff Dashboard:</strong> You can manage your {getYearText(userData?.year_handling || 1)} class timetables. When you enable QR codes, they become available to all {getYearText(userData?.year_handling || 1)} students.
            </p>
          </div>
        </div>
      </div>

      {/* Real-time QR Attendance */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-xl font-semibold flex items-center">
            <QrCode className="w-6 h-6 mr-2 text-blue-600" />
            Real-time QR Attendance
          </h3>
          <button
            onClick={handleRealtimeQRToggle}
            className={`px-4 py-2 text-white rounded-lg transition-colors ${
              showRealtimeQR 
                ? 'bg-red-600 hover:bg-red-700' 
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {showRealtimeQR ? 'Hide' : 'Start'} QR Session
          </button>
        </div>
        
        {showRealtimeQR && userData && (
          <div className="mt-4">
            <RealtimeQRGenerator
              staffId={userData.id}
              staffName={userData.name}
              subject="Current Class Session"
              classroom="Classroom"
              onStudentScan={(studentInfo) => {
                console.log('👥 Student scanned:', studentInfo);
              }}
            />
          </div>
        )}
      </div>

      {/* Timetable Management */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-xl font-semibold flex items-center">
            <Calendar className="w-6 h-6 mr-2 text-green-600" />
            My Timetable Management
          </h3>
          <button
            onClick={handleTimetableToggle}
            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
          >
            {showTimetableManager ? 'Hide' : 'Manage'} My Timetables
          </button>
        </div>
        
        {showTimetableManager && <TimetableManager />}
      </div>

      {/* Assessment Management */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-xl font-semibold flex items-center">
            <FileText className="w-6 h-6 mr-2 text-purple-600" />
            Assessment Management
          </h3>
          <button
            onClick={handleAssessmentToggle}
            className={`px-4 py-2 text-white rounded-lg transition-colors ${
              showAssessmentManager 
                ? 'bg-red-600 hover:bg-red-700' 
                : 'bg-purple-600 hover:bg-purple-700'
            }`}
          >
            {showAssessmentManager ? 'Hide' : 'Manage'} Assessments
          </button>
        </div>
        
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg mb-4">
            <p className="text-red-700 text-sm">{error}</p>
            <button
              onClick={loadSessions}
              className="mt-2 px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700"
            >
              Retry
            </button>
          </div>
        )}
        
        {showAssessmentManager && (
          <div className="mt-4">
            <AssessmentManager pendingAIAssessment={pendingAIAssessment} />
          </div>
        )}
      </div>

      {/* Student Performance Analyzer */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-xl font-semibold flex items-center">
            <BarChart3 className="w-6 h-6 mr-2 text-purple-600" />
            Student Performance Analyzer
          </h3>
          <button
            onClick={handleAnalyzerToggle}
            className={`px-4 py-2 text-white rounded-lg transition-colors ${
              showStudentAnalyzer 
                ? 'bg-red-600 hover:bg-red-700' 
                : 'bg-purple-600 hover:bg-purple-700'
            }`}
          >
            {showStudentAnalyzer ? 'Hide' : 'Analyze'} Student Performance
          </button>
        </div>
        
        {showStudentAnalyzer && (
          <div className="mt-4">
            <StudentAnalyzer />
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4 flex items-center">
          <Calendar className="w-6 h-6 mr-2 text-green-600" />
          My {getYearText(userData?.year_handling || 1)} Class Sessions
          {loading && (
            <div className="ml-2 w-4 h-4 border-2 border-green-600 border-t-transparent rounded-full animate-spin"></div>
          )}
        </h3>
        
        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg mb-4">
            <p className="text-red-700 text-sm">{error}</p>
          </div>
        )}
        
        {sessions.length === 0 ? (
          <p className="text-gray-500 text-center py-4">
            {loading ? 'Loading sessions...' : `No sessions found for ${getYearText(userData?.year_handling || 1)}`}
          </p>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <div key={session.id} className="flex justify-between items-center p-4 bg-gray-50 rounded-lg">
                <div>
                  <p className="font-semibold">{session.subject}</p>
                  <p className="text-sm text-gray-600 flex items-center mt-1">
                    <MapPin className="w-4 h-4 mr-1" />
                    {session.room}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm text-gray-500">
                    {new Date(session.start_time).toLocaleDateString()}
                  </p>
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    session.qr_active 
                      ? 'bg-green-100 text-green-800' 
                      : 'bg-gray-100 text-gray-800'
                  }`}>
                    {session.qr_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4">Quick Actions</h3>
        <div className="grid grid-cols-2 gap-4">
          <button className="p-4 bg-blue-50 hover:bg-blue-100 rounded-lg text-left transition-colors">
            <Calendar className="w-6 h-6 text-blue-600 mb-2" />
            <p className="font-semibold text-gray-900">Create Session</p>
            <p className="text-sm text-gray-600">Start new class</p>
          </button>
          <button className="p-4 bg-green-50 hover:bg-green-100 rounded-lg text-left transition-colors">
            <MapPin className="w-6 h-6 text-green-600 mb-2" />
            <p className="font-semibold text-gray-900">Set Location</p>
            <p className="text-sm text-gray-600">Configure room</p>
          </button>
        </div>
      </div>

      {/* Mini AI Assistant for Staff */}
      <MiniAI 
        userRole="staff" 
        isEnabled={true}
        userInfo={userData}
        onCreateAssessment={handleAIAssessmentSuggestion}
      />
    </div>
  );
}

function AdminDashboard({ userData }: { userData: any }) {
  const [recentActivity, setRecentActivity] = useState<any[]>([]);

  useEffect(() => {
    loadRecentActivity();
  }, []);

  const loadRecentActivity = async () => {
    try {
      const { data, error } = await supabase
        .from('attendance_records')
        .select(`
          *,
          sessions(subject, room),
          students(name, reg_no)
        `)
        .order('created_at', { ascending: false })
        .limit(10);

      if (!error) {
        setRecentActivity(data || []);
      }
    } catch (error) {
      console.error('Failed to load recent activity:', error);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4 flex items-center">
          <Activity className="w-6 h-6 mr-2 text-red-600" />
          System Overview
        </h3>
        
        <div className="grid grid-cols-3 gap-4">
          <div className="text-center p-4 bg-blue-50 rounded-lg">
            <p className="text-2xl font-bold text-blue-600">12</p>
            <p className="text-sm text-gray-600">Active Sessions</p>
          </div>
          <div className="text-center p-4 bg-green-50 rounded-lg">
            <p className="text-2xl font-bold text-green-600">247</p>
            <p className="text-sm text-gray-600">Scans/Min</p>
          </div>
          <div className="text-center p-4 bg-red-50 rounded-lg">
            <p className="text-2xl font-bold text-red-600">3</p>
            <p className="text-sm text-gray-600">Security Alerts</p>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4">Recent Activity</h3>
        
        {recentActivity.length === 0 ? (
          <p className="text-gray-500 text-center py-4">No recent activity</p>
        ) : (
          <div className="space-y-3">
            {recentActivity.map((record) => (
              <div key={record.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-lg">
                <div>
                  <p className="font-medium">{record.students?.name}</p>
                  <p className="text-sm text-gray-500">
                    {record.sessions?.subject} - {record.sessions?.room}
                  </p>
                </div>
                <div className="text-right">
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                    record.status === 'present' 
                      ? 'bg-green-100 text-green-800' 
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {record.status}
                  </span>
                  <p className="text-xs text-gray-500 mt-1">
                    {new Date(record.created_at).toLocaleTimeString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <h3 className="text-xl font-semibold mb-4">Admin Tools</h3>
        <div className="grid grid-cols-2 gap-4">
          <button className="p-4 bg-blue-50 hover:bg-blue-100 rounded-lg text-left transition-colors">
            <Users className="w-6 h-6 text-blue-600 mb-2" />
            <p className="font-semibold text-gray-900">Manage Users</p>
            <p className="text-sm text-gray-600">Students & Staff</p>
          </button>
          <button className="p-4 bg-purple-50 hover:bg-purple-100 rounded-lg text-left transition-colors">
            <BarChart3 className="w-6 h-6 text-purple-600 mb-2" />
            <p className="font-semibold text-gray-900">Reports</p>
            <p className="text-sm text-gray-600">Analytics & Stats</p>
          </button>
        </div>
      </div>
    </div>
  );
}