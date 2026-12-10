import React, { useRef, useState } from 'react';
import { Camera, Loader2, LogOut, User } from 'lucide-react';
import { type UserProfile } from '../services/authService';
import { fileToAvatarDataUrl } from '../services/avatarUpload';

interface ProfileViewProps {
  userProfile: UserProfile;
  onLogout: () => void;
  onRequireAuth: () => void;
  onUpdateAvatar: (avatarUrl: string) => void;
}

export default function ProfileView({
  userProfile,
  onLogout,
  onRequireAuth,
  onUpdateAvatar,
}: ProfileViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(false);

  if (!userProfile.isLoggedIn) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 px-6 py-16 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 shadow-lg shadow-purple-600/30">
          <User className="h-7 w-7 text-white" />
        </div>
        <div>
          <h1 className="font-['Space_Grotesk'] text-xl font-bold text-white">Otaku Guest</h1>
          <p className="mt-1 max-w-xs text-sm leading-relaxed text-slate-400">
            Sign in to post, reply, and keep your OtakuGMT profile.
          </p>
        </div>
        <button
          onClick={onRequireAuth}
          className="rounded-full bg-purple-600 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-purple-600/25 transition-colors hover:bg-purple-500"
        >
          Sign In / Sign Up
        </button>
      </div>
    );
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError(false);
    try {
      onUpdateAvatar(await fileToAvatarDataUrl(file));
    } catch {
      setError(true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl pb-32">
      {/* Banner */}
      <div className="relative h-24 bg-gradient-to-r from-purple-700/60 via-indigo-700/45 to-cyan-600/30">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(168,85,247,0.25),transparent_60%)]" />
        <div className="absolute -bottom-8 left-4 rounded-full bg-[#08090C] p-1 shadow-xl shadow-black/50">
          <div className="relative">
            {userProfile.avatarUrl ? (
              <img
                src={userProfile.avatarUrl}
                alt={`${userProfile.username}'s profile picture`}
                className="h-16 w-16 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-purple-600 to-indigo-600 text-2xl font-bold text-white">
                {userProfile.username[0]?.toUpperCase() || 'U'}
              </div>
            )}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#08090C] bg-purple-600 text-white transition-colors hover:bg-purple-500 disabled:opacity-60"
              title="Change profile picture"
              aria-label="Change profile picture"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>
      </div>

      <div className="px-4 pt-10">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate font-['Space_Grotesk'] text-2xl font-bold leading-tight text-white">
              {userProfile.username}
            </h1>
            <p className="mt-0.5 truncate text-sm text-slate-500">
              @{userProfile.username.replace(/\s+/g, '').toLowerCase()} · OtakuGMT Member
            </p>
            {error && (
              <p className="mt-1.5 text-[11px] text-red-400">
                Couldn't load that image. Try another one.
              </p>
            )}
          </div>
          <button
            onClick={onLogout}
            className="mt-1 flex flex-shrink-0 items-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
