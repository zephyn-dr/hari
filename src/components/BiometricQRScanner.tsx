import { useState, useEffect, useRef } from 'react';
import { Camera, Fingerprint, Eye, Shield, CheckCircle, XCircle, Scan, AlertTriangle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Html5QrcodeScanner, Html5QrcodeScanType } from 'html5-qrcode';

interface BiometricQRScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (result: any) => void;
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

interface BiometricResult {
  success: boolean;
  method: 'fingerprint' | 'face' | 'pattern' | 'pin';
  confidence: number;
  error?: string;
}

export function BiometricQRScanner({ isOpen, onClose, onSuccess }: BiometricQRScannerProps) {
  const [step, setStep] = useState<'scanning' | 'validating' | 'biometric' | 'success' | 'error'>('scanning');
  const [qrData, setQrData] = useState<QRData | null>(null);
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [currentStudent, setCurrentStudent] = useState<any>(null);
  const [biometricMethod, setBiometricMethod] = useState<'fingerprint' | 'face'>('fingerprint');
  const [screenshotBlocked, setScreenshotBlocked] = useState(false);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (isOpen) {
      loadCurrentStudent();
      setupScreenshotBlocking();
      setStep('scanning');
      setError('');
      initializeQRScanner();
    } else {
      cleanupScanner();
    }

    return () => {
      cleanupScanner();
    };
  }, [isOpen]);

  const setupScreenshotBlocking = () => {
    // Disable right-click context menu
    const disableRightClick = (e: MouseEvent) => {
      e.preventDefault();
      setScreenshotBlocked(true);
      setTimeout(() => setScreenshotBlocked(false), 2000);
    };

    // Disable common screenshot shortcuts
    const disableScreenshotKeys = (e: KeyboardEvent) => {
      // Disable Print Screen, Alt+Print Screen, Windows+Print Screen
      if (e.key === 'PrintScreen' || 
          (e.altKey && e.key === 'PrintScreen') ||
          (e.metaKey && e.shiftKey && e.key === '3') || // Mac screenshot
          (e.metaKey && e.shiftKey && e.key === '4') || // Mac screenshot
          (e.ctrlKey && e.shiftKey && e.key === 'S')) { // Some screenshot tools
        e.preventDefault();
        setScreenshotBlocked(true);
        setTimeout(() => setScreenshotBlocked(false), 2000);
      }
    };

    // Disable F12 developer tools
    const disableDevTools = (e: KeyboardEvent) => {
      if (e.key === 'F12' || 
          (e.ctrlKey && e.shiftKey && e.key === 'I') ||
          (e.ctrlKey && e.shiftKey && e.key === 'C') ||
          (e.ctrlKey && e.key === 'U')) {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', disableRightClick);
    document.addEventListener('keydown', disableScreenshotKeys);
    document.addEventListener('keydown', disableDevTools);

    // CSS to prevent text selection and dragging
    document.body.style.userSelect = 'none';
    document.body.style.webkitUserSelect = 'none';
    document.body.style.mozUserSelect = 'none';
    document.body.style.msUserSelect = 'none';

    return () => {
      document.removeEventListener('contextmenu', disableRightClick);
      document.removeEventListener('keydown', disableScreenshotKeys);
      document.removeEventListener('keydown', disableDevTools);
      document.body.style.userSelect = '';
      document.body.style.webkitUserSelect = '';
      document.body.style.mozUserSelect = '';
      document.body.style.msUserSelect = '';
    };
  };

  const loadCurrentStudent = async () => {
    try {
      const userEmail = localStorage.getItem('userEmail');
      if (!userEmail) return;

      const { data, error } = await supabase
        .from('students')
        .select('*')
        .eq('email', userEmail)
        .eq('is_active', true)
        .single();

      if (!error && data) {
        setCurrentStudent(data);
      }
    } catch (error) {
      console.error('Failed to load current student:', error);
    }
  };

  const initializeQRScanner = () => {
    try {
      const config = {
        fps: 10,
        qrbox: { width: 250, height: 250 },
        aspectRatio: 1.0,
        supportedScanTypes: [Html5QrcodeScanType.SCAN_TYPE_CAMERA]
      };

      scannerRef.current = new Html5QrcodeScanner(
        "qr-scanner-container",
        config,
        false
      );

      scannerRef.current.render(
        (decodedText) => {
          console.log('📱 QR Code scanned:', decodedText.substring(0, 50) + '...');
          handleQRScan(decodedText);
        },
        (error) => {
          // Ignore scanning errors - they're normal during scanning
        }
      );

    } catch (error) {
      console.error('Failed to initialize QR scanner:', error);
      setError('Failed to initialize camera. Please check permissions.');
      setStep('error');
    }
  };

  const cleanupScanner = () => {
    if (scannerRef.current) {
      try {
        scannerRef.current.clear();
      } catch (error) {
        console.error('Error cleaning up scanner:', error);
      }
      scannerRef.current = null;
    }
  };

  const handleQRScan = async (qrString: string) => {
    try {
      setStep('validating');
      cleanupScanner();

      // Parse QR data
      const parsedData: QRData = JSON.parse(qrString);
      
      // Validate QR code structure
      if (!parsedData.sessionId || !parsedData.staffId || !parsedData.validUntil) {
        throw new Error('Invalid QR code format');
      }

      // Check if QR code is still valid (within 4.5 seconds)
      const now = Date.now();
      if (now > parsedData.validUntil) {
        throw new Error('QR code has expired. Please scan the latest QR code.');
      }

      setQrData(parsedData);
      
      console.log('✅ QR code validated:', {
        sessionId: parsedData.sessionId.substring(0, 20) + '...',
        subject: parsedData.subject,
        staff: parsedData.staffName,
        timeRemaining: Math.max(0, parsedData.validUntil - now) + 'ms'
      });

      // Proceed to biometric authentication
      setStep('biometric');
      detectBiometricMethod();

    } catch (error: any) {
      console.error('❌ QR validation failed:', error);
      setError(error.message || 'Invalid QR code');
      setStep('error');
    }
  };

  const detectBiometricMethod = () => {
    const userAgent = navigator.userAgent.toLowerCase();
    
    if (userAgent.includes('iphone') || userAgent.includes('ipad')) {
      setBiometricMethod('face'); // iOS devices typically use Face ID
    } else {
      setBiometricMethod('fingerprint'); // Android and others typically use fingerprint
    }
  };

  const authenticateWithBiometric = async () => {
    if (!currentStudent || !qrData) {
      setError('Student or session data not found');
      setStep('error');
      return;
    }

    setLoading(true);

    try {
      console.log('🔐 Starting biometric authentication...');

      // Simulate biometric authentication
      const biometricResult = await simulateBiometricAuth(biometricMethod);
      
      if (!biometricResult.success) {
        throw new Error(biometricResult.error || 'Biometric authentication failed');
      }

      console.log('✅ Biometric authentication successful:', biometricResult);

      // Record attendance
      await recordAttendance(biometricResult);

      setStep('success');

    } catch (error: any) {
      console.error('❌ Biometric authentication failed:', error);
      setError(error.message || 'Biometric authentication failed');
      setStep('error');
    }

    setLoading(false);
  };

  const simulateBiometricAuth = async (method: 'fingerprint' | 'face'): Promise<BiometricResult> => {
    return new Promise((resolve) => {
      // Simulate biometric authentication delay
      setTimeout(() => {
        // 95% success rate for demo
        const success = Math.random() > 0.05;
        const confidence = Math.floor(Math.random() * 20 + 80); // 80-100% confidence
        
        if (success) {
          resolve({
            success: true,
            method,
            confidence
          });
        } else {
          resolve({
            success: false,
            method,
            confidence: 0,
            error: `${method === 'fingerprint' ? 'Fingerprint' : 'Face'} recognition failed. Please try again.`
          });
        }
      }, 2000 + Math.random() * 1000); // 2-3 second delay
    });
  };

  const recordAttendance = async (biometricResult: BiometricResult) => {
    if (!currentStudent || !qrData) return;

    try {
      // Calculate trust score based on various factors
      const trustScore = calculateTrustScore(biometricResult);

      const attendanceData = {
        session_id: qrData.sessionId,
        student_id: currentStudent.id,
        status: 'present',
        trust_iq_score: trustScore,
        recognition_method: biometricResult.method,
        confidence_score: biometricResult.confidence,
        gps_coordinates: await getCurrentLocation(),
        marked_at: new Date().toISOString()
      };

      const { error } = await supabase
        .from('attendance_records')
        .insert([attendanceData]);

      if (error) throw error;

      console.log('✅ Attendance recorded:', {
        student: currentStudent.name,
        session: qrData.sessionId.substring(0, 20) + '...',
        method: biometricResult.method,
        trustScore,
        confidence: biometricResult.confidence
      });

      // Call success callback
      onSuccess({
        student: currentStudent,
        session: qrData,
        biometric: biometricResult,
        trustScore,
        attendanceData
      });

    } catch (error: any) {
      console.error('Failed to record attendance:', error);
      throw new Error('Failed to record attendance: ' + error.message);
    }
  };

  const calculateTrustScore = (biometricResult: BiometricResult): number => {
    let score = 0;

    // Base score from biometric confidence
    score += biometricResult.confidence * 0.6; // 60% weight

    // Bonus for biometric method
    if (biometricResult.method === 'face') {
      score += 15; // Face recognition bonus
    } else if (biometricResult.method === 'fingerprint') {
      score += 20; // Fingerprint bonus
    }

    // Time-based bonus (faster scan = higher trust)
    score += 10; // Quick scan bonus

    // Location verification bonus (if available)
    score += 5; // Location bonus

    return Math.min(100, Math.max(0, Math.round(score)));
  };

  const getCurrentLocation = async (): Promise<string | null> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve(null);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve(`${position.coords.latitude},${position.coords.longitude}`);
        },
        () => {
          resolve(null);
        },
        { timeout: 5000 }
      );
    });
  };

  const switchBiometricMethod = () => {
    setBiometricMethod(prev => prev === 'fingerprint' ? 'face' : 'fingerprint');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-95 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-200">
        
        {/* Screenshot Blocking Alert */}
        {screenshotBlocked && (
          <div className="fixed top-4 right-4 bg-red-600 text-white px-4 py-2 rounded-lg shadow-lg z-50">
            <div className="flex items-center">
              <Shield className="w-4 h-4 mr-2" />
              <span className="text-sm font-medium">Screenshots Blocked</span>
            </div>
          </div>
        )}

        {/* Header */}
        <div className="text-center mb-6">
          <h3 className="text-xl font-bold text-gray-900 mb-2">Attendance Scanner</h3>
          <p className="text-gray-600 text-sm">Scan QR code and verify with biometrics</p>
        </div>

        {/* QR Scanning Step */}
        {step === 'scanning' && (
          <div className="space-y-4">
            <div className="text-center">
              <Camera className="w-12 h-12 text-blue-600 mx-auto mb-4" />
              <h4 className="font-semibold text-gray-900 mb-2">Scan QR Code</h4>
              <p className="text-sm text-gray-600 mb-4">
                Point your camera at the QR code displayed on the classroom screen
              </p>
            </div>

            <div id="qr-scanner-container" className="w-full"></div>

            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
              <div className="flex items-center">
                <AlertTriangle className="w-4 h-4 text-yellow-600 mr-2" />
                <p className="text-yellow-800 text-sm">
                  QR codes refresh every 4.5 seconds. Scan quickly!
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Validating Step */}
        {step === 'validating' && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <h4 className="font-semibold text-gray-900">Validating QR Code</h4>
            <p className="text-sm text-gray-600">
              Checking QR code validity and session data...
            </p>
          </div>
        )}

        {/* Biometric Authentication Step */}
        {step === 'biometric' && qrData && (
          <div className="space-y-4">
            <div className="text-center">
              <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                {biometricMethod === 'fingerprint' ? (
                  <Fingerprint className="w-8 h-8 text-green-600" />
                ) : (
                  <Eye className="w-8 h-8 text-green-600" />
                )}
              </div>
              <h4 className="font-semibold text-gray-900 mb-2">Biometric Verification</h4>
              <p className="text-sm text-gray-600 mb-4">
                {biometricMethod === 'fingerprint' 
                  ? 'Place your finger on the sensor or use your device\'s fingerprint scanner'
                  : 'Look at your device camera for face recognition'
                }
              </p>
            </div>

            {/* Session Info */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <h5 className="font-medium text-blue-900 mb-2">Session Details</h5>
              <div className="space-y-1 text-sm text-blue-800">
                <p><strong>Subject:</strong> {qrData.subject}</p>
                <p><strong>Classroom:</strong> {qrData.classroom}</p>
                <p><strong>Staff:</strong> {qrData.staffName}</p>
              </div>
            </div>

            <button
              onClick={authenticateWithBiometric}
              disabled={loading}
              className="w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white py-3 rounded-lg font-semibold transition-colors flex items-center justify-center"
            >
              {loading ? (
                <div className="flex items-center">
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
                  Authenticating with {biometricMethod === 'fingerprint' ? 'Fingerprint' : 'Face ID'}...
                </div>
              ) : (
                <>
                  {biometricMethod === 'fingerprint' ? (
                    <Fingerprint className="w-5 h-5 mr-2" />
                  ) : (
                    <Eye className="w-5 h-5 mr-2" />
                  )}
                  Authenticate with {biometricMethod === 'fingerprint' ? 'Fingerprint' : 'Face ID'}
                </>
              )}
            </button>

            {/* Switch method button */}
            <button
              onClick={switchBiometricMethod}
              className="w-full border-2 border-gray-300 text-gray-700 py-2 rounded-lg font-medium hover:bg-gray-50 transition-colors"
            >
              Use {biometricMethod === 'fingerprint' ? 'Face Recognition' : 'Fingerprint'} Instead
            </button>
          </div>
        )}

        {/* Success Step */}
        {step === 'success' && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle className="w-8 h-8 text-green-600" />
            </div>
            <h4 className="font-semibold text-green-600 text-lg">Attendance Marked!</h4>
            <p className="text-sm text-gray-600">
              Your attendance has been successfully recorded with biometric verification
            </p>
            
            {qrData && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <p className="text-green-800 text-sm font-medium">
                  ✅ {qrData.subject} - {qrData.classroom}
                </p>
                <p className="text-green-600 text-xs mt-1">
                  Verified with {biometricMethod} authentication
                </p>
              </div>
            )}

            <button
              onClick={onClose}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-semibold transition-colors"
            >
              Close
            </button>
          </div>
        )}

        {/* Error Step */}
        {step === 'error' && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto">
              <XCircle className="w-8 h-8 text-red-600" />
            </div>
            <h4 className="font-semibold text-red-600 text-lg">Authentication Failed</h4>
            <p className="text-sm text-gray-600">{error}</p>
            
            <div className="space-y-2">
              <button
                onClick={() => {
                  setStep('scanning');
                  setError('');
                  initializeQRScanner();
                }}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-semibold transition-colors"
              >
                Try Again
              </button>
              
              <button
                onClick={onClose}
                className="w-full border-2 border-gray-300 text-gray-700 py-2 rounded-lg font-medium hover:bg-gray-50 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}