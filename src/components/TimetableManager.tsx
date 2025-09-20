import { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Clock, User, MapPin, QrCode } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Timetable {
  id: string;
  staff_id: string;
  subject: string;
  class_time: string;
  duration: string;
  staff_name: string;
  classroom_no: string;
  qr_enabled: boolean;
  qr_code?: string;
}

interface Staff {
  id: string;
  name: string;
  employee_id: string;
  email: string;
}

export function TimetableManager() {
  const [timetables, setTimetables] = useState<Timetable[]>([]);
  const [currentStaff, setCurrentStaff] = useState<Staff | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [formData, setFormData] = useState({
    subject: '',
    class_time: '',
    duration: '1 hour',
    staff_name: '',
    classroom_no: '',
    qr_enabled: false,
    year: 1,
  });

  useEffect(() => {
    loadCurrentStaff();
  }, []);

  useEffect(() => {
    if (currentStaff) {
      loadStaffTimetables();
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
        setFormData(prev => ({ 
          ...prev, 
          staff_name: data.name,
          year: data.year_handling || 1
        }));
      }
    } catch (error) {
      console.error('Failed to load current staff:', error);
    }
  };

  const loadStaffTimetables = async () => {
    if (!currentStaff) return;

    try {
      const { data, error } = await supabase
        .from('timetables')
        .select('*')
        .eq('staff_id', currentStaff.id)
        .order('class_time', { ascending: true });

      if (!error) {
        setTimetables(data || []);
      }
    } catch (error) {
      console.error('Failed to load timetables:', error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.subject || !formData.class_time || !formData.staff_name || !formData.classroom_no) {
      alert('Please fill in all required fields');
      return;
    }

    if (!currentStaff) {
      alert('Staff information not found. Please try logging in again.');
      return;
    }

    setLoading(true);

    try {
      const timetableData = {
        ...formData,
        staff_id: currentStaff.id,
        staff_name: currentStaff.name, // Ensure staff name is current user's name
        year: currentStaff.year_handling || 1, // Set year based on staff's handling year
      };

      if (editingId) {
        // Update existing timetable
        const { error } = await supabase
          .from('timetables')
          .update(timetableData)
          .eq('id', editingId)
          .eq('staff_id', currentStaff.id); // Ensure staff can only edit their own

        if (error) throw error;
        alert('Timetable updated successfully!');
      } else {
        // Create new timetable
        const { error } = await supabase
          .from('timetables')
          .insert([timetableData]);

        if (error) throw error;
        alert('Timetable created successfully!' + 
              (formData.qr_enabled ? ' QR Code is now available for ALL students.' : ''));
      }

      resetForm();
      loadStaffTimetables();
    } catch (error: any) {
      console.error('Failed to save timetable:', error);
      alert(`Failed to save timetable: ${error.message}`);
    }

    setLoading(false);
  };

  const handleEdit = (timetable: Timetable) => {
    setFormData({
      subject: timetable.subject,
      class_time: timetable.class_time,
      duration: timetable.duration,
      staff_name: timetable.staff_name,
      classroom_no: timetable.classroom_no,
      qr_enabled: timetable.qr_enabled,
    });
    setEditingId(timetable.id);
    setShowForm(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this timetable entry?')) return;

    if (!currentStaff) return;

    try {
      const { error } = await supabase
        .from('timetables')
        .delete()
        .eq('id', id)
        .eq('staff_id', currentStaff.id); // Ensure staff can only delete their own

      if (error) throw error;
      
      alert('Timetable deleted successfully!');
      loadStaffTimetables();
    } catch (error: any) {
      console.error('Failed to delete timetable:', error);
      alert(`Failed to delete timetable: ${error.message}`);
    }
  };

  const toggleQRCode = async (id: string, currentStatus: boolean) => {
    if (!currentStaff) return;

    try {
      const { error } = await supabase
        .from('timetables')
        .update({ qr_enabled: !currentStatus })
        .eq('id', id)
        .eq('staff_id', currentStaff.id); // Ensure staff can only modify their own

      if (error) throw error;
      
      loadStaffTimetables();
      alert(`QR Code ${!currentStatus ? 'enabled for ALL students' : 'disabled'} successfully!`);
    } catch (error: any) {
      console.error('Failed to toggle QR code:', error);
      alert(`Failed to toggle QR code: ${error.message}`);
    }
  };

  const resetForm = () => {
    setFormData({
      subject: '',
      class_time: '',
      duration: '1 hour',
      staff_name: currentStaff?.name || '',
      classroom_no: '',
      qr_enabled: false,
    });
    setEditingId(null);
    setShowForm(false);
  };

  const formatTime = (timeString: string) => {
    return new Date(`2000-01-01T${timeString}`).toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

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
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-2xl font-bold text-gray-900">My Timetable Management</h3>
          <p className="text-gray-600">
            Staff: {currentStaff.name} ({currentStaff.employee_id}) • 
            <strong>QR Code Access:</strong> When you enable QR Code for a timetable, it becomes available to all {getYearText(currentStaff?.year_handling || 1)} students in your class.
          </p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          <Plus className="w-5 h-5 mr-2" />
          Add Timetable
        </button>
      </div>

      {/* Important Note */}
      <div className="bg-blue-50 border-l-4 border-blue-400 p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <QrCode className="h-5 w-5 text-blue-400" />
          </div>
          <div className="ml-3">
            <p className="text-sm text-blue-700">
              <strong>QR Code Access:</strong> When you enable QR Code for a timetable, it becomes available to ALL students in the system, not just individual students.
            </p>
          </div>
        </div>
      </div>

      {/* Timetable Form */}
      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-200">
            <h4 className="text-xl font-bold mb-4">
              {editingId ? 'Edit' : 'Add'} Timetable Entry
            </h4>
            
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  value={formData.subject}
                  onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="e.g. Computer Science Fundamentals"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Class Time *
                </label>
                <input
                  type="time"
                  value={formData.class_time}
                  onChange={(e) => setFormData({ ...formData, class_time: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Duration
                </label>
                <select
                  value={formData.duration}
                  onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="30 minutes">30 minutes</option>
                  <option value="1 hour">1 hour</option>
                  <option value="1.5 hours">1.5 hours</option>
                  <option value="2 hours">2 hours</option>
                  <option value="3 hours">3 hours</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Staff Name
                </label>
                <input
                  type="text"
                  value={currentStaff.name}
                  readOnly
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 bg-gray-100 text-gray-600"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Classroom Number *
                </label>
                <input
                  type="text"
                  value={formData.classroom_no}
                  onChange={(e) => setFormData({ ...formData, classroom_no: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="e.g. CS-101"
                  required
                />
              </div>

              <div className="flex items-center">
                <input
                  type="checkbox"
                  id="qr_enabled"
                  checked={formData.qr_enabled}
                  onChange={(e) => setFormData({ ...formData, qr_enabled: e.target.checked })}
                  className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                />
                <label htmlFor="qr_enabled" className="ml-2 text-sm text-gray-700">
                  Enable QR Code for ALL students
                </label>
              </div>

              <div className="flex space-x-3 pt-4">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white py-2 rounded-lg font-semibold transition-colors"
                >
                  {loading ? 'Saving...' : editingId ? 'Update' : 'Add'} Timetable
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 border border-gray-300 text-gray-700 py-2 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Timetables List */}
      <div className="grid gap-4">
        {timetables.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-gray-500">No timetable entries found for {currentStaff.name}</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-2 text-blue-600 hover:text-blue-800 font-medium"
            >
              Add your first timetable entry
            </button>
          </div>
        ) : (
          timetables.map((timetable) => (
            <div key={timetable.id} className="bg-white rounded-xl p-6 shadow-sm border">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h4 className="text-lg font-semibold text-gray-900">
                    {timetable.subject}
                  </h4>
                  <p className="text-sm text-gray-600">
                    Available to all {getYearText(currentStaff?.year_handling || 1)} students
                  </p>
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={() => handleEdit(timetable)}
                    className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(timetable.id)}
                    className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 mb-4">
                <div className="flex items-center text-gray-600">
                  <Clock className="w-4 h-4 mr-2" />
                  <span className="text-sm">
                    {formatTime(timetable.class_time)} ({timetable.duration})
                  </span>
                </div>
                <div className="flex items-center text-gray-600">
                  <User className="w-4 h-4 mr-2" />
                  <span className="text-sm">{timetable.staff_name}</span>
                </div>
                <div className="flex items-center text-gray-600">
                  <MapPin className="w-4 h-4 mr-2" />
                  <span className="text-sm">{timetable.classroom_no}</span>
                </div>
                <div className="flex items-center">
                  <QrCode className="w-4 h-4 mr-2 text-gray-600" />
                  <button
                    onClick={() => toggleQRCode(timetable.id, timetable.qr_enabled)}
                    className={`text-sm font-medium px-2 py-1 rounded-full ${
                      timetable.qr_enabled
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {timetable.qr_enabled ? 'QR Enabled' : 'QR Disabled'}
                  </button>
                </div>
              </div>

              {timetable.qr_enabled && timetable.qr_code && (
                <div className="mt-4 p-3 bg-green-50 rounded-lg">
                  <p className="text-sm text-green-800">
                    <strong>✅ QR Available for {getYearText(currentStaff?.year_handling || 1)} Students:</strong> {timetable.qr_code}
                  </p>
                </div>
              )}
            </div>
          ))
        )}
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