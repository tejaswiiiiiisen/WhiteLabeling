'use client';
import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Globe,
  Upload,
  Link as LinkIcon,
  Trash2,
  Plus,
  Zap,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { WhiteLabelProxyConfig, FindAndReplaceRule } from '../../types/whiteLabelProxy';

interface CreateWhiteLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (config: WhiteLabelProxyConfig) => void;
  apiBaseUrl?: string;
  initialData?: Partial<WhiteLabelProxyConfig> | null;
}

const PRESET_COLORS = [
  { name: 'Electric Blue', hex: '#2563EB' },
  { name: 'Emerald Green', hex: '#10B981' },
  { name: 'Royal Violet', hex: '#8B5CF6' },
  { name: 'Ruby Red', hex: '#EF4444' },
  { name: 'Amber Orange', hex: '#F59E0B' },
];

export default function CreateWhiteLabelModal({
  isOpen,
  onClose,
  onSuccess,
  apiBaseUrl = '',
  initialData,
}: CreateWhiteLabelModalProps) {
  // 5 Essential Form States
  const [targetUrl, setTargetUrl] = useState('');
  const [brandName, setBrandName] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#2563EB');
  const [findAndReplace, setFindAndReplace] = useState<FindAndReplaceRule[]>([
    { findText: 'YouTube', replaceText: 'Macenza TV' },
    { findText: 'Search', replaceText: 'Explore...' },
  ]);

  // Operational State
  const [isDeploying, setIsDeploying] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const logoFileRef = useRef<HTMLInputElement>(null);

  // Initialize from initialData if passed
  useEffect(() => {
    if (initialData) {
      if (initialData.targetSourceUrl || (initialData as any).targetUrl) {
        setTargetUrl(initialData.targetSourceUrl || (initialData as any).targetUrl || '');
      }
      if (initialData.branding?.brandName || (initialData as any).projectName) {
        setBrandName(initialData.branding?.brandName || (initialData as any).projectName || '');
      }
      if (initialData.branding?.logoUrl || (initialData as any).logoUrl) {
        setLogoUrl(initialData.branding?.logoUrl || (initialData as any).logoUrl || '');
      }
      if (initialData.branding?.primaryColor || (initialData as any).primaryColor) {
        setPrimaryColor(initialData.branding?.primaryColor || (initialData as any).primaryColor || '#2563EB');
      }
      const initialRules = initialData.findAndReplace || (initialData as any).findReplaceRules;
      if (initialRules && initialRules.length > 0) {
        setFindAndReplace(initialRules);
      }
    }
  }, [initialData]);

  if (!isOpen) return null;

  // Asset file upload
  const uploadBrandAsset = async (file: File | undefined) => {
    if (!file) return;
    setUploadingAsset(true);
    setErrorMsg(null);
    const form = new FormData();
    form.append('asset', file);
    form.append('assetType', 'logo');
    try {
      const bases = [...new Set([apiBaseUrl, '', 'http://localhost:5001'])];
      let uploadedUrl = '';
      for (const base of bases) {
        try {
          const response = await fetch(`${base}/api/whitelabel/upload-asset`, {
            method: 'POST',
            body: form,
          });
          const result = await response.json().catch(() => ({}));
          if (response.ok && result.url) {
            uploadedUrl = result.url;
            break;
          }
          if (response.status !== 404) throw new Error(result.message || 'Asset upload failed.');
        } catch (err) {
          if (base === bases[bases.length - 1]) throw err;
        }
      }
      if (!uploadedUrl) throw new Error('Asset upload endpoint is unavailable.');
      setLogoUrl(uploadedUrl);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not upload image.');
    } finally {
      setUploadingAsset(false);
    }
  };

  // Rule management
  const handleAddRule = () => {
    setFindAndReplace((prev) => [...prev, { findText: '', replaceText: '' }]);
  };

  const handleRemoveRule = (index: number) => {
    setFindAndReplace((prev) => prev.filter((_, i) => i !== index));
  };

  const handleRuleChange = (index: number, field: keyof FindAndReplaceRule, value: string) => {
    setFindAndReplace((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item))
    );
  };

  // Save & Deploy Action: Save backend config + Open live proxy in new tab
  const handleSaveAndDeploy = async () => {
    let sanitizedUrl = targetUrl.trim();
    if (!sanitizedUrl) {
      setErrorMsg('Please enter a target website URL.');
      return;
    }
    if (!/^https?:\/\//i.test(sanitizedUrl)) {
      sanitizedUrl = `https://${sanitizedUrl}`;
      setTargetUrl(sanitizedUrl);
    }

    const finalBrand = brandName.trim() || 'Macenza Cloud';
    const cleanSlug = finalBrand.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'client';
    const customDomain = `${cleanSlug}-${Date.now().toString(36)}.localhost:5001`;

    const activeRules = findAndReplace.filter((r) => r.findText && r.findText.trim());

    const payload = {
      projectName: finalBrand,
      brandName: finalBrand,
      targetUrl: sanitizedUrl,
      targetSourceUrl: sanitizedUrl,
      customDomain,
      whiteLabelDomain: customDomain,
      subdomain: customDomain,
      branding: {
        brandName: finalBrand,
        logoUrl: logoUrl.trim(),
        primaryColor,
        secondaryColor: '#1E40AF',
        autoThemeColors: true,
        hideFooter: false,
        hideHeader: false,
      },
      findReplaceRules: activeRules,
      findAndReplace: activeRules,
      status: 'Active',
      ...(initialData?._id ? { id: initialData._id, _id: initialData._id } : {}),
    };

    setIsDeploying(true);
    setErrorMsg(null);

    try {
      const bases = [...new Set([apiBaseUrl, '', 'http://localhost:5001'])];
      let deployedProject: any = null;
      let lastError = '';

      for (const base of bases) {
        try {
          const endpoints = [
            `${base}/api/projects`,
            `${base}/api/whitelabel/deploy`,
            `${base}/api/whitelabel/projects`,
          ];

          for (const ep of endpoints) {
            try {
              const res = await fetch(ep, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
              });
              const data = await res.json().catch(() => ({}));
              if (res.ok && (data.project || data.config || data.id || data._id)) {
                deployedProject = data.project || data.config || data;
                break;
              } else if (data.message || data.error) {
                lastError = data.message || data.error;
              }
            } catch (err: any) {
              lastError = err.message;
            }
          }
          if (deployedProject) break;
        } catch (baseErr: any) {
          lastError = baseErr.message;
        }
      }

      if (!deployedProject) {
        throw new Error(lastError || 'Failed to save & deploy project. Verify backend connection.');
      }

      // Live proxy view URL
      const projectId = deployedProject._id || deployedProject.id;
      const liveProxyUrl = `http://localhost:5001/api/whitelabel/proxy/view/${projectId}`;

      // Open in a new tab immediately
      window.open(liveProxyUrl, '_blank', 'noopener,noreferrer');

      // Update local cache and notify app
      try {
        const stored = localStorage.getItem('macenza_custom_wl_proxies') || '[]';
        const parsed = JSON.parse(stored);
        const updated = [deployedProject, ...parsed.filter((p: any) => (p._id || p.id) !== projectId)];
        localStorage.setItem('macenza_custom_wl_proxies', JSON.stringify(updated));
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('project-deployed', { detail: deployedProject }));
        }
      } catch (_) {}

      onSuccess(deployedProject);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Deployment error occurred.');
    } finally {
      setIsDeploying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm animate-fadeIn">
      {/* Centered Modal Container: Fits content cleanly, eliminating empty space */}
      <div className="relative w-full max-w-2xl bg-[#0B0F19] border border-slate-800 rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden text-white animate-scaleUp">
        {/* Header Bar */}
        <div className="px-6 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4 shrink-0 bg-[#0F1422]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600/10 border border-blue-500/20 text-[#2563EB] flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-blue-500 fill-blue-500/20" />
            </div>
            <h2 className="text-sm font-black tracking-wide text-white uppercase font-sans">
              ⚡ WHITE-LABEL ENGINE <span className="text-slate-400 font-normal text-xs normal-case">(Single-Page Builder)</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-800/60 hover:bg-slate-700/60 border border-slate-700/60 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error notification */}
        {errorMsg && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>{errorMsg}</span>
            </div>
            <button onClick={() => setErrorMsg(null)} className="text-amber-400 hover:opacity-80 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* 5 Essential Options Body */}
        <div className="p-6 space-y-5 overflow-y-auto min-h-0 flex-1">
          {/* 1. Target Website URL */}
          <div className="space-y-1.5">
            <label className="text-xs font-black uppercase tracking-wider text-slate-300 block">
              1. TARGET WEBSITE URL (Link Paste)
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://www.youtube.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#111624] border border-slate-800 text-xs text-white font-mono placeholder-slate-500 outline-none focus:border-[#2563EB] transition-colors"
              />
            </div>
          </div>

          {/* 2. Brand / Client Name */}
          <div className="space-y-1.5">
            <label className="text-xs font-black uppercase tracking-wider text-slate-300 block">
              2. BRAND / CLIENT NAME
            </label>
            <input
              type="text"
              value={brandName}
              onChange={(e) => setBrandName(e.target.value)}
              placeholder="Macenza AI / Smart Saloon"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#111624] border border-slate-800 text-xs text-white placeholder-slate-500 outline-none focus:border-[#2563EB] transition-colors"
            />
          </div>

          {/* 3. Brand Logo */}
          <div className="space-y-1.5">
            <label className="text-xs font-black uppercase tracking-wider text-slate-300 block">
              3. BRAND LOGO (Branding)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <LinkIcon className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="url"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://.../logo.png"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#111624] border border-slate-800 text-xs text-white font-mono placeholder-slate-500 outline-none focus:border-[#2563EB] transition-colors"
                />
              </div>

              <input
                ref={logoFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => uploadBrandAsset(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => logoFileRef.current?.click()}
                disabled={uploadingAsset}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingAsset ? 'Uploading...' : 'Upload File'}</span>
              </button>

              {logoUrl && (
                <div className="h-10 px-2 rounded-xl bg-[#111624] border border-slate-700 flex items-center justify-center shrink-0">
                  <img
                    src={logoUrl}
                    alt="Logo preview"
                    className="max-h-6 max-w-[80px] object-contain"
                    onError={(e) => ((e.target as HTMLElement).style.display = 'none')}
                  />
                </div>
              )}
            </div>
          </div>

          {/* 4. Theme Color */}
          <div className="space-y-2 p-3.5 rounded-2xl bg-[#111624]/60 border border-slate-800">
            <label className="text-xs font-black uppercase tracking-wider text-slate-300 block">
              4. THEME COLOR
            </label>
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Primary:</span>
                <input
                  type="color"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="w-8 h-8 rounded-lg bg-transparent border-0 cursor-pointer"
                />
                <input
                  type="text"
                  value={primaryColor}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  className="w-24 px-2.5 py-1.5 rounded-lg bg-[#0B0F19] border border-slate-700 text-xs font-mono text-white outline-none focus:border-[#2563EB]"
                />
              </div>

              {/* 5 Preset Color Circles */}
              <div className="flex items-center gap-2">
                {PRESET_COLORS.map((color) => (
                  <button
                    key={color.name}
                    type="button"
                    onClick={() => setPrimaryColor(color.hex)}
                    title={color.name}
                    className={`w-6 h-6 rounded-full border transition-all cursor-pointer ${
                      primaryColor.toLowerCase() === color.hex.toLowerCase()
                        ? 'border-white ring-2 ring-blue-500 scale-110'
                        : 'border-white/20 hover:scale-110'
                    }`}
                    style={{ backgroundColor: color.hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* 5. Text Replace Rules */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black uppercase tracking-wider text-slate-300 block">
                5. TEXT REPLACE RULES (Name Replace)
              </label>
              <button
                type="button"
                onClick={handleAddRule}
                className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Rule</span>
              </button>
            </div>

            {findAndReplace.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-500">
                No text replacement rules added. Click "+ Add Rule" to replace any target text.
              </div>
            ) : (
              <div className="space-y-2">
                {findAndReplace.map((rule, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Old Word (e.g. YouTube)"
                      value={rule.findText}
                      onChange={(e) => handleRuleChange(index, 'findText', e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#111624] border border-slate-800 text-xs text-white placeholder-slate-500 outline-none focus:border-[#2563EB]"
                    />
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <input
                      type="text"
                      placeholder="New Word (e.g. Macenza TV)"
                      value={rule.replaceText}
                      onChange={(e) => handleRuleChange(index, 'replaceText', e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#111624] border border-slate-800 text-xs text-white placeholder-slate-500 outline-none focus:border-[#2563EB]"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveRule(index)}
                      className="p-2 rounded-xl bg-slate-800/80 hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors cursor-pointer shrink-0"
                      title="Remove Rule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom CTA Bar */}
        <div className="px-6 py-4 bg-[#0F1422] border-t border-slate-800/80 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveAndDeploy}
            disabled={isDeploying}
            className="px-6 py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-600 text-white text-xs font-black flex items-center gap-2 shadow-lg shadow-blue-600/30 transition-all cursor-pointer disabled:opacity-50"
          >
            <Zap className="w-4 h-4 text-cyan-200 fill-cyan-200/30" />
            <span>{isDeploying ? 'Saving & Deploying...' : '🚀 Save & Deploy'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
