import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  BookOpen,
  Plus,
  Loader,
  Send,
  Sparkles,
  Users,
  Calendar,
  FileText,
  CheckCircle,
  Clock,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  ArrowLeft,
  Home,
  Video,
  Radio,
  Pencil,
  Trash2,
  UserPlus,
  Search,
  X,
  Mail,
  Upload,
  Headphones,
  Mic,
  Square,
  ImageIcon,
  Printer,
  RefreshCw,
  Download,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { renderToStaticMarkup } from 'react-dom/server';
import { supabase } from '../../lib/supabaseClient';
import { toast } from 'sonner';
import { useBrowserRecording } from '../../hooks/useBrowserRecording';
import { useTeachingPlan } from '../../hooks/useTeachingPlan';
import TeachingPlanCueSheet, { CUE_SHEET_CSS, type TeachingPlanData } from '../../components/dawra/TeachingPlanCueSheet';

interface CourseSession {
  id: string;
  session_number: number;
  title: string | null;
  session_date: string | null;
  status: string;
  live_status: string | null;
  transcript: string | null;
  audio_url: string | null;
  teaching_plan: string | null;
  teaching_plan_json: TeachingPlanData | null;
  teaching_plan_generated_at: string | null;
  updated_at: string | null;
}

interface CourseInsight {
  id: string;
  course_session_id: string;
  title: string | null;
  notifications_sent: boolean;
  notification_count: number;
  processing_time_ms: number | null;
}

interface CourseData {
  id: string;
  name: string;
  slug: string;

  current_participants: number;
  teacher_id: string;
}

interface EnrolledStudent {
  student_id: string;
  enrolled_at: string;
  full_name: string;
  email: string;
  phone_number: string | null;
  avatar_url: string | null;
}

interface StudentProgress {
  course_session_id: string;
  student_id: string;
  viewed_at: string | null;
  quiz_score: number | null;
  quiz_completed_at: string | null;
  rating: number | null;
}

