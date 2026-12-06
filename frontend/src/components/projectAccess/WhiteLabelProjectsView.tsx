'use client';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  Trash2,
  Plus,
  Globe,
  FileCode2,
  FileText,
  Eye,
  RefreshCw,
  FolderKanban,
  CheckCircle2,
} from 'lucide-react';
import CreateWhiteLabelModal from './CreateWhiteLabelModal';

export interface WhitelabeledProject {
  id: string;
  _id?: string;
  projectName: string;
  targetUrl: string;
  customDomain: string;
  subdomain?: string;
  branding?: {
    primaryColor?: string;
    secondaryColor?: string;
    logoUrl?: string;
    brandName?: string;
    faviconUrl?: string;
  };
  clientName?: string;
  brandName?: string;
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  cssOverrides?: string;
  findReplaceRules?: { find: string; replace: string }[];
  status?: string;
  createdAt?: string;
}

const API = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001';

export default function WhiteLabelProjectsView() {
  const [projects, setProjects] = useState<WhitelabeledProject[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<WhitelabeledProject | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`${API}/api/projects`);
      if (res.ok) {
        const data = await res.json();
        if (data.projects) {
          setProjects(data.projects);
          setIsLoading(false);
          return;
        }
      }
    } catch (_) {}

    try {
      const res = await fetch(`${API}/api/whitelabel/projects`);
      if (res.ok) {
        const data = await res.json();
        if (data.projects) setProjects(data.projects);
      }
    } catch (_) {}
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadProjects();
    const handleDeployed = () => {
      void loadProjects();
    };
    window.addEventListener('project-deployed', handleDeployed);
    return () => window.removeEventListener('project-deployed', handleDeployed);
  }, [loadProjects]);

  const handleSaved = () => {
    setIsOpen(false);
    setEditingProject(null);
    showToast('🎉 White-label project saved & deployed successfully.');
    void loadProjects();
  };

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`Delete white-label project "${name}"?`)) return;
    try {
      const res = await fetch(`${API}/api/projects/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setProjects((prev) => prev.filter((p) => p.id !== id && p._id !== id));
        showToast(`🗑️ Project "${name}" deleted.`);
      }
    } catch (_) {
      showToast('⚠️ Could not delete project.');
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-16">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-2.5 animate-bounce text-xs font-bold">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#090D16] border border-slate-200/90 dark:border-slate-800 shadow-sm dark:shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold shadow-md shadow-blue-500/20 shrink-0">
            <FolderKanban className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white uppercase tracking-tight">
                Whitelabeled Projects
              </h2>
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-500/20 text-[#2563EB] dark:text-blue-300 border border-blue-200 dark:border-blue-500/30">
                Code + Non-Code Exports
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
              Saved client deployments with standalone self-hosted proxy code and client handoff packages
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void loadProjects()}
            title="Refresh Projects"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={() => {
              setEditingProject(null);
              setIsOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-[#2563EB] hover:bg-blue-600 text-white shadow-md shadow-blue-600/25 transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create White Label</span>
          </button>
        </div>
      </div>

      {/* Projects Grid */}
      {projects.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 p-12 text-center bg-white dark:bg-[#090D16]">
          <FolderKanban className="w-12 h-12 text-slate-400 mx-auto mb-3 opacity-60" />
          <h3 className="text-base font-black text-slate-900 dark:text-white">No Whitelabeled Projects Yet</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1 mb-5">
            Configure your target website URL, brand styling, and custom CNAME domain to generate downloadable Code and Non-Code deployment packs.
          </p>
          <button
            onClick={() => {
              setEditingProject(null);
              setIsOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-black bg-[#2563EB] hover:bg-blue-600 text-white shadow-md shadow-blue-600/25 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Create White Label</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((proj) => {
            const projectId = proj.id || proj._id || 'proj';
            const name = proj.projectName || proj.brandName || proj.clientName || 'WhiteLabel Project';
            const primaryColor = proj.branding?.primaryColor || proj.primaryColor || '#2563EB';
            const secondaryColor = proj.branding?.secondaryColor || proj.secondaryColor || '#1E40AF';
            const logoUrl = proj.branding?.logoUrl || proj.logoUrl;
            const customCname = proj.customDomain || proj.subdomain || 'proxy.macenza.io';

            return (
              <div
                key={projectId}
                className="rounded-2xl p-4 sm:p-5 bg-white dark:bg-[#090D16] border border-slate-200/90 dark:border-slate-800 hover:border-blue-400/60 dark:hover:border-blue-500/50 shadow-sm hover:shadow-md transition-all flex flex-col justify-between space-y-4 text-slate-900 dark:text-white group"
              >
                {/* Header Row */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {logoUrl ? (
                        <div className="w-11 h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                          <img src={logoUrl} alt={name} className="w-full h-full object-contain" />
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
                          {name}
                        </h4>
                        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 font-mono truncate block">
                          CNAME: {customCname}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/80">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                        {proj.status || 'Active'}
                      </span>
                      <button
                        onClick={() => handleDelete(projectId, name)}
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

                  {/* Colors & Rules Pill */}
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

                {/* Download Code & Non-Code Buttons */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <a
                    href={`${API}/api/projects/${projectId}/export/code`}
                    download={`${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-proxy-code.zip`}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-blue-50 dark:bg-slate-800/80 dark:hover:bg-blue-900/30 text-slate-700 hover:text-blue-700 dark:text-slate-200 dark:hover:text-blue-300 border border-slate-200/80 hover:border-blue-300 dark:border-slate-700 font-bold text-xs transition-all flex items-center justify-between cursor-pointer group/btn"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileCode2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                      <span className="truncate">Download Code (.zip)</span>
                    </div>
                    <Download className="w-3.5 h-3.5 text-slate-400 group-hover/btn:text-[#2563EB] shrink-0 transition-colors" />
                  </a>

                  <a
                    href={`${API}/api/projects/${projectId}/export/non-code`}
                    download={`${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-non-code-pack.zip`}
                    className="w-full py-2 px-3 rounded-xl bg-slate-50 hover:bg-emerald-50 dark:bg-slate-800/80 dark:hover:bg-emerald-900/30 text-slate-700 hover:text-emerald-700 dark:text-slate-200 dark:hover:text-emerald-300 border border-slate-200/80 hover:border-emerald-300 dark:border-slate-700 font-bold text-xs transition-all flex items-center justify-between cursor-pointer group/btn"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">Download Non-Code Pack (.zip)</span>
                    </div>
                    <Download className="w-3.5 h-3.5 text-slate-400 group-hover/btn:text-emerald-600 shrink-0 transition-colors" />
                  </a>
                </div>

                {/* Footer Buttons */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <a
                    href={`${API}/api/whitelabel/proxy/view/${projectId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex-1 py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 text-[#2563EB] dark:text-blue-400 font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer text-center"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Live Preview</span>
                  </a>

                  <button
                    onClick={() => {
                      setEditingProject(proj);
                      setIsOpen(true);
                    }}
                    className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <CreateWhiteLabelModal
        isOpen={isOpen}
        onClose={() => {
          setIsOpen(false);
          setEditingProject(null);
        }}
        onSuccess={handleSaved}
        initialData={
          editingProject
            ? ({
                ...editingProject,
                whiteLabelDomain: editingProject.customDomain || editingProject.subdomain,
                targetSourceUrl: editingProject.targetUrl,
                projectName: editingProject.projectName || editingProject.brandName,
                branding: {
                  brandName: editingProject.branding?.brandName || editingProject.brandName,
                  logoUrl: editingProject.branding?.logoUrl || editingProject.logoUrl,
                  faviconUrl: editingProject.branding?.faviconUrl,
                  primaryColor: editingProject.branding?.primaryColor || editingProject.primaryColor,
                  secondaryColor: editingProject.branding?.secondaryColor || editingProject.secondaryColor,
                  customCss: editingProject.cssOverrides,
                  autoThemeColors: true,
                },
                findAndReplace: (editingProject.findReplaceRules || []).map((r) => ({
                  findText: r.find,
                  replaceWith: r.replace,
                })),
              } as any)
            : null
        }
      />
    </div>
  );
}
