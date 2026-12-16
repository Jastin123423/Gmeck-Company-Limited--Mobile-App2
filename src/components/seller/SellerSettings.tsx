import React, { useState, useRef, useEffect } from 'react';
import { Palette, KeyRound, Check, Lock, ShieldCheck, User, Camera, Upload, UserCheck, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { SellerService } from '../../services/sellerService';
import { AuthService } from '../../services/authService';
import { CloudflareApi } from '../../services/cloudflareApi';
import { db } from '../../db/storage';
import { SELLER_COLORS } from '../../utils/colors';
import {
  getShopAdminShopIds,
  isCustomerDetailsEnabledForShop,
  isShopAdmin,
} from '../../utils/permissions';
import { useBrowserHideDashboard } from '../../utils/dashboardVisibility';

export const SellerSettings: React.FC = () => {
  const {
    currentUser,
    dbState,
    addToast,
    sellerColor,
    refreshUser,
    updateSettings,
    refreshSettingsFromCloud,
    currentShop,
  } = useApp();

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [isChangingPass, setIsChangingPass] = useState(false);

  // Avatar upload state
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [isDashboardHidden, setIsDashboardHidden] = useBrowserHideDashboard();

  useEffect(() => {
    refreshSettingsFromCloud();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!currentUser) return null;

  const shopAdmin = isShopAdmin(currentUser);
  const managedShopIds = Array.from(
    new Set([
      ...getShopAdminShopIds(currentUser),
      ...(shopAdmin ? currentUser.assignedShopIds || [] : []),
      ...(shopAdmin && currentShop?.id ? [currentShop.id] : []),
    ])
  ).filter(Boolean);
  const managedShops = (dbState.shops || []).filter(s => managedShopIds.includes(s.id));
  const managedShopLabel =
    managedShops.length > 0 ? managedShops.map(s => s.name).join(', ') : 'Duka lako';

  const enableSalesAssistant = Boolean(dbState.settings.enableSalesAssistant);
  const enableCustomerDetails =
    managedShopIds.length > 0
      ? managedShopIds.some(sid => isCustomerDetailsEnabledForShop(dbState.settings, sid))
      : Boolean(dbState.settings.enableCustomerDetails);

  const handleToggleSalesAssistant = () => {
    const nextValue = !enableSalesAssistant;
    updateSettings({ enableSalesAssistant: nextValue });
    addToast({
      type: nextValue ? 'success' : 'info',
      title: nextValue ? 'Sales Assistant Enabled' : 'Sales Assistant Disabled',
      description: nextValue
        ? 'Sellers can now enter Jina la Muuzaji at checkout, and Assistant Performance is active in Reports.'
        : 'Sales Assistant feature is turned off across POS and Reports.',
    });
  };

  const handleToggleHideDashboard = () => {
    const nextHidden = !isDashboardHidden;
    setIsDashboardHidden(nextHidden);
    addToast({
      type: nextHidden ? 'info' : 'success',
      title: nextHidden ? 'Hide Dashboard: ON' : 'Hide Dashboard: OFF',
      description: nextHidden
        ? 'Gross Profit numbers are now hidden on the Home dashboard in this browser (Gross Sales remains visible).'
        : 'Gross Profit numbers are now visible on the Home dashboard.',
    });
  };

  const handleToggleCustomerDetails = () => {
    const nextValue = !enableCustomerDetails;
    if (managedShopIds.length > 0) {
      const shopPatch: Record<string, boolean> = {};
      for (const sid of managedShopIds) {
        shopPatch[sid] = nextValue;
      }
      updateSettings({ customerDetailsByShopPatch: shopPatch });
    } else {
      updateSettings({ enableCustomerDetails: nextValue });
    }
    addToast({
      type: nextValue ? 'success' : 'info',
      title: nextValue ? 'Taarifa za Mteja Imewashwa' : 'Taarifa za Mteja Imezimwa',
      description: nextValue
        ? `Wauzaji wote chini ya ${managedShopLabel} sasa watajaza Jina la Mteja, Namba ya Simu na kupiga picha za bidhaa kabla ya kukamilisha mauzo.`
        : `Sehemu ya Taarifa za Mteja imezimwa kwa wauzaji wote chini ya ${managedShopLabel}.`,
    });
  };

  // Helper to compress image
  const compressImage = (file: File, maxWidth: number, maxHeight: number): Promise<Blob> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          
          if (width > maxWidth) {
            height = (maxWidth / width) * height;
            width = maxWidth;
          }
          if (height > maxHeight) {
            width = (maxHeight / height) * width;
            height = maxHeight;
          }
          
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Failed to compress image'));
          }, 'image/jpeg', 0.8);
        };
        img.onerror = reject;
        img.src = e.target?.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser) return;

    setIsUploadingAvatar(true);
    
    try {
      const compressed = await compressImage(file, 200, 200);
      const result = await CloudflareApi.uploadImage(compressed, 'seller', currentUser.id);
      
      if (result.success) {
        const users = db.getUsers();
        const userIndex = users.findIndex(u => u.id === currentUser.id);
        if (userIndex !== -1) {
          users[userIndex].avatarUrl = result.url;
          db.saveUsers(users);
          refreshUser();
        }
        
        addToast({
          type: 'success',
          title: 'Profile Picture Updated',
          description: 'Your profile picture has been updated successfully.',
        });
      }
    } catch (error: any) {
      addToast({
        type: 'error',
        title: 'Upload Failed',
        description: error.message || 'Could not upload profile picture.',
      });
    } finally {
      setIsUploadingAvatar(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = '';
      }
    }
  };

  const handleColorChange = (colorId: string) => {
    const res = SellerService.updateSellerColor(currentUser.id, colorId, currentUser);
    if (res.success) {
      refreshUser();
      addToast({
        type: 'success',
        title: 'Theme Color Updated',
        description: 'Your personal seller UI theme accent has been updated.',
      });
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess(false);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }

    if (newPassword.length < 4) {
      setPasswordError('New password must be at least 4 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password confirmation does not match.');
      return;
    }

    setIsChangingPass(true);
    const result = await AuthService.changePassword(
      currentUser.id,
      currentPassword,
      newPassword,
      currentUser
    );
    setIsChangingPass(false);

    if (result.success) {
      setPasswordSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      addToast({
        type: 'success',
        title: 'Password Changed',
        description: 'Your local seller login password was updated securely.',
      });
    } else {
      setPasswordError(result.error || 'Failed to update password.');
    }
  };

  return (
    <div id="seller-settings-view" className="flex-1 p-3 sm:p-6 bg-slate-950 text-slate-100 overflow-y-auto">
      <div className="mb-4 sm:mb-6 pb-3 sm:pb-4 border-b border-slate-800">
        <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
          {shopAdmin ? 'Account Preferences' : 'Color Settings'}
        </h2>
        <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
          {shopAdmin
            ? 'Customize your seller profile appearance and manage local authentication'
            : 'Choose your preferred color theme for your POS register'}
        </p>
      </div>

      <div className="max-w-3xl space-y-4 sm:space-y-6">
        {shopAdmin && (
          <>
            {/* Hidden file input for avatar */}
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />

            {/* Profile Card with Avatar Upload */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 flex items-center justify-between">
          <div className="flex items-center gap-3 sm:gap-4">
            {/* Avatar with upload button */}
            <div className="relative">
              {currentUser.avatarUrl ? (
                <img 
                  src={currentUser.avatarUrl} 
                  alt={currentUser.name} 
                  className="w-14 h-14 rounded-2xl object-cover shadow-lg"
                  style={{ border: `2px solid ${sellerColor.primary}` }}
                />
              ) : (
                <div
                  className="w-14 h-14 rounded-2xl flex items-center justify-center font-bold text-xl text-white shadow-lg"
                  style={{ backgroundColor: sellerColor.primary }}
                >
                  {currentUser.name.charAt(0).toUpperCase()}
                </div>
              )}
              
              <button
                onClick={() => avatarInputRef.current?.click()}
                disabled={isUploadingAvatar}
                className="absolute -bottom-1 -right-1 p-1.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg transition disabled:opacity-50"
                title="Upload profile picture"
              >
                {isUploadingAvatar ? (
                  <Upload className="w-3.5 h-3.5 animate-pulse" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">{currentUser.name}</h3>
              <p className="text-[11px] sm:text-xs text-slate-400">@{currentUser.username} • Active Seller Account</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold">
                  Active
                </span>
                <span className="text-[10px] text-slate-500">Theme: {sellerColor.name}</span>
              </div>
            </div>
          </div>
          
          <button
            onClick={() => avatarInputRef.current?.click()}
            disabled={isUploadingAvatar}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] sm:text-xs font-medium transition disabled:opacity-50 active:scale-95"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isUploadingAvatar ? 'Uploading...' : 'Change Photo'}</span>
          </button>
            </div>
          </>
        )}

        {/* Shop Admin Browser Toggle: Hide Dashboard */}
        {shopAdmin && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  isDashboardHidden
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}>
                  {isDashboardHidden ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                      Hide Dashboard
                    </h3>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                      isDashboardHidden
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {isDashboardHidden ? 'ON' : 'OFF'}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                      This Browser Only
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Turn <span className="text-slate-200 font-medium">ON</span> to hide <span className="text-slate-200 font-medium">Gross Profit</span> numbers on the Home dashboard in this browser while keeping <span className="text-slate-200 font-medium">Gross Sales</span> visible. Turn <span className="text-slate-200 font-medium">OFF</span> to show numbers again.
                  </p>
                </div>
              </div>

              <button
                id="shop-admin-toggle-hide-dashboard-btn"
                type="button"
                role="switch"
                aria-checked={isDashboardHidden}
                onClick={handleToggleHideDashboard}
                className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/50 self-end sm:self-center ${
                  isDashboardHidden
                    ? 'bg-emerald-600 border-emerald-500'
                    : 'bg-slate-800 border-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition-transform ${
                    isDashboardHidden ? 'translate-x-7' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        {/* Shop Admin POS Feature: Sales Assistant Toggle */}
        {shopAdmin && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  enableSalesAssistant
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}>
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                      Sales Assistant (Jina la Muuzaji)
                    </h3>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                      enableSalesAssistant
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {enableSalesAssistant ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Turn on to show <span className="text-slate-200 font-medium">Jina la Muuzaji</span> above payment methods in New Sale, display <span className="font-mono text-slate-300">Seller/Assistant</span> in Price Deviation reports, and enable Assistant Performance tracking.
                  </p>
                </div>
              </div>

              <button
                id="shop-admin-toggle-sales-assistant-btn"
                type="button"
                role="switch"
                aria-checked={enableSalesAssistant}
                onClick={handleToggleSalesAssistant}
                className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/50 self-end sm:self-center ${
                  enableSalesAssistant
                    ? 'bg-emerald-600 border-emerald-500'
                    : 'bg-slate-800 border-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition-transform ${
                    enableSalesAssistant ? 'translate-x-7' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        {/* Shop Admin POS Feature: Taarifa za Mteja Toggle */}
        {shopAdmin && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  enableCustomerDetails
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}>
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider">
                      Taarifa za Mteja (Customer Details &amp; Photos)
                    </h3>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                      enableCustomerDetails
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {enableCustomerDetails ? 'ON' : 'OFF'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Inapowashwa, <span className="text-emerald-300 font-semibold">wauzaji wote chini ya {managedShopLabel}</span> lazima wajaze <span className="text-slate-200 font-medium">Jina la Mteja</span>, <span className="text-slate-200 font-medium">Namba ya Simu</span>, na kupiga <span className="text-slate-200 font-medium">picha (1–3 kwa bidhaa)</span> kabla ya kukamilisha mauzo.
                  </p>
                </div>
              </div>

              <button
                id="shop-admin-toggle-customer-details-btn"
                type="button"
                role="switch"
                aria-checked={enableCustomerDetails}
                onClick={handleToggleCustomerDetails}
                className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/50 self-end sm:self-center ${
                  enableCustomerDetails
                    ? 'bg-emerald-600 border-emerald-500'
                    : 'bg-slate-800 border-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-6 w-6 transform rounded-full bg-white shadow-md transition-transform ${
                    enableCustomerDetails ? 'translate-x-7' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        {/* Account Color Palette Picker */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl">
          <div className="flex items-center gap-2 mb-2">
            <Palette className="w-5 h-5 text-blue-400" />
            <h3 className="text-sm font-bold text-white">Custom Seller Account Color</h3>
          </div>
          <p className="text-xs text-slate-400 mb-4 sm:mb-5 leading-relaxed">
            Choose your signature color palette. This color personalizes your buttons, active indicators, avatar badge, and POS register accents.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
            {SELLER_COLORS.map(color => {
              const isSelected = (currentUser.color || 'blue') === color.id;

              return (
                <button
                  key={color.id}
                  id={`seller-color-${color.id}`}
                  onClick={() => handleColorChange(color.id)}
                  className={`p-2.5 sm:p-3 rounded-xl border text-left transition flex items-center gap-2 sm:gap-3 active:scale-95 ${
                    isSelected
                      ? 'bg-slate-850 border-white text-white ring-2 ring-blue-500/50 shadow-lg'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 shadow-sm"
                    style={{ backgroundColor: color.primary }}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                  </span>
                  <div className="truncate">
                    <span className="text-xs font-semibold block truncate">{color.name}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Change Password (Shop Admin only) */}
        {shopAdmin && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl">
          <div className="flex items-center gap-2 mb-2">
            <KeyRound className="w-5 h-5 text-purple-400" />
            <h3 className="text-sm font-bold text-white">Change Login Password</h3>
          </div>
          <p className="text-xs text-slate-400 mb-4 sm:mb-5">
            Update your local password for logging into this POS register.
          </p>

          {passwordError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
              {passwordError}
            </div>
          )}

          {passwordSuccess && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>Password successfully changed and saved locally!</span>
            </div>
          )}

          <form onSubmit={handlePasswordSubmit} className="space-y-4 max-w-md text-xs">
            <div>
              <label className="block text-slate-300 font-medium mb-1">Current Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                placeholder="Enter current password..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1">New Password</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="At least 4 characters..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-medium mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>

            <button
              type="submit"
              disabled={isChangingPass}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold shadow transition disabled:opacity-50 active:scale-95"
            >
              {isChangingPass ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
        )}
      </div>
    </div>
  );
};
