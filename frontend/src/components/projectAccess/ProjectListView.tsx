'use client';
import React, { useState, useEffect } from 'react';
import { useProjectAccess } from '../../context/ProjectAccessContext';
import {
  Layers,
  CheckCircle2,
  Plus,
  Zap,
  Coins,
  FolderKanban,
  Building2,
  ExternalLink,
  Eye,
  Shield,
  Search,
  Filter,
  Sparkles,
  Globe,
  Sliders,
  ChevronRight,
  X,
  Download,
  FileCode2,
  FileText,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import WhiteLabelProxyManager from './WhiteLabelProxyManager';
import CreateWhiteLabelModal from './CreateWhiteLabelModal';
import { WhiteLabelProxyConfig } from '../../types/whiteLabelProxy';

export interface WhitelabeledProject {
  id: string;
  _id?: string;
  projectName: string;
  targetUrl: string;
  customDomain: string;
  branding?: {
    primaryColor?: string;
    secondaryColor?: string;
    logoUrl?: string;
    brandName?: string;
    faviconUrl?: string;
  };
  cssOverrides?: string;
  findReplaceRules?: { find: string; replace: string }[];
  status: 'Active' | 'Draft';
  createdAt?: string;
}

export interface PlatformProject {
  id: string;
  name: string;
  category: 'Enterprise HR' | 'Hospitality PMS' | 'Reverse Proxy Apps' | 'Custom Portal';
  description: string;
  url: string;
  modulesCount: number;
  activeModules: number;
  connectedClients: number;
  status: 'Active' | 'Under Setup' | 'Paused';
  iconType: 'hrms' | 'hotel' | 'proxy' | 'custom';
}

const DEFAULT_PLATFORM_PROJECTS: PlatformProject[] = [
  {
    id: 'proj-hrms-suite',
    name: 'HRMS Enterprise Platform',
    category: 'Enterprise HR',
    description: 'Workforce directory, biometric attendance, automated payroll processing, leaves & tax compliance.',
    url: 'http://localhost:3000',
    modulesCount: 13,
    activeModules: 8,
    connectedClients: 5,
    status: 'Active',
    iconType: 'hrms',
  },
  {
    id: 'proj-hotel-pms',
    name: 'Hotel Management System (PMS)',
    category: 'Hospitality PMS',
    description: 'Property management, room inventory, booking engine, guest check-in, folio billing & surge pricing.',
    url: 'http://localhost:5173',
    modulesCount: 3,
    activeModules: 3,
    connectedClients: 3,
    status: 'Active',
    iconType: 'hotel',
  },
  {
    id: 'proj-dynamic-proxy',
    name: 'Dynamic Reverse Proxy Web App Suite',
    category: 'Reverse Proxy Apps',
    description: 'Universal reverse proxy engine injecting client branding, logos, CSS colors, and HTML text on the fly.',
    url: 'https://proxy.macenza.io',
    modulesCount: 6,
    activeModules: 6,
    connectedClients: 8,
    status: 'Active',
    iconType: 'proxy',
  },
];

interface ProjectListViewProps {
  activeSection?: 'whitelabels' | 'projects';
}

export default function ProjectListView({ activeSection }: ProjectListViewProps) {
  const { setSelectedProject, setActiveView } = useProjectAccess();
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isCreateProxyOpen, setIsCreateProxyOpen] = useState(false);
  const [isAddProjectModalOpen, setIsAddProjectModalOpen] = useState(false);
  const [projectSearchQuery, setProjectSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('ALL');

  // New Project Form State
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectCategory, setNewProjectCategory] = useState<'Enterprise HR' | 'Hospitality PMS' | 'Reverse Proxy Apps' | 'Custom Portal'>('Custom Portal');
  const [newProjectUrl, setNewProjectUrl] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');

  const [projectsList, setProjectsList] = useState<PlatformProject[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('macenza_projects_catalog');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch (_) {}
    }
    return DEFAULT_PLATFORM_PROJECTS;
  });

  const [proxyConfigs, setProxyConfigs] = useState<WhiteLabelProxyConfig[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('macenza_custom_wl_proxies');
        if (stored) return JSON.parse(stored);
      } catch (_) {}
    }
    return [];
  });

  const [savedProjects, setSavedProjects] = useState<WhitelabeledProject[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);

  const fetchSavedProjects = async () => {
    setIsLoadingProjects(true);
    try {
      const res = await fetch('http://localhost:5001/api/projects');
      if (res.ok) {
        const data = await res.json();
        if (data.projects) {
          setSavedProjects(data.projects);
        }
      }
    } catch (_) {}
    finally {
      setIsLoadingProjects(false);
    }
  };

  const handleDeleteSavedProject = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete "${name}"?`)) return;
    try {
      const res = await fetch(`http://localhost:5001/api/projects/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setSavedProjects((prev) => prev.filter((p) => p.id !== id && p._id !== id));
        showToast(`🗑️ Project "${name}" deleted.`);
      }
    } catch (err: any) {
      showToast(`⚠️ Could not delete project: ${err.message}`);
    }
  };

  useEffect(() => {
    fetchSavedProjects();

    const handleDeployed = () => {
      fetchSavedProjects();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('project-deployed', handleDeployed);
      return () => window.removeEventListener('project-deployed', handleDeployed);
    }
  }, []);

  useEffect(() => {
    async function syncProxies() {
      try {
        const res = await fetch('http://localhost:5001/api/whitelabel/configs');
        if (res.ok) {
          const json = await res.json();
          if (json.configs) {
            setProxyConfigs(json.configs);
            localStorage.setItem('macenza_custom_wl_proxies', JSON.stringify(json.configs));
          }
        }
      } catch (_) {}
    }
    syncProxies();
  }, []);

  const activeProxyCount = proxyConfigs.filter((p) => p.status === 'Active').length;
  const completedWlCount = 12 + (activeProxyCount > 0 ? activeProxyCount : 0);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) {
      showToast('⚠️ Please enter a project name.');
      return;
    }

    const newProj: PlatformProject = {
      id: `proj-${Date.now()}`,
      name: newProjectName.trim(),
      category: newProjectCategory,
      description: newProjectDesc.trim() || 'Custom white-label enterprise client portal deployment.',
      url: newProjectUrl.trim() || 'https://client.macenza.io',
      modulesCount: 5,
      activeModules: 5,
      connectedClients: 1,
      status: 'Active',
      iconType: 'custom',
    };

    const updated = [newProj, ...projectsList];
    setProjectsList(updated);
    try {
      localStorage.setItem('macenza_projects_catalog', JSON.stringify(updated));
    } catch (_) {}

    setIsAddProjectModalOpen(false);
    setNewProjectName('');
    setNewProjectUrl('');
    setNewProjectDesc('');
    showToast(`🎉 Project "${newProj.name}" created successfully!`);
  };

  const filteredProjects = projectsList.filter((p) => {
    const matchesFilter =
      projectFilter === 'ALL' ||
      (projectFilter === 'ACTIVE' && p.status === 'Active') ||
      (projectFilter === 'ENTERPRISE' && p.category === 'Enterprise HR') ||
      (projectFilter === 'PMS' && p.category === 'Hospitality PMS') ||
      (projectFilter === 'PROXY' && p.category === 'Reverse Proxy Apps');

    const q = projectSearchQuery.toLowerCase().trim();
    if (!q) return matchesFilter;

    return (
      matchesFilter &&
      (p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.url.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 animate-fadeIn pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 animate-bounce text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SECTION 1: WHITE LABELS ENGINE & 4 STAT CARDS                            */}
      {/* ========================================================================= */}

      {/* Panoramic 4 Stat Cards Header Banner with White Labels Title */}
      <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200/90 dark:border-slate-800 shadow-sm dark:shadow-2xl p-4 sm:p-5 text-slate-900 dark:text-white space-y-3.5">
        {/* Subtle Ambient Depth Glows */}
        <div className="absolute top-0 right-1/4 w-96 h-48 bg-blue-600/5 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-80 h-40 bg-purple-600/5 rounded-full blur-3xl pointer-events-none" />

        {/* Top Title Bar: White Labels */}
        <div className="relative z-10 flex items-center justify-between gap-3 pb-2 border-b border-slate-200/90 dark:border-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold shadow-xs">
              <Layers className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white uppercase font-sans">
                  White Labels
                </h2>
                <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/25">
                  Reverse Proxy Engine
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                Manage white-label applications, real-time website injection, and custom client domains
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsCreateProxyOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white shadow-md shadow-blue-500/25 transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-cyan-200" />
              <span>Create White Label</span>
            </button>

            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/80">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              {activeProxyCount > 0 ? `${activeProxyCount} Active Proxies` : 'Active Engine'}
            </span>
          </div>
        </div>

        {/* 4 Distinct Vibrant Stat Cards */}
        <div className="relative z-10 grid grid-cols-4 gap-3 w-full pt-1">
          {/* 1. Total Projects (Amber / Orange Theme) */}
          <div className="flex flex-col justify-between bg-white dark:bg-[#111624] border border-slate-200 dark:border-orange-500/30 rounded-xl p-3 px-3.5 min-h-[85px] shadow-2xs hover:border-amber-400 dark:hover:border-orange-500/60 transition-all group min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black text-amber-600 dark:text-orange-400 uppercase tracking-wider truncate">Total Proxies</span>
              <Layers className="w-3.5 h-3.5 text-slate-400 dark:text-orange-400/80 shrink-0 group-hover:scale-105 transition-transform" />
            </div>
            <div className="mt-1">
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                {proxyConfigs.length > 0 ? proxyConfigs.length : 2}
              </div>
              <span className="text-[10px] font-bold text-amber-600 dark:text-orange-400 flex items-center gap-1 mt-0.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-orange-400 animate-pulse shrink-0" />
                Active Mapped
              </span>
            </div>
          </div>

          {/* 2. In Progress / Active (Electric Cyan / Sky Blue Theme) */}
          <div className="flex flex-col justify-between bg-white dark:bg-[#111624] border border-slate-200 dark:border-cyan-500/30 rounded-xl p-3 px-3.5 min-h-[85px] shadow-2xs hover:border-cyan-400 dark:hover:border-cyan-500/60 transition-all group min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black text-cyan-600 dark:text-cyan-400 uppercase tracking-wider truncate">In Progress</span>
              <Zap className="w-3.5 h-3.5 text-slate-400 dark:text-cyan-400/80 shrink-0 group-hover:scale-105 transition-transform" />
            </div>
            <div className="mt-1">
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">4</div>
              <span className="text-[10px] font-bold text-cyan-600 dark:text-cyan-400 flex items-center gap-1 mt-0.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 dark:bg-cyan-400 animate-pulse shrink-0" />
                Under Provisioning
              </span>
            </div>
          </div>

          {/* 3. Completed White Label (Royal Violet / Purple Theme) */}
          <div className="flex flex-col justify-between bg-white dark:bg-[#111624] border border-slate-200 dark:border-purple-500/30 rounded-xl p-3 px-3.5 min-h-[85px] shadow-2xs hover:border-purple-400 dark:hover:border-purple-500/60 transition-all group min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black text-purple-600 dark:text-purple-400 uppercase tracking-wider truncate">Completed WL</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-slate-400 dark:text-purple-400/80 shrink-0 group-hover:scale-105 transition-transform" />
            </div>
            <div className="mt-1">
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">{completedWlCount}</div>
              <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 flex items-center gap-1 mt-0.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-500 dark:bg-purple-400 animate-pulse shrink-0" />
                Live Deployed
              </span>
            </div>
          </div>

          {/* 4. Total Income / Revenue (Emerald Green / Mint Theme) */}
          <div className="flex flex-col justify-between bg-white dark:bg-[#111624] border border-slate-200 dark:border-emerald-500/30 rounded-xl p-3 px-3.5 min-h-[85px] shadow-2xs hover:border-emerald-400 dark:hover:border-emerald-500/60 transition-all group min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider truncate">Total Income</span>
              <Coins className="w-3.5 h-3.5 text-slate-400 dark:text-emerald-400/80 shrink-0 group-hover:scale-105 transition-transform" />
            </div>
            <div className="mt-1">
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-emerald-300">₹8.42L</div>
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-0.5 truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse shrink-0" />
                INR Gross
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Launch Banner for No-Code Reverse Proxy Engine */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200/90 dark:border-blue-500/30 shadow-sm dark:shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white font-black text-xl shadow-lg shadow-blue-500/25 shrink-0">
            <Zap className="w-6 h-6 text-cyan-200" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                No-Code External Website Reverse Proxy Engine
              </h3>
              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-50 dark:bg-cyan-500/20 text-blue-700 dark:text-cyan-300 border border-blue-200 dark:border-cyan-500/30">
                Live Dynamic Injector
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Map any live target website URL to a custom client domain. Real-time Node.js proxy injects brand logos, CSS colors, and executes text replacements on the fly!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setIsCreateProxyOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-xs font-black shadow-lg shadow-blue-500/20 flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-cyan-200" />
            <span>Create White Label</span>
          </button>
        </div>
      </div>

      {/* No-Code Reverse Proxy Engine */}
      <div className="animate-fadeIn">
        <WhiteLabelProxyManager
          hideHeaderBanner={true}
          onProxyDeployed={(cfg) => {
            setProxyConfigs((prev) => [cfg, ...prev.filter((p) => p.whiteLabelDomain !== cfg.whiteLabelDomain)]);
            showToast(`🎉 White Label Proxy for ${cfg.whiteLabelDomain} is now LIVE!`);
          }}
        />
      </div>

      {/* ========================================================================= */}
      {/* SECTION 2: DEDICATED WHITELABELED PROJECTS SECTION (SAVE & EXPORT READY)  */}
      {/* ========================================================================= */}
      <div id="projects-section" className="space-y-4 pt-4 border-t border-slate-200/90 dark:border-slate-800/80">
        {/* Whitelabeled Projects Section Header Banner */}
        <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200/90 dark:border-slate-800 shadow-sm dark:shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold shadow-md shadow-blue-500/20 shrink-0">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">
                  Whitelabeled Projects
                </h3>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-[#2563EB] dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                  Save & Export Engine
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
                Saved reverse proxy deployments with standalone Code (.zip) and Non-Code handoff packages (.zip)
              </p>
            </div>
          </div>

          {/* Search, Refresh & New Project Action */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-start md:justify-end">
            <div className="relative w-full sm:w-60">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={projectSearchQuery}
                onChange={(e) => setProjectSearchQuery(e.target.value)}
                placeholder="Search whitelabeled projects..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#111624] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>

            <button
              onClick={() => fetchSavedProjects()}
              title="Refresh Projects"
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingProjects ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={() => setIsCreateProxyOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-black bg-[#2563EB] hover:bg-blue-600 text-white shadow-md shadow-blue-600/25 transition-all cursor-pointer whitespace-nowrap ml-auto md:ml-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create White Label</span>
            </button>
          </div>
        </div>

        {/* Whitelabeled Projects Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {savedProjects
            .filter((p) => {
              const q = projectSearchQuery.toLowerCase().trim();
              if (!q) return true;
              return (
                (p.projectName && p.projectName.toLowerCase().includes(q)) ||
                (p.targetUrl && p.targetUrl.toLowerCase().includes(q)) ||
                (p.customDomain && p.customDomain.toLowerCase().includes(q))
              );
            })
            .map((proj) => {
              const primaryColor = proj.branding?.primaryColor || '#2563EB';
              const secondaryColor = proj.branding?.secondaryColor || '#1E40AF';
              const logoUrl = proj.branding?.logoUrl;
              const projectId = proj.id || proj._id || 'proj';
              const apiBase = 'http://localhost:5001';

              return (
                <div
                  key={projectId}
                  className="rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#090D16] border border-slate-200/90 dark:border-slate-800 hover:border-blue-400/60 dark:hover:border-blue-500/50 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 text-slate-900 dark:text-white group"
                >
                  {/* Top Row: Icon/Logo, Name & Status Badge */}
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {logoUrl ? (
                          <div className="w-11 h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                            <img src={logoUrl} alt={proj.projectName} className="w-full h-full object-contain" />
                          </div>
                        ) : (
                          <div
                            style={{ backgroundColor: primaryColor }}
                            className="w-11 h-11 rounded-xl flex items-center justify-center text-white font-black text-lg shadow-md shrink-0 shadow-blue-500/20"
                          >
                            <Globe className="w-5 h-5" />
                          </div>
                        )}

                        <div className="min-w-0">
                          <h4 className="text-sm font-black text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                            {proj.projectName}
                          </h4>
                          <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 font-mono truncate block">
                            CNAME: {proj.customDomain || 'proxy.macenza.io'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/80">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                          {proj.status || 'Active'}
                        </span>
                        <button
                          onClick={() => handleDeleteSavedProject(projectId, proj.projectName)}
                          title="Delete Project"
                          className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Target URL */}
                    <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 font-mono font-semibold">
                      <span className="text-slate-400 font-sans font-normal text-[11px]">Target:</span>
                      <a
                        href={proj.targetUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline flex items-center gap-1 truncate"
                      >
                        <span className="truncate">{proj.targetUrl}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>

                    {/* Color Scheme & Rules Pill */}
                    <div className="flex items-center gap-2 pt-1">
                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#111624] border border-slate-200/80 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        <span className="text-[10px] uppercase font-bold text-slate-400">Colors:</span>
                        <span
                          style={{ backgroundColor: primaryColor }}
                          className="w-3 h-3 rounded-full border border-black/10 inline-block shadow-2xs"
                          title={`Primary: ${primaryColor}`}
                        />
                        <span
                          style={{ backgroundColor: secondaryColor }}
                          className="w-3 h-3 rounded-full border border-black/10 inline-block shadow-2xs"
                          title={`Secondary: ${secondaryColor}`}
                        />
                      </div>

                      <div className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#111624] border border-slate-200/80 dark:border-slate-800 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                        {(proj.findReplaceRules || []).length} Text Rules
                      </div>
                    </div>
                  </div>

                  {/* Card Middle: 2 Standalone Export Buttons (Code & Non-Code) */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <a
                      href={`${apiBase}/api/projects/${projectId}/export/code`}
                      download={`${proj.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-proxy-code.zip`}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-blue-50 dark:bg-slate-800/80 dark:hover:bg-blue-900/30 text-slate-700 hover:text-blue-700 dark:text-slate-200 dark:hover:text-blue-300 border border-slate-200/80 hover:border-blue-300 dark:border-slate-700 font-bold text-xs transition-all flex items-center justify-between cursor-pointer group/btn"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                        <span className="truncate">Download Code (.zip)</span>
                      </div>
                      <Download className="w-3.5 h-3.5 text-slate-400 group-hover/btn:text-[#2563EB] shrink-0 transition-colors" />
                    </a>

                    <a
                      href={`${apiBase}/api/projects/${projectId}/export/non-code`}
                      download={`${proj.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-non-code-pack.zip`}
                      className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-emerald-50 dark:bg-slate-800/80 dark:hover:bg-emerald-900/30 text-slate-700 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300 border border-slate-200/80 hover:border-emerald-300 dark:border-slate-700 font-bold text-xs transition-all flex items-center justify-between cursor-pointer group/btn"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="truncate">Download Non-Code Pack (.zip)</span>
                      </div>
                      <Download className="w-3.5 h-3.5 text-slate-400 group-hover/btn:text-emerald-600 shrink-0 transition-colors" />
                    </a>
                  </div>

                  {/* Card Bottom: Live Preview Action */}
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <a
                      href={`${apiBase}/api/whitelabel/proxy/view/${projectId}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-[#2563EB] dark:text-blue-400 font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Live Preview</span>
                    </a>
                  </div>
                </div>
              );
            })}
        </div>

        {savedProjects.length === 0 && (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 p-8 text-center bg-white dark:bg-[#090D16]">
            <FolderKanban className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-60" />
            <h4 className="text-sm font-black text-slate-900 dark:text-white">No Whitelabeled Projects Yet</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1 mb-4">
              Create and deploy your first white-label proxy website to download standalone Code and Non-Code bundles.
            </p>
            <button
              onClick={() => setIsCreateProxyOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-[#2563EB] hover:bg-blue-600 text-white shadow-md shadow-blue-600/25 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create White Label</span>
            </button>
          </div>
        )}
      </div>

      {/* Add Project Modal */}
      {isAddProjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-lg bg-white dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-2xl text-slate-900 dark:text-white space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
                  <FolderKanban className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Add New Platform Project</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Configure new application suite or tenant portal</p>
                </div>
              </div>
              <button
                onClick={() => setIsAddProjectModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. CRM Customer Portal"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#111624] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Category
                </label>
                <select
                  value={newProjectCategory}
                  onChange={(e) => setNewProjectCategory(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#111624] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="Enterprise HR">Enterprise HR</option>
                  <option value="Hospitality PMS">Hospitality PMS</option>
                  <option value="Reverse Proxy Apps">Reverse Proxy Apps</option>
                  <option value="Custom Portal">Custom Portal</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Deployment / Target URL
                </label>
                <input
                  type="text"
                  required
                  placeholder="https://app.example.com or http://localhost:4000"
                  value={newProjectUrl}
                  onChange={(e) => setNewProjectUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#111624] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Brief summary of application capabilities and modules..."
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#111624] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddProjectModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-black bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/25 cursor-pointer"
                >
                  Save Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create White Label Modal */}
      <CreateWhiteLabelModal
        isOpen={isCreateProxyOpen}
        onClose={() => setIsCreateProxyOpen(false)}
        onSuccess={(cfg) => {
          setProxyConfigs((prev) => [cfg, ...prev.filter((p) => p.whiteLabelDomain !== cfg.whiteLabelDomain)]);
          showToast(`🎉 White Label Proxy for ${cfg.whiteLabelDomain} deployed!`);
        }}
      />
    </div>
  );
}
