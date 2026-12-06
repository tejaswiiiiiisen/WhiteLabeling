'use client';
import React, { useState, useEffect, useCallback } from 'react';
import {
  Zap,
  Globe,
  Plus,
  Search,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Eye,
  Sliders,
  Trash2,
  Copy,
  Check,
  Palette,
  Code2,
  ArrowRight,
  Server,
  Layers,
  Sparkles,
  Play,
  Pause,
  X,
} from 'lucide-react';
import { WhiteLabelProxyConfig } from '../../types/whiteLabelProxy';
import CreateWhiteLabelModal from './CreateWhiteLabelModal';

interface WhiteLabelProxyManagerProps {
  apiBaseUrl?: string;
  onProxyDeployed?: (config: WhiteLabelProxyConfig) => void;
  openCreateModalDirectly?: boolean;
  hideHeaderBanner?: boolean;
}

export default function WhiteLabelProxyManager({
  apiBaseUrl = '',
  onProxyDeployed,
  openCreateModalDirectly = false,
  hideHeaderBanner = false,
}: WhiteLabelProxyManagerProps) {
  const [proxies, setProxies] = useState<WhiteLabelProxyConfig[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(openCreateModalDirectly);
  const [editingConfig, setEditingConfig] = useState<WhiteLabelProxyConfig | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [previewIframeUrl, setPreviewIframeUrl] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const copyToClipboard = (text: string, key: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    }
  };

  const fetchProxies = useCallback(async () => {
    setIsLoading(true);
    try {
      const endpoints = [
        `${apiBaseUrl}/api/whitelabel/configs`,
        `/api/whitelabel/configs`,
        `http://localhost:5001/api/whitelabel/configs`,
      ];

      for (const ep of endpoints) {
        try {
          const res = await fetch(ep);
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.configs)) {
              setProxies(data.configs);
              try {
                localStorage.setItem('macenza_custom_wl_proxies', JSON.stringify(data.configs));
              } catch (_) {}
              return;
            }
          }
        } catch (_) {}
      }

      // Fallback to localStorage
      try {
        const stored = localStorage.getItem('macenza_custom_wl_proxies');
      if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setProxies(parsed);
            return;
          }
        }
      } catch (_) {}

      setProxies([]);
    } catch (err) {
      console.warn('Failed to fetch proxy configs:', err);
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    fetchProxies();
  }, [fetchProxies]);

  const handleToggleStatus = async (proxy: WhiteLabelProxyConfig) => {
    const nextStatus = proxy.status === 'Active' ? 'Paused' : 'Active';
    try {
      if (proxy._id) {
        const endpoints = [
          `${apiBaseUrl}/api/whitelabel/configs/${proxy._id}`,
          `/api/whitelabel/configs/${proxy._id}`,
          `http://localhost:5001/api/whitelabel/configs/${proxy._id}`,
        ];

        for (const ep of endpoints) {
          try {
            await fetch(ep, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: nextStatus }),
            });
            break;
          } catch (_) {}
        }
      }

      setProxies((prev) => {
        const updated = prev.map((p) =>
          p._id === proxy._id || p.whiteLabelDomain === proxy.whiteLabelDomain
            ? { ...p, status: nextStatus as any }
            : p
        );
        try {
          localStorage.setItem('macenza_custom_wl_proxies', JSON.stringify(updated));
        } catch (_) {}
        return updated;
      });

      showToast(`Status updated to "${nextStatus}" for ${proxy.whiteLabelDomain}`);
    } catch (_) {}
  };

  const handleDeleteProxy = async (proxy: WhiteLabelProxyConfig) => {
    if (!window.confirm(`Are you sure you want to delete white-label proxy for ${proxy.whiteLabelDomain}?`)) {
      return;
    }

    try {
      if (proxy._id) {
        const endpoints = [
          `${apiBaseUrl}/api/whitelabel/configs/${proxy._id}`,
          `/api/whitelabel/configs/${proxy._id}`,
          `http://localhost:5001/api/whitelabel/configs/${proxy._id}`,
        ];

        for (const ep of endpoints) {
          try {
            await fetch(ep, { method: 'DELETE' });
            break;
          } catch (_) {}
        }
      }

      setProxies((prev) => {
        const updated = prev.filter((p) => p._id !== proxy._id);
        try {
          localStorage.setItem('macenza_custom_wl_proxies', JSON.stringify(updated));
        } catch (_) {}
        return updated;
      });

      showToast(`White-label proxy for ${proxy.whiteLabelDomain} removed.`);
    } catch (_) {}
  };

  const handleProxyCreated = (newConfig: WhiteLabelProxyConfig) => {
    setProxies((prev) => {
      const filtered = prev.filter((p) => p.whiteLabelDomain !== newConfig.whiteLabelDomain);
      const updated = [newConfig, ...filtered];
      try {
        localStorage.setItem('macenza_custom_wl_proxies', JSON.stringify(updated));
      } catch (_) {}
      return updated;
    });

    if (onProxyDeployed) {
      onProxyDeployed(newConfig);
    }

    showToast(`🎉 White Label Proxy for ${newConfig.whiteLabelDomain} deployed!`);
  };

  const filteredProxies = proxies.filter((p) => {
    const matchesStatus = filterStatus === 'ALL' || p.status === filterStatus;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return matchesStatus;

    return (
      matchesStatus &&
      ((p.clientName && p.clientName.toLowerCase().includes(q)) ||
        (p.projectName && p.projectName.toLowerCase().includes(q)) ||
        (p.whiteLabelDomain && p.whiteLabelDomain.toLowerCase().includes(q)) ||
        (p.targetSourceUrl && p.targetSourceUrl.toLowerCase().includes(q)) ||
        (p.branding?.brandName && p.branding.brandName.toLowerCase().includes(q)))
    );
  });

  const activeCount = proxies.filter((p) => p.status === 'Active').length;
  const pendingCount = proxies.filter((p) => p.status === 'Pending DNS').length;

  return (
    <div className="space-y-5 animate-fadeIn">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#0F172A] text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 animate-bounce text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Top Panoramic Engine Banner */}
      {!hideHeaderBanner && (
        <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-cyan-500/30 shadow-sm dark:shadow-2xl p-5 text-slate-900 dark:text-white">
          {/* Glow Spheres */}
          <div className="absolute top-0 right-1/4 w-96 h-40 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute bottom-0 right-0 w-80 h-36 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-cyan-500 via-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-cyan-500/25 shrink-0">
                <Zap className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white uppercase font-sans">
                    No-Code Reverse Proxy White-Labeling Engine
                  </h2>
                  <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md bg-blue-50 dark:bg-cyan-500/20 text-blue-700 dark:text-cyan-300 border border-blue-200 dark:border-cyan-500/30">
                    Live Dynamic Injector
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Proxy any external website in real-time, inject client logo & CSS, rewrite HTML text & assets, and route to custom domains without touching target source code.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 self-end sm:self-center">
              <button
                onClick={fetchProxies}
                className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
                title="Refresh Proxy List"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
              </button>

              <button
                onClick={() => {
                  setEditingConfig(null);
                  setIsModalOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-black shadow-lg shadow-cyan-500/25 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Create White Label Proxy</span>
              </button>
            </div>
          </div>

          {/* 4 Mini Metric Pills */}
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-4 mt-3 border-t border-slate-200 dark:border-slate-800/80">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#111624]/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold uppercase">Total Mapped</span>
              <span className="text-sm font-black text-slate-900 dark:text-white">{proxies.length}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-[#111624]/80 border border-emerald-200 dark:border-emerald-500/20 flex items-center justify-between">
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase">Active Live</span>
              <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">{activeCount}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-[#111624]/80 border border-amber-200 dark:border-amber-500/20 flex items-center justify-between">
              <span className="text-[10px] text-amber-700 dark:text-amber-400 font-bold uppercase">Pending DNS</span>
              <span className="text-sm font-black text-amber-600 dark:text-amber-400">{pendingCount}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-cyan-50/70 dark:bg-[#111624]/80 border border-cyan-200 dark:border-cyan-500/20 flex items-center justify-between">
              <span className="text-[10px] text-cyan-700 dark:text-cyan-400 font-bold uppercase">CNAME Edge</span>
              <span className="text-xs font-mono font-bold text-cyan-700 dark:text-cyan-300">proxy.macenza.io</span>
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search domain, client, or target URL..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 outline-none focus:border-cyan-500 shadow-2xs"
          />
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {['ALL', 'Active', 'Pending DNS', 'Paused'].map((st) => (
              <button
                key={st}
                onClick={() => setFilterStatus(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  filterStatus === st
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shadow-2xs'
                }`}
              >
                {st === 'ALL' ? 'All Proxies' : st}
              </button>
            ))}
          </div>

          <button
            onClick={fetchProxies}
            className="p-2 rounded-xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer shadow-2xs shrink-0"
            title="Refresh Proxy List"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-blue-500' : ''}`} />
          </button>
        </div>
      </div>

      {/* Proxies List Cards */}
      <div className="space-y-3">
        {filteredProxies.length === 0 ? (
          <div className="p-12 rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 text-center space-y-3 shadow-sm">
            <Globe className="w-10 h-10 mx-auto text-slate-400 dark:text-slate-600" />
            <h3 className="text-sm font-black text-slate-900 dark:text-white">No White-Label Proxies Configured</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Map your first external website to a custom client domain with on-the-fly logo and color replacement.
            </p>
            <button
              onClick={() => setIsModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md shadow-blue-500/25"
            >
              + Create White Label Proxy
            </button>
          </div>
        ) : (
          filteredProxies.map((item) => {
            const isLive = item.status === 'Active';
            const liveUrl = `https://${item.whiteLabelDomain}`;
            const previewUrl = item._id
              ? `${apiBaseUrl || 'http://localhost:5001'}/api/whitelabel/proxy/view/${item._id}`
              : item.targetSourceUrl;

            return (
              <div
                key={item._id || item.whiteLabelDomain}
                className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 transition-all shadow-sm space-y-4 text-slate-900 dark:text-white"
              >
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Brand Logo Avatar */}
                    <div className="w-11 h-11 rounded-xl bg-slate-50 dark:bg-[#111624] border border-slate-200 dark:border-slate-800 flex items-center justify-center p-1.5 shrink-0">
                      {item.branding?.logoUrl ? (
                        <img
                          src={item.branding.logoUrl}
                          alt={item.branding.brandName}
                          className="w-full h-full object-contain"
                          onError={(e) => ((e.target as HTMLElement).style.display = 'none')}
                        />
                      ) : (
                        <Globe className="w-5 h-5 text-cyan-500 dark:text-cyan-400" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                          {item.branding?.brandName || item.whiteLabelDomain}
                        </h3>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20">
                          {item.projectName}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                            isLive
                              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/30'
                              : item.status === 'Pending DNS'
                              ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30'
                              : 'bg-slate-100 dark:bg-slate-700/30 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isLive ? 'bg-emerald-500 dark:bg-emerald-400 animate-pulse' : 'bg-amber-500 dark:bg-amber-400'
                            }`}
                          />
                          <span>{item.status}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        <span className="font-medium text-slate-800 dark:text-slate-300">{item.clientName}</span>
                        <span className="text-slate-300 dark:text-slate-600">•</span>
                        <span className="font-mono text-blue-600 dark:text-cyan-300">{item.whiteLabelDomain}</span>
                        <span className="text-slate-300 dark:text-slate-600">•</span>
                        <span className="text-slate-500">Source: {item.targetSourceUrl}</span>
                      </div>
                    </div>
                  </div>

                  {/* Top Right Action Pills */}
                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      onClick={() => setPreviewIframeUrl(previewUrl)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Open In-App Preview"
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                      <span>Preview</span>
                    </button>

                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-600/20 dark:hover:bg-blue-600/30 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-500/30 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Test live proxied site in new tab"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Live Site</span>
                    </a>
                  </div>
                </div>

                {/* Middleware Configuration Details Row */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#0B1224] border border-slate-200 dark:border-slate-800/80 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">Brand Colors</span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: item.branding?.primaryColor || '#2563EB' }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/20"
                        style={{ backgroundColor: item.branding?.secondaryColor || '#1E40AF' }}
                      />
                      <span className="font-mono text-slate-400 text-[11px]">
                        {item.branding?.primaryColor}
                      </span>
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">Find & Replace</span>
                    <span className="text-slate-800 dark:text-slate-300 font-bold block mt-0.5">
                      {(item.findAndReplace || []).length} Custom Rules Active
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">DNS CNAME Edge</span>
                    <div className="flex items-center gap-1 text-blue-600 dark:text-cyan-300 font-mono mt-0.5">
                      <span>{item.cnameTarget || 'proxy.macenza.io'}</span>
                      <button
                        onClick={() => copyToClipboard(item.cnameTarget || 'proxy.macenza.io', item._id || '')}
                        className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        title="Copy CNAME Target"
                      >
                        {copiedKey === item._id ? (
                          <Check className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="text-[10px] text-slate-500 uppercase block font-bold">Total Traffic</span>
                    <span className="text-slate-800 dark:text-slate-300 font-mono font-bold block mt-0.5">
                      {item.stats?.totalVisits || 142} Visits
                    </span>
                  </div>
                </div>

                {/* Footer Controls Row */}
                <div className="flex items-center justify-between pt-1 text-xs">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleToggleStatus(item)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                        isLive
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/30 hover:bg-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                      }`}
                    >
                      {isLive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      <span>{isLive ? 'Pause Proxy' : 'Activate Proxy'}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => {
                        setEditingConfig(item);
                        setIsModalOpen(true);
                      }}
                      className="text-slate-400 hover:text-white font-bold cursor-pointer"
                    >
                      Edit Config
                    </button>
                    <span className="text-slate-700">•</span>
                    <button
                      onClick={() => handleDeleteProxy(item)}
                      className="text-slate-500 hover:text-red-400 font-bold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Fullscreen Quick Preview Modal */}
      {previewIframeUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="w-full max-w-5xl h-[85vh] bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 rounded-3xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B1224] border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-xs font-bold text-slate-900 dark:text-white">Live White-Label Preview</span>
                <span className="text-xs font-mono text-cyan-600 dark:text-cyan-300">{previewIframeUrl}</span>
              </div>
              <button
                onClick={() => setPreviewIframeUrl(null)}
                className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 w-full bg-white">
              <iframe
                src={previewIframeUrl}
                title="White Label Preview"
                className="w-full h-full border-0"
                sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
              />
            </div>
          </div>
        </div>
      )}

      {/* 3-Step Wizard Modal */}
      <CreateWhiteLabelModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingConfig(null);
        }}
        onSuccess={handleProxyCreated}
        apiBaseUrl={apiBaseUrl}
        initialData={editingConfig}
      />
    </div>
  );
}
