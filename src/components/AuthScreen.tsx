import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, Hash, AlertCircle, CheckCircle2 } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  onAuthSuccess: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthSuccess }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [matricNumber, setMatricNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!supabase || !isSupabaseConfigured) {
      setError('Supabase environment variables are not configured yet.');
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!matricNumber.trim()) {
        setError('Please enter your matric number.');
        return;
      }
    }

    if (!email.trim() || !password) {
      setError('Email and password are required.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
        onAuthSuccess();
      } else {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              matric_number: matricNumber.trim().toUpperCase(),
              portal_name: 'BEST BRAIN TUTORIAL',
            },
          },
        });
        if (signUpErr) throw signUpErr;

        if (data.session) {
          onAuthSuccess();
        } else {
          setNotice(
            'Your BEST BRAIN TUTORIAL account was created. Please check your email inbox to confirm your address before signing in.'
          );
          setMode('login');
          setPassword('');
        }
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Authentication failed. Please verify your details.';
      if (message.toLowerCase().includes('profiles_matric_unique_idx')) {
        setError('That matric number is already registered to another student.');
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-brand-navy flex flex-col justify-between">
      <header className="border-b border-white/15">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <BrandLogo variant="on-navy" size="md" />
          <div className="text-xs text-white/80 whitespace-nowrap shrink-0">
            Examination Portal
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white rounded-xl p-6 sm:p-8 shadow-lg">
          <div className="mb-6 text-center">
            <div className="inline-flex justify-center mb-3">
              <BrandLogo variant="on-white" size="lg" />
            </div>
            <h1 className="text-xl font-bold text-brand-navy tracking-tight text-balance">
              {mode === 'login' ? 'Sign in to your account' : 'Student registration'}
            </h1>
            <p className="mt-1 text-sm text-brand-navy/70">
              {mode === 'login'
                ? 'Enter your email and password to access BEST BRAIN TUTORIAL exams.'
                : 'New accounts are created as students. Matric numbers must be unique.'}
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="mb-6 p-4 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
                <div>
                  <p className="font-semibold">Supabase connection required</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    Set <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                    <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> in your environment
                    variables.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Segmented mode switcher */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-brand-surface rounded-lg mb-6 border border-brand-navy/15">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 px-3 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-brand-navy text-white'
                  : 'text-brand-navy hover:bg-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`py-2 px-3 text-sm font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-brand-navy text-white'
                  : 'text-brand-navy hover:bg-white'
              }`}
            >
              Student Sign Up
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-4 p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label htmlFor="full-name" className="block text-sm font-medium text-brand-navy mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-brand-navy/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="full-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Adaeze Okafor"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy placeholder:text-brand-navy/40 focus:outline-none focus:ring-2 focus:ring-brand-navy focus:border-brand-navy"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="matric-number" className="block text-sm font-medium text-brand-navy mb-1.5">
                    Matric Number
                  </label>
                  <div className="relative">
                    <Hash className="w-4 h-4 text-brand-navy/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="matric-number"
                      type="text"
                      required
                      value={matricNumber}
                      onChange={(e) => setMatricNumber(e.target.value)}
                      placeholder="BBT/2026/041"
                      className="w-full pl-9 pr-3 py-2.5 text-sm font-mono uppercase border border-brand-navy/25 rounded-lg bg-white text-brand-navy placeholder:text-brand-navy/40 focus:outline-none focus:ring-2 focus:ring-brand-navy focus:border-brand-navy"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-brand-navy mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-brand-navy/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@bestbraintutorial.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy placeholder:text-brand-navy/40 focus:outline-none focus:ring-2 focus:ring-brand-navy focus:border-brand-navy"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-brand-navy mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-brand-navy/50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-brand-navy/25 rounded-lg bg-white text-brand-navy placeholder:text-brand-navy/40 focus:outline-none focus:ring-2 focus:ring-brand-navy focus:border-brand-navy"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-brand-navy/50 hover:text-brand-navy"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !isSupabaseConfigured}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
            >
              {loading
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Student Account'}
            </button>
          </form>
        </div>
      </main>

      <footer className="py-4 px-6 border-t border-white/15 text-center text-xs text-white/80">
        © BEST BRAIN TUTORIAL
      </footer>
    </div>
  );
};
