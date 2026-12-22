'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { Lock, User, AlertCircle } from 'lucide-react';
import Logo from '@/components/Logo';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';
const IS_DEV = process.env.NODE_ENV !== 'production';

export default function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Super Admin Forgot Password Modal State
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetToken, setResetToken] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [resetMsg, setResetMsg] = useState('');
  const [resetErr, setResetErr] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);

  const router = useRouter();

  const handleRequestSuperAdminReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetSubmitting(true);
    setResetErr('');
    setResetMsg('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'super_admin_request', identifier: resetEmail.trim() }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to send reset code.');
      }
      setResetToken('');
      setResetMsg(data.message || 'Reset code sent to your authorized recovery email.');
      setResetStep('confirm');
    } catch (err: any) {
      setResetErr(err.message || 'Request failed.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleConfirmSuperAdminReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newResetPassword || newResetPassword.length < 6) {
      setResetErr('New password must be at least 6 characters.');
      return;
    }
    setResetSubmitting(true);
    setResetErr('');
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'super_admin_confirm', token: resetToken.trim(), newPassword: newResetPassword }),
      });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to update password.');
      }
      setResetMsg(data.message || 'Super Admin password updated! You can now log in.');
      setTimeout(() => {
        setResetModalOpen(false);
        setResetStep('request');
        setResetEmail('');
        setResetToken('');
        setNewResetPassword('');
        setResetMsg('');
      }, 2000);
    } catch (err: any) {
      setResetErr(err.message || 'Reset failed.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // 1. Authenticate via Next.js secure auth API
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: email.trim(), password }),
      });
      
      const data = await res.json();
      if (res.ok && data.success) {
        if (data.user.role === 'admin' || data.user.role === 'super_admin') {
          if (typeof window !== 'undefined') {
            localStorage.setItem('access_token', data.access_token);
            localStorage.setItem('refresh_token', data.refresh_token);
            localStorage.setItem('user', JSON.stringify(data.user));
          }
          router.push('/admin/dashboard');
          return;
        } else {
          throw new Error('Access denied. Administrator privileges required.');
        }
      }
      
      // If server returned error message
      throw new Error(data.error || 'Invalid credentials. Please verify your administrator username and password.');
    } catch (err: any) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleTestMode = () => {
    if (!IS_DEV) return;
    if (typeof window !== 'undefined') {
      localStorage.setItem('access_token', 'mock_access_token_admin');
      localStorage.setItem('refresh_token', 'mock_refresh_token');
      localStorage.setItem('user', JSON.stringify({
        id: 'admin-1',
        email: 'admin@creatornest.in',
        full_name: 'Super Admin',
        role: 'super_admin'
      }));
    }
    router.push('/admin/dashboard');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none" style={{ backgroundImage: `linear-gradient(rgba(0,242,254,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(0,242,254,0.6) 1px, transparent 1px)`, backgroundSize: '40px 40px' }} />
      
      <motion.div 
         initial={{ opacity: 0, y: 20 }}
         animate={{ opacity: 1, y: 0 }}
         className="max-w-md w-full bg-surface border border-white/10 p-8 rounded-3xl shadow-2xl relative z-10"
      >
        <div className="flex flex-col items-center mb-8">
          <Logo />
          <h1 className="text-2xl font-bold mt-6">Internal Admin Portal</h1>
          <p className="text-gray-400 text-sm">Authorized personnel only</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 p-4 rounded-xl flex items-center space-x-3 text-red-400 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium text-gray-400 ml-1">Email Address</label>
            <div className="relative">
              <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
              <input 
                required
                type="email" 
                value={email} 
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@creatornest.in"
                className="w-full bg-background border border-white/10 rounded-xl pl-12 pr-4 py-3 text-white focus:outline-none focus:border-primary/50 transition-all"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-gray-400 ml-1">Password</label>
              <button
                type="button"
                onClick={() => {
                  setResetModalOpen(true);
                  setResetStep('request');
                  setResetErr('');
                  setResetMsg('');
                }}
                className="text-xs text-primary hover:underline"
              >
                Forgot Password?
              </button>
            </div>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
              <input 
                required
                type="password" 
                value={password} 
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-background border border-white/10 rounded-xl pl-12 pr-4 py-3 text-white focus:outline-none focus:border-primary/50 transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-primary hover:bg-primary/90 text-background font-black py-4 rounded-xl transition-all flex items-center justify-center disabled:opacity-50"
          >
            {loading ? (
              <div className="w-6 h-6 border-2 border-background border-t-transparent rounded-full animate-spin" />
            ) : (
              'Enter Secure Portal'
            )}
          </button>
        </form>
        
        {IS_DEV && (
          <div className="mt-4 pt-4 border-t border-white/10 text-center">
            <button 
              onClick={handleTestMode}
              type="button"
              className="w-full bg-white/5 hover:bg-white/10 text-white font-bold py-3 rounded-xl border border-white/10 transition-colors flex items-center justify-center gap-2"
            >
              Skip Login (Test Mode) 🚀
            </button>
          </div>
        )}

        <div className="mt-8 pt-8 border-t border-white/5 text-center">
          <Link href="/" className="text-gray-500 hover:text-white text-sm transition-colors">
            ← Back to Public Website
          </Link>
        </div>
      </motion.div>

      {resetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="max-w-md w-full bg-surface border border-white/10 rounded-3xl p-6 shadow-2xl space-y-4"
          >
            <div>
              <h2 className="text-lg font-bold text-white">Super Admin Password Reset</h2>
              <p className="text-xs text-gray-400 mt-1">
                Only the authorized Super Admin recovery email can reset portal access.
              </p>
            </div>

            {resetErr && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs">
                {resetErr}
              </div>
            )}

            {resetMsg && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs">
                {resetMsg}
              </div>
            )}

            {resetStep === 'request' ? (
              <form onSubmit={handleRequestSuperAdminReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5">
                    Authorized Recovery Email
                  </label>
                  <input
                    type="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="Enter authorized recovery email"
                    className="w-full bg-background border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-gray-600 focus:outline-none focus:border-primary"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-gray-400"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetSubmitting}
                    className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-background font-bold text-xs disabled:opacity-50"
                  >
                    {resetSubmitting ? 'Sending…' : 'Send Reset Code'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleConfirmSuperAdminReset} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5">
                    Reset Code / Token (from email)
                  </label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token from your email"
                    className="w-full bg-background border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-gray-600 focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-gray-400 mb-1.5">
                    New Super Admin Password (min 6 chars)
                  </label>
                  <input
                    type="password"
                    required
                    value={newResetPassword}
                    onChange={(e) => setNewResetPassword(e.target.value)}
                    placeholder="Enter new strong password"
                    className="w-full bg-background border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-gray-600 focus:outline-none focus:border-primary"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetStep('request')}
                    className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-gray-400"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={resetSubmitting}
                    className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-background font-bold text-xs disabled:opacity-50"
                  >
                    {resetSubmitting ? 'Updating…' : 'Set New Password'}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </div>
      )}
    </div>
  );
}
