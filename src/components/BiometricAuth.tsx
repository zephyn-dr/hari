import { useState, useEffect } from 'react';
import { Fingerprint, Eye, Smartphone, Shield, AlertTriangle, CheckCircle, X } from 'lucide-react';
import { checkWebAuthnSupport, authenticateWithBiometrics, registerBiometricAuth } from '../lib/webauthn';

interface BiometricAuthProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'login' | 'register';
  userInfo: {
    id: string;
    email: string;
    name: string;
    role: string;
  };
  onSuccess: (result: any) => void;
  onFallback: () => void;
}

interface BiometricSupport {
  webauthn: boolean;
  platform: boolean;
  biometric: boolean;
  methods: string[];
}

export function BiometricAuth({ 
  isOpen, 
  onClose, 
  mode, 
  userInfo, 
  onSuccess, 
  onFallback 
}: BiometricAuthProps) {
  const [support, setSupport] = useState<BiometricSupport>({
    webauthn: false,
    platform: false,
    biometric: false,
    methods: [],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState<'checking' | 'ready' | 'authenticating' | 'success' | 'error'>('checking');

  useEffect(() => {
    if (isOpen) {
      checkSupport();
    }
  }, [isOpen]);

  const checkSupport = async () => {
    try {
      setStep('checking');
      const supportResult = await checkWebAuthnSupport();
      setSupport(supportResult);
      
      if (!supportResult.webauthn) {
        setError('WebAuthn is not supported on this device');
        setStep('error');
      } else if (!supportResult.biometric && mode === 'register') {
        setError('Biometric authentication is not available on this device');
        setStep('error');
      } else {
        setStep('ready');
      }
    } catch (err: any) {
      console.error('❌ Support check failed:', err);
      setError('Failed to check biometric support');
      setStep('error');
    }
  };

  const handleBiometricAuth = async () => {
    setLoading(true);
    setError('');
    setStep('authenticating');

    try {
      console.log('🔐 Starting biometric authentication process...');
      console.log('👤 User info:', { 
        id: userInfo.id, 
        email: userInfo.email, 
        name: userInfo.name, 
        role: userInfo.role 
      });

      let result;
      
      if (mode === 'register') {
        console.log('📝 Registering new biometric credential...');
        result = await registerBiometricAuth(userInfo);
      } else {
        console.log('🔓 Authenticating with existing biometric...');
        result = await authenticateWithBiometrics(userInfo);
      }

      console.log('🔍 Biometric result:', result);
      if (result.success) {
        setStep('success');
        console.log('✅ Biometric authentication successful, calling onSuccess...');
        setTimeout(() => {
          onSuccess(result);
          onClose();
        }, 2000);
      } else {
        console.error('❌ Biometric authentication failed:', result.error);
        setError(result.error || 'Biometric authentication failed');
        setStep('error');
      }

    } catch (err: any) {
      console.error('❌ Biometric auth failed:', err);
      setError(err.message || 'Authentication failed');
      setStep('error');
    }

    setLoading(false);
  };

  const getStepIcon = () => {
    switch (step) {
      case 'checking':
        return <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin pointer-events-none" />;
      case 'ready':
        return getBiometricIcon();
      case 'authenticating':
        return <div className="w-8 h-8 border-2 border-green-600 border-t-transparent rounded-full animate-spin pointer-events-none" />;
      case 'success':
        return <CheckCircle className="w-8 h-8 text-green-600" />;
      case 'error':
        return <AlertTriangle className="w-8 h-8 text-red-600" />;
      default:
        return <Shield className="w-8 h-8 text-blue-600" />;
    }
  };

  const getBiometricIcon = () => {
    if (support.methods.includes('Touch ID') || support.methods.includes('Fingerprint')) {
      return <Fingerprint className="w-8 h-8 text-blue-600" />;
    } else if (support.methods.includes('Face ID') || support.methods.includes('Face Unlock')) {
      return <Eye className="w-8 h-8 text-blue-600" />;
    } else if (support.methods.includes('Windows Hello')) {
      return <Shield className="w-8 h-8 text-blue-600" />;
    } else {
      return <Smartphone className="w-8 h-8 text-blue-600" />;
    }
  };

  const getStepTitle = () => {
    switch (step) {
      case 'checking':
        return 'Checking Device Capabilities';
      case 'ready':
        return mode === 'register' ? 'Register Biometric Authentication' : 'Biometric Sign In';
      case 'authenticating':
        return mode === 'register' ? 'Registering...' : 'Authenticating...';
      case 'success':
        return mode === 'register' ? 'Registration Successful!' : 'Authentication Successful!';
      case 'error':
        return 'Authentication Error';
      default:
        return 'Biometric Authentication';
    }
  };

  const getStepDescription = () => {
    switch (step) {
      case 'checking':
        return 'Detecting available biometric authentication methods...';
      case 'ready':
        if (mode === 'register') {
          return `Set up biometric authentication using: ${support.methods.join(', ')}`;
        } else {
          return `Use your biometric authentication to sign in: ${support.methods.join(', ')}`;
        }
      case 'authenticating':
        return mode === 'register' 
          ? 'Follow your device prompts to register your biometric data...' 
          : 'Follow your device prompts to authenticate...';
      case 'success':
        return mode === 'register'
          ? 'Biometric authentication has been set up successfully!'
          : 'You have been signed in successfully!';
      case 'error':
        return error || 'Something went wrong with biometric authentication';
      default:
        return '';
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl p-8 w-full max-w-md shadow-2xl border border-gray-200">
        {/* Header */}
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-xl font-bold text-gray-900">Biometric Authentication</h3>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X className="w-6 h-6 text-gray-600" />
          </button>
        </div>

        {/* Content */}
        <div className="text-center space-y-6">
          {/* Icon */}
          <div className="flex justify-center">
            <div className="w-20 h-20 bg-blue-50 rounded-full flex items-center justify-center">
              {getStepIcon()}
            </div>
          </div>

          {/* Title and Description */}
          <div>
            <h4 className="text-lg font-semibold text-gray-900 mb-2">
              {getStepTitle()}
            </h4>
            <p className="text-gray-600 text-sm leading-relaxed">
              {getStepDescription()}
            </p>
          </div>

          {/* Available Methods */}
          {step === 'ready' && support.methods.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <p className="text-blue-800 text-sm font-medium mb-2">Available Methods:</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {support.methods.map((method, index) => (
                  <span
                    key={index}
                    className="px-3 py-1 bg-blue-100 text-blue-800 text-xs rounded-full font-medium"
                  >
                    {method}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Error Display */}
          {step === 'error' && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <p className="text-red-800 text-sm">{error}</p>
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-3">
            {step === 'ready' && (
              <button
                onClick={handleBiometricAuth}
                disabled={loading || !userInfo?.role}
                className={`w-full py-3 rounded-xl font-semibold text-white transition-colors ${
                  loading || !userInfo?.role
                    ? 'bg-gray-400 cursor-not-allowed'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {loading 
                  ? 'Setting up...' 
                  : !userInfo?.role 
                    ? 'Loading user info...'
                    : mode === 'register' 
                      ? 'Set Up Biometric Auth' 
                      : 'Sign In with Biometrics'
                }
              </button>
            )}

            {(step === 'error' || (step === 'ready' && !support.biometric)) && (
              <>
                <button
                  onClick={onFallback}
                  className="w-full py-3 border-2 border-gray-300 text-gray-700 rounded-xl font-semibold hover:bg-gray-50 transition-colors"
                >
                  Use Password Instead
                </button>
                
                {step === 'error' && (
                  <button
                    onClick={checkSupport}
                    className="w-full py-2 text-blue-600 hover:text-blue-800 font-medium transition-colors text-sm"
                  >
                    Try Again
                  </button>
                )}
              </>
            )}

            {step === 'success' && (
              <div className="text-center">
                <p className="text-green-600 text-sm font-medium">
                  Redirecting to dashboard...
                </p>
              </div>
            )}
          </div>

          {/* Device Info */}
          {step === 'ready' && (
            <div className="text-xs text-gray-500 space-y-1">
              <p>WebAuthn Support: ✅</p>
              <p>Platform Authenticator: {support.platform ? '✅' : '❌'}</p>
              <p>Biometric Available: {support.biometric ? '✅' : '❌'}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}