export default function CourseTeacherDashboard() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [course, setCourse] = useState<CourseData | null>(null);
  const [sessions, setSessions] = useState<CourseSession[]>([]);
  const [insights, setInsights] = useState<CourseInsight[]>([]);
  const [students, setStudents] = useState<EnrolledStudent[]>([]);
  const [progress, setProgress] = useState<StudentProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [codeCopied, setCodeCopied] = useState(false);
  const [showStudents, setShowStudents] = useState(false);

  // Add session form
  const [showAddSession, setShowAddSession] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionDate, setNewSessionDate] = useState('');
  const [newSessionNumber, setNewSessionNumber] = useState(1);
  const [addingSession, setAddingSession] = useState(false);

  // Transcript form
  const [activeTranscriptSession, setActiveTranscriptSession] = useState<string | null>(null);
  const [transcriptText, setTranscriptText] = useState('');
  const [savingTranscript, setSavingTranscript] = useState(false);

  // Edit session state
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Remove student state
  const [removingStudentId, setRemovingStudentId] = useState<string | null>(null);

  // Add student state
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: string; full_name: string; email: string; avatar_url: string | null }[]>([]);
  const [searching, setSearching] = useState(false);
  const [addingStudentId, setAddingStudentId] = useState<string | null>(null);

  // Generating/notifying state
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [notifyingId, setNotifyingId] = useState<string | null>(null);
  const [startingClassId, setStartingClassId] = useState<string | null>(null);
  const [uploadingAudioId, setUploadingAudioId] = useState<string | null>(null);

  // Teaching plan state
  const [showTeachingPlanSession, setShowTeachingPlanSession] = useState<string | null>(null);
  const [generatingPlanId, setGeneratingPlanId] = useState<string | null>(null);
  const teachingPlan = useTeachingPlan();
  const teachingPlanFileRef = useRef<HTMLInputElement>(null);

  // Browser recording state
  const [recordingSessionId, setRecordingSessionId] = useState<string | null>(null);
  const [transcribingAudio, setTranscribingAudio] = useState(false);
  const recording = useBrowserRecording();

  useEffect(() => {
    fetchData();
  }, [id]);

  async function fetchData() {
    try {
      const { data: courseData, error } = await supabase
        .from('group_sessions')
        .select('id, name, slug, current_participants, teacher_id')
        .eq('id', id)
        .single();

      if (error || !courseData) {
        toast.error('Course not found');
        navigate('/teacher/hub');
        return;
      }

      setCourse(courseData as CourseData);

      // Fetch sessions
      const { data: sessionsData } = await supabase
        .from('course_sessions')
        .select('id, session_number, title, session_date, status, live_status, transcript, audio_url, teaching_plan, teaching_plan_json, teaching_plan_generated_at, updated_at')
        .eq('group_session_id', courseData.id)
        .order('session_number', { ascending: true });

      setSessions(sessionsData || []);
      setNewSessionNumber((sessionsData?.length || 0) + 1);

      // Fetch insights
      const { data: insightsData } = await supabase
        .from('course_insights')
        .select('id, course_session_id, title, notifications_sent, notification_count, processing_time_ms')
        .eq('group_session_id', courseData.id);

      setInsights(insightsData || []);

      // Fetch enrolled students
      const { data: studentsData } = await supabase
        .from('group_session_participants')
        .select('student_id, enrolled_at, profiles:profiles!group_session_participants_student_id_fkey (full_name, email, phone_number, avatar_url)')
        .eq('group_session_id', courseData.id)
        .order('enrolled_at', { ascending: true });

      const mappedStudents = (studentsData || []).map((s: any) => ({
        student_id: s.student_id,
        enrolled_at: s.enrolled_at,
        full_name: s.profiles?.full_name || 'Unknown',
        email: s.profiles?.email || '',
        phone_number: s.profiles?.phone_number || null,
        avatar_url: s.profiles?.avatar_url || null,
      }));
      setStudents(mappedStudents);

      // Fetch progress for all sessions in this course
      const sessionIds = (sessionsData || []).map((s: any) => s.id);
      if (sessionIds.length > 0) {
        const { data: progressData } = await supabase
          .from('course_student_progress')
          .select('course_session_id, student_id, viewed_at, quiz_score, quiz_completed_at, rating')
          .in('course_session_id', sessionIds);

        setProgress(progressData || []);
      }
    } catch (err) {
      console.error('Error loading course:', err);
    } finally {
      setLoading(false);
    }
  }

  async function addSession() {
    if (!course) return;
    setAddingSession(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const { error } = await supabase
        .from('course_sessions')
        .insert({
          group_session_id: course.id,
          session_number: newSessionNumber,
          title: newSessionTitle || null,
          session_date: newSessionDate || null,
          added_by: user?.id,
        });

      if (error) throw error;
      toast.success(`Session ${newSessionNumber} added`);
      setShowAddSession(false);
      setNewSessionTitle('');
      setNewSessionDate('');
      fetchData();
    } catch (err: any) {
      toast.error('Failed to add session: ' + err.message);
    } finally {
      setAddingSession(false);
    }
  }

  function startEditingSession(session: CourseSession) {
    setEditingSessionId(session.id);
    setEditTitle(session.title || '');
    setEditDate(session.session_date || '');
  }

  async function saveSessionEdit(sessionId: string) {
    setSavingEdit(true);
    try {
      const { error } = await supabase
        .from('course_sessions')
        .update({
          title: editTitle || null,
          session_date: editDate || null,
        })
        .eq('id', sessionId);

      if (error) throw error;
      toast.success('Session updated');
      setEditingSessionId(null);
      fetchData();
    } catch (err: any) {
      toast.error('Failed to update: ' + err.message);
    } finally {
      setSavingEdit(false);
    }
  }

  async function saveTranscript(sessionId: string) {
    setSavingTranscript(true);
    try {
      const { error } = await supabase
        .from('course_sessions')
        .update({
          transcript: transcriptText,
          transcript_source: 'paste',
          status: 'transcript_added',
        })
        .eq('id', sessionId);

      if (error) throw error;
      toast.success('Transcript saved');
      setActiveTranscriptSession(null);
      setTranscriptText('');
      fetchData();
    } catch (err: any) {
      toast.error('Failed to save: ' + err.message);
    } finally {
      setSavingTranscript(false);
    }
  }

  async function uploadAudio(sessionId: string, file: File) {
    setUploadingAudioId(sessionId);
    try {
      const ext = file.name.split('.').pop() || 'mp3';
      const filePath = `dawra/${course?.id}/${sessionId}-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('teacher_audio')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('teacher_audio')
        .getPublicUrl(filePath);

      const { error: updateError } = await supabase
        .from('course_sessions')
        .update({ audio_url: publicUrl })
        .eq('id', sessionId);

      if (updateError) throw updateError;
      toast.success('Audio uploaded');
      fetchData();
    } catch (err: any) {
      toast.error('Failed to upload audio: ' + err.message);
    } finally {
      setUploadingAudioId(null);
    }
  }

  async function generateInsights(sessionId: string) {
    setGeneratingId(sessionId);
    try {
      const { data, error } = await supabase.functions.invoke('generate-course-insights', {
        body: { course_session_id: sessionId },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Generation failed');

      // Generation now runs in the background (edge function returns 202 immediately so
      // it never hits the 150s gateway timeout). Notes appear once the job finishes.
      toast.success('Study notes are generating in the background — they will appear here in 3-5 minutes. No need to keep this page open.');
      // Refresh a couple of times so the notes surface without a manual reload.
      setTimeout(() => fetchData(), 120000);
      setTimeout(() => fetchData(), 300000);
    } catch (err: any) {
      toast.error('Failed to generate: ' + err.message);
    } finally {
      setGeneratingId(null);
    }
  }

  async function notifyStudents(insightId: string) {
    setNotifyingId(insightId);
    try {
      const { data, error } = await supabase.functions.invoke('notify-course-insights', {
        body: { course_insight_id: insightId },
      });

      if (error) throw error;
      toast.success(`Emails sent to ${data.email_count} students`);
      fetchData();
    } catch (err: any) {
      toast.error('Failed to notify: ' + err.message);
    } finally {
      setNotifyingId(null);
    }
  }

  async function generateTeachingPlan(sessionId: string) {
    setGeneratingPlanId(sessionId);
    try {
      toast.info(`Uploading ${teachingPlan.images.length} images...`);
      const imageUrls = await teachingPlan.uploadImagesToStorage(sessionId);
      toast.info('Generating teaching plan...');

      const { data, error } = await supabase.functions.invoke('generate-course-insights', {
        body: { course_session_id: sessionId, mode: 'teaching_plan', image_urls: imageUrls },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Generation failed');

      toast.success(`Teaching plan generated in ${Math.round((data.processing_time_ms || 0) / 1000)}s`);
      teachingPlan.clearImages();
      fetchData();
    } catch (err: any) {
      toast.error('Failed to generate teaching plan: ' + err.message);
    } finally {
      setGeneratingPlanId(null);
    }
  }

  async function transcribeAndSaveRecording(sessionId: string) {
    if (!recording.audioBlob) return;
    setTranscribingAudio(true);
    try {
      // Step 1: Upload audio to storage (avoids base64 payload size limits for long recordings)
      const ext = recording.audioBlob.type.includes('webm') ? 'webm' : 'mp3';
      const filePath = `dawra/${course?.id}/${sessionId}-${Date.now()}.${ext}`;
      toast.info('Uploading audio...');

      const { error: uploadError } = await supabase.storage
        .from('teacher_audio')
        .upload(filePath, recording.audioBlob, {
          contentType: recording.audioBlob.type || 'audio/webm',
        });

      if (uploadError) throw new Error('Upload failed: ' + uploadError.message);

      const { data: { publicUrl } } = supabase.storage
        .from('teacher_audio')
        .getPublicUrl(filePath);

      // Save audio_url to course session immediately (so we have a record even if transcription fails)
      await supabase
        .from('course_sessions')
        .update({ audio_url: publicUrl })
        .eq('id', sessionId);

      toast.success('Audio saved. Transcribing in background...');

      // Step 2: Trigger background transcription + insight generation
      // This uses the transcribe-url function which handles large files
      const { error: transcribeError } = await supabase.functions.invoke('transcribe-url', {
        body: {
          audio_url: publicUrl,
          course_session_id: sessionId,
        },
      });

      if (transcribeError) {
        // Don't throw - audio is safely saved. They can retry transcription later.
        toast.warning('Audio saved but transcription did not start: ' + transcribeError.message);
      } else {
        toast.success('Transcribing in background. Study notes will appear in 3–5 minutes.');
      }

      recording.discardRecording();
      setRecordingSessionId(null);
      fetchData();
    } catch (err: any) {
      toast.error('Failed: ' + err.message);
    } finally {
      setTranscribingAudio(false);
    }
  }

  function printTeachingPlanJson(plan: TeachingPlanData, sessionTitle: string) {
    const win = window.open('', '_blank');
    if (!win) return;
    const markup = renderToStaticMarkup(<TeachingPlanCueSheet plan={plan} />);
    win.document.write(`
      <html><head><title>Teaching Plan - ${sessionTitle}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; background: #F7F5EE; }
        ${CUE_SHEET_CSS}
        @media print { body { margin: 20px; background: white; } }
      </style></head><body>
      ${markup}
      </body></html>
    `);
    win.document.close();
    setTimeout(() => win.print(), 500);
  }

  function printTeachingPlan(plan: string, sessionTitle: string) {
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`
      <html><head><title>Teaching Plan - ${sessionTitle}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 800px; margin: 40px auto; padding: 0 20px; line-height: 1.6; color: #1a1a1a; }
        h1, h2, h3 { color: #2C5F7C; }
        h2 { border-bottom: 2px solid #7FB685; padding-bottom: 8px; margin-top: 32px; }
        blockquote { border-left: 4px solid #4A90A4; padding-left: 16px; margin: 16px 0; background: #f0f7fa; padding: 12px 16px; border-radius: 0 8px 8px 0; }
        table { border-collapse: collapse; width: 100%; margin: 16px 0; }
        th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
        th { background: #2C5F7C; color: white; }
        code { background: #f4f4f4; padding: 2px 6px; border-radius: 4px; }
        @media print { body { margin: 20px; } }
      </style></head><body>
      <h1>Teaching Plan: ${sessionTitle}</h1>
      ${plan.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}
      </body></html>
    `);
    win.document.close();
    setTimeout(() => win.print(), 500);
  }

  async function startClass(sessionId: string, sessionNumber: number) {
    setStartingClassId(sessionId);
    try {
      const { data, error } = await supabase.functions.invoke('create-course-session-room', {
        body: { course_session_id: sessionId },
      });

      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'Failed to create room');

      toast.success('Class room created! Joining...');
      navigate(`/course/${course?.slug}/live/${sessionNumber}`);
    } catch (err: any) {
      toast.error('Failed to start class: ' + err.message);
    } finally {
      setStartingClassId(null);
    }
  }

  function getInsightForSession(sessionId: string) {
    return insights.find((i) => i.course_session_id === sessionId);
  }

  function copyInviteLink() {
    if (course?.slug) {
      navigator.clipboard.writeText(`https://talbiyah.ai/course/${course.slug}`);
      setCodeCopied(true);
      toast.success('Course link copied!');
      setTimeout(() => setCodeCopied(false), 2000);
    }
  }

  async function removeStudent(studentId: string, studentName: string) {
    if (!course) return;
    if (!confirm(`Remove ${studentName} from this course? This cannot be undone.`)) return;

    setRemovingStudentId(studentId);
    try {
      const { error } = await supabase
        .from('group_session_participants')
        .delete()
        .eq('group_session_id', course.id)
        .eq('student_id', studentId);

      if (error) throw error;

      // Decrement participant count
      await supabase
        .from('group_sessions')
        .update({ current_participants: Math.max(0, (course.current_participants || 1) - 1) })
        .eq('id', course.id);

      toast.success(`${studentName} removed from the course`);
      fetchData();
    } catch (err: any) {
      toast.error('Failed to remove student: ' + err.message);
    } finally {
      setRemovingStudentId(null);
    }
  }

  async function searchStudents(query: string) {
    if (query.trim().length < 2) { setSearchResults([]); return; }
    setSearching(true);
    try {
      const enrolledIds = students.map(s => s.student_id);
      const { data } = await supabase
        .from('profiles')
        .select('id, full_name, email, avatar_url')
        .or(`full_name.ilike.%${query.trim()}%,email.ilike.%${query.trim()}%`)
        .limit(10);

      // Filter out already-enrolled students
      setSearchResults((data || []).filter(p => !enrolledIds.includes(p.id)));
    } catch (err) {
      console.error('Search error:', err);
    } finally {
      setSearching(false);
    }
  }

  async function addStudentToCourse(studentId: string, studentName: string) {
    if (!course) return;
    setAddingStudentId(studentId);
    try {
      const { error } = await supabase
        .from('group_session_participants')
        .insert({
          group_session_id: course.id,
          student_id: studentId,
        });

      if (error) {
        if (error.code === '23505') {
          toast.error(`${studentName} is already enrolled`);
        } else {
          throw error;
        }
      } else {
        // Increment participant count
        await supabase
          .from('group_sessions')
          .update({ current_participants: (course.current_participants || 0) + 1 })
          .eq('id', course.id);

        toast.success(`${studentName} added to the course`);
        setShowAddStudent(false);
        setStudentSearchQuery('');
        setSearchResults([]);
        fetchData();
      }
    } catch (err: any) {
      toast.error('Failed to add student: ' + err.message);
    } finally {
      setAddingStudentId(null);
    }
  }

  function formatDate(dateStr: string | null) {
    if (!dateStr) return 'No date';
    return new Date(dateStr).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }

  const statusBadge = (status: string, liveStatus?: string | null) => {
    const styles: Record<string, string> = {
      draft: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400',
      recording: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
      transcribing: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400',
      transcript_added: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
      generating: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
      published: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    };
    const labels: Record<string, string> = {
      draft: 'Draft',
      recording: 'Recording Processing...',
      transcribing: 'Transcribing...',
      transcript_added: 'Transcript Ready',
      generating: 'Generating...',
      published: 'Published',
    };

    return (
      <div className="flex items-center gap-2">
        {liveStatus === 'live' && (
          <span className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 animate-pulse">
            <Radio className="w-3 h-3" />
            LIVE
          </span>
        )}
        <span className={`text-xs font-medium px-2 py-1 rounded-full ${styles[status] || styles.draft}`}>
          {labels[status] || status}
        </span>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader className="w-8 h-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  if (!course) return null;

  const publishedSessions = sessions.filter(s => s.status === 'published');

  function getStudentProgress(studentId: string, sessionId: string) {
    return progress.find(p => p.student_id === studentId && p.course_session_id === sessionId);
  }

  function getStudentStats(studentId: string) {
    const studentProgress = progress.filter(p => p.student_id === studentId);
    const viewed = studentProgress.filter(p => p.viewed_at).length;
    const quizzed = studentProgress.filter(p => p.quiz_completed_at).length;
    const avgRating = studentProgress.filter(p => p.rating).reduce((sum, p) => sum + (p.rating || 0), 0) / (studentProgress.filter(p => p.rating).length || 1);
    return { viewed, quizzed, avgRating: studentProgress.filter(p => p.rating).length > 0 ? avgRating : null };
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Back nav */}
      <div className="flex items-center gap-4 mb-6">
        <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <span className="text-gray-300 dark:text-gray-600">|</span>
        <Link to="/dashboard" className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 hover:text-emerald-600 transition-colors">
          <Home className="w-4 h-4" />
          Dashboard
        </Link>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 mb-2">
            <BookOpen className="w-4 h-4" />
            <span>Course Management</span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{course.name}</h1>
          <div className="flex items-center gap-4 mt-2 text-sm text-gray-500 dark:text-gray-400">
            <span className="flex items-center gap-1">
              <Users className="w-4 h-4" />
              {course.current_participants} enrolled
            </span>
            <span className="flex items-center gap-1">
              <FileText className="w-4 h-4" />
              {sessions.length} sessions
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/teacher/course/${course.id}/students`}
            className="flex items-center gap-2 px-3 py-2 text-sm bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/30 transition-colors font-medium"
          >
            <Users className="w-4 h-4" />
            Students ({students.length})
          </Link>
          <button
            onClick={copyInviteLink}
            className="flex items-center gap-2 px-3 py-2 text-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-emerald-300 transition-colors"
          >
            {codeCopied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            Share Link
          </button>
          {course.slug && (
            <Link
              to={`/course/${course.slug}`}
              className="flex items-center gap-2 px-3 py-2 text-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg hover:border-emerald-300 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              View Public Page
            </Link>
          )}
        </div>
      </div>

      {/* Enrolled Students */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 mb-6">
        <div className="flex items-center justify-between p-5 pb-0">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-600" />
            Enrolled Students ({students.length})
          </h2>
          <button
            onClick={() => setShowAddStudent(!showAddStudent)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Student
          </button>
        </div>

        {/* Add student search */}
        {showAddStudent && (
          <div className="mx-5 mt-4 p-4 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300">Add student by name or email</p>
              <button onClick={() => { setShowAddStudent(false); setStudentSearchQuery(''); setSearchResults([]); }} className="p-1 text-emerald-600 hover:text-emerald-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Search by name or email..."
                value={studentSearchQuery}
                onChange={(e) => { setStudentSearchQuery(e.target.value); searchStudents(e.target.value); }}
                className="w-full pl-10 pr-4 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:border-emerald-500"
                autoFocus
              />
              {searching && <Loader className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-emerald-500" />}
            </div>
            {searchResults.length > 0 && (
              <div className="mt-2 space-y-1 max-h-40 overflow-y-auto">
                {searchResults.map(user => (
                  <div key={user.id} className="flex items-center justify-between px-3 py-2 bg-white dark:bg-gray-800 rounded-lg border border-gray-100 dark:border-gray-700">
                    <div className="flex items-center gap-2 min-w-0">
                      {user.avatar_url ? (
                        <img src={user.avatar_url} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center text-xs font-bold text-gray-500 flex-shrink-0">
                          {user.full_name?.charAt(0).toUpperCase() || '?'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{user.full_name}</p>
                        <p className="text-xs text-gray-500 truncate">{user.email}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => addStudentToCourse(user.id, user.full_name)}
                      disabled={addingStudentId === user.id}
                      className="flex items-center gap-1 px-2.5 py-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors disabled:opacity-50 flex-shrink-0 ml-2"
                    >
                      {addingStudentId === user.id ? <Loader className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                      Add
                    </button>
                  </div>
                ))}
              </div>
            )}
            {studentSearchQuery.trim().length >= 2 && !searching && searchResults.length === 0 && (
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 text-center py-2">No users found matching "{studentSearchQuery}"</p>
            )}
          </div>
        )}

        {/* Student list */}
        {students.length === 0 ? (
          <div className="text-center py-8 px-5">
            <Users className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
            <p className="text-sm text-gray-500 dark:text-gray-400">No students enrolled yet. Share the course link or add them manually.</p>
          </div>
        ) : (
          <div className="mt-4">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-t border-b border-gray-100 dark:border-gray-700">
                    <th className="text-left px-5 py-2.5 font-medium text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider">Student</th>
                    <th className="text-left px-3 py-2.5 font-medium text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider">Enrolled</th>
                    {publishedSessions.length > 0 && (
                      <th className="text-center px-3 py-2.5 font-medium text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider">Progress</th>
                    )}
                    <th className="text-right px-5 py-2.5 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => {
                    const stats = getStudentStats(student.student_id);
                    return (
                      <tr key={student.student_id} className="border-b border-gray-50 dark:border-gray-700/50 last:border-0 hover:bg-gray-50 dark:hover:bg-gray-700/30">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            {student.avatar_url ? (
                              <img src={student.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-xs font-bold flex-shrink-0">
                                {student.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-gray-900 dark:text-white truncate">{student.full_name}</p>
                              <p className="text-xs text-gray-500 dark:text-gray-400 truncate flex items-center gap-1">
                                <Mail className="w-3 h-3" />
                                {student.email}
                              </p>
                              {student.phone_number && (
                                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                                  {student.phone_number}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                          {new Date(student.enrolled_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>
                        {publishedSessions.length > 0 && (
                          <td className="px-3 py-3">
                            <div className="flex items-center justify-center gap-1">
                              {publishedSessions.map(s => {
                                const sp = getStudentProgress(student.student_id, s.id);
                                return (
                                  <div key={s.id} title={`Session ${s.session_number}: ${sp?.viewed_at ? 'Viewed' : 'Not viewed'}${sp?.quiz_score !== null && sp?.quiz_score !== undefined ? ` (Quiz: ${sp.quiz_score}%)` : ''}`}>
                                    {sp?.viewed_at ? (
                                      <CheckCircle className="w-4 h-4 text-emerald-500" />
                                    ) : (
                                      <span className="w-4 h-4 rounded-full border-2 border-gray-200 dark:border-gray-600 block" />
                                    )}
                                  </div>
                                );
                              })}
                              <span className="text-xs text-gray-400 ml-1">{stats.viewed}/{publishedSessions.length}</span>
                            </div>
                          </td>
                        )}
                        <td className="px-5 py-3 text-right">
                          <button
                            onClick={() => removeStudent(student.student_id, student.full_name)}
                            disabled={removingStudentId === student.student_id}
                            className="p-1.5 text-gray-400 hover:text-red-500 dark:hover:text-red-400 transition-colors disabled:opacity-50"
                            title={`Remove ${student.full_name}`}
                          >
                            {removingStudentId === student.student_id ? (
                              <Loader className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Sessions */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">Sessions</h2>
        <button
          onClick={() => setShowAddSession(!showAddSession)}
          className="flex items-center gap-2 px-3 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Session
        </button>
      </div>

      {/* Add session form */}
      {showAddSession && (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5 mb-4">
          <h3 className="font-semibold text-gray-900 dark:text-white mb-3">New Session</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Session Number
              </label>
              <input
                type="number"
                min={1}
                value={newSessionNumber}
                onChange={(e) => setNewSessionNumber(parseInt(e.target.value, 10))}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Title (optional)
              </label>
              <input
                type="text"
                value={newSessionTitle}
                onChange={(e) => setNewSessionTitle(e.target.value)}
                placeholder="e.g. Introduction to Surah Al-Baqarah"
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Date
              </label>
              <input
                type="date"
                value={newSessionDate}
                onChange={(e) => setNewSessionDate(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button
              onClick={() => setShowAddSession(false)}
              className="px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
            >
              Cancel
            </button>
            <button
              onClick={addSession}
              disabled={addingSession}
              className="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50 flex items-center gap-2"
            >
              {addingSession && <Loader className="w-4 h-4 animate-spin" />}
              Add Session
            </button>
          </div>
        </div>
      )}

      {/* Session list */}
      <div className="space-y-3">
        {sessions.length === 0 ? (
          <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-8 text-center">
            <Calendar className="w-10 h-10 text-gray-300 dark:text-gray-600 mx-auto mb-3" />
            <p className="text-gray-500 dark:text-gray-400">No sessions yet. Add your first session above.</p>
          </div>
        ) : (
          sessions.map((session) => {
            const insight = getInsightForSession(session.id);
            const isGenerating = generatingId === session.id || session.status === 'generating';
            const isNotifying = notifyingId === insight?.id;
            const stuckMinutes = session.status === 'generating' && session.updated_at
              ? Math.floor((Date.now() - new Date(session.updated_at).getTime()) / 60000)
              : 0;
            const isStuckGenerating = session.status === 'generating' && stuckMinutes >= 3;

            return (
              <div
                key={session.id}
                className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-5"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 flex items-center justify-center text-sm font-bold">
                      {session.session_number}
                    </div>
                    {editingSessionId === session.id ? (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="Session title (optional)"
                          className="px-2 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        />
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="px-2 py-1 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                        />
                        <div className="flex gap-1">
                          <button
                            onClick={() => saveSessionEdit(session.id)}
                            disabled={savingEdit}
                            className="px-3 py-1 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50 flex items-center gap-1"
                          >
                            {savingEdit && <Loader className="w-3 h-3 animate-spin" />}
                            Save
                          </button>
                          <button
                            onClick={() => setEditingSessionId(null)}
                            className="px-3 py-1 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <div>
                          <h3 className="font-semibold text-gray-900 dark:text-white">
                            {session.title || `Session ${session.session_number}`}
                          </h3>
                          <p className="text-xs text-gray-500 dark:text-gray-400">{formatDate(session.session_date)}</p>
                        </div>
                        <button
                          onClick={() => startEditingSession(session)}
                          className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                          title="Edit session details"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  {statusBadge(session.status, session.live_status)}
                </div>

                {/* Actions based on status */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Start / Rejoin class */}
                  {session.status === 'draft' && session.live_status !== 'live' && (
                    <button
                      onClick={() => startClass(session.id, session.session_number)}
                      disabled={startingClassId === session.id}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors disabled:opacity-50"
                    >
                      {startingClassId === session.id ? (
                        <Loader className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Video className="w-3.5 h-3.5" />
                      )}
                      Start Class
                    </button>
                  )}

                  {session.live_status === 'live' && (
                    <button
                      onClick={() => navigate(`/course/${course?.slug}/live/${session.session_number}`)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
                    >
                      <Radio className="w-3.5 h-3.5 animate-pulse" />
                      Rejoin Class
                    </button>
                  )}

                  {/* Recording processing */}
                  {session.status === 'recording' && (
                    <span className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-orange-600 dark:text-orange-400">
                      <Loader className="w-3.5 h-3.5 animate-spin" />
                      Recording processing...
                    </span>
                  )}

                  {/* Add/edit transcript */}
                  {(session.status === 'draft' || session.status === 'transcript_added' || session.status === 'recording') && (
                    <button
                      onClick={() => {
                        setActiveTranscriptSession(
                          activeTranscriptSession === session.id ? null : session.id
                        );
                        setTranscriptText(session.transcript || '');
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-gray-200 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {session.transcript ? 'Edit Transcript' : 'Add Transcript'}
                    </button>
                  )}

                  {/* Upload audio */}
                  <label
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-sm border rounded-lg transition-colors cursor-pointer ${
                      session.audio_url
                        ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
                        : 'border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
                    } ${uploadingAudioId === session.id ? 'opacity-50 pointer-events-none' : ''}`}
                  >
                    {uploadingAudioId === session.id ? (
                      <Loader className="w-3.5 h-3.5 animate-spin" />
                    ) : session.audio_url ? (
                      <Headphones className="w-3.5 h-3.5" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {session.audio_url ? 'Replace Audio' : 'Upload Audio'}
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadAudio(session.id, file);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {/* Teaching Plan */}
                  <button
                    onClick={() => {
                      setShowTeachingPlanSession(showTeachingPlanSession === session.id ? null : session.id);
                      if (showTeachingPlanSession !== session.id) teachingPlan.clearImages();
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-sm border rounded-lg transition-colors ${
                      (session.teaching_plan || session.teaching_plan_json)
                        ? 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20'
                        : 'border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    {(session.teaching_plan || session.teaching_plan_json) ? 'View Plan' : 'Teaching Plan'}
                  </button>

                  {/* Record Audio */}
                  {session.status === 'draft' && !session.transcript && (
                    <button
                      onClick={async () => {
                        if (recordingSessionId === session.id && recording.isRecording) {
                          recording.stopRecording();
                        } else if (!recording.isRecording) {
                          setRecordingSessionId(session.id);
                          try { await recording.startRecording(); } catch { toast.error('Microphone access denied'); setRecordingSessionId(null); }
                        }
                      }}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-sm border rounded-lg transition-colors ${
                        recordingSessionId === session.id && recording.isRecording
                          ? 'border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20'
                          : 'border-gray-200 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
                      }`}
                    >
                      {recordingSessionId === session.id && recording.isRecording ? (
                        <>
                          <Square className="w-3.5 h-3.5" />
                          Stop {recording.formatTime(recording.recordingTime)}
                        </>
                      ) : (
                        <>
                          <Mic className="w-3.5 h-3.5" />
                          Record Audio
                        </>
                      )}
                    </button>
                  )}

                  {/* Generate insights */}
                  {(session.status === 'transcript_added' || session.status === 'published') && (
                    <button
                      onClick={() => generateInsights(session.id)}
                      disabled={isGenerating}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 border border-purple-200 dark:border-purple-800 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/30 transition-colors disabled:opacity-50"
                    >
                      {isGenerating ? (
                        <Loader className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {session.status === 'published' ? 'Regenerate' : 'Generate Insights'}
                    </button>
                  )}

                  {/* Retry stuck generation — status stays 'generating' forever if the
                      AI call hangs or the function times out mid-stream, with no
                      other affordance to recover. Re-invoking is safe: it doesn't
                      check current status and inserts/updates course_insights either way. */}
                  {session.status === 'generating' && (
                    <button
                      onClick={() => generateInsights(session.id)}
                      disabled={generatingId === session.id}
                      title={isStuckGenerating
                        ? `Stuck generating for ${stuckMinutes} min — click to retry`
                        : 'Still generating — click if this looks stuck'}
                      className={`flex items-center gap-1.5 px-3 py-1.5 text-sm border rounded-lg transition-colors disabled:opacity-50 ${
                        isStuckGenerating
                          ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/30'
                          : 'border-gray-200 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700'
                      }`}
                    >
                      {generatingId === session.id ? (
                        <Loader className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      {isStuckGenerating ? `Retry (stuck ${stuckMinutes}m)` : 'Retry if stuck'}
                    </button>
                  )}

                  {/* Notify students */}
                  {insight && session.status === 'published' && (
                    <button
                      onClick={() => notifyStudents(insight.id)}
                      disabled={isNotifying}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors disabled:opacity-50"
                    >
                      {isNotifying ? (
                        <Loader className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {insight.notifications_sent
                        ? `Resend (${insight.notification_count} sent)`
                        : 'Notify Students'}
                    </button>
                  )}

                  {/* View insights */}
                  {insight && course?.slug && (
                    <Link
                      to={`/course/${course.slug}/session/${session.session_number}`}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      View Notes
                    </Link>
                  )}

                  {/* Download study notes as PDF — opens the notes page and
                      auto-triggers the browser print dialog there */}
                  {insight && course?.slug && (
                    <Link
                      to={`/course/${course.slug}/session/${session.session_number}?autoprint=1`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-600 dark:text-gray-400 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                      title="Opens the notes in a new tab and prompts to save as PDF"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PDF
                    </Link>
                  )}
                </div>

                {/* Transcript textarea */}
                {activeTranscriptSession === session.id && (
                  <div className="mt-4 border-t border-gray-100 dark:border-gray-700 pt-4">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                      Paste transcript below
                    </label>
                    <textarea
                      value={transcriptText}
                      onChange={(e) => setTranscriptText(e.target.value)}
                      rows={10}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm font-mono resize-y"
                      placeholder="Paste the lesson transcript here..."
                    />
                    <div className="flex items-center justify-between mt-3">
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {transcriptText.length > 0 &&
                          `${transcriptText.split(/\s+/).length.toLocaleString()} words`}
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            setActiveTranscriptSession(null);
                            setTranscriptText('');
                          }}
                          className="px-3 py-1.5 text-sm text-gray-600 dark:text-gray-400"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => saveTranscript(session.id)}
                          disabled={savingTranscript || !transcriptText.trim()}
                          className="px-4 py-1.5 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50 flex items-center gap-2"
                        >
                          {savingTranscript && <Loader className="w-3.5 h-3.5 animate-spin" />}
                          Save Transcript
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Browser recording preview */}
                {recordingSessionId === session.id && !recording.isRecording && recording.audioUrl && (
                  <div className="mt-4 border-t border-gray-100 dark:border-gray-700 pt-4">
                    <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Recording Preview</p>
                    <audio src={recording.audioUrl} controls className="w-full mb-3" />
                    <div className="flex gap-2">
                      <button
                        onClick={() => transcribeAndSaveRecording(session.id)}
                        disabled={transcribingAudio}
                        className="flex items-center gap-1.5 px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50"
                      >
                        {transcribingAudio ? <Loader className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                        {transcribingAudio ? 'Transcribing...' : 'Transcribe & Generate Notes'}
                      </button>
                      <button
                        onClick={() => { recording.discardRecording(); setRecordingSessionId(null); }}
                        className="px-3 py-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}

                {/* Teaching plan section */}
                {showTeachingPlanSession === session.id && (
                  <div className="mt-4 border-t border-gray-100 dark:border-gray-700 pt-4">
                    {!session.teaching_plan && !session.teaching_plan_json ? (
                      <>
                        <p className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-3">
                          Upload book pages to generate a teaching plan
                        </p>
                        <input
                          ref={teachingPlanFileRef}
                          type="file"
                          accept="image/*"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files) teachingPlan.addImages(e.target.files);
                            e.target.value = '';
                          }}
                        />
                        <button
                          onClick={() => teachingPlanFileRef.current?.click()}
                          className="w-full py-8 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl hover:border-amber-400 dark:hover:border-amber-500 transition-colors text-gray-500 dark:text-gray-400 hover:text-amber-600 dark:hover:text-amber-400"
                        >
                          <ImageIcon className="w-8 h-8 mx-auto mb-2" />
                          <p className="text-sm">Click to upload book page photos</p>
                          <p className="text-xs mt-1">PNG, JPG — multiple pages supported</p>
                        </button>

                        {teachingPlan.previews.length > 0 && (
                          <>
                            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 mt-3">
                              {teachingPlan.previews.map((src, i) => (
                                <div key={i} className="relative group">
                                  <img src={src} className="rounded-lg w-full h-24 object-cover border border-gray-200 dark:border-gray-600" />
                                  <button
                                    onClick={() => teachingPlan.removeImage(i)}
                                    className="absolute top-1 right-1 w-5 h-5 bg-red-500 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                            <button
                              onClick={() => generateTeachingPlan(session.id)}
                              disabled={generatingPlanId === session.id}
                              className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition-colors disabled:opacity-50"
                            >
                              {generatingPlanId === session.id ? (
                                <><Loader className="w-4 h-4 animate-spin" /> Generating Teaching Plan...</>
                              ) : (
                                <><Sparkles className="w-4 h-4" /> Generate Teaching Plan ({teachingPlan.images.length} page{teachingPlan.images.length !== 1 ? 's' : ''})</>
                              )}
                            </button>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Teaching Plan</h4>
                          <div className="flex gap-2">
                            <button
                              onClick={() => session.teaching_plan_json
                                ? printTeachingPlanJson(session.teaching_plan_json, session.title || `Session ${session.session_number}`)
                                : printTeachingPlan(session.teaching_plan!, session.title || `Session ${session.session_number}`)}
                              className="flex items-center gap-1 px-2.5 py-1 text-xs border border-gray-200 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700"
                            >
                              <Printer className="w-3 h-3" /> Print
                            </button>
                            <button
                              onClick={async () => {
                                await supabase.from('course_sessions').update({ teaching_plan: null, teaching_plan_json: null, teaching_plan_generated_at: null }).eq('id', session.id);
                                fetchData();
                              }}
                              className="flex items-center gap-1 px-2.5 py-1 text-xs text-red-600 dark:text-red-400 border border-red-200 dark:border-red-800 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20"
                            >
                              <Sparkles className="w-3 h-3" /> Regenerate
                            </button>
                          </div>
                        </div>
                        <div className="bg-gray-50 dark:bg-gray-800 rounded-xl p-4 max-h-[600px] overflow-y-auto">
                          {session.teaching_plan_json ? (
                            <TeachingPlanCueSheet plan={session.teaching_plan_json} />
                          ) : (
                            <div className="prose prose-sm dark:prose-invert max-w-none">
                              <ReactMarkdown>{session.teaching_plan}</ReactMarkdown>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* Insight meta */}
                {insight && (
                  <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center gap-4 text-xs text-gray-500 dark:text-gray-400">
                    <span className="flex items-center gap-1">
                      <CheckCircle className="w-3 h-3 text-emerald-500" />
                      Notes generated
                    </span>
                    {insight.processing_time_ms && (
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {Math.round(insight.processing_time_ms / 1000)}s
                      </span>
                    )}
                    {insight.notifications_sent && (
                      <span className="flex items-center gap-1">
                        <Send className="w-3 h-3 text-blue-500" />
                        {insight.notification_count} notified
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

    </div>
  );
}
