import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabaseClient';
import { useLocation } from 'react-router-dom';
import { getSafeReturnPath } from '../../lib/authRedirect';
import { Button } from '../../components/ui/button';

export default function GoogleSignInButton() {
  const location = useLocation();
  const [loading, setLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      const isDesktop = window.projectFlowDesktop?.isDesktop ?? false;
      const returnTo = getSafeReturnPath(location.state?.from ?? location.state?.returnTo);
      sessionStorage.setItem(
        isDesktop ? 'pf_desktop_auth_return_to' : 'pf_web_auth_return_to',
        returnTo
      );
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: isDesktop
            ? import.meta.env.VITE_DESKTOP_AUTH_REDIRECT_URL || 'projectflow://auth/callback'
            : `${window.location.origin}/dashboard`,
          skipBrowserRedirect: isDesktop,
        },
      });

      if (error) throw error;
      if (isDesktop) {
        if (!data.url || !window.projectFlowDesktop) throw new Error('Could not start desktop sign-in.');
        await window.projectFlowDesktop.openExternal(data.url);
      }
    } catch (error) {
      console.error('Google sign-in failed:', error);
      sessionStorage.removeItem('pf_web_auth_return_to');
      sessionStorage.removeItem('pf_desktop_auth_return_to');
      toast.error(error instanceof Error ? error.message : 'Could not start Google sign-in.');
      setLoading(false);
    }
  };

  return (
    <Button
      type="button"
      onClick={() => void handleGoogleSignIn()}
      disabled={loading}
      glass={{ material: 'frost', radius: 14, blur: 2, bezel: 7, frost: 0.2, saturation: 1.5, specular: 0.5 }}
      className="auth-glass-button auth-secondary-glass-button h-[50px] w-full rounded-xl bg-white/35 px-4 text-sm font-semibold text-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-[#0d1117]/35 dark:text-gray-100"
    >
      {loading ? (
        <Loader2 size={18} className="animate-spin" />
      ) : (
        <svg aria-hidden="true" viewBox="0 0 48 48" className="h-[18px] w-[18px]">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.27 5.48-4.78 7.18l7.73 6C44.4 37.85 46.98 31.7 46.98 24.55Z" />
          <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.14 1.44-4.87 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
        </svg>
      )}
      <span>{loading ? 'Connecting to Google…' : 'Continue with Google'}</span>
    </Button>
  );
}
