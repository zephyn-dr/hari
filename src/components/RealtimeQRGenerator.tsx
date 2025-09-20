import { useState, useEffect, useRef } from 'react';
import { QrCode, RefreshCw, Users, Clock, Shield, Eye } from 'lucide-react';
import { supabase } from '../lib/supabase';
import QRCode from 'qrcode';

interface RealtimeQRGeneratorProps {
  staffId: string;
  staffName: string;
  subject: string;
  classroom: string;
  onStudentScan?: (studentInfo: any) => void;
}

interface QRData {
  sessionId: string;
  staffId: string;
  staffName: string;
  subject: string;
  classroom: string;
  timestamp: number;
  validUntil: number;
}

export function RealtimeQRGenerator({ 
  staffId, 
  staffName, 
  subject, 
  classroom, 
  onStudentScan 
}: RealtimeQRGeneratorProps) {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [currentQRData, setCurrentQRData] = useState<QRData | null>(null);
  const [timeRemaining, setTimeRemaining] = useState<number>(4.5);
  const [scannedStudents, setScannedStudents] = useState<any[]>([]);
  const [isActive, setIsActive] = useState(false);
  const [sessionId, setSessionId] = useState<string>('');
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isActive) {
      generateNewQR();
      startQRRotation();
      setupRealtimeSubscription();
    } else {
      stopQRRotation();
    }

    return () => {
      stopQRRotation();
    };
  }, [isActive]);

  const generateSessionId = () => {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  };

  const generateNewQR = async () => {
    try {
      const newSessionId = generateSessionId();
      const timestamp = Date.now();
      const validUntil = timestamp + (4.5 * 1000); // Valid for 4.5 seconds

      const qrData: QRData = {
        sessionId: newSessionId,
        staffId,
        staffName,
        subject,
        classroom,
        timestamp,
        validUntil
      };

      // Create QR code data URL
      const qrString = JSON.stringify(qrData);
      const qrDataUrl = await QRCode.toDataURL(qrString, {
        width: 300,
        margin: 2,
        color: {
          dark: '#1f2937',
          light: '#ffffff'
        }
      });

      setQrCodeUrl(qrDataUrl);
      setCurrentQRData(qrData);
      setSessionId(newSessionId);
      setTimeRemaining(4.5);

      console.log('🔄 New QR generated:', {
        sessionId: newSessionId,
        subject,
        validFor: '4.5 seconds'
      });

    } catch (error) {
      console.error('Failed to generate QR code:', error);
    }
  };

  const startQRRotation = () => {
    // Generate new QR every 4.5 seconds
    intervalRef.current = setInterval(() => {
      generateNewQR();
    }, 4500);

    // Countdown timer
    countdownRef.current = setInterval(() => {
      setTimeRemaining(prev => {
        if (prev <= 0.1) {
          return 4.5;
        }
        return prev - 0.1;
      });
    }, 100);
  };

  const stopQRRotation = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (countdownRef.current) {
      clearInterval(countdownRef.current);
      countdownRef.current = null;
    }
  };

  const setupRealtimeSubscription = () => {
    // Listen for attendance records in real-time
    const subscription = supabase
      .channel('attendance-realtime')
      .on('postgres_changes',
        { 
          event: 'INSERT', 
          schema: 'public', 
          table: 'attendance_records',
          filter: `session_id=eq.${sessionId}`
        },
        (payload) => {
          console.log('👥 New attendance record:', payload.new);
          handleNewAttendance(payload.new);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(subscription);
    };
  };

  const handleNewAttendance = async (attendanceRecord: any) => {
    try {
      // Get student information
      const { data: student } = await supabase
        .from('students')
        .select('*')
        .eq('id', attendanceRecord.student_id)
        .single();

      if (student) {
        const studentInfo = {
          ...student,
          attendanceId: attendanceRecord.id,
          markedAt: attendanceRecord.marked_at,
          trustScore: attendanceRecord.trust_iq_score,
          method: attendanceRecord.recognition_method
        };

        setScannedStudents(prev => [studentInfo, ...prev]);
        
        if (onStudentScan) {
          onStudentScan(studentInfo);
        }

        console.log('✅ Student attendance recorded:', {
          name: student.name,
          regNo: student.reg_no,
          method: attendanceRecord.recognition_method,
          trustScore: attendanceRecord.trust_iq_score
        });
      }
    } catch (error) {
      console.error('Failed to process attendance record:', error);
    }
  };

  const toggleQRSession = () => {
    setIsActive(!isActive);
    if (!isActive) {
      setScannedStudents([]);
    }
  };

  const formatTime = (seconds: number) => {
    return seconds.toFixed(1);
  };

  return (
    <div className="space-y-6">
      {/* Control Panel */}
      <div className="bg-white rounded-xl p-6 shadow-sm border">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h3 className="text-xl font-bold text-gray-900 flex items-center">
              <QrCode className="w-6 h-6 mr-2 text-blue-600" />
              Real-time QR Attendance
            </h3>
            <p className="text-gray-600">
              {subject} • {classroom} • {staffName}
            </p>
          </div>
          <button
            onClick={toggleQRSession}
            className={`px-6 py-3 rounded-lg font-semibold transition-colors ${
              isActive
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-green-600 hover:bg-green-700 text-white'
            }`}
          >
            {isActive ? 'Stop Session' : 'Start Session'}
          </button>
        </div>

        {isActive && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-blue-50 p-4 rounded-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-blue-800 font-semibold">Session Active</p>
                  <p className="text-blue-600 text-sm">QR refreshing automatically</p>
                </div>
                <RefreshCw className="w-6 h-6 text-blue-600 animate-spin" />
              </div>
            </div>

            <div className="bg-green-50 p-4 rounded-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-green-800 font-semibold">Students Scanned</p>
                  <p className="text-2xl font-bold text-green-600">{scannedStudents.length}</p>
                </div>
                <Users className="w-6 h-6 text-green-600" />
              </div>
            </div>

            <div className="bg-yellow-50 p-4 rounded-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-yellow-800 font-semibold">Next Refresh</p>
                  <p className="text-2xl font-bold text-yellow-600">{formatTime(timeRemaining)}s</p>
                </div>
                <Clock className="w-6 h-6 text-yellow-600" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* QR Code Display */}
      {isActive && qrCodeUrl && (
        <div className="bg-white rounded-xl p-8 shadow-sm border text-center">
          <div className="mb-6">
            <h4 className="text-lg font-semibold text-gray-900 mb-2">
              Scan QR Code for Attendance
            </h4>
            <p className="text-gray-600 text-sm">
              QR code refreshes every 4.5 seconds for security
            </p>
          </div>

          <div className="inline-block p-6 bg-gray-50 rounded-xl">
            <img 
              src={qrCodeUrl} 
              alt="Attendance QR Code" 
              className="w-80 h-80 mx-auto"
            />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 max-w-md mx-auto text-sm">
            <div className="bg-blue-50 p-3 rounded-lg">
              <p className="font-medium text-blue-800">Session ID</p>
              <p className="text-blue-600 font-mono text-xs">
                {sessionId.substring(0, 20)}...
              </p>
            </div>
            <div className="bg-green-50 p-3 rounded-lg">
              <p className="font-medium text-green-800">Valid Until</p>
              <p className="text-green-600">
                {formatTime(timeRemaining)} seconds
              </p>
            </div>
          </div>

          <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
            <div className="flex items-center justify-center">
              <Shield className="w-4 h-4 text-yellow-600 mr-2" />
              <p className="text-yellow-800 text-sm">
                <strong>Security:</strong> QR codes expire automatically and require biometric verification
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Recent Scans */}
      {isActive && scannedStudents.length > 0 && (
        <div className="bg-white rounded-xl p-6 shadow-sm border">
          <div className="flex items-center mb-4">
            <Eye className="w-5 h-5 text-green-600 mr-2" />
            <h4 className="text-lg font-semibold text-gray-900">
              Recent Attendance ({scannedStudents.length})
            </h4>
          </div>

          <div className="space-y-3 max-h-60 overflow-y-auto">
            {scannedStudents.map((student, index) => (
              <div key={student.attendanceId} className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                <div>
                  <p className="font-medium text-gray-900">{student.name}</p>
                  <p className="text-sm text-gray-600">Reg: {student.reg_no}</p>
                </div>
                <div className="text-right">
                  <div className="flex items-center space-x-2">
                    <span className="px-2 py-1 bg-green-100 text-green-800 text-xs rounded-full">
                      {student.method || 'Biometric'}
                    </span>
                    <span className="text-sm text-gray-500">
                      Trust: {student.trustScore}/100
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    {new Date(student.markedAt).toLocaleTimeString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Instructions */}
      <div className="bg-blue-50 border-l-4 border-blue-400 p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <QrCode className="h-5 w-5 text-blue-400" />
          </div>
          <div className="ml-3">
            <p className="text-sm text-blue-700">
              <strong>Instructions:</strong>
            </p>
            <ul className="text-sm text-blue-600 mt-1 space-y-1">
              <li>• Project this QR code on classroom screen</li>
              <li>• Students scan with their mobile browser camera</li>
              <li>• QR code changes every 4.5 seconds for security</li>
              <li>• Biometric verification required after scanning</li>
              <li>• Real-time attendance tracking with trust scores</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}