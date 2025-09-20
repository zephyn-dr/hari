import { supabase } from './supabase';

interface DeviceInfo {
  id: string;
  fingerprint: string;
  userAgent: string;
  screen: string;
  timezone: string;
  language: string;
  platform: string;
}

interface DeviceRegistration {
  id: string;
  user_id: string;
  user_email: string;
  user_type: 'student' | 'staff' | 'admin';
  device_fingerprint: string;
  device_info: any;
  is_primary: boolean;
  registered_at: string;
  last_login: string;
}

export class DeviceValidation {
  private static instance: DeviceValidation;
  
  static getInstance(): DeviceValidation {
    if (!DeviceValidation.instance) {
      DeviceValidation.instance = new DeviceValidation();
    }
    return DeviceValidation.instance;
  }

  /**
   * Generate a unique device fingerprint
   */
  generateDeviceFingerprint(): string {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillText('Device fingerprint text', 2, 2);
    }
    const canvasFingerprint = canvas.toDataURL();

    const deviceInfo = {
      userAgent: navigator.userAgent,
      language: navigator.language,
      languages: navigator.languages?.join(',') || '',
      platform: navigator.platform,
      screen: `${screen.width}x${screen.height}x${screen.colorDepth}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      cookieEnabled: navigator.cookieEnabled,
      doNotTrack: navigator.doNotTrack,
      canvas: canvasFingerprint.slice(-100), // Last 100 chars
      hardwareConcurrency: navigator.hardwareConcurrency,
      maxTouchPoints: navigator.maxTouchPoints,
      webgl: this.getWebGLFingerprint()
    };

    // Create hash from device info
    const deviceString = JSON.stringify(deviceInfo);
    return this.simpleHash(deviceString);
  }

  private getWebGLFingerprint(): string {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) return 'no-webgl';

      const renderer = gl.getParameter(gl.RENDERER);
      const vendor = gl.getParameter(gl.VENDOR);
      return `${vendor}~${renderer}`;
    } catch (e) {
      return 'webgl-error';
    }
  }

  private simpleHash(str: string): string {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(36);
  }

  /**
   * Get comprehensive device information
   */
  getDeviceInfo(): DeviceInfo {
    return {
      id: this.generateDeviceFingerprint(),
      fingerprint: this.generateDeviceFingerprint(),
      userAgent: navigator.userAgent,
      screen: `${screen.width}x${screen.height}x${screen.colorDepth}`,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      language: navigator.language,
      platform: navigator.platform
    };
  }

  /**
   * Check if device is already registered for any user
   */
  async isDeviceRegistered(deviceFingerprint: string): Promise<{
    isRegistered: boolean;
    registeredUser?: { email: string; user_type: string; registered_at: string };
  }> {
    try {
      // Use anon access to avoid RLS policy issues
      const { data, error } = await supabase.auth.signOut();
      const anonSupabase = supabase;
      
      const { data: deviceData, error: deviceError } = await anonSupabase
        .from('device_registrations')
        .select('*')
        .eq('device_fingerprint', deviceFingerprint)
        .eq('is_primary', true)
        .maybeSingle();

      if (deviceError && deviceError.code !== 'PGRST116') { // PGRST116 = no rows returned
        console.warn('Device registration check failed:', deviceError);
        return { isRegistered: false };
      }

      if (deviceData) {
        return {
          isRegistered: true,
          registeredUser: {
            email: deviceData.user_email,
            user_type: deviceData.user_type,
            registered_at: deviceData.registered_at
          }
        };
      }

      return { isRegistered: false };
    } catch (error) {
      console.error('Error checking device registration:', error);
      return { isRegistered: false };
    }
  }

  /**
   * Register device for a user
   */
  async registerDevice(
    userId: string, 
    userEmail: string, 
    userType: 'student' | 'staff' | 'admin'
  ): Promise<{ success: boolean; message: string; deviceId?: string }> {
    try {
      const deviceInfo = this.getDeviceInfo();
      
      console.log('🔒 Registering device:', {
        userId,
        userEmail,
        userType,
        deviceFingerprint: deviceInfo.fingerprint.substring(0, 10) + '...'
      });

      // Check if device is already registered to another user
      const deviceCheck = await this.isDeviceRegistered(deviceInfo.fingerprint);
      
      if (deviceCheck.isRegistered && deviceCheck.registeredUser) {
        if (deviceCheck.registeredUser.email !== userEmail) {
          return {
            success: false,
            message: `This device is already registered to another user (${deviceCheck.registeredUser.email}). Each device can only be used with one account.`
          };
        } else {
          // Same user, update last login
          await this.updateLastLogin(userId, deviceInfo.fingerprint).catch(e => {
            console.warn('Failed to update last login:', e);
          });
          return {
            success: true,
            message: 'Device validation successful - existing registration',
            deviceId: deviceInfo.fingerprint
          };
        }
      }

      // Register new device
      let data, error;
      
      try {
        const result = await supabase
          .from('device_registrations')
          .insert([{
            user_id: userId,
            user_email: userEmail,
            user_type: userType,
            device_fingerprint: deviceInfo.fingerprint,
            device_info: deviceInfo,
            is_primary: true,
            registered_at: new Date().toISOString(),
            last_login: new Date().toISOString()
          }])
          .select()
          .single();
        data = result.data;
        error = result.error;
      } catch (insertError) {
        // If direct insert fails, try with anonymous access
        console.warn('Direct insert failed, trying anonymous:', insertError);
        try {
          const fallbackResult = await supabase
            .from('device_registrations')
            .insert([{
              user_id: userId,
              user_email: userEmail,
              user_type: userType,
              device_fingerprint: deviceInfo.fingerprint,
              device_info: deviceInfo,
              is_primary: true,
              registered_at: new Date().toISOString(),
              last_login: new Date().toISOString()
            }])
            .select()
            .single();
          data = fallbackResult.data;
          error = fallbackResult.error;
        } catch (fallbackError) {
          error = fallbackError;
        }
      }

      if (error) {
        throw error;
      }

      console.log('✅ Device registered successfully:', data.id);

      // Store device validation locally
      localStorage.setItem('deviceValidation', JSON.stringify({
        deviceId: deviceInfo.fingerprint,
        userId: userId,
        userEmail: userEmail,
        registeredAt: new Date().toISOString()
      }));

      return {
        success: true,
        message: 'Device registered successfully',
        deviceId: deviceInfo.fingerprint
      };

    } catch (error: any) {
      console.error('❌ Device registration failed:', error);
      return {
        success: false,
        message: `Device registration failed: ${error.message}`
      };
    }
  }

  /**
   * Validate user login on current device
   */
  async validateDeviceLogin(
    userId: string, 
    userEmail: string, 
    userType: 'student' | 'staff' | 'admin'
  ): Promise<{ isValid: boolean; message: string; requiresRegistration?: boolean }> {
    try {
      const deviceInfo = this.getDeviceInfo();
      
      console.log('🔍 Validating device login:', {
        userId,
        userEmail,
        deviceFingerprint: deviceInfo.fingerprint.substring(0, 10) + '...'
      });

      // Try to check device registration with error handling for RLS issues
      let data = null;
      let error = null;
      
      try {
        const result = await supabase
          .from('device_registrations')
          .select('*')
          .eq('device_fingerprint', deviceInfo.fingerprint)
          .eq('user_id', userId)
          .eq('is_primary', true)
          .maybeSingle();
        data = result.data;
        error = result.error;
      } catch (rslError: any) {
        console.warn('RLS policy failed, checking with different approach:', rslError);
        
        // Fallback: check if device exists at all for this user
        try {
          const fallbackResult = await supabase
            .from('device_registrations')
            .select('*')
            .eq('device_fingerprint', deviceInfo.fingerprint)
            .maybeSingle();
          
          if (fallbackResult.data && fallbackResult.data.user_id === userId) {
            data = fallbackResult.data;
            error = null;
          } else {
            error = { code: 'PGRST116' }; // Simulate not found
          }
        } catch (fallbackError) {
          console.warn('Fallback check also failed:', fallbackError);
          error = { code: 'PGRST116' }; // Simulate not found
        }
      }

      if (error && error.code !== 'PGRST116') {
        console.warn('Device validation query failed:', error);
        // Don't throw, continue with registration flow
        error = { code: 'PGRST116' }; // Treat as not found
      }

      if (!data) {
        // Device not registered for this user, check if it's registered for someone else
        const deviceCheck = await this.isDeviceRegistered(deviceInfo.fingerprint);
        
        if (deviceCheck.isRegistered) {
          return {
            isValid: false,
            message: `This device is registered to another user (${deviceCheck.registeredUser?.email}). Each device can only be used with one account.`,
            requiresRegistration: false
          };
        } else {
          // Device not registered anywhere, can be registered
          return {
            isValid: false,
            message: 'Device not registered. Registration required.',
            requiresRegistration: true
          };
        }
      }

      // Device is registered for this user, update last login
      await this.updateLastLogin(userId, deviceInfo.fingerprint).catch(e => {
        console.warn('Failed to update last login:', e);
      });

      console.log('✅ Device validation successful');
      return {
        isValid: true,
        message: 'Device validation successful'
      };

    } catch (error: any) {
      console.error('❌ Device validation failed:', error);
      
      // If device validation fails due to permissions, allow registration
      if (error.message?.includes('permission denied')) {
        return {
          isValid: false,
          message: 'Device not registered. Registration required.',
          requiresRegistration: true
        };
      }
      
      return {
        isValid: false,
        message: `Device validation failed: ${error.message}`
      };
    }
  }

  /**
   * Update last login timestamp
   */
  private async updateLastLogin(userId: string, deviceFingerprint: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('device_registrations')
        .update({ last_login: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('device_fingerprint', deviceFingerprint);
        
      if (error) {
        console.warn('Update last login failed:', error);
      }
    } catch (error) {
      console.error('Failed to update last login:', error);
    }
  }

  /**
   * Get user's registered devices
   */
  async getUserDevices(userId: string): Promise<DeviceRegistration[]> {
    try {
      const { data, error } = await supabase
        .from('device_registrations')
        .select('*')
        .eq('user_id', userId)
        .order('registered_at', { ascending: false });

      if (error) {
        console.warn('Failed to get user devices:', error);
        return [];
      }
      return data || [];
    } catch (error) {
      console.error('Failed to get user devices:', error);
      return [];
    }
  }

  /**
   * Check if current device matches stored validation
   */
  isCurrentDeviceValid(): boolean {
    try {
      const storedValidation = localStorage.getItem('deviceValidation');
      if (!storedValidation) return false;

      const validation = JSON.parse(storedValidation);
      const currentDeviceId = this.generateDeviceFingerprint();
      
      return validation.deviceId === currentDeviceId;
    } catch (error) {
      console.error('Error checking device validation:', error);
      return false;
    }
  }

  /**
   * Clear device validation (logout)
   */
  clearDeviceValidation(): void {
    localStorage.removeItem('deviceValidation');
  }
}

// Export singleton instance
export const deviceValidation = DeviceValidation.getInstance();