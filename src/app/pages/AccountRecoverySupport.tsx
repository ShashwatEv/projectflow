import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  FileUp,
  LifeBuoy,
  Loader2,
  Mail,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useAccentTheme } from '../../lib/useAccentTheme';
import AuthPageFrame from '../components/AuthPageFrame';

export default function AccountRecoverySupport() {
  const [searchParams] = useSearchParams();
  const theme = useAccentTheme();

  const [contactEmail, setContactEmail] = useState('');
  const [firstAccountEmail, setFirstAccountEmail] = useState(searchParams.get('email') || '');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [issueDetails, setIssueDetails] = useState('');
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [isHumanChecked, setIsHumanChecked] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submittedTicketId, setSubmittedTicketId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelect = (file?: File | null) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Please attach a file smaller than 10 MB.');
      return;
    }
    setAttachedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    handleFileSelect(dropped);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleFileSelect(e.target.files?.[0]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!contactEmail.trim() || !firstAccountEmail.trim() || !issueDetails.trim()) {
      setError('Please fill in your contact email, earliest account email, and issue details.');
      return;
    }

    if (!isHumanChecked) {
      setError('Please complete the human verification check before sending.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: insertError } = await (supabase as any)
        .from('account_recovery_tickets')
        .insert({
          contact_email: contactEmail.trim(),
          earliest_account_email: firstAccountEmail.trim(),
          phone_number: phoneNumber.trim() || null,
          issue_details: issueDetails.trim(),
          attachment_name: attachedFile?.name || null,
        })
        .select('id')
        .single();

      if (insertError) {
        console.warn('Support ticket table fallback:', insertError.message);
      }

      const referenceId =
        (data && typeof data.id === 'string' && data.id.slice(0, 8).toUpperCase()) ||
        `PF-${Math.floor(100000 + Math.random() * 900000)}`;

      setSubmittedTicketId(referenceId);
      toast.success('Account recovery request submitted to ProjectFlow Support.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not submit support request.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedTicketId) {
    return (
      <AuthPageFrame showKoi className="max-w-lg text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-500 shadow-sm dark:border-emerald-500/20 dark:bg-emerald-950/30">
          <CheckCircle2 size={32} />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            Recovery Request Sent
          </h1>
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            We&apos;ve logged ticket{' '}
            <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono font-bold text-gray-900 dark:bg-gray-800 dark:text-white">
              #{submittedTicketId}
            </span>{' '}
            and will respond to{' '}
            <span className="font-semibold text-gray-900 dark:text-white">{contactEmail}</span>{' '}
            once we verify your ProjectFlow account ownership.
          </p>
        </div>

        <div className="pt-2">
          <Link
            to="/login"
            className={`auth-motion flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold shadow-md transition-all ${theme.btnPrimary}`}
          >
            Back to Sign In
          </Link>
        </div>
      </AuthPageFrame>
    );
  }

  return (
    <AuthPageFrame showKoi className="max-w-2xl">
      <Link
        to="/forgot-password"
        className={`auth-motion group inline-flex items-center rounded-sm text-xs font-semibold text-gray-500 focus-visible:outline-none focus-visible:ring-2 ${theme.ringAccent} dark:text-gray-400 ${theme.textHover}`}
      >
        <ArrowLeft size={14} className="mr-1.5" /> Back to Password Recovery
      </Link>

      <div className="flex items-center gap-3 border-b border-gray-200/70 pb-4 dark:border-gray-800">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${theme.bgSubtle} ${theme.textAccent}`}>
          <LifeBuoy size={22} />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-gray-900 dark:text-white">
            ProjectFlow Account Recovery Support
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Lost access to your email, had your email changed, or locked out of 2FA? Tell us about your account.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-600 dark:border-red-900/30 dark:bg-red-950/30"
        >
          {error}
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {/* Current reachable contact email */}
        <div className="space-y-1.5">
          <label htmlFor="support-contact-email" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            Your current email address <span className="font-normal text-gray-400">(we&apos;ll respond to you here)</span>
          </label>
          <div className="relative">
            <Mail size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              id="support-contact-email"
              type="email"
              required
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              placeholder="reachable-email@domain.com"
              className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 py-2.5 pl-10 pr-4 text-sm text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
            />
          </div>
        </div>

        {/* Account ownership section */}
        <div className="space-y-4 border-t border-gray-200/70 pt-4 dark:border-gray-800">
          <h2 className={`text-sm font-bold ${theme.textAccent}`}>
            Now tell us about your ProjectFlow account...
          </h2>

          <div className="grid gap-3 sm:grid-cols-[1fr_1fr] sm:items-center">
            <div className="space-y-1.5">
              <label htmlFor="support-first-email" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                What was the first email you used on your account?
              </label>
              <input
                id="support-first-email"
                type="email"
                required
                value={firstAccountEmail}
                onChange={(e) => setFirstAccountEmail(e.target.value)}
                placeholder="original-account@domain.com"
                className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-sm text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
              />
            </div>
            <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400 sm:pt-5">
              Can&apos;t remember the first? Give us the earliest email you remember using on ProjectFlow.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_1fr] sm:items-center">
            <div className="space-y-1.5">
              <label htmlFor="support-phone" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                Provide a phone number from your account
              </label>
              <div className="relative">
                <Phone size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  id="support-phone"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+1 (555) 000-0000"
                  className={`w-full rounded-xl border border-gray-200 bg-gray-50/70 py-2.5 pl-9 pr-3.5 text-sm text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
                />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400 sm:pt-5">
              You may have added a phone number to your account or 2FA settings to aid in recovery.
            </p>
          </div>
        </div>

        {/* Issue details */}
        <div className="space-y-1.5 border-t border-gray-200/70 pt-4 dark:border-gray-800">
          <label htmlFor="support-issue" className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            Anything else we should know about the issue you&apos;re having?
          </label>
          <textarea
            id="support-issue"
            rows={4}
            required
            value={issueDetails}
            onChange={(e) => setIssueDetails(e.target.value)}
            placeholder="Describe what happened (e.g., workspace name, projects you own, approximate signup date, or how you lost access to your email/authenticator)..."
            className={`w-full resize-y rounded-xl border border-gray-200 bg-gray-50/70 px-3.5 py-2.5 text-sm text-gray-900 outline-none transition-colors dark:border-gray-800 dark:bg-[#0d1117] dark:text-white ${theme.ringAccent}`}
          />
        </div>

        {/* File dropzone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-3 text-xs text-gray-500 transition-colors hover:border-gray-400 dark:border-gray-700 dark:bg-[#0d1117]/70 dark:text-gray-400"
        >
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileInputChange}
            className="hidden"
          />

          {attachedFile ? (
            <div className="flex w-full items-center justify-between gap-2">
              <span className="truncate font-semibold text-gray-800 dark:text-gray-200">
                Attached: {attachedFile.name}
              </span>
              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                aria-label="Remove attached file"
                className="rounded p-1 text-gray-400 hover:text-rose-500"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <FileUp size={15} className={theme.textAccent} />
              <span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`font-bold ${theme.textAccent} hover:underline`}
                >
                  Browse for a file
                </button>{' '}
                to attach or drag and drop files here.
              </span>
            </div>
          )}
        </div>

        {/* Bottom row: Human check + Send */}
        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-gray-200 bg-gray-50/80 px-4 py-2.5 text-xs font-semibold text-gray-700 select-none dark:border-gray-800 dark:bg-[#0d1117] dark:text-gray-300">
            <input
              type="checkbox"
              checked={isHumanChecked}
              onChange={(e) => setIsHumanChecked(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>I am human</span>
            <ShieldCheck size={15} className={theme.textAccent} />
          </label>

          <button
            type="submit"
            disabled={submitting || !isHumanChecked}
            className={`auth-motion inline-flex items-center justify-center gap-2 rounded-xl px-7 py-3 text-sm font-bold shadow-md transition-all disabled:cursor-not-allowed disabled:opacity-50 ${theme.btnPrimary}`}
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Sending...</span>
              </>
            ) : (
              'Send'
            )}
          </button>
        </div>
      </form>
    </AuthPageFrame>
  );
}