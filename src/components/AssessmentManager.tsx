import { useState, useEffect } from 'react';
import { Plus, Edit2, Trash2, Play, Pause, Users, FileText, Clock, BarChart3 } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Assessment {
  id: string;
  title: string;
  description?: string;
  duration_minutes: number;
  is_active: boolean;
  start_time?: string;
  end_time?: string;
  staff_id: string;
  created_at: string;
  assessment_type: string;
  allow_retakes: boolean;
  questions_count?: number;
}

interface Staff {
  id: string;
  name: string;
  employee_id: string;
  email: string;
}

interface Question {
  id?: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: 'A' | 'B' | 'C' | 'D';
  points: number;
}

interface AssessmentManagerProps {
  pendingAIAssessment?: any;
}

export function AssessmentManager({ pendingAIAssessment }: AssessmentManagerProps = {}) {
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [currentStaff, setCurrentStaff] = useState<Staff | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showQuestions, setShowQuestions] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>('');

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    duration_minutes: 15,
    assessment_type: 'test' as const,
    allow_retakes: false,
  });

  const [questions, setQuestions] = useState<Question[]>([
    {
      question_text: '',
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_answer: 'A' as const,
      points: 1,
    }
  ]);

  useEffect(() => {
    loadCurrentStaff();
  }, []);

  useEffect(() => {
    if (currentStaff) {
      loadAssessments();
      setupRealtimeSubscription();
    }
  }, [currentStaff]);

  // Handle AI-generated assessment
  useEffect(() => {
    if (pendingAIAssessment) {
      console.log('📥 Processing AI-generated assessment:', pendingAIAssessment);
      
      // Pre-fill form with AI suggestion
      setFormData({
        title: pendingAIAssessment.title,
        description: pendingAIAssessment.description,
        duration_minutes: pendingAIAssessment.duration_minutes,
        assessment_type: pendingAIAssessment.assessment_type as any,
        allow_retakes: false,
      });
      
      // Set AI-generated questions
      setQuestions(pendingAIAssessment.questions || []);
      
      // Show form for review and editing
      setShowForm(true);
    }
  }, [pendingAIAssessment]);
  const setupRealtimeSubscription = () => {
    if (!currentStaff) return;

    console.log('📡 Setting up real-time subscription for assessments');
    
    const subscription = supabase
      .channel('assessments-channel')
      .on('postgres_changes', 
        { 
          event: '*', 
          schema: 'public', 
          table: 'assessments'
        },
        (payload) => {
          console.log('📊 Assessment changed:', payload.eventType, payload.new || payload.old);
          loadAssessments(); // Reload assessments when changes occur
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(subscription);
    };
  };

  const loadCurrentStaff = async () => {
    try {
      const userEmail = localStorage.getItem('userEmail');
      if (!userEmail) {
        setError('Staff email not found. Please login again.');
        return;
      }

      console.log('👤 Loading staff info for:', userEmail);
      
      const { data, error } = await supabase
        .from('staff')
        .select('*')
        .eq('email', userEmail)
        .eq('is_active', true)
        .single();

      if (error) {
        console.error('❌ Staff lookup error:', error);
        setError('Failed to load staff information. Please try logging in again.');
        return;
      }

      if (!data) {
        setError('Staff not found. Please contact admin.');
        return;
      }

      setCurrentStaff(data);
      console.log('✅ Current staff loaded:', data.name);
    } catch (error) {
      console.error('❌ Failed to load current staff:', error);
      setError('Failed to connect to database.');
    }
  };

  const loadAssessments = async () => {
    if (!currentStaff) return;

    try {
      console.log('📚 Loading assessments for staff:', currentStaff.name);
      
      const { data, error } = await supabase
        .from('assessments')
        .select(`
          *,
          staff(name, employee_id)
        `)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('❌ Failed to load assessments:', error);
        setError('Failed to load assessments.');
        return;
      }

      // Separate own assessments and others' assessments
      const ownAssessments = data?.filter(a => a.staff_id === currentStaff.id) || [];
      const othersAssessments = data?.filter(a => a.staff_id !== currentStaff.id && a.is_active) || [];
      
      // Combine with own assessments first
      const allAssessments = [...ownAssessments, ...othersAssessments];
      
      setAssessments(allAssessments);
      console.log(`✅ Loaded ${allAssessments.length} assessments (${ownAssessments.length} own, ${othersAssessments.length} from others)`);
      setError('');
    } catch (error: any) {
      console.error('❌ Failed to load assessments:', error);
      setError(`Network error: ${error.message}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.title.trim()) {
      alert('Please enter assessment title');
      return;
    }

    if (questions.some(q => !q.question_text.trim() || !q.option_a.trim() || !q.option_b.trim() || !q.option_c.trim() || !q.option_d.trim())) {
      alert('Please fill in all question fields');
      return;
    }

    if (!currentStaff) {
      alert('Staff information not found. Please try logging in again.');
      return;
    }

    setLoading(true);
    
    try {
      console.log('💾 Saving assessment:', formData.title);
      
      const assessmentData = {
        ...formData,
        staff_id: currentStaff.id,
      };

      let assessmentId;

      if (editingId) {
        // Update existing assessment
        const { error } = await supabase
          .from('assessments')
          .update(assessmentData)
          .eq('id', editingId)
          .eq('staff_id', currentStaff.id); // Ensure staff can only edit their own

        if (error) throw error;
        assessmentId = editingId;
        console.log('✅ Assessment updated:', formData.title);
      } else {
        // Create new assessment
        const { data, error } = await supabase
          .from('assessments')
          .insert([assessmentData])
          .select()
          .single();

        if (error) throw error;
        assessmentId = data.id;
        console.log('✅ Assessment created:', formData.title);
      }

      // Save questions
      if (assessmentId) {
        if (editingId) {
          // Delete existing questions first
          await supabase
            .from('assessment_questions')
            .delete()
            .eq('assessment_id', assessmentId);
        }

        // Insert new questions
        const questionsData = questions.map((q, index) => ({
          assessment_id: assessmentId,
          question_text: q.question_text.trim(),
          option_a: q.option_a.trim(),
          option_b: q.option_b.trim(),
          option_c: q.option_c.trim(),
          option_d: q.option_d.trim(),
          correct_answer: q.correct_answer,
          points: q.points,
          question_order: index + 1,
        }));

        const { error: questionsError } = await supabase
          .from('assessment_questions')
          .insert(questionsData);

        if (questionsError) throw questionsError;
        console.log(`✅ ${questions.length} questions saved`);
      }

      alert(`✅ Assessment ${editingId ? 'updated' : 'created'} successfully with ${questions.length} questions!`);
      resetForm();
      loadAssessments();
    } catch (error: any) {
      console.error('❌ Failed to save assessment:', error);
      alert(`Failed to save assessment: ${error.message}`);
    }
    
    setLoading(false);
  };

  const handleEdit = async (assessment: Assessment) => {
    if (assessment.staff_id !== currentStaff?.id) {
      alert('You can only edit your own assessments.');
      return;
    }

    console.log('✏️ Editing assessment:', assessment.title);
    
    setFormData({
      title: assessment.title,
      description: assessment.description || '',
      duration_minutes: assessment.duration_minutes,
      assessment_type: assessment.assessment_type as any,
      allow_retakes: assessment.allow_retakes,
    });

    // Load questions
    try {
      const { data: questionsData, error } = await supabase
        .from('assessment_questions')
        .select('*')
        .eq('assessment_id', assessment.id)
        .order('question_order', { ascending: true });

      if (!error && questionsData) {
        setQuestions(questionsData.map(q => ({
          id: q.id,
          question_text: q.question_text,
          option_a: q.option_a,
          option_b: q.option_b,
          option_c: q.option_c,
          option_d: q.option_d,
          correct_answer: q.correct_answer,
          points: q.points,
        })));
      }
    } catch (error) {
      console.error('Failed to load questions:', error);
    }

    setEditingId(assessment.id);
    setShowForm(true);
  };

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`Are you sure you want to delete "${title}"? This will also delete all associated questions and student responses.`)) {
      return;
    }

    if (!currentStaff) return;

    try {
      console.log('🗑️ Deleting assessment:', title);
      
      const { error } = await supabase
        .from('assessments')
        .delete()
        .eq('id', id)
        .eq('staff_id', currentStaff.id); // Ensure staff can only delete their own

      if (error) throw error;
      
      alert('✅ Assessment deleted successfully!');
      loadAssessments();
    } catch (error: any) {
      console.error('❌ Failed to delete assessment:', error);
      alert(`Failed to delete assessment: ${error.message}`);
    }
  };

  const toggleAssessmentStatus = async (id: string, currentStatus: boolean, title: string) => {
    if (!currentStaff) return;

    try {
      console.log(`${currentStatus ? '⏸️ Deactivating' : '▶️ Activating'} assessment:`, title);
      
      const { error } = await supabase
        .from('assessments')
        .update({ is_active: !currentStatus })
        .eq('id', id)
        .eq('staff_id', currentStaff.id); // Ensure staff can only modify their own

      if (error) throw error;
      
      loadAssessments();
      alert(`✅ Assessment ${!currentStatus ? 'activated' : 'deactivated'} successfully! ${!currentStatus ? 'Students can now access it.' : 'Students can no longer access it.'}`);
    } catch (error: any) {
      console.error('❌ Failed to toggle assessment status:', error);
      alert(`Failed to ${currentStatus ? 'deactivate' : 'activate'} assessment: ${error.message}`);
    }
  };

  const addQuestion = () => {
    setQuestions([...questions, {
      question_text: '',
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_answer: 'A',
      points: 1,
    }]);
  };

  const removeQuestion = (index: number) => {
    if (questions.length > 1) {
      setQuestions(questions.filter((_, i) => i !== index));
    }
  };

  const updateQuestion = (index: number, field: keyof Question, value: any) => {
    const updated = [...questions];
    updated[index] = { ...updated[index], [field]: value };
    setQuestions(updated);
  };

  const resetForm = () => {
    setFormData({
      title: '',
      description: '',
      duration_minutes: 15,
      assessment_type: 'test',
      allow_retakes: false,
    });
    setQuestions([{
      question_text: '',
      option_a: '',
      option_b: '',
      option_c: '',
      option_d: '',
      correct_answer: 'A',
      points: 1,
    }]);
    setEditingId(null);
    setShowForm(false);
  };

  const isOwnAssessment = (assessment: Assessment) => {
    return assessment.staff_id === currentStaff?.id;
  };

  const getAssessmentOwner = (assessment: Assessment) => {
    if (isOwnAssessment(assessment)) {
      return 'You';
    }
    return (assessment as any).staff?.name || 'Unknown Staff';
  };

  if (!currentStaff) {
    return (
      <div className="text-center py-8">
        <div className="w-8 h-8 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-gray-600">Loading staff information...</p>
        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
            <p className="text-red-700 text-sm">{error}</p>
            <button
              onClick={loadCurrentStaff}
              className="mt-2 px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h3 className="text-2xl font-bold text-gray-900">Assessment Management</h3>
          <p className="text-gray-600">Staff: {currentStaff.name} ({currentStaff.employee_id})</p>
        </div>
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors"
        >
          <Plus className="w-5 h-5 mr-2" />
          Create Assessment
        </button>
      </div>

      {/* Error Display */}
      {error && (
        <div className="p-4 bg-red-50 border-l-4 border-red-400">
          <p className="text-red-700">{error}</p>
          <button
            onClick={loadAssessments}
            className="mt-2 px-3 py-1 bg-red-600 text-white text-xs rounded hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      )}

      {/* Assessment Form Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl border border-gray-200">
            <h4 className="text-xl font-bold mb-4">
              {editingId ? 'Edit' : 'Create'} Assessment
            </h4>
            
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Basic Information */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Assessment Title *
                  </label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    placeholder="e.g. Mid-term Computer Science Test"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Duration (minutes)
                  </label>
                  <select
                    value={formData.duration_minutes}
                    onChange={(e) => setFormData({ ...formData, duration_minutes: parseInt(e.target.value) })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  >
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                    <option value={90}>90 minutes</option>
                    <option value={120}>120 minutes</option>
                    <option value={180}>180 minutes</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Assessment Type
                  </label>
                  <select
                    value={formData.assessment_type}
                    onChange={(e) => setFormData({ ...formData, assessment_type: e.target.value as any })}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  >
                    <option value="test">Test</option>
                    <option value="homework">Homework</option>
                    <option value="assignment">Assignment</option>
                    <option value="important_questions">Important Questions</option>
                  </select>
                </div>

                <div className="flex items-center">
                  <input
                    type="checkbox"
                    id="allow_retakes"
                    checked={formData.allow_retakes}
                    onChange={(e) => setFormData({ ...formData, allow_retakes: e.target.checked })}
                    className="w-4 h-4 text-purple-600 border-gray-300 rounded focus:ring-purple-500"
                  />
                  <label htmlFor="allow_retakes" className="ml-2 text-sm text-gray-700">
                    Allow retakes
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Description (Optional)
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  rows={3}
                  placeholder="Brief description of the assessment..."
                />
              </div>

              {/* Questions Section */}
              <div>
                <div className="flex justify-between items-center mb-4">
                  <h5 className="text-lg font-semibold text-gray-900">Questions ({questions.length})</h5>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="px-3 py-1 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors text-sm"
                  >
                    Add Question
                  </button>
                </div>

                <div className="space-y-6">
                  {questions.map((question, index) => (
                    <div key={index} className="border border-gray-200 rounded-lg p-4">
                      <div className="flex justify-between items-center mb-3">
                        <h6 className="font-medium text-gray-900">Question {index + 1}</h6>
                        {questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeQuestion(index)}
                            className="text-red-600 hover:text-red-800 text-sm"
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div className="space-y-3">
                        <div>
                          <label className="block text-sm font-medium text-gray-700 mb-1">
                            Question Text *
                          </label>
                          <textarea
                            value={question.question_text}
                            onChange={(e) => updateQuestion(index, 'question_text', e.target.value)}
                            className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                            rows={2}
                            placeholder="Enter your question here..."
                            required
                          />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Option A *
                            </label>
                            <input
                              type="text"
                              value={question.option_a}
                              onChange={(e) => updateQuestion(index, 'option_a', e.target.value)}
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                              placeholder="Option A"
                              required
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Option B *
                            </label>
                            <input
                              type="text"
                              value={question.option_b}
                              onChange={(e) => updateQuestion(index, 'option_b', e.target.value)}
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                              placeholder="Option B"
                              required
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Option C *
                            </label>
                            <input
                              type="text"
                              value={question.option_c}
                              onChange={(e) => updateQuestion(index, 'option_c', e.target.value)}
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                              placeholder="Option C"
                              required
                            />
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Option D *
                            </label>
                            <input
                              type="text"
                              value={question.option_d}
                              onChange={(e) => updateQuestion(index, 'option_d', e.target.value)}
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                              placeholder="Option D"
                              required
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Correct Answer *
                            </label>
                            <select
                              value={question.correct_answer}
                              onChange={(e) => updateQuestion(index, 'correct_answer', e.target.value)}
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                              required
                            >
                              <option value="A">A</option>
                              <option value="B">B</option>
                              <option value="C">C</option>
                              <option value="D">D</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                              Points
                            </label>
                            <input
                              type="number"
                              value={question.points}
                              onChange={(e) => updateQuestion(index, 'points', parseInt(e.target.value) || 1)}
                              className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                              min="1"
                              max="10"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Form Actions */}
              <div className="flex space-x-3 pt-4">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 bg-purple-600 hover:bg-purple-700 disabled:bg-gray-400 text-white py-3 rounded-lg font-semibold transition-colors"
                >
                  {loading ? 'Saving...' : editingId ? 'Update Assessment' : 'Create Assessment'}
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="flex-1 border border-gray-300 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-50 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assessments List */}
      <div className="space-y-4">
        {loading && assessments.length === 0 ? (
          <div className="text-center py-8">
            <div className="w-8 h-8 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-gray-600">Loading assessments...</p>
          </div>
        ) : assessments.length === 0 ? (
          <div className="text-center py-8">
            <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500 mb-4">No assessments found</p>
            <button
              onClick={() => setShowForm(true)}
              className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors"
            >
              Create Your First Assessment
            </button>
          </div>
        ) : (
          assessments.map((assessment) => (
            <div key={assessment.id} className={`rounded-xl p-6 shadow-sm border ${
              isOwnAssessment(assessment) ? 'bg-white' : 'bg-gray-50 border-gray-300'
            }`}>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="text-lg font-semibold text-gray-900">
                      {assessment.title}
                    </h4>
                    {!isOwnAssessment(assessment) && (
                      <span className="px-2 py-1 bg-gray-200 text-gray-700 text-xs rounded-full">
                        By {getAssessmentOwner(assessment)}
                      </span>
                    )}
                    {!isOwnAssessment(assessment) && assessment.is_active && (
                      <span className="px-2 py-1 bg-red-100 text-red-800 text-xs rounded-full flex items-center">
                        🔒 LOCKED
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-gray-600">
                    {assessment.description || 'No description provided'}
                  </p>
                  {!isOwnAssessment(assessment) && (
                    <p className="text-xs text-gray-500 mt-1">
                      Read Only - You can only modify your own assessments
                    </p>
                  )}
                </div>
                
                <div className="flex items-center space-x-2">
                  <div className={`px-3 py-1 rounded-full text-sm font-medium ${
                    assessment.is_active
                      ? 'bg-green-100 text-green-800'
                      : 'bg-gray-100 text-gray-600'
                  }`}>
                    {assessment.is_active ? 'Active' : 'Draft'}
                  </div>
                  
                  {isOwnAssessment(assessment) && (
                    <>
                      <button
                        onClick={() => toggleAssessmentStatus(assessment.id, assessment.is_active, assessment.title)}
                        className={`p-2 rounded-lg transition-colors ${
                          assessment.is_active
                            ? 'text-red-600 hover:bg-red-50'
                            : 'text-green-600 hover:bg-green-50'
                        }`}
                        title={assessment.is_active ? 'Deactivate' : 'Activate'}
                      >
                        {assessment.is_active ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                      </button>
                      
                      <button
                        onClick={() => handleEdit(assessment)}
                        className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        title="Edit Assessment"
                      >
                        <Edit2 className="w-5 h-5" />
                      </button>
                      
                      <button
                        onClick={() => handleDelete(assessment.id, assessment.title)}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        title="Delete Assessment"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div className="flex items-center text-gray-600">
                  <Clock className="w-4 h-4 mr-2" />
                  <span>{assessment.duration_minutes} minutes</span>
                </div>
                <div className="flex items-center text-gray-600">
                  <BarChart3 className="w-4 h-4 mr-2" />
                  <span className="capitalize">{assessment.assessment_type}</span>
                </div>
                <div className="flex items-center text-gray-600">
                  <Users className="w-4 h-4 mr-2" />
                  <span>{getAssessmentOwner(assessment)}</span>
                </div>
                <div className="text-gray-600">
                  <span className="font-medium">
                    Retakes: {assessment.allow_retakes ? 'Allowed' : 'Not Allowed'}
                  </span>
                </div>
              </div>

              {assessment.is_active && isOwnAssessment(assessment) && (
                <div className="mt-4 p-3 bg-green-50 border border-green-200 rounded-lg">
                  <p className="text-green-800 text-sm font-medium">
                    ✅ Active Assessment - Students can now access this assessment
                  </p>
                </div>
              )}

              {!isOwnAssessment(assessment) && assessment.is_active && (
                <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-red-800 text-sm font-medium">
                    🔒 This assessment is currently active and locked by {getAssessmentOwner(assessment)}
                  </p>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}