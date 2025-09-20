import { supabase } from './supabase';

// WebAuthn Configuration
const WEBAUTHN_CONFIG = {
  rpName: 'ZENIX Attendance System',
  rpId: window.location.hostname,
  userVerification: 'preferred' as UserVerificationRequirement,
  authenticatorSelection: {
    authenticatorAttachment: 'platform' as AuthenticatorAttachment,
    userVerification: 'preferred' as UserVerificationRequirement,
    requireResidentKey: false,
  },
  timeout: 60000,
};

// Utility functions for base64url encoding/decoding
function base64urlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

function base64urlDecode(str: string): ArrayBuffer {
  const padding = '='.repeat((4 - (str.length % 4)) % 4);
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/') + padding;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

// Convert ArrayBuffer to base64url string for storage
function bufferToBase64url(buffer: ArrayBuffer): string {
  return base64urlEncode(buffer);
}

// Convert base64url string back to ArrayBuffer
function base64urlToBuffer(str: string): ArrayBuffer {
  return base64urlDecode(str);
}

// Generate random challenge
function generateChallenge(): ArrayBuffer {
  return crypto.getRandomValues(new Uint8Array(32));
}

// Check WebAuthn support and available authenticators
export async function checkWebAuthnSupport() {
  try {
    const support = {
      webauthn: false,
      platform: false,
      biometric: false,
      methods: [] as string[],
    };

    // Check basic WebAuthn support
    if (!window.PublicKeyCredential) {
      return support;
    }

    support.webauthn = true;

    // Check platform authenticator availability (biometric)
    if (PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) {
      support.platform = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      support.biometric = support.platform;
    }

    // Detect specific biometric methods based on user agent
    const userAgent = navigator.userAgent.toLowerCase();
    
    if (userAgent.includes('windows nt')) {
      if (support.platform) support.methods.push('Windows Hello');
    } else if (userAgent.includes('mac os x') || userAgent.includes('iphone') || userAgent.includes('ipad')) {
      if (support.platform) support.methods.push('Touch ID', 'Face ID');
    } else if (userAgent.includes('android')) {
      if (support.platform) support.methods.push('Fingerprint', 'Face Unlock');
    } else if (support.platform) {
      support.methods.push('Platform Authenticator');
    }

    // Check for cross-platform authenticators
    if (support.webauthn && !support.platform) {
      support.methods.push('Security Key');
    }

    console.log('🔐 WebAuthn Support Check:', support);
    return support;

  } catch (error) {
    console.error('❌ WebAuthn support check failed:', error);
    return {
      webauthn: false,
      platform: false,
      biometric: false,
      methods: [],
    };
  }
}

// Register WebAuthn credential for a user
export async function registerWebAuthnCredential(userId: string, username: string, displayName: string, userType: 'student' | 'staff') {
  try {
    console.log('🔐 Starting WebAuthn registration for:', { userId, username, displayName });

    // Check if WebAuthn is supported
    if (!window.PublicKeyCredential) {
      throw new Error('WebAuthn is not supported on this device');
    }

    // Generate registration options
    const challenge = generateChallenge();
    const userIdBuffer = new TextEncoder().encode(userId);

    const publicKeyCredentialCreationOptions: PublicKeyCredentialCreationOptions = {
      challenge,
      rp: {
        name: WEBAUTHN_CONFIG.rpName,
        id: WEBAUTHN_CONFIG.rpId,
      },
      user: {
        id: userIdBuffer,
        name: username,
        displayName: displayName,
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' },   // ES256
        { alg: -257, type: 'public-key' }, // RS256
      ],
      authenticatorSelection: WEBAUTHN_CONFIG.authenticatorSelection,
      timeout: WEBAUTHN_CONFIG.timeout,
      attestation: 'none',
    };

    console.log('📋 Registration options:', publicKeyCredentialCreationOptions);

    // Create credential
    const credential = await navigator.credentials.create({
      publicKey: publicKeyCredentialCreationOptions,
    }) as PublicKeyCredential;

    if (!credential) {
      throw new Error('Failed to create WebAuthn credential');
    }

    const response = credential.response as AuthenticatorAttestationResponse;

    // Prepare credential data for storage
    const credentialData = {
      user_id: userId,
      user_type: userType,
      credential_id: bufferToBase64url(credential.rawId),
      public_key: bufferToBase64url(response.getPublicKey()!),
      attestation_object: bufferToBase64url(response.attestationObject),
      client_data_json: bufferToBase64url(response.clientDataJSON),
      counter: 0,
    };

    console.log('💾 Storing WebAuthn credential in database...');
    const { error } = await supabase
      .from('webauthn_credentials')
      .insert([credentialData]);

    if (error) {
      console.error('❌ Database storage failed:', error);
      throw new Error(`Failed to store WebAuthn credential: ${error.message}`);
    }

    console.log('✅ WebAuthn credential registered successfully');

    // Also store in faces table for biometric tracking
    try {
      const faceData = {
        user_id: userId,
        user_type: userType,
        embedding: JSON.stringify({
          credential_id: credentialData.credential_id,
          method: 'webauthn',
          registered_at: new Date().toISOString()
        }),
        confidence: 95
      };

      if (userType === 'student') {
        faceData.student_id = userId;
        faceData.staff_id = null;
      } else {
        faceData.staff_id = userId;
        faceData.student_id = null;
      }

      const { error: faceError } = await supabase
        .from('faces')
        .insert([faceData]);

      if (faceError) {
        console.warn('⚠️ Failed to store face data:', faceError);
      } else {
        console.log('✅ Face data stored successfully');
      }
    } catch (faceError) {
      console.warn('⚠️ Face data storage failed:', faceError);
    }

    return {
      success: true,
      credentialId: credentialData.credential_id,
      authenticatorData: {
        counter: 0,
        method: 'webauthn',
        registered_at: new Date().toISOString()
      },
    };

  } catch (error: any) {
    console.error('❌ WebAuthn registration failed:', error);
    
    let userMessage = 'Biometric registration failed. ';
    
    if (error.name === 'NotSupportedError') {
      userMessage += 'This device does not support biometric authentication.';
    } else if (error.name === 'NotAllowedError') {
      userMessage += 'Biometric authentication was cancelled or denied.';
    } else if (error.name === 'InvalidStateError') {
      userMessage += 'This device is already registered for biometric authentication.';
    } else if (error.name === 'ConstraintError') {
      userMessage += 'The device does not meet the security requirements.';
    } else {
      userMessage += error.message || 'Please try again or use password login.';
    }

    return {
      success: false,
      error: userMessage,
      technicalError: error.message,
    };
  }
}

// Authenticate with WebAuthn
export async function authenticateWebAuthn(userId?: string, email?: string) {
  try {
    console.log('🔐 Starting WebAuthn authentication for:', { userId, email });

    // Check if WebAuthn is supported
    if (!window.PublicKeyCredential) {
      throw new Error('WebAuthn is not supported on this device');
    }

    // Get stored credentials for this user or all credentials if no user specified
    let credentialsQuery = supabase.from('webauthn_credentials').select('*');
    
    if (userId) {
      credentialsQuery = credentialsQuery.eq('user_id', userId);
    }

    const { data: credentials, error } = await credentialsQuery;

    if (error) {
      console.error('❌ Failed to fetch credentials:', error);
      throw new Error(`Failed to fetch credentials: ${error.message}`);
    }

    if (!credentials || credentials.length === 0) {
      throw new Error('No WebAuthn credentials found. Please register biometric authentication first.');
    }

    console.log(`📋 Found ${credentials.length} credentials for authentication`);

    // Generate authentication options
    const challenge = generateChallenge();
    const allowCredentials = credentials.map(cred => ({
      id: base64urlToBuffer(cred.credential_id),
      type: 'public-key' as const,
      transports: ['internal', 'hybrid'] as AuthenticatorTransport[],
    }));

    const publicKeyCredentialRequestOptions: PublicKeyCredentialRequestOptions = {
      challenge,
      allowCredentials,
      userVerification: WEBAUTHN_CONFIG.userVerification,
      timeout: WEBAUTHN_CONFIG.timeout,
    };

    console.log('📋 Authentication options:', publicKeyCredentialRequestOptions);

    // Get credential
    const credential = await navigator.credentials.get({
      publicKey: publicKeyCredentialRequestOptions,
    }) as PublicKeyCredential;

    if (!credential) {
      throw new Error('WebAuthn authentication failed');
    }

    const response = credential.response as AuthenticatorAssertionResponse;
    const credentialId = bufferToBase64url(credential.rawId);

    // Find the matching stored credential
    const matchingCredential = credentials.find(cred => cred.credential_id === credentialId);

    if (!matchingCredential) {
      throw new Error('Credential not found in database');
    }

    // Update counter (basic replay attack protection)
    console.log('🔄 Updating credential usage...');
    const { error: updateError } = await supabase
      .from('webauthn_credentials')
      .update({
        counter: matchingCredential.counter + 1,
        last_used: new Date().toISOString(),
      })
      .eq('credential_id', credentialId);

    if (updateError) {
      console.warn('⚠️ Failed to update credential counter:', updateError);
    }

    console.log('✅ WebAuthn authentication successful');

    return {
      success: true,
      userId: matchingCredential.user_id,
      credentialId,
      userType: matchingCredential.user_type,
      authenticatorData: {
        signature: bufferToBase64url(response.signature),
        userHandle: response.userHandle ? bufferToBase64url(response.userHandle) : null,
        clientDataJSON: bufferToBase64url(response.clientDataJSON),
        authenticatorData: bufferToBase64url(response.authenticatorData),
      },
    };

  } catch (error: any) {
    console.error('❌ WebAuthn authentication failed:', error);

    let userMessage = 'Biometric authentication failed. ';
    
    if (error.name === 'NotSupportedError') {
      userMessage += 'This device does not support biometric authentication.';
    } else if (error.name === 'NotAllowedError') {
      userMessage += 'Biometric authentication was cancelled or timed out.';
    } else if (error.name === 'InvalidStateError') {
      userMessage += 'No biometric credentials found for this account.';
    } else {
      userMessage += error.message || 'Please try again or use password login.';
    }

    return {
      success: false,
      error: userMessage,
      technicalError: error.message,
    };
  }
}

// Get user's WebAuthn credentials
export async function getUserWebAuthnCredentials(userId: string) {
  try {
    const { data, error } = await supabase
      .from('webauthn_credentials')
      .select('credential_id, created_at, last_used, counter')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    return {
      success: true,
      credentials: data || [],
    };

  } catch (error: any) {
    console.error('❌ Failed to fetch user credentials:', error);
    return {
      success: false,
      error: error.message,
      credentials: [],
    };
  }
}

// Remove a WebAuthn credential
export async function removeWebAuthnCredential(userId: string, credentialId: string) {
  try {
    const { error } = await supabase
      .from('webauthn_credentials')
      .delete()
      .eq('user_id', userId)
      .eq('credential_id', credentialId);

    if (error) {
      throw error;
    }

    console.log('✅ WebAuthn credential removed successfully');
    return { success: true };

  } catch (error: any) {
    console.error('❌ Failed to remove WebAuthn credential:', error);
    return {
      success: false,
      error: error.message,
    };
  }
}

// Enhanced biometric authentication with device detection
export async function authenticateWithBiometrics(userInfo: { id: string; email: string; name: string; role: string }) {
  try {
    console.log('🔐 Starting enhanced biometric authentication for:', userInfo.name);

    // Check device capabilities
    const support = await checkWebAuthnSupport();
    
    if (!support.webauthn) {
      return {
        success: false,
        error: 'WebAuthn not supported on this device',
        fallback: 'password',
      };
    }

    // Try WebAuthn authentication
    const authResult = await authenticateWebAuthn(userInfo.id, userInfo.email);

    if (authResult.success) {
      console.log('✅ Biometric authentication successful, updating user session...');
      
      // Store authentication success in localStorage
      localStorage.setItem('biometricAuth', JSON.stringify({
        userId: userInfo.id,
        email: userInfo.email,
        authenticatedAt: new Date().toISOString(),
        method: support.methods[0] || 'biometric',
        credentialId: authResult.credentialId
      }));

      return {
        success: true,
        method: 'biometric',
        availableMethods: support.methods,
        credentialId: authResult.credentialId,
        userId: authResult.userId,
      };
    } else {
      return {
        success: false,
        error: authResult.error,
        fallback: 'password',
        availableMethods: support.methods,
      };
    }

  } catch (error: any) {
    console.error('❌ Enhanced biometric authentication failed:', error);
    return {
      success: false,
      error: error.message,
      fallback: 'password',
    };
  }
}

// Register biometric authentication for user
export async function registerBiometricAuth(userInfo: { id: string; email: string; name: string; role: string }) {
  try {
    console.log('🔐 Registering biometric authentication for:', userInfo.name);

    // Check device capabilities
    const support = await checkWebAuthnSupport();
    
    if (!support.biometric) {
      return {
        success: false,
        error: 'Biometric authentication not available on this device',
        fallback: 'password',
        capabilities: support,
      };
    }

    // Validate user role
    if (!['student', 'staff'].includes(userInfo.role)) {
      return {
        success: false,
        error: 'Invalid user role for biometric registration',
        fallback: 'password',
      };
    }

    // Register WebAuthn credential
    const regResult = await registerWebAuthnCredential(
      userInfo.id,
      userInfo.email,
      userInfo.name,
      userInfo.role as 'student' | 'staff'
    );

    if (regResult.success) {
      console.log('✅ Biometric registration successful');
      
      // Update user's face_registered status
      try {
        const tableName = userInfo.role === 'student' ? 'students' : 'staff';
        const { error: updateError } = await supabase
          .from(tableName)
          .update({ 
            face_registered: true,
            updated_at: new Date().toISOString()
          })
          .eq('id', userInfo.id);

        if (updateError) {
          console.warn('⚠️ Failed to update face_registered status:', updateError);
        } else {
          console.log('✅ User face_registered status updated');
        }
      } catch (updateError) {
        console.warn('⚠️ Failed to update user status:', updateError);
      }

      return {
        success: true,
        method: 'biometric',
        availableMethods: support.methods,
        credentialId: regResult.credentialId,
        message: `Biometric authentication registered successfully! Available methods: ${support.methods.join(', ')}`,
      };
    } else {
      return {
        success: false,
        error: regResult.error,
        technicalError: regResult.technicalError,
        fallback: 'password',
      };
    }

  } catch (error: any) {
    console.error('❌ Biometric registration failed:', error);
    return {
      success: false,
      error: error.message,
      fallback: 'password',
    };
  }
}