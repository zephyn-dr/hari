import { useState, useEffect } from 'react';
import { Clock, FileText, AlertTriangle, CheckCircle, XCircle, Eye, EyeOff } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Assessment {
  id: string;
  title: string;
  description?: string;
  duration_minutes: number;
  is_active: boolean;
  assessment_type: string;
  allow_retakes: boolean;
  staff: {
    name: string;
  };
}

interface Question {
  id: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_answer: 'A' | 'B' | 'C' | 'D';
  points: number;
  question_order: number;
}

interface StudentResult {
  id: string;
  assessment_id: string;
  status: 'in_progress' | 'completed' | 'terminated';
  total_score: number;
  max_possible_score: number;
  percentage: number;
  attempt_number: number;
  violations_count: number;
  started_at: string;
  completed_at?: string;
}

export function AssessmentStudent() {
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [currentAssessment, setCurrentAssessment] = useState<Assessment | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({});
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [currentStudent, setCurrentStudent] = useState<any>(null);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [isVisible, setIsVisible] = useState(true);
  const [showAnswers, setShowAnswers] = useState(false);
  const [result, setResult] = useState<StudentResult | null>(null);
  const [assessmentState, setAssessmentState] = useState<'list' | 'taking' | 'completed'>('list');

  useEffect(() => {
    loadCurrentStudent();
    loadAvailableAssessments();
  }, []);

  useEffect(() => {
    // Set up visibility change detection for tab switching monitoring
    const handleVisibilityChange = () => {
      if (document.hidden) {
        setIsVisible(false);
        if (currentAssessment && assessmentState === 'taking') {
          const newCount = tabSwitchCount + 1;
          setTabSwitchCount(newCount);
          
          // Report violation after 3 tab switches
          if (newCount >= 3) {
            reportViolation('excessive_tab_switching', `Student switched tabs/windows ${newCount} times during assessment`);
          }
        }
      } else {
        setIsVisible(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [currentAssessment, assessmentState, tabSwitchCount]);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (timeRemaining > 0 && assessmentState === 'taking') {
      interval = setInterval(() => {
        setTimeRemaining((prev) => {
          if (prev <= 1) {
            handleTimeUp();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [timeRemaining, assessmentState]);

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

  const loadAvailableAssessments = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('assessments')
        .select(`
          *,
          staff(name)
        `)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (!error && data) {
        setAssessments(data);
      }
    } catch (error) {
      console.error('Failed to load assessments:', error);
    }
    setLoading(false);
  };

  const startAssessment = async (assessment: Assessment) => {
    if (!currentStudent) {
      alert('Student information not found. Please login again.');
      return;
    }

    try {
      // Check if student already has a result for this assessment
      const { data: existingResult } = await supabase
        .from('student_assessment_results')
        .select('*')
        .eq('student_id', currentStudent.id)
        .eq('assessment_id', assessment.id)
        .single();

      if (existingResult && existingResult.status === 'completed' && !assessment.allow_retakes) {
        alert('You have already completed this assessment and retakes are not allowed.');
        return;
      }

      // Load questions for the assessment
      const { data: questionsData, error: questionsError } = await supabase
        .from('assessment_questions')
        .select('*')
        .eq('assessment_id', assessment.id)
        .order('question_order', { ascending: true });

      if (questionsError || !questionsData || questionsData.length === 0) {
        alert('No questions found for this assessment.');
        return;
      }

      // Create or update assessment result record
      const resultData = {
        student_id: currentStudent.id,
        assessment_id: assessment.id,
        status: 'in_progress',
        total_score: 0,
        max_possible_score: questionsData.reduce((sum, q) => sum + q.points, 0),
        percentage: 0,
        violations_count: 0,
        attempt_number: existingResult ? existingResult.attempt_number + 1 : 1,
      };

      if (existingResult) {
        // Update existing record for retake
        await supabase
          .from('student_assessment_results')
          .update(resultData)
          .eq('id', existingResult.id);
        setResult({ ...existingResult, ...resultData });
      } else {
        // Create new record
        const { data: newResult, error: resultError } = await supabase
          .from('student_assessment_results')
          .insert([resultData])
          .select()
          .single();

        if (resultError) throw resultError;
        setResult(newResult);
      }

      // Set up assessment
      setCurrentAssessment(assessment);
      setQuestions(questionsData);
      setTimeRemaining(assessment.duration_minutes * 60); // Convert minutes to seconds
      setAnswers({});
      setTabSwitchCount(0);
      setAssessmentState('taking');

      console.log('✅ Assessment started:', {
        assessment: assessment.title,
        questions: questionsData.length,
        duration: assessment.duration_minutes,
        maxScore: resultData.max_possible_score
      });

    } catch (error: any) {
      console.error('Failed to start assessment:', error);
      alert(`Failed to start assessment: ${error.message}`);
    }
  };

  const handleAnswerChange = (questionId: string, answer: 'A' | 'B' | 'C' | 'D') => {
    setAnswers(prev => ({
      ...prev,
      [questionId]: answer
    }));
    
    console.log('📝 Answer updated:', {
      questionId: questionId.substring(0, 8) + '...',
      answer,
      totalAnswered: Object.keys({...answers, [questionId]: answer}).length,
      totalQuestions: questions.length
    });
  };

  const handleTimeUp = () => {
    alert('⏰ Time is up! Your assessment will be submitted automatically.');
    submitAssessment();
  };

  const submitAssessment = async () => {
    if (!currentAssessment || !currentStudent || !result) {
      alert('Assessment data not found. Please try again.');
      return;
    }

    if (Object.keys(answers).length !== questions.length) {
      const unanswered = questions.length - Object.keys(answers).length;
      if (!confirm(`You have ${unanswered} unanswered question(s). Submit anyway?`)) {
        return;
      }
    }

    setSubmitting(true);
    
    try {
      console.log('📊 Starting assessment submission...', {
        assessment: currentAssessment.title,
        totalQuestions: questions.length,
        answeredQuestions: Object.keys(answers).length,
        answers: answers
      });

      // Calculate score with detailed logging
      let correctCount = 0;
      let totalScore = 0;
      let maxPossibleScore = 0;
      
      // Save individual responses and calculate score
      const responsePromises = questions.map(async (question) => {
        const studentAnswer = answers[question.id];
        const isCorrect = studentAnswer === question.correct_answer;
        
        maxPossibleScore += question.points;
        
        if (isCorrect) {
          correctCount++;
          totalScore += question.points;
        }
        
        console.log(`📝 Question ${question.question_order}: ${isCorrect ? '✅ CORRECT' : '❌ WRONG'}`, {
          questionId: question.id.substring(0, 8) + '...',
          studentAnswer,
          correctAnswer: question.correct_answer,
          points: question.points,
          isCorrect
        });

        // Save individual response (with conflict resolution)
        return supabase
          .from('student_assessment_responses')
          .upsert({
            student_id: currentStudent.id,
            assessment_id: currentAssessment.id,
            question_id: question.id,
            selected_answer: studentAnswer || 'A' // Default to A if not answered
          }, {
            onConflict: 'student_id,question_id'
          });
      });

      await Promise.all(responsePromises);

      // Calculate final percentage
      const percentage = maxPossibleScore > 0 ? Math.round((totalScore / maxPossibleScore) * 100) : 0;

      console.log('🎯 Final Score Calculation:', {
        correctAnswers: correctCount,
        totalQuestions: questions.length,
        totalScore,
        maxPossibleScore,
        percentage: percentage,
        accuracyCheck: `${correctCount}/${questions.length} = ${Math.round((correctCount/questions.length)*100)}%`
      });

      // Update assessment result
      const { error: updateError } = await supabase
        .from('student_assessment_results')
        .update({
          status: 'completed',
          total_score: totalScore,
          max_possible_score: maxPossibleScore,
          percentage: percentage,
          completed_at: new Date().toISOString(),
          violations_count: tabSwitchCount
        })
        .eq('id', result.id);

      if (updateError) throw updateError;

      // Update local result state
      setResult(prev => prev ? {
        ...prev,
        status: 'completed',
        total_score: totalScore,
        max_possible_score: maxPossibleScore,
        percentage: percentage,
        violations_count: tabSwitchCount
      } : null);

      setAssessmentState('completed');
      
      console.log('✅ Assessment submitted successfully:', {
        finalScore: `${correctCount}/${questions.length}`,
        percentage: `${percentage}%`,
        violations: tabSwitchCount
      });

    } catch (error: any) {
      console.error('❌ Failed to submit assessment:', error);
      alert(`Failed to submit assessment: ${error.message}`);
    }
    
    setSubmitting(false);
  };

  const reportViolation = async (violationType: string, reason: string) => {
    if (!currentAssessment || !currentStudent) return;

    try {
      // Get staff info for the assessment
      const { data: assessmentData } = await supabase
        .from('assessments')
        .select('staff_id, staff(name)')
        .eq('id', currentAssessment.id)
        .single();

      if (assessmentData) {
        await supabase
          .from('student_violation_reports')
          .insert([{
            student_id: currentStudent.id,
            assessment_id: currentAssessment.id,
            staff_id: assessmentData.staff_id,
            violation_type: violationType,
            violation_reason: reason,
            student_name: currentStudent.name,
            assessment_title: currentAssessment.title,
            staff_decision: 'pending'
          }]);

        console.log('⚠️ Violation reported:', {
          type: violationType,
          reason: reason,
          student: currentStudent.name
        });
      }
    } catch (error) {
      console.error('Failed to report violation:', error);
    }
  };

  const resetAssessment = () => {
    setCurrentAssessment(null);
    setQuestions([]);
    setAnswers({});
    setTimeRemaining(0);
    setTabSwitchCount(0);
    setResult(null);
    setAssessmentState('list');
    setShowAnswers(false);
    loadAvailableAssessments(); // Refresh the list
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const getTimerColor = () => {
    if (timeRemaining > 300) return 'text-green-600'; // > 5 minutes
    if (timeRemaining > 60) return 'text-yellow-600';  // > 1 minute
    return 'text-red-600'; // < 1 minute
  };

  // Assessment List View
  if (assessmentState === 'list') {
    return (
      <div className="space-y-6">
        {loading && (
          <div className="text-center py-4">
            <div className="w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
            <p className="text-gray-600 text-sm">Loading assessments...</p>
          </div>
        )}

        {!loading && assessments.length === 0 && (
          <div className="text-center py-8">
            <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">No active assessments available</p>
          </div>
        )}

        {assessments.map((assessment) => (
          <div key={assessment.id} className="bg-white rounded-lg p-6 shadow-sm border">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h4 className="text-lg font-semibold text-gray-900">{assessment.title}</h4>
                <p className="text-sm text-gray-600 mt-1">
                  {assessment.description || 'No description provided'}
                </p>
                <p className="text-sm text-gray-500 mt-1">
                  Created by: {assessment.staff?.name || 'Unknown'}
                </p>
              </div>
              <div className="text-right">
                <div className="bg-purple-100 text-purple-800 px-3 py-1 rounded-full text-sm font-medium mb-2">
                  {assessment.assessment_type}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-4 text-sm text-gray-600">
              <div className="flex items-center">
                <Clock className="w-4 h-4 mr-2" />
                <span>{assessment.duration_minutes} minutes</span>
              </div>
              <div className="flex items-center">
                <FileText className="w-4 h-4 mr-2" />
                <span>Retakes: {assessment.allow_retakes ? 'Allowed' : 'Not Allowed'}</span>
              </div>
            </div>

            <button
              onClick={() => startAssessment(assessment)}
              className="w-full bg-purple-600 hover:bg-purple-700 text-white py-3 rounded-lg font-semibold transition-colors"
            >
              Start Assessment
            </button>
          </div>
        ))}
      </div>
    );
  }

  // Assessment Taking View
  if (assessmentState === 'taking') {
    return (
      <div className="space-y-6">
        {/* Header with Timer */}
        <div className="bg-white rounded-lg p-6 shadow-sm border">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-xl font-bold text-gray-900">{currentAssessment?.title}</h3>
              <p className="text-gray-600">Progress: {Object.keys(answers).length} / {questions.length} questions answered</p>
            </div>
            <div className="text-right">
              <div className={`text-2xl font-bold ${getTimerColor()}`}>
                {formatTime(timeRemaining)}
              </div>
              <p className="text-sm text-gray-500">Time Remaining</p>
            </div>
          </div>
          
          {tabSwitchCount > 0 && (
            <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
              <div className="flex items-center">
                <AlertTriangle className="w-5 h-5 text-yellow-600 mr-2" />
                <p className="text-yellow-800 text-sm">
                  <strong>Warning:</strong> Tab switching detected {tabSwitchCount} time(s). 
                  {tabSwitchCount >= 3 && ' This has been reported to your instructor.'}
                </p>
              </div>
            </div>
          )}

          {!isVisible && (
            <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-center">
                <EyeOff className="w-5 h-5 text-red-600 mr-2" />
                <p className="text-red-800 text-sm">
                  <strong>Assessment Paused:</strong> Please return to this tab to continue.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Questions */}
        <div className="space-y-6">
          {questions.map((question, index) => (
            <div key={question.id} className="bg-white rounded-lg p-6 shadow-sm border">
              <div className="mb-4">
                <div className="flex justify-between items-start mb-3">
                  <h4 className="text-lg font-semibold text-gray-900">
                    Question {question.question_order}
                  </h4>
                  <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded-full text-sm">
                    {question.points} point{question.points !== 1 ? 's' : ''}
                  </span>
                </div>
                <p className="text-gray-700 mb-4">{question.question_text}</p>
              </div>

              <div className="space-y-3">
                {(['A', 'B', 'C', 'D'] as const).map((option) => (
                  <label
                    key={option}
                    className={`block p-4 border rounded-lg cursor-pointer transition-colors ${
                      answers[question.id] === option
                        ? 'border-purple-500 bg-purple-50'
                        : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center">
                      <input
                        type="radio"
                        name={`question-${question.id}`}
                        value={option}
                        checked={answers[question.id] === option}
                        onChange={() => handleAnswerChange(question.id, option)}
                        className="w-4 h-4 text-purple-600 border-gray-300 focus:ring-purple-500"
                      />
                      <span className="ml-3 text-gray-900">
                        <strong>{option}.</strong> {question[`option_${option.toLowerCase()}` as keyof Question]}
                      </span>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Submit Button */}
        <div className="bg-white rounded-lg p-6 shadow-sm border">
          <div className="flex justify-between items-center">
            <div>
              <p className="text-gray-600">
                {Object.keys(answers).length} of {questions.length} questions answered
              </p>
              {Object.keys(answers).length < questions.length && (
                <p className="text-sm text-yellow-600 mt-1">
                  You have {questions.length - Object.keys(answers).length} unanswered question(s)
                </p>
              )}
            </div>
            <button
              onClick={submitAssessment}
              disabled={submitting}
              className="bg-green-600 hover:bg-green-700 disabled:bg-gray-400 text-white px-8 py-3 rounded-lg font-semibold transition-colors"
            >
              {submitting ? 'Submitting...' : 'Submit Assessment'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Assessment Completed View
  if (assessmentState === 'completed' && result) {
    return (
      <div className="space-y-6">
        {/* Results Header */}
        <div className="bg-white rounded-lg p-6 shadow-sm border text-center">
          <div className="mb-4">
            {result.percentage >= 80 ? (
              <CheckCircle className="w-16 h-16 text-green-600 mx-auto" />
            ) : result.percentage >= 60 ? (
              <Clock className="w-16 h-16 text-yellow-600 mx-auto" />
            ) : (
              <XCircle className="w-16 h-16 text-red-600 mx-auto" />
            )}
          </div>
          
          <h3 className="text-2xl font-bold text-gray-900 mb-2">Assessment Completed!</h3>
          <p className="text-gray-600 mb-4">{currentAssessment?.title}</p>
          
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-md mx-auto">
            <div className="text-center">
              <p className="text-3xl font-bold text-blue-600">{result.total_score}</p>
              <p className="text-sm text-gray-500">Total Score</p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-green-600">{result.percentage}%</p>
              <p className="text-sm text-gray-500">Percentage</p>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-purple-600">{result.max_possible_score}</p>
              <p className="text-sm text-gray-500">Max Score</p>
            </div>
          </div>

          {result.violations_count > 0 && (
            <div className="mt-4 p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
              <p className="text-yellow-800 text-sm">
                <AlertTriangle className="w-4 h-4 inline mr-1" />
                {result.violations_count} violation(s) recorded during this assessment
              </p>
            </div>
          )}
        </div>

        {/* Review Answers */}
        <div className="bg-white rounded-lg p-6 shadow-sm border">
          <div className="flex justify-between items-center mb-4">
            <h4 className="text-lg font-semibold text-gray-900">Review Your Answers</h4>
            <button
              onClick={() => setShowAnswers(!showAnswers)}
              className="flex items-center px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-colors"
            >
              {showAnswers ? <EyeOff className="w-4 h-4 mr-2" /> : <Eye className="w-4 h-4 mr-2" />}
              {showAnswers ? 'Hide' : 'Show'} Answers
            </button>
          </div>

          {showAnswers && (
            <div className="space-y-4">
              {questions.map((question) => {
                const studentAnswer = answers[question.id];
                const isCorrect = studentAnswer === question.correct_answer;
                
                return (
                  <div key={question.id} className={`p-4 rounded-lg border ${
                    isCorrect ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'
                  }`}>
                    <div className="flex items-start justify-between mb-2">
                      <h5 className="font-medium text-gray-900">
                        Question {question.question_order}
                      </h5>
                      <div className="flex items-center">
                        {isCorrect ? (
                          <CheckCircle className="w-5 h-5 text-green-600" />
                        ) : (
                          <XCircle className="w-5 h-5 text-red-600" />
                        )}
                      </div>
                    </div>
                    
                    <p className="text-gray-700 mb-3">{question.question_text}</p>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                      <div>
                        <span className="font-medium">Your Answer: </span>
                        <span className={studentAnswer ? (isCorrect ? 'text-green-600' : 'text-red-600') : 'text-gray-500'}>
                          {studentAnswer ? `${studentAnswer}. ${question[`option_${studentAnswer.toLowerCase()}` as keyof Question]}` : 'Not answered'}
                        </span>
                      </div>
                      <div>
                        <span className="font-medium">Correct Answer: </span>
                        <span className="text-green-600">
                          {question.correct_answer}. {question[`option_${question.correct_answer.toLowerCase()}` as keyof Question]}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex justify-center space-x-4">
          <button
            onClick={resetAssessment}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold transition-colors"
          >
            Back to Assessments
          </button>
          
          {currentAssessment?.allow_retakes && (
            <button
              onClick={() => startAssessment(currentAssessment)}
              className="px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-semibold transition-colors"
            >
              Retake Assessment
            </button>
          )}
        </div>
      </div>
    );
  }

  return null;
}