'use client';
import React, { useState } from 'react';
import { ThemeProvider } from './context/ThemeContext';
import { WhitelabelProvider } from './context/WhitelabelContext';
import { SuperAdminProvider } from './context/SuperAdminContext';
import WhiteLabelAccessManager from './components/projectAccess/WhiteLabelAccessManager';
import SuperAdminDashboard from './components/superadmin/SuperAdminDashboard';
import { Shield, Sparkles } from 'lucide-react';

export default function App() {
  const [suiteMode, setSuiteMode] = useState<'project-access' | 'super-admin'>('project-access');

  const apiBase =
    typeof window !== 'undefined' && window.location.port === '3001'
      ? 'http://localhost:5001'
      : '';

  return (
    <ThemeProvider>
      <WhitelabelProvider apiBaseUrl={apiBase}>
        <SuperAdminProvider apiBaseUrl={apiBase}>
          <div className="min-h-screen w-full bg-[var(--bg-app)] text-[var(--text-primary)] flex flex-col transition-colors">
            {/* Main Viewport Container */}
            <div className="flex-1 w-full flex min-h-0">
              <WhiteLabelAccessManager apiBaseUrl={apiBase} />
            </div>
          </div>
        </SuperAdminProvider>
      </WhitelabelProvider>
    </ThemeProvider>
  );
}
