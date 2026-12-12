import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, FileText, Clock, ChevronRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';

/**
 * "Recent sessions" card for the logged-in dashboards.
 *
 * Shows the most recent group-course sessions the viewer is connected to
 * (enrolled courses for a student, taught courses for a teacher) and links each
 * published session straight to its study notes. Renders nothing if the viewer
 * has no relevant sessions, so it stays out of the way for everyone else.
 */

interface RecentSession {
  id: string;
  session_number: number;
  title: string | null;
  session_date: string | null;
  status: string;
  group_session_id: string;
  courseName: string;
  slug: string | null;
  hasNotes: boolean;
}

interface Props {
  userId: string | null;
  mode: 'student' | 'teacher';
  /** How many recent sessions to show (default 5). */
  limit?: number;
}

export default function RecentCourseSessionsCard({ userId, mode, limit = 5 }: Props) {
  const [sessions, setSessions] = useState<RecentSession[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!userId) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        // 1) Which courses is this viewer connected to?
        let courseIds: string[] = [];
        if (mode === 'student') {
          const { data: enrolments } = await supabase
            .from('group_session_participants')
            .select('group_session_id')
            .eq('student_id', userId);
          courseIds = [...new Set((enrolments || []).map((e: any) => e.group_session_id).filter(Boolean))];
        } else {
          const { data: taught } = await supabase
            .from('group_sessions')
            .select('id')
            .or(`teacher_id.eq.${userId},created_by.eq.${userId}`);
          courseIds = [...new Set((taught || []).map((c: any) => c.id).filter(Boolean))];
        }

        if (courseIds.length === 0) {
          if (!cancelled) { setSessions([]); setLoading(false); }
          return;
        }

        // 2) Course names/slugs for those courses.
        const { data: courses } = await supabase
          .from('group_sessions')
          .select('id, name, slug')
          .in('id', courseIds);
        const courseMap = new Map<string, { name: string; slug: string | null }>();
        (courses || []).forEach((c: any) => courseMap.set(c.id, { name: c.name, slug: c.slug }));

        // 3) Recent sessions across those courses (newest first).
        const { data: rows } = await supabase
          .from('course_sessions')
          .select('id, session_number, title, session_date, status, group_session_id')
          .in('group_session_id', courseIds)
          .in('status', ['published', 'generating', 'transcript_added', 'ended'])
          .order('session_date', { ascending: false, nullsFirst: false })
          .order('session_number', { ascending: false })
          .limit(limit);

        const sessionRows = rows || [];
        if (sessionRows.length === 0) {
          if (!cancelled) { setSessions([]); setLoading(false); }
          return;
        }

        // 4) Which of these have published study notes?
        const { data: insightRows } = await supabase
          .from('course_insights')
          .select('course_session_id')
          .in('course_session_id', sessionRows.map((s: any) => s.id));
        const withNotes = new Set((insightRows || []).map((i: any) => i.course_session_id));

        const mapped: RecentSession[] = sessionRows.map((s: any) => {
          const course = courseMap.get(s.group_session_id);
          return {
            id: s.id,
            session_number: s.session_number,
            title: s.title,
            session_date: s.session_date,
            status: s.status,
            group_session_id: s.group_session_id,
            courseName: course?.name || 'Course',
            slug: course?.slug || null,
            hasNotes: s.status === 'published' && withNotes.has(s.id),
          };
        });

        if (!cancelled) { setSessions(mapped); setLoading(false); }
      } catch (e) {
        console.error('RecentCourseSessionsCard load error:', e);
        if (!cancelled) { setSessions([]); setLoading(false); }
      }
    })();

    return () => { cancelled = true; };
  }, [userId, mode, limit]);

  // Stay out of the way when there's nothing to show.
  if (loading || sessions.length === 0) return null;

  const formatDate = (d: string | null) =>
    d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';

  return (
    <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-4">
        <BookOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
        <h3 className="text-base font-semibold text-gray-900 dark:text-white">Recent sessions</h3>
      </div>

      <ul className="divide-y divide-gray-100 dark:divide-gray-700">
        {sessions.map((s) => {
          const notesHref = s.slug ? `/course/${s.slug}/session/${s.session_number}` : null;
          return (
            <li key={s.id} className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                  {s.courseName} · Session {s.session_number}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                  {s.title || 'Untitled'}{s.session_date ? ` · ${formatDate(s.session_date)}` : ''}
                </p>
              </div>

              {s.hasNotes && notesHref ? (
                <Link
                  to={notesHref}
                  className="shrink-0 inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300"
                >
                  <FileText className="w-4 h-4" />
                  Study notes
                  <ChevronRight className="w-4 h-4" />
                </Link>
              ) : (
                <span className="shrink-0 inline-flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">
                  <Clock className="w-3.5 h-3.5" />
                  Notes coming soon
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
