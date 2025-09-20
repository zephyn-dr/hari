import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

interface DatabaseStatusProps {
  className?: string;
}

export function DatabaseStatus({ className = '' }: DatabaseStatusProps) {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [error, setError] = useState<string>('');
  const [stats, setStats] = useState({ students: 0, staff: 0, admins: 0 });

  useEffect(() => {
    checkDatabaseConnection();
  }, []);

  const checkDatabaseConnection = async () => {
    try {
      // Check if we have valid credentials first
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      
      if (!supabaseUrl || !supabaseAnonKey || 
          supabaseUrl === 'your_supabase_url' || 
          supabaseAnonKey === 'your_supabase_anon_key' ||
          supabaseUrl.includes('your-project') ||
          supabaseAnonKey.includes('your-anon-key')) {
        setStatus('error');
        setError('Missing or invalid Supabase credentials in .env file');
        return;
      }
      
      console.log('🔄 Testing database connection...');
      
      // Test basic connection
      const { data, error: connectionError } = await supabase
        .from('students')
        .select('id')
        .limit(1);

      if (connectionError) {
        console.error('❌ Database connection failed:', connectionError);
        setStatus('error');
        setError(connectionError.message);
        return;
      }

      // Get quick stats
      const [studentsResult, staffResult, adminsResult] = await Promise.all([
        supabase.from('students').select('*', { count: 'exact', head: true }),
        supabase.from('staff').select('*', { count: 'exact', head: true }),
        supabase.from('admin_users').select('*', { count: 'exact', head: true })
      ]);

      setStats({
        students: studentsResult.count || 0,
        staff: staffResult.count || 0,
        admins: adminsResult.count || 0
      });

      setStatus('connected');
      console.log('✅ Database connected successfully');
      
    } catch (err: any) {
      console.error('❌ Database connection error:', err);
      setStatus('error');
      setError(err.message || 'Connection failed');
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'connected':
        return 'bg-green-100 text-green-800 border-green-200';
      case 'error':
        return 'bg-red-100 text-red-800 border-red-200';
      default:
        return 'bg-yellow-100 text-yellow-800 border-yellow-200';
    }
  };

  const getStatusIcon = () => {
    switch (status) {
      case 'connected':
        return '✅';
      case 'error':
        return '❌';
      default:
        return '🔄';
    }
  };

  const getStatusText = () => {
    switch (status) {
      case 'connected':
        return `Database Connected - ${stats.students} Students, ${stats.staff} Staff, ${stats.admins} Admins`;
      case 'error':
        return `Database Error: ${error}`;
      default:
        return 'Connecting to database...';
    }
  };

  return (
    <div className={`card-3d p-4 ${getStatusColor()} ${className}`}>
      <div className="flex items-center">
        <span className="mr-2 text-lg">{getStatusIcon()}</span>
        <span className="text-sm font-medium">{getStatusText()}</span>
      </div>
      
      {status === 'error' && (
        <div className="mt-2 text-xs">
          <p className="font-medium">Possible fixes:</p>
          <ul className="list-disc list-inside space-y-1">
            <li>Add VITE_SUPABASE_URL to Netlify environment variables</li>
            <li>Add VITE_SUPABASE_ANON_KEY to Netlify environment variables</li>
            <li>Check Supabase project is active</li>
          </ul>
        </div>
      )}
    </div>
  );
}