'use client';

import { useState, useTransition, useEffect } from 'react';
import { updateProfileAction, changePasswordAction, sendDeleteAccountOtpAction, confirmDeleteAccountAction } from './actions';
import { logoutAction } from '@/app/auth/actions';
import { createClient } from '@/utils/supabase/client';
import Link from 'next/link';
import { Crown, Trash2, AlertTriangle, Mail, KeyRound, X, Loader2, CheckCircle2 } from 'lucide-react';
import TeamLogo from '@/components/TeamLogo';
import { acceptTeamInviteAction, rejectTeamInviteAction } from './team-actions';
import { PLATFORM_OPTIONS, POSITION_FILTER_OPTIONS, getPositionLabel } from '@/app/utils/positions';

import imageCompression from 'browser-image-compression';
import { avatarSrc } from '@/lib/avatar';
import { useConfirm, useToast } from '@/components/feedback/FeedbackProvider';

export default function ClientAccount({ profile, authUser, team, league, isCaptain, achievements, pendingInvites }: any) {
  const confirm = useConfirm();
  const toast = useToast();
  const supabase = createClient();
  
  // Profile Update State
  const [profilePending, startProfileTransition] = useTransition();
  const [profileMsg, setProfileMsg] = useState<{ type: 'error' | 'success', text: string } | null>(null);

  // Position States
  const [selectedAltPositions, setSelectedAltPositions] = useState<string[]>(() => {
    if (Array.isArray(profile?.alternative_positions)) {
      return profile.alternative_positions.filter(Boolean);
    }
    return [];
  });
  const [primaryPos, setPrimaryPos] = useState<string>(profile?.primary_position || 'Belirtilmedi');

  // Password Update State
  const [passPending, startPassTransition] = useTransition();
  const [passMsg, setPassMsg] = useState<{ type: 'error' | 'success', text: string } | null>(null);

  // Avatar State
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || '');
  const [uploading, setUploading] = useState(false);

  // Pending Invite State
  const [resolvingInvite, setResolvingInvite] = useState<string | null>(null);

  // Account Deletion States
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<'initial' | 'otp'>('initial');
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccessMsg, setDeleteSuccessMsg] = useState<string | null>(null);
  const [deleteMaskedEmail, setDeleteMaskedEmail] = useState<string>('');
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleSendDeleteOtp = async () => {
    try {
      setDeleteLoading(true);
      setDeleteError(null);
      setDeleteSuccessMsg(null);
      const res = await sendDeleteAccountOtpAction();
      if (res.error) {
        setDeleteError(res.error);
      } else {
        setDeleteMaskedEmail(res.maskedEmail || authUser?.email || '');
        setDeleteStep('otp');
        setResendCooldown(60);
        setDeleteSuccessMsg('Doğrulama kodu e-posta adresinize gönderildi.');
      }
    } catch (err: any) {
      setDeleteError('Doğrulama kodu gönderilirken bir hata oluştu.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteOtpCode.trim()) {
      setDeleteError('Lütfen doğrulama kodunu girin.');
      return;
    }
    try {
      setDeleteLoading(true);
      setDeleteError(null);
      const res = await confirmDeleteAccountAction(deleteOtpCode);
      if (res.error) {
        setDeleteError(res.error);
        setDeleteLoading(false);
      } else {
        setDeleteSuccessMsg('Hesabınız başarıyla silindi. Yönlendiriliyorsunuz...');
        setTimeout(() => {
          window.location.href = '/giris?message=account_deleted';
        }, 1200);
      }
    } catch (err: any) {
      setDeleteError('Hesap silme işlemi sırasında bir hata oluştu.');
      setDeleteLoading(false);
    }
  };

  const handleCloseDeleteModal = () => {
    if (deleteLoading) return;
    setIsDeleteModalOpen(false);
    setDeleteStep('initial');
    setDeleteOtpCode('');
    setDeleteError(null);
    setDeleteSuccessMsg(null);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    try {
      setUploading(true);
      setProfileMsg(null);
      const file = e.target.files?.[0];
      if (!file) return;
      
      // Hard limit for safety
      if (file.size > 25 * 1024 * 1024) throw new Error("Dosya boyutu çok yüksek (maksimum 25MB).");
      if (!file.type.startsWith('image/')) throw new Error("Geçerli bir görsel formatı yükleyin.");

      setProfileMsg({ type: 'success', text: 'Fotoğraf optimize ediliyor...' });

      // Avatars are shown at 160 px at most and served as they are (no image transformation), so they are stored
      // small: 320 px covers high-density screens and keeps each file to a few tens of KB
      const options = {
        maxSizeMB: 0.06,
        maxWidthOrHeight: 320,
        useWebWorker: true,
        fileType: 'image/webp',
        initialQuality: 0.8,
      };

      let compressedFile = await imageCompression(file, options);

      // Failsafe if still over 80 KB
      if (compressedFile.size > 80 * 1024) {
        options.initialQuality = 0.6;
        compressedFile = await imageCompression(file, options);
      }

      const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.webp`;
      const filePath = `${profile.id}/${fileName}`;

      const { error: uploadError } = await supabase.storage.from('avatars').upload(filePath, compressedFile, {
        cacheControl: '31536000',
        upsert: false
      });
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
      setAvatarUrl(publicUrl);
      setProfileMsg({ type: 'success', text: 'Görsel yüklendi, kaydetmek için formu gönderin.' });
    } catch (error: any) {
      setProfileMsg({ type: 'error', text: error.message || 'Yükleme hatası.' });
    } finally {
      setUploading(false);
    }
  };

  const handleProfileSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setProfileMsg(null);
    const formData = new FormData(e.currentTarget);
    formData.append('avatar_url', avatarUrl);

    // Yan pozisyonları JSON array formatında ayarla
    formData.set('alternative_positions', JSON.stringify(selectedAltPositions));
    
    startProfileTransition(async () => {
      const res = await updateProfileAction(null, formData);
      if (res?.error) setProfileMsg({ type: 'error', text: res.error });
      else if (res?.success) setProfileMsg({ type: 'success', text: 'Profil başarıyla güncellendi.' });
    });
  };

  const handlePasswordSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPassMsg(null);
    const formData = new FormData(e.currentTarget);
    
    startPassTransition(async () => {
      const res = await changePasswordAction(null, formData);
      if (res?.error) setPassMsg({ type: 'error', text: res.error });
      else if (res?.success) {
        setPassMsg({ type: 'success', text: res.success });
        (e.target as HTMLFormElement).reset();
      }
    });
  };

  const handleAcceptInvite = async (transferId: string) => {
    if (!(await confirm({ message: 'Bu daveti kabul etmek ve takıma katılmak istiyor musun?', confirmLabel: 'Kabul Et' }))) return;
    setResolvingInvite(transferId);
    const res = await acceptTeamInviteAction(transferId);
    if (res?.error) toast.error(res.error);
    else if (res?.success) toast.success(res.success);
    setResolvingInvite(null);
  };

  const handleRejectInvite = async (transferId: string) => {
    if (!(await confirm({ message: 'Bu daveti reddetmek istediğine emin misin?', confirmLabel: 'Reddet', danger: true }))) return;
    setResolvingInvite(transferId);
    const res = await rejectTeamInviteAction(transferId);
    if (res?.error) toast.error(res.error);
    else if (res?.success) toast.success(res.success);
    setResolvingInvite(null);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      
      {/* 1. HEADER */}
      <section className="bg-[#03070c] border border-white/5 rounded-2xl p-6 lg:p-8 flex flex-col md:flex-row items-center md:items-start gap-6">
        <div className="relative group shrink-0">
          <div className="w-24 h-24 rounded-2xl bg-black/40 border border-white/10 overflow-hidden flex items-center justify-center">
            {avatarUrl ? (
              <img src={avatarSrc(avatarUrl, 192)} alt={profile?.username} className="w-full h-full object-cover" />
            ) : (
              <span className="text-[24px] font-[900] text-[#00e5ff] uppercase">{profile?.username?.substring(0, 2)}</span>
            )}
          </div>
          <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer rounded-2xl backdrop-blur-sm">
            <span className="text-[10px] font-[900] text-white tracking-widest uppercase">{uploading ? 'YÜKLENİYOR' : 'DEĞİŞTİR'}</span>
            <input type="file" accept="image/png, image/jpeg, image/webp" className="hidden" onChange={handleAvatarUpload} disabled={uploading} />
          </label>
        </div>
        
        <div className="flex flex-col flex-1 text-center md:text-left min-w-0">
          <h1 className="text-[28px] md:text-[32px] font-[900] text-white tracking-widest uppercase leading-none mb-2 truncate">
            {profile?.username}
          </h1>
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mb-4">
            <span className="px-2.5 py-0.5 bg-white/5 border border-white/10 text-[10px] font-[900] tracking-widest text-gray-400 uppercase rounded">
              {profile?.platform && PLATFORM_OPTIONS.includes(profile.platform) ? profile.platform : 'BELİRTİLMEDİ'}
            </span>
            <span className="px-2.5 py-0.5 bg-[#00e5ff]/10 border border-[#00e5ff]/20 text-[10px] font-[900] tracking-widest text-[#00e5ff] uppercase rounded">
              {getPositionLabel(profile?.primary_position) || 'BELİRTİLMEDİ'}
            </span>
            {profile?.alternative_positions && profile.alternative_positions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-[700] text-gray-500 uppercase tracking-wider ml-1">YAN:</span>
                {profile.alternative_positions.map((pos: string) => (
                  <span
                    key={pos}
                    className="px-2.5 py-0.5 bg-white/5 border border-white/10 text-[10px] font-[700] tracking-wide text-gray-300 uppercase rounded"
                    title={getPositionLabel(pos)}
                  >
                    {getPositionLabel(pos)}
                  </span>
                ))}
              </div>
            )}
            {profile?.current_ea_player_id && (
              <span className="px-2.5 py-0.5 bg-purple-500/10 border border-purple-500/20 text-[10px] font-[900] tracking-widest text-purple-400 uppercase rounded">EA: {profile.current_ea_player_id}</span>
            )}
          </div>
          
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 text-[12px] font-[700] text-gray-500 uppercase tracking-widest">
            {team ? (
              <Link prefetch={false} href={`/takim/${team.slug}`} className="flex items-center gap-2 hover:text-white transition-colors">
                <TeamLogo src={team.logo_url} name={team.name} size="xs" />
                {team.name}
              </Link>
            ) : <span>SERBEST OYUNCU</span>}
            {league && <span className="border-l border-white/10 pl-4">{league.name}</span>}
            {isCaptain && (
              <span className="text-amber-400 border-l border-white/10 pl-4 font-black inline-flex items-center gap-1">
                <Crown className="w-3.5 h-3.5" /> KAPTAN
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0 flex flex-col gap-2 w-full md:w-auto">
          {isCaptain && (
            <Link prefetch={false}
              href="/takim/yonet"
              className="px-6 py-3 bg-gradient-to-r from-amber-500/20 to-amber-600/10 border border-amber-500/40 text-amber-400 hover:text-amber-300 hover:border-amber-400 hover:bg-amber-500/25 text-[10px] font-[900] tracking-[0.2em] uppercase rounded-xl transition-all text-center flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(245,158,11,0.15)] group"
            >
              <Crown className="w-3.5 h-3.5 text-amber-400 group-hover:scale-110 transition-transform" />
              <span>KAPTAN PANELİ</span>
            </Link>
          )}
          <Link prefetch={false} href={`/oyuncular/${profile?.username}`} className="px-6 py-3 bg-[#00e5ff]/10 border border-[#00e5ff]/30 text-[#00e5ff] hover:bg-[#00e5ff]/20 text-[10px] font-[900] tracking-[0.2em] uppercase rounded-xl transition-all text-center">
            PROFİLİMİ GÖR
          </Link>
          <form action={logoutAction}>
            <button type="submit" className="w-full px-6 py-3 bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 text-[10px] font-[900] tracking-[0.2em] uppercase rounded-xl transition-all">
              ÇIKIŞ YAP
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setIsDeleteModalOpen(true);
              setDeleteStep('initial');
              setDeleteError(null);
              setDeleteSuccessMsg(null);
            }}
            className="w-full px-6 py-2.5 bg-red-950/20 hover:bg-red-900/30 border border-red-500/20 hover:border-red-500/40 text-red-400/80 hover:text-red-300 text-[10px] font-[900] tracking-[0.2em] uppercase rounded-xl transition-all flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            HESABI SİL
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* LEFT COLUMN */}
        <div className="md:col-span-2 space-y-6">

          {/* PENDING INVITES */}
          {pendingInvites && pendingInvites.length > 0 && (
            <section className="bg-amber-500/5 border border-amber-500/20 rounded-2xl p-6 lg:p-8">
              <h2 className="text-[14px] font-[900] text-amber-500 tracking-[0.2em] uppercase mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                BEKLEYEN TAKIM DAVETLERİ ({pendingInvites.length})
              </h2>
              <div className="space-y-3">
                {pendingInvites.map((inv: any) => (
                  <div key={inv.id} className="bg-black/40 border border-amber-500/10 p-4 rounded-xl flex items-center justify-between">
                    <div>
                      <div className="text-[14px] font-[900] text-white uppercase">{inv.team_name}</div>
                      <div className="text-[10px] font-[700] text-amber-500/70 uppercase tracking-widest mt-1">
                        Kaptan: {inv.captain_name} • {new Date(inv.created_at).toLocaleDateString('tr-TR')}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => handleAcceptInvite(inv.id)} 
                        disabled={resolvingInvite === inv.id}
                        className="px-4 py-2 bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/30 text-[10px] font-[900] tracking-widest uppercase rounded-lg transition-colors disabled:opacity-50"
                      >
                        {resolvingInvite === inv.id ? '...' : 'KABUL ET'}
                      </button>
                      <button 
                        onClick={() => handleRejectInvite(inv.id)}
                        disabled={resolvingInvite === inv.id} 
                        className="px-4 py-2 bg-red-500/20 border border-red-500/40 text-red-400 hover:bg-red-500/30 text-[10px] font-[900] tracking-widest uppercase rounded-lg transition-colors disabled:opacity-50"
                      >
                        {resolvingInvite === inv.id ? '...' : 'REDDET'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* PROFILE FORM */}
          <section className="bg-[#03070c] border border-white/5 rounded-2xl p-6 lg:p-8">
            <h2 className="text-[14px] font-[900] text-gray-500 tracking-[0.2em] uppercase mb-6 pb-4 border-b border-white/5">PROFİL BİLGİLERİ</h2>
            
            {profileMsg && (
              <div className={`p-4 rounded-xl text-[12px] font-[700] mb-6 border ${profileMsg.type === 'error' ? 'bg-red-500/10 text-red-400 border-red-500/20' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'}`}>
                {profileMsg.text}
              </div>
            )}

            <form onSubmit={handleProfileSubmit} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">KULLANICI ADI</label>
                  <input type="text" name="username" defaultValue={profile?.username} required className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-[#00e5ff]/50 transition-colors" />
                </div>
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">EA ID (PSN/XBOX/PC)</label>
                  <input type="text" name="current_ea_player_id" defaultValue={profile?.current_ea_player_id || ''} className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-[#00e5ff]/50 transition-colors" />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">PLATFORM</label>
                  <select 
                    name="platform" 
                    defaultValue={profile?.platform && PLATFORM_OPTIONS.includes(profile.platform) ? profile.platform : ''} 
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-[#00e5ff]/50 transition-colors appearance-none cursor-pointer"
                  >
                    <option value="">Platform seçiniz</option>
                    {PLATFORM_OPTIONS.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">ANA POZİSYON</label>
                  <select
                    name="primary_position"
                    value={primaryPos}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPrimaryPos(val);
                      if (selectedAltPositions.includes(val)) {
                        setSelectedAltPositions(prev => prev.filter(p => p !== val));
                      }
                    }}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-[#00e5ff]/50 transition-colors appearance-none cursor-pointer"
                  >
                    <option value="Belirtilmedi">Belirtilmedi</option>
                    {POSITION_FILTER_OPTIONS.map(pos => (
                      <option key={pos.value} value={pos.value}>{pos.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase">
                      YAN POZİSYONLAR ({selectedAltPositions.length}/4)
                    </label>
                    {selectedAltPositions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedAltPositions([])}
                        className="text-[10px] font-[700] text-gray-500 hover:text-red-400 transition-colors uppercase tracking-wider"
                      >
                        Temizle
                      </button>
                    )}
                  </div>

                  <div className="bg-black/40 border border-white/10 rounded-xl p-2.5 min-h-[48px] flex flex-col gap-2">
                    {/* Selected Position Chips */}
                    {selectedAltPositions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {selectedAltPositions.map((pos) => {
                          const opt = POSITION_FILTER_OPTIONS.find(p => p.value === pos);
                          return (
                            <span
                              key={pos}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/5 border border-white/10 text-gray-200 rounded-lg text-[11px] font-[700] tracking-wide"
                            >
                              <span>{opt ? opt.label : pos}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedAltPositions(prev => prev.filter(p => p !== pos))}
                                className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/10 transition-colors text-xs leading-none"
                                title="Kaldır"
                              >
                                &times;
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Add Select Dropdown */}
                    {selectedAltPositions.length < 4 ? (
                      <div className="relative">
                        <select
                          value=""
                          onChange={(e) => {
                            const pos = e.target.value;
                            if (!pos || selectedAltPositions.length >= 4 || pos === primaryPos || selectedAltPositions.includes(pos)) return;
                            setSelectedAltPositions(prev => [...prev, pos]);
                            e.target.value = '';
                          }}
                          className="w-full bg-[#03070c] border border-white/10 hover:border-white/20 rounded-lg px-3 py-2 text-[12px] font-[600] text-gray-300 focus:outline-none focus:border-[#00e5ff]/50 transition-colors appearance-none cursor-pointer"
                        >
                          <option value="" disabled>
                            {selectedAltPositions.length === 0 ? '+ Yan Pozisyon Ekle...' : `+ Yan Pozisyon Ekle (${4 - selectedAltPositions.length} hak kaldı)...`}
                          </option>
                          {POSITION_FILTER_OPTIONS.filter(p => p.value !== primaryPos && !selectedAltPositions.includes(p.value)).map(pos => (
                            <option key={pos.value} value={pos.value} className="bg-[#03070c] text-white">
                              {pos.label}
                            </option>
                          ))}
                        </select>
                        <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-gray-500">
                          <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="6 9 12 15 18 9"></polyline>
                          </svg>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] font-semibold text-gray-500 italic py-0.5 px-1">
                        Maksimum 4 yan pozisyon seçildi.
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">DISCORD BAĞLANTISI</label>
                  <input
                    type="url"
                    name="discord"
                    placeholder="https://discord.gg/..."
                    defaultValue={profile?.discord_url || profile?.social_links?.discord || ''}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white placeholder:text-gray-600 focus:outline-none focus:border-[#00e5ff]/50 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">INSTAGRAM PROFİLİ</label>
                  <input
                    type="url"
                    name="instagram"
                    placeholder="https://instagram.com/..."
                    defaultValue={profile?.instagram_url || profile?.social_links?.instagram || ''}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white placeholder:text-gray-600 focus:outline-none focus:border-[#00e5ff]/50 transition-colors"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">BİYOGRAFİ</label>
                <textarea name="bio" defaultValue={profile?.bio || ''} rows={3} className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-[#00e5ff]/50 transition-colors resize-none" />
              </div>
              <div className="pt-4 border-t border-white/5 flex justify-end">
                <button type="submit" disabled={profilePending} className="px-8 py-3 bg-white text-black hover:bg-gray-200 text-[10px] font-[900] tracking-[0.2em] uppercase rounded-xl transition-colors disabled:opacity-50">
                  {profilePending ? 'KAYDEDİLİYOR...' : 'KAYDET'}
                </button>
              </div>
            </form>
          </section>

          {/* PASSWORD FORM */}
          <section className="bg-[#03070c] border border-white/5 rounded-2xl p-6 lg:p-8">
            <h2 className="text-[14px] font-[900] text-gray-500 tracking-[0.2em] uppercase mb-6 pb-4 border-b border-white/5">ŞİFRE DEĞİŞTİR</h2>
            
            {passMsg && (
              <div className={`p-4 rounded-xl text-[12px] font-[700] mb-6 border ${passMsg.type === 'error' ? 'bg-red-500/10 text-red-400 border-red-500/20' : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'}`}>
                {passMsg.text}
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">MEVCUT ŞİFRE</label>
                  <input type="password" name="currentPassword" required className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-white/30 transition-colors" placeholder="Mevcut şifren" />
                </div>
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">YENİ ŞİFRE</label>
                  <input type="password" name="password" required minLength={8} className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-white/30 transition-colors" placeholder="Yeni şifren" />
                </div>
                <div>
                  <label className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase mb-2">YENİ ŞİFRE (TEKRAR)</label>
                  <input type="password" name="confirmPassword" required minLength={8} className="w-full bg-black/40 border border-white/10 rounded-xl px-4 py-3 text-[14px] font-[700] text-white focus:outline-none focus:border-white/30 transition-colors" placeholder="Yeni şifreni tekrar gir" />
                </div>
              </div>
              <div className="pt-4 border-t border-white/5 flex justify-end">
                <button type="submit" disabled={passPending} className="px-8 py-3 bg-white/10 border border-white/20 text-white hover:bg-white/20 text-[10px] font-[900] tracking-[0.2em] uppercase rounded-xl transition-colors disabled:opacity-50">
                  {passPending ? 'GÜNCELLENİYOR...' : 'ŞİFREYİ GÜNCELLE'}
                </button>
              </div>
            </form>
          </section>

        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-6">
          
          {/* ACCOUNT DETAILS */}
          <section className="bg-[#03070c] border border-white/5 rounded-2xl p-6">
            <h2 className="text-[12px] font-[900] text-gray-500 tracking-[0.2em] uppercase mb-4">HESAP DETAYLARI</h2>
            <div className="space-y-4">
              <div>
                <span className="block text-[10px] font-[900] text-gray-600 tracking-widest uppercase mb-1">E-POSTA ADRESİ</span>
                <span className="text-[13px] font-[700] text-white truncate block">{authUser.email}</span>
              </div>
              <div>
                <span className="block text-[10px] font-[900] text-gray-600 tracking-widest uppercase mb-1">DOĞRULAMA DURUMU</span>
                {authUser.email_confirmed_at ? (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-[900] tracking-widest uppercase rounded">
                    ✓ DOĞRULANDI
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10px] font-[900] tracking-widest uppercase rounded">
                    ⚠ DOĞRULANMADI
                  </span>
                )}
              </div>
              <div>
                <span className="block text-[10px] font-[900] text-gray-600 tracking-widest uppercase mb-1">KAYIT TARİHİ</span>
                <span className="text-[12px] font-[700] text-gray-400">{new Date(authUser.created_at).toLocaleDateString('tr-TR')}</span>
              </div>
            </div>
          </section>

          {/* ACHIEVEMENTS */}
          <section className="bg-[#03070c] border border-white/5 rounded-2xl p-6">
            <h2 className="text-[12px] font-[900] text-gray-500 tracking-[0.2em] uppercase mb-4">KUPALAR / BAŞARILAR</h2>
            <div className="flex items-center justify-between p-4 bg-gradient-to-br from-amber-500/10 to-transparent border border-amber-500/20 rounded-xl mb-4">
              <span className="text-[11px] font-[900] text-amber-500 tracking-widest uppercase">TOPLAM KUPA</span>
              <span className="text-[24px] font-[900] text-white">{achievements.totalCups}</span>
            </div>
            {achievements.totalCups > 0 ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-white/[0.02] border border-white/5 rounded-lg py-3">
                  <span className="block text-[16px] font-[900] text-white mb-1">{achievements.type1V1}</span>
                  <span className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase">1V1</span>
                </div>
                <div className="bg-white/[0.02] border border-white/5 rounded-lg py-3">
                  <span className="block text-[16px] font-[900] text-white mb-1">{achievements.typeKarma}</span>
                  <span className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase">KARMA</span>
                </div>
                <div className="bg-white/[0.02] border border-white/5 rounded-lg py-3">
                  <span className="block text-[16px] font-[900] text-white mb-1">{achievements.typeNC}</span>
                  <span className="block text-[10px] font-[900] text-gray-500 tracking-widest uppercase">N. CUP</span>
                </div>
              </div>
            ) : (
              <div className="text-center text-[11px] font-[700] text-gray-500 py-2">Kupa bulunmuyor.</div>
            )}
          </section>

        </div>

      </div>
      {/* ── HESAP SİLME MODAL ─────────────────────────────────────── */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#03070c] border border-red-500/30 rounded-2xl w-full max-w-md p-6 relative shadow-[0_0_50px_rgba(239,68,68,0.15)] my-8">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-white/5 mb-5">
              <h2 className="text-sm font-[900] text-red-400 tracking-[0.15em] uppercase flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-400" />
                HESABI KALICI OLARAK SİL
              </h2>
              <button
                type="button"
                onClick={handleCloseDeleteModal}
                disabled={deleteLoading}
                className="text-zinc-500 hover:text-white transition-colors disabled:opacity-30"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error & Success Messages */}
            {deleteError && (
              <div className="mb-4 bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs font-bold text-red-400 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}
            {deleteSuccessMsg && (
              <div className="mb-4 bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-xs font-bold text-emerald-400 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteSuccessMsg}</span>
              </div>
            )}

            {/* Step 1: Initial Warning & Request Code */}
            {deleteStep === 'initial' && (
              <div className="space-y-4">
                <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-4 text-xs text-zinc-300 space-y-2">
                  <div className="font-black text-red-400 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Bu işlem geri alınamaz!
                  </div>
                  <p className="text-zinc-400 text-[11px] leading-relaxed">
                    Hesabınızı sildiğinizde aşağıdaki işlemler otomatik olarak gerçekleştirilir:
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-zinc-400 text-[11px] leading-relaxed pl-1">
                    <li>Varsa takım üyeliğiniz ve kaptanlık yetkiniz sonlandırılır.</li>
                    <li>Bekleyen tüm transfer talepleriniz ve davetleriniz iptal edilir.</li>
                    <li>Kullanıcı adınız ve EA ID&apos;niz serbest bırakılır.</li>
                    <li>Lig puan durumu ve geçmiş maç kayıtlarının bozulmaması adına oynanmış maç istatistikleriniz anonim olarak korunur.</li>
                  </ul>
                </div>

                <div className="bg-white/[0.02] border border-white/5 rounded-xl p-4 text-xs text-zinc-400 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4 text-cyan-400" />
                  </div>
                  <div className="text-[11px] leading-relaxed">
                    Güvenliğiniz için kayıtlı e-posta adresinize (<span className="text-white font-medium">{authUser?.email}</span>) bir doğrulama kodu gönderilecektir.
                  </div>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleSendDeleteOtp}
                    disabled={deleteLoading}
                    className="w-full py-3 bg-red-600 hover:bg-red-500 text-white font-[900] text-xs tracking-wider uppercase rounded-xl transition-all shadow-[0_0_20px_rgba(239,68,68,0.25)] flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {deleteLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        KOD GÖNDERİLİYOR...
                      </>
                    ) : (
                      <>
                        <Mail className="w-4 h-4" />
                        DOĞRULAMA KODU GÖNDER
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseDeleteModal}
                    disabled={deleteLoading}
                    className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white font-bold text-xs tracking-wider uppercase rounded-xl transition-colors"
                  >
                    VAZGEÇ
                  </button>
                </div>
              </div>
            )}

            {/* Step 2: OTP Verification & Final Deletion */}
            {deleteStep === 'otp' && (
              <div className="space-y-4">
                <div className="text-center space-y-1">
                  <div className="w-12 h-12 bg-red-500/10 border border-red-500/20 rounded-full flex items-center justify-center mx-auto mb-2 text-red-400">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-[900] text-white tracking-wide uppercase">
                    DOĞRULAMA KODUNU GİRİN
                  </h3>
                  <p className="text-zinc-400 text-xs">
                    <span className="text-cyan-400 font-medium">{deleteMaskedEmail}</span> adresinize gelen kodu girin.
                  </p>
                </div>

                <div>
                  <input
                    type="text"
                    value={deleteOtpCode}
                    onChange={(e) => setDeleteOtpCode(e.target.value)}
                    placeholder="KODU GİRİN"
                    maxLength={10}
                    autoFocus
                    disabled={deleteLoading}
                    className="w-full bg-black/60 border border-red-500/30 focus:border-red-500 focus:ring-1 focus:ring-red-500 rounded-xl px-4 py-3 text-center text-lg font-mono font-black text-white tracking-[0.25em] uppercase placeholder:tracking-normal placeholder:font-sans placeholder:text-xs placeholder:text-zinc-600 transition-all outline-none"
                  />
                  <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>Mail gelmediyse spam kutusunu kontrol edin.</span>
                    {resendCooldown > 0 ? (
                      <span className="text-zinc-500 font-mono">({resendCooldown}s)</span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendDeleteOtp}
                        disabled={deleteLoading}
                        className="text-cyan-400 hover:underline font-medium"
                      >
                        Tekrar Gönder
                      </button>
                    )}
                  </div>
                </div>

                <div className="pt-2 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmDelete}
                    disabled={deleteLoading || !deleteOtpCode.trim()}
                    className="w-full py-3 bg-red-600 hover:bg-red-500 text-white font-[900] text-xs tracking-wider uppercase rounded-xl transition-all shadow-[0_0_20px_rgba(239,68,68,0.3)] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {deleteLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        HESAP SİLİNİYOR...
                      </>
                    ) : (
                      <>
                        <Trash2 className="w-4 h-4" />
                        HESABIMI KALICI OLARAK SİL
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseDeleteModal}
                    disabled={deleteLoading}
                    className="w-full py-2.5 bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white font-bold text-xs tracking-wider uppercase rounded-xl transition-colors"
                  >
                    İPTAL
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
