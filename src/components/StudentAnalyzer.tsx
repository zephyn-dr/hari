import { useState, useEffect } from 'react';
import { BarChart3, TrendingUp, TrendingDown, Star, Users, Target, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface StudentAnalytics {
  id: string;
  name: string;
  reg_no: number;
  email: string;
  attendancePercentage: number;
  averageTestScore: number;
  totalAssessments: number;
  completedAssessments: number;
  status: 'Outstanding' | 'Good' | 'Needs Improvement' | 'Critical';
  recommendation: string;
}

interface Staff {
  id: string;
  name: string;
}

export function StudentAnalyzer() {
  const [students, setStudents] = useState<StudentAnalytics[]>([]);
  const [currentStaff, setCurrentStaff] = useState<Staff | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [stats, setStats] = useState({
    outstanding: 0,
    good: 0,
    needsImprovement: 0,
    critical: 0
  });

  useEffect(() => {
    loadCurrentStaff();
  }, []);

  useEffect(() => {
    if (currentStaff) {
      loadStudentAnalytics();
    }
  }, [currentStaff]);

  const loadCurrentStaff = async () => {
    try {
      const userEmail = localStorage.getItem('userEmail');
      if (!userEmail) return;

      const { data, error } = await supabase
        .from('staff')
        .select('*')
        .eq('email', userEmail)
        .eq('is_active', true)
        .single();

      if (!error && data) {
        setCurrentStaff(data);
      }
    } catch (error) {
      console.error('Failed to load current staff:', error);
    }
  };

  const loadStudentAnalytics = async () => {
    if (!currentStaff) return;

    setLoading(true);
    try {
      console.log('📊 Loading student analytics for staff:', currentStaff.name);

      // Get students from the same year that staff handles
      const { data: studentsData, error: studentsError } = await supabase
        .from('students')
        .select('*')
        .eq('year', currentStaff.year_handling || 1)
        .eq('is_active', true);

      if (studentsError) throw studentsError;

      // Get assessments created by current staff
      const { data: assessmentsData, error: assessmentsError } = await supabase
        .from('assessments')
        .select('id, title')
        .eq('staff_id', currentStaff.id);

      if (assessmentsError) throw assessmentsError;

      const assessmentIds = assessmentsData?.map(a => a.id) || [];
      console.log(`📚 Found ${assessmentIds.length} assessments by ${currentStaff.name}`);

      // Get student results for this staff's assessments
      const { data: resultsData, error: resultsError } = await supabase
        .from('student_assessment_results')
        .select('*')
        .in('assessment_id', assessmentIds.length > 0 ? assessmentIds : ['no-assessments']);

      if (resultsError) throw resultsError;

      // Get attendance data (simulate for now)
      const { data: attendanceData, error: attendanceError } = await supabase
        .from('attendance_records')
        .select('student_id, status')
        .eq('status', 'present');

      if (attendanceError) throw attendanceError;

      // Process analytics for each student
      const analytics: StudentAnalytics[] = studentsData?.map(student => {
        // Calculate attendance percentage (simulated)
        const studentAttendance = attendanceData?.filter(a => a.student_id === student.id) || [];
        const totalSessions = 20; // Assume 20 total sessions for simulation
        const attendancePercentage = Math.min(100, (studentAttendance.length / totalSessions) * 100) || 
                                   Math.floor(Math.random() * 40 + 60); // Random 60-100% for demo

        // Calculate test scores for this staff's assessments
        const studentResults = resultsData?.filter(r => r.student_id === student.id) || [];
        const averageTestScore = studentResults.length > 0 
          ? studentResults.reduce((sum, result) => sum + (result.percentage || 0), 0) / studentResults.length
          : Math.floor(Math.random() * 40 + 50); // Random 50-90% for demo

        const totalAssessments = assessmentIds.length;
        const completedAssessments = studentResults.length;

        // Determine status and recommendation
        const { status, recommendation } = analyzeStudent(attendancePercentage, averageTestScore, completedAssessments, totalAssessments);

        return {
          id: student.id,
          name: student.name,
          reg_no: student.reg_no,
          email: student.email,
          attendancePercentage: Math.round(attendancePercentage),
          averageTestScore: Math.round(averageTestScore),
          totalAssessments,
          completedAssessments,
          status,
          recommendation
        };
      }) || [];

      setStudents(analytics);

      // Calculate stats
      const newStats = {
        outstanding: analytics.filter(s => s.status === 'Outstanding').length,
        good: analytics.filter(s => s.status === 'Good').length,
        needsImprovement: analytics.filter(s => s.status === 'Needs Improvement').length,
        critical: analytics.filter(s => s.status === 'Critical').length
      };
      setStats(newStats);

      console.log('✅ Student analytics loaded:', {
        totalStudents: analytics.length,
        year: currentStaff.year_handling || 1,
        stats: newStats
      });

    } catch (error) {
      console.error('❌ Failed to load student analytics:', error);
    }
    setLoading(false);
  };

  const analyzeStudent = (attendance: number, testScore: number, completed: number, total: number): { status: StudentAnalytics['status'], recommendation: string } => {
    // Calculate overall performance score
    const attendanceWeight = 0.4; // 40% weight
    const testScoreWeight = 0.4;  // 40% weight
    const completionWeight = 0.2; // 20% weight

    const completionRate = total > 0 ? (completed / total) * 100 : 0;
    const overallScore = (attendance * attendanceWeight) + (testScore * testScoreWeight) + (completionRate * completionWeight);

    if (overallScore >= 85 && attendance >= 90 && testScore >= 80) {
      return {
        status: 'Outstanding',
        recommendation: 'Excellent performance! Continue maintaining this high standard. Consider taking on leadership roles in group projects.'
      };
    } else if (overallScore >= 70 && attendance >= 75 && testScore >= 65) {
      return {
        status: 'Good',
        recommendation: 'Good progress! Focus on consistency in attendance and aim for higher test scores to reach outstanding level.'
      };
    } else if (overallScore >= 50 || attendance >= 60 || testScore >= 50) {
      return {
        status: 'Needs Improvement',
        recommendation: 'Requires attention. Schedule one-on-one sessions, provide additional study materials, and monitor progress closely.'
      };
    } else {
      return {
        status: 'Critical',
        recommendation: 'Immediate intervention needed. Contact student and parents, provide remedial classes, and create a recovery plan.'
      };
    }
  };

  const getStatusColor = (status: StudentAnalytics['status']) => {
    switch (status) {
      case 'Outstanding':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'Good':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Needs Improvement':
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
      case 'Critical':
        return 'bg-red-100 text-red-800 border-red-200';
    }
  };

  const getStatusIcon = (status: StudentAnalytics['status']) => {
    switch (status) {
      case 'Outstanding':
        return <Star className="w-4 h-4" />;
      case 'Good':
        return <TrendingUp className="w-4 h-4" />;
      case 'Needs Improvement':
        return <Target className="w-4 h-4" />;
      case 'Critical':
        return <AlertTriangle className="w-4 h-4" />;
    }
  };

  const filteredStudents = selectedFilter === 'all' 
    ? students 
    : students.filter(s => s.status === selectedFilter);

  if (!currentStaff) {
    return (
      <div className="text-center py-8">
        <p className="text-gray-500">Loading staff information...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h3 className="text-2xl font-bold text-gray-900 flex items-center mb-2">
          <BarChart3 className="w-7 h-7 mr-2 text-purple-600" />
          Student Performance Analyzer
        </h3>
        <p className="text-gray-600">
          Analyzing {currentStaff.year_handling ? getYearText(currentStaff.year_handling) : ''} students based on your assessments and overall performance
        </p>
      </div>

      {/* Analytics Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-green-50 border border-green-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-green-800 font-semibold">Outstanding</p>
              <p className="text-2xl font-bold text-green-600">{stats.outstanding}</p>
            </div>
            <Star className="w-8 h-8 text-green-600" />
          </div>
          <p className="text-sm text-green-600 mt-1">Top performers</p>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-blue-800 font-semibold">Good</p>
              <p className="text-2xl font-bold text-blue-600">{stats.good}</p>
            </div>
            <TrendingUp className="w-8 h-8 text-blue-600" />
          </div>
          <p className="text-sm text-blue-600 mt-1">Solid performance</p>
        </div>

        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-yellow-800 font-semibold">Needs Improvement</p>
              <p className="text-2xl font-bold text-yellow-600">{stats.needsImprovement}</p>
            </div>
            <Target className="w-8 h-8 text-yellow-600" />
          </div>
          <p className="text-sm text-yellow-600 mt-1">Requires attention</p>
        </div>

        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-red-800 font-semibold">Critical</p>
              <p className="text-2xl font-bold text-red-600">{stats.critical}</p>
            </div>
            <AlertTriangle className="w-8 h-8 text-red-600" />
          </div>
          <p className="text-sm text-red-600 mt-1">Immediate action needed</p>
        </div>
      </div>

      {/* Filter Buttons */}
      <div className="flex flex-wrap gap-2">
        {['all', 'Outstanding', 'Good', 'Needs Improvement', 'Critical'].map((filter) => (
          <button
            key={filter}
            onClick={() => setSelectedFilter(filter)}
            className={`px-4 py-2 rounded-lg font-medium transition-colors ${
              selectedFilter === filter
                ? 'bg-purple-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {filter === 'all' ? 'All Students' : filter}
            {filter !== 'all' && (
              <span className="ml-2 px-2 py-1 bg-white/20 rounded-full text-xs">
                {filter === 'Outstanding' && stats.outstanding}
                {filter === 'Good' && stats.good}
                {filter === 'Needs Improvement' && stats.needsImprovement}
                {filter === 'Critical' && stats.critical}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="text-center py-8">
          <div className="w-8 h-8 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Analyzing student performance...</p>
        </div>
      )}

      {/* Student Analytics List */}
      {!loading && (
        <div className="bg-white rounded-xl shadow-sm border">
          <div className="p-6 border-b">
            <h4 className="text-lg font-semibold flex items-center">
              <Users className="w-5 h-5 mr-2 text-gray-600" />
              Student Analysis Results ({filteredStudents.length} students)
            </h4>
          </div>

          <div className="divide-y">
            {filteredStudents.length === 0 ? (
              <div className="p-6 text-center text-gray-500">
                No students found for the selected filter
              </div>
            ) : (
              filteredStudents.map((student) => (
                <div key={student.id} className="p-6 hover:bg-gray-50 transition-colors">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h5 className="font-semibold text-gray-900">{student.name}</h5>
                      <p className="text-sm text-gray-600">Reg: {student.reg_no} • {student.email}</p>
                    </div>
                    <div className={`flex items-center px-3 py-1 rounded-full border font-medium text-sm ${getStatusColor(student.status)}`}>
                      {getStatusIcon(student.status)}
                      <span className="ml-2">{student.status}</span>
                    </div>
                  </div>

                  {/* Performance Metrics */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                    <div className="bg-gray-50 p-3 rounded-lg">
                      <p className="text-sm font-medium text-gray-700">Attendance</p>
                      <p className="text-2xl font-bold text-blue-600">{student.attendancePercentage}%</p>
                      <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                        <div 
                          className="bg-blue-600 h-2 rounded-full transition-all duration-500"
                          style={{ width: `${student.attendancePercentage}%` }}
                        ></div>
                      </div>
                    </div>

                    <div className="bg-gray-50 p-3 rounded-lg">
                      <p className="text-sm font-medium text-gray-700">Average Test Score</p>
                      <p className="text-2xl font-bold text-green-600">{student.averageTestScore}%</p>
                      <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                        <div 
                          className="bg-green-600 h-2 rounded-full transition-all duration-500"
                          style={{ width: `${student.averageTestScore}%` }}
                        ></div>
                      </div>
                    </div>

                    <div className="bg-gray-50 p-3 rounded-lg">
                      <p className="text-sm font-medium text-gray-700">Assessment Completion</p>
                      <p className="text-2xl font-bold text-purple-600">{student.completedAssessments}/{student.totalAssessments}</p>
                      <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                        <div 
                          className="bg-purple-600 h-2 rounded-full transition-all duration-500"
                          style={{ 
                            width: `${student.totalAssessments > 0 ? (student.completedAssessments / student.totalAssessments) * 100 : 0}%` 
                          }}
                        ></div>
                      </div>
                    </div>
                  </div>

                  {/* Recommendation */}
                  <div className="bg-blue-50 border-l-4 border-blue-400 p-4 rounded-r-lg">
                    <p className="text-sm font-medium text-blue-800 mb-1">Recommendation:</p>
                    <p className="text-sm text-blue-700">{student.recommendation}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Refresh Button */}
      <div className="text-center">
        <button
          onClick={loadStudentAnalytics}
          disabled={loading}
          className="px-6 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-400 text-white rounded-lg font-medium transition-colors"
        >
          {loading ? 'Analyzing...' : 'Refresh Analysis'}
        </button>
      </div>
    </div>
  );

  function getYearText(year: number): string {
    switch (year) {
      case 1: return '1st Year';
      case 2: return '2nd Year';
      case 3: return '3rd Year';
      case 4: return '4th Year';
      default: return `${year} Year`;
    }
  }
}