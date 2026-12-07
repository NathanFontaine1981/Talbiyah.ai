import { useState, useEffect, Fragment } from 'react';
import {
  Heart,
  Search,
  Loader2,
  ChevronDown,
  ChevronUp,
  Check,
  X,
  Clock,
  Users,
  Phone,
  Mail,
  Award,
  Download,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { downloadShahadaCertificate } from '../../utils/generateShahadaCertificate';

interface ShahadaRequest {
  id: string;
  full_name: string;
  phone_number: string | null;
  phone_country_code: string | null;
  email: string | null;
  status: string;
  admin_notes: string | null;
  shahada_taken: boolean;
  shahada_date: string | null;
  date_of_birth: string | null;
  authenticator_name: string | null;
  witness_1_name: string | null;
  witness_2_name: string | null;
  created_at: string;
  updated_at: string;
}

const STATUS_OPTIONS = ['pending', 'contacted', 'completed', 'follow-up'] as const;

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400',
  contacted: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  completed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  'follow-up': 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400',
};

export default function ShahadaRequests() {
  const [requests, setRequests] = useState<ShahadaRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [shahadaFilter, setShahadaFilter] = useState<string>('all');
  const [expandedNotes, setExpandedNotes] = useState<string | null>(null);
  const [editingNotes, setEditingNotes] = useState<{ id: string; value: string } | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [certRow, setCertRow] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  // "Add new Muslim" — admins manually register a revert who took their shahada
  // offline (and may need a certificate). Defaults assume they have embraced
  // Islam already; the admin can untick if it is only a follow-up contact.
  const emptyForm = {
    full_name: '',
    phone_country_code: '',
    phone_number: '',
    email: '',
    date_of_birth: '',
    status: 'completed',
    shahada_taken: true,
    shahada_date: new Date().toISOString().split('T')[0],
    admin_notes: '',
  };
  const [showAddForm, setShowAddForm] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });

  useEffect(() => {
    loadRequests();
  }, []);

  function setFormField<K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function handleAddMuslim() {
    if (!form.full_name.trim()) {
      setAddError('Full name is required.');
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        // phone_number is NOT NULL in the DB; store '' when the admin has none.
        phone_number: form.phone_number.trim(),
        phone_country_code: form.phone_country_code.trim() || null,
        email: form.email.trim() || null,
        status: form.status,
        admin_notes: form.admin_notes.trim() || null,
        shahada_taken: form.shahada_taken,
        shahada_date: form.shahada_taken
          ? (form.shahada_date ? new Date(form.shahada_date).toISOString() : new Date().toISOString())
          : null,
        date_of_birth: form.date_of_birth || null,
      };

      const { data, error } = await supabase
        .from('shahada_requests')
        .insert(payload)
        .select('*')
        .single();

      if (error) throw error;

      if (data) {
        setRequests(prev => [data as ShahadaRequest, ...prev]);
      }
      setForm({ ...emptyForm });
      setShowAddForm(false);
    } catch (err: any) {
      console.error('Error adding new Muslim:', err);
      setAddError(err?.message || 'Could not add this person. Please try again.');
    } finally {
      setAdding(false);
    }
  }

  async function loadRequests() {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('shahada_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (err) {
      console.error('Error loading shahada requests:', err);
    } finally {
      setLoading(false);
    }
  }

  async function updateField(id: string, field: string, value: any) {
    setSaving(id);
    try {
      const { error } = await supabase
        .from('shahada_requests')
        .update({ [field]: value, updated_at: new Date().toISOString() })
        .eq('id', id);

      if (error) throw error;

      setRequests(prev =>
        prev.map(r => (r.id === id ? { ...r, [field]: value, updated_at: new Date().toISOString() } : r))
      );
    } catch (err) {
      console.error(`Error updating ${field}:`, err);
    } finally {
      setSaving(null);
    }
  }

  async function toggleShahadaTaken(request: ShahadaRequest) {
    const newValue = !request.shahada_taken;
    const updates: Record<string, any> = {
      shahada_taken: newValue,
      updated_at: new Date().toISOString(),
    };
    if (newValue && !request.shahada_date) {
      updates.shahada_date = new Date().toISOString();
    }
    if (!newValue) {
      updates.shahada_date = null;
    }

    setSaving(request.id);
    try {
      const { error } = await supabase
        .from('shahada_requests')
        .update(updates)
        .eq('id', request.id);

      if (error) throw error;

      setRequests(prev =>
        prev.map(r => (r.id === request.id ? { ...r, ...updates } : r))
      );
    } catch (err) {
      console.error('Error toggling shahada_taken:', err);
    } finally {
      setSaving(null);
    }
  }

  function saveNotes(id: string) {
    if (!editingNotes) return;
    updateField(id, 'admin_notes', editingNotes.value || null);
    setEditingNotes(null);
    setExpandedNotes(null);
  }

  async function handleDownloadCertificate(request: ShahadaRequest) {
    setDownloading(request.id);
    try {
      await downloadShahadaCertificate({
        fullName: request.full_name,
        dateOfBirth: request.date_of_birth,
        declarationDate: request.shahada_date,
        authenticator: request.authenticator_name,
        witness1: request.witness_1_name,
        witness2: request.witness_2_name,
      });
    } catch (err) {
      console.error('Error generating certificate:', err);
      alert('Could not generate the certificate. Please try again.');
    } finally {
      setDownloading(null);
    }
  }

  // Filtering
  const filtered = requests.filter(r => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (shahadaFilter === 'taken' && !r.shahada_taken) return false;
    if (shahadaFilter === 'not_taken' && r.shahada_taken) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        r.full_name.toLowerCase().includes(q) ||
        (r.email && r.email.toLowerCase().includes(q)) ||
        (r.phone_number && r.phone_number.includes(q))
      );
    }
    return true;
  });

  // Counts
  const counts = {
    total: requests.length,
    pending: requests.filter(r => r.status === 'pending').length,
    contacted: requests.filter(r => r.status === 'contacted').length,
    shahadaTaken: requests.filter(r => r.shahada_taken).length,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-3">
            <Heart className="w-7 h-7 text-rose-500" />
            Shahada Requests
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            Manage and track shahada request submissions
          </p>
        </div>
        <button
          onClick={() => {
            setForm({ ...emptyForm });
            setAddError(null);
            setShowAddForm(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-white text-sm font-medium hover:bg-emerald-600 transition-colors shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Add new Muslim
        </button>
      </div>

      {/* Count badges */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
              <Users className="w-5 h-5 text-gray-600 dark:text-gray-300" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{counts.total}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Total</p>
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-yellow-100 dark:bg-yellow-900/30 flex items-center justify-center">
              <Clock className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{counts.pending}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Pending</p>
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
              <Phone className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{counts.contacted}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Contacted</p>
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center">
              <Heart className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <p className="text-2xl font-bold text-gray-900 dark:text-white">{counts.shahadaTaken}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Shahada Taken</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search by name, email, or phone..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value)}
          className="px-4 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
        >
          <option value="all">All Statuses</option>
          {STATUS_OPTIONS.map(s => (
            <option key={s} value={s}>
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <select
          value={shahadaFilter}
          onChange={e => setShahadaFilter(e.target.value)}
          className="px-4 py-2.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
        >
          <option value="all">All Shahada Status</option>
          <option value="taken">Shahada Taken</option>
          <option value="not_taken">Not Yet Taken</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
                <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Name</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Contact</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Status</th>
                <th className="text-center px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Shahada</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Shahada Date</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Submitted</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Notes</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-400">Certificate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-700/50">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-gray-500 dark:text-gray-400">
                    {requests.length === 0 ? 'No shahada requests yet.' : 'No requests match your filters.'}
                  </td>
                </tr>
              ) : (
                filtered.map(request => (
                  <Fragment key={request.id}>
                  <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                    {/* Name */}
                    <td className="px-4 py-3">
                      <span className="font-medium text-gray-900 dark:text-white">{request.full_name}</span>
                    </td>

                    {/* Contact */}
                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        {request.phone_number && (
                          <div className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
                            <Phone className="w-3.5 h-3.5 text-gray-400" />
                            <span>{request.phone_country_code ? `+${request.phone_country_code} ` : ''}{request.phone_number}</span>
                          </div>
                        )}
                        {request.email && (
                          <div className="flex items-center gap-1.5 text-gray-600 dark:text-gray-300">
                            <Mail className="w-3.5 h-3.5 text-gray-400" />
                            <span className="truncate max-w-[180px]">{request.email}</span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Status dropdown */}
                    <td className="px-4 py-3">
                      <select
                        value={request.status}
                        onChange={e => updateField(request.id, 'status', e.target.value)}
                        disabled={saving === request.id}
                        className={`px-2.5 py-1 rounded-full text-xs font-medium border-0 cursor-pointer ${STATUS_COLORS[request.status] || 'bg-gray-100 text-gray-800'} focus:ring-2 focus:ring-emerald-500`}
                      >
                        {STATUS_OPTIONS.map(s => (
                          <option key={s} value={s}>
                            {s.charAt(0).toUpperCase() + s.slice(1)}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* Shahada taken toggle */}
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => toggleShahadaTaken(request)}
                        disabled={saving === request.id}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                          request.shahada_taken
                            ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-200 dark:hover:bg-emerald-900/50'
                            : 'bg-gray-100 dark:bg-gray-700 text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600'
                        }`}
                        title={request.shahada_taken ? 'Mark as not taken' : 'Mark as taken'}
                      >
                        {request.shahada_taken ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                      </button>
                    </td>

                    {/* Shahada date */}
                    <td className="px-4 py-3">
                      {request.shahada_taken ? (
                        <input
                          type="date"
                          value={request.shahada_date ? new Date(request.shahada_date).toISOString().split('T')[0] : ''}
                          onChange={e =>
                            updateField(request.id, 'shahada_date', e.target.value ? new Date(e.target.value).toISOString() : null)
                          }
                          disabled={saving === request.id}
                          className="px-2 py-1 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                        />
                      ) : (
                        <span className="text-gray-400 text-xs">—</span>
                      )}
                    </td>

                    {/* Submitted date */}
                    <td className="px-4 py-3">
                      <span className="text-gray-500 dark:text-gray-400 text-xs">
                        {new Date(request.created_at).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </td>

                    {/* Notes */}
                    <td className="px-4 py-3">
                      {expandedNotes === request.id ? (
                        <div className="space-y-2">
                          <textarea
                            value={editingNotes?.value ?? request.admin_notes ?? ''}
                            onChange={e =>
                              setEditingNotes({ id: request.id, value: e.target.value })
                            }
                            rows={3}
                            className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-none"
                            placeholder="Add admin notes..."
                            autoFocus
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => saveNotes(request.id)}
                              disabled={saving === request.id}
                              className="px-3 py-1 text-xs bg-emerald-500 text-white rounded-lg hover:bg-emerald-600 transition-colors"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => {
                                setExpandedNotes(null);
                                setEditingNotes(null);
                              }}
                              className="px-3 py-1 text-xs bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-500 transition-colors"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setExpandedNotes(request.id);
                            setEditingNotes({ id: request.id, value: request.admin_notes || '' });
                          }}
                          className="text-left text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 transition-colors max-w-[200px] truncate block"
                        >
                          {request.admin_notes || 'Click to add notes...'}
                        </button>
                      )}
                    </td>

                    {/* Certificate */}
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setCertRow(certRow === request.id ? null : request.id)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                      >
                        <Award className="w-3.5 h-3.5" />
                        Certificate
                        {certRow === request.id ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </td>
                  </tr>

                  {certRow === request.id && (
                    <tr className="bg-gray-50 dark:bg-gray-900/40">
                      <td colSpan={8} className="px-4 py-4">
                        <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
                          <div className="flex items-center gap-2 mb-3">
                            <Award className="w-4 h-4 text-rose-500" />
                            <span className="text-sm font-semibold text-gray-900 dark:text-white">Certificate of Embracing Islam</span>
                          </div>
                          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                            Full name and declaration date (shahada date) fill automatically. Authenticator and witness names below are optional; signature lines are left blank to be signed in person.
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                            <label className="block">
                              <span className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Date of Birth</span>
                              <input
                                type="date"
                                defaultValue={request.date_of_birth ? new Date(request.date_of_birth).toISOString().split('T')[0] : ''}
                                onBlur={e => updateField(request.id, 'date_of_birth', e.target.value || null)}
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Authenticator</span>
                              <input
                                type="text"
                                defaultValue={request.authenticator_name || ''}
                                onBlur={e => updateField(request.id, 'authenticator_name', e.target.value.trim() || null)}
                                placeholder="e.g. Imam name"
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Witness 1</span>
                              <input
                                type="text"
                                defaultValue={request.witness_1_name || ''}
                                onBlur={e => updateField(request.id, 'witness_1_name', e.target.value.trim() || null)}
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                              />
                            </label>
                            <label className="block">
                              <span className="block text-xs text-gray-500 dark:text-gray-400 mb-1">Witness 2</span>
                              <input
                                type="text"
                                defaultValue={request.witness_2_name || ''}
                                onBlur={e => updateField(request.id, 'witness_2_name', e.target.value.trim() || null)}
                                className="w-full px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-xs focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                              />
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              onClick={() => handleDownloadCertificate(request)}
                              disabled={downloading === request.id}
                              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-60 transition-colors"
                            >
                              {downloading === request.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                              Download Certificate (PDF)
                            </button>
                            {!request.shahada_date && (
                              <span className="text-xs text-amber-600 dark:text-amber-400">
                                No shahada date set — the declaration date will be blank. Mark shahada as taken first.
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add new Muslim modal */}
      {showAddForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => !adding && setShowAddForm(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-emerald-500" />
                Add new Muslim
              </h2>
              <button
                onClick={() => setShowAddForm(false)}
                disabled={adding}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <label className="block">
                <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Full name <span className="text-rose-500">*</span>
                </span>
                <input
                  type="text"
                  value={form.full_name}
                  onChange={e => setFormField('full_name', e.target.value)}
                  autoFocus
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </label>

              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Country code</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.phone_country_code}
                    onChange={e => setFormField('phone_country_code', e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="44"
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </label>
                <label className="block col-span-2">
                  <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Phone number</span>
                  <input
                    type="tel"
                    value={form.phone_number}
                    onChange={e => setFormField('phone_number', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={e => setFormField('email', e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date of birth</span>
                  <input
                    type="date"
                    value={form.date_of_birth}
                    onChange={e => setFormField('date_of_birth', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  />
                </label>
                <label className="block">
                  <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Status</span>
                  <select
                    value={form.status}
                    onChange={e => setFormField('status', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                  >
                    {STATUS_OPTIONS.map(s => (
                      <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.shahada_taken}
                    onChange={e => setFormField('shahada_taken', e.target.checked)}
                    className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500"
                  />
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Shahada already taken</span>
                </label>
                {form.shahada_taken && (
                  <label className="block">
                    <span className="block text-sm text-gray-500 dark:text-gray-400 mb-1">Shahada date</span>
                    <input
                      type="date"
                      value={form.shahada_date}
                      onChange={e => setFormField('shahada_date', e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    />
                  </label>
                )}
              </div>

              <label className="block">
                <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Admin notes</span>
                <textarea
                  rows={2}
                  value={form.admin_notes}
                  onChange={e => setFormField('admin_notes', e.target.value)}
                  placeholder="How they came to us, follow-up needed, etc."
                  className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-emerald-500 focus:border-transparent resize-none"
                />
              </label>

              {addError && (
                <p className="text-sm text-rose-600 dark:text-rose-400">{addError}</p>
              )}
            </div>

            <div className="flex justify-end gap-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700">
              <button
                onClick={() => setShowAddForm(false)}
                disabled={adding}
                className="px-4 py-2 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={handleAddMuslim}
                disabled={adding || !form.full_name.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 text-white text-sm font-medium hover:bg-emerald-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                Add to register
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
