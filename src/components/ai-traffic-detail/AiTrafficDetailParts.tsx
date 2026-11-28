'use client';
// src/components/ai-traffic-detail/AiTrafficDetailParts.tsx
// Bausteine der KI-Traffic-Detailkarte: Quellen-Farben, Intent-Icons, Tab, Intent- und Pfadkarte.
import React from 'react';
import { cn } from '@/lib/utils';
import type { IntentCategory } from '@/lib/ai-traffic-extended-v2';
import { Activity, ArrowRight, Bank, Book, Building, Cart3, CheckCircle, Clock, Compass, FileText, House, Telephone } from 'react-bootstrap-icons';

// ============================================================================
// ICON MAPPING
// ============================================================================

export function getIntentIcon(iconName: string, size: number = 16): React.ReactNode {
  const icons: Record<string, React.ReactNode> = {
    'book-open': <Book size={size} />,
    'shopping-cart': <Cart3 size={size} />,
    'phone': <Telephone size={size} />,
    'compass': <Compass size={size} />,
    'building-2': <Building size={size} />,
    'scale': <Bank size={size} />,
    'file-text': <FileText size={size} />,
    'home': <House size={size} />,
  };
  return icons[iconName] || <FileText size={size} />;
}

// ============================================================================
// KONSTANTEN
// ============================================================================

export const AI_SOURCE_COLORS: Record<string, string> = {
  'chatgpt.com': '#10a37f',
  'claude.ai': '#d97706',
  'perplexity.ai': '#6366f1',
  'gemini.google.com': '#4285f4',
  'copilot.microsoft.com': '#00a4ef',
  'you.com': '#8b5cf6',
  'poe.com': '#7c3aed',
  'character.ai': '#ec4899',
  'default': '#6b7280'
};

export const AI_SOURCE_LABELS: Record<string, string> = {
  'chatgpt.com': 'ChatGPT',
  'claude.ai': 'Claude',
  'perplexity.ai': 'Perplexity',
  'gemini.google.com': 'Gemini',
  'copilot.microsoft.com': 'Copilot',
  'you.com': 'You.com',
  'poe.com': 'Poe',
  'character.ai': 'Character.AI'
};

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

export function getSourceColor(source: string): string {
  const lowerSource = source.toLowerCase();
  for (const [key, color] of Object.entries(AI_SOURCE_COLORS)) {
    if (lowerSource.includes(key.split('.')[0])) return color;
  }
  return AI_SOURCE_COLORS.default;
}

export function getSourceLabel(source: string): string {
  const lowerSource = source.toLowerCase();
  for (const [key, label] of Object.entries(AI_SOURCE_LABELS)) {
    if (lowerSource.includes(key.split('.')[0])) return label;
  }
  return source;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// ============================================================================
// SUB-KOMPONENTEN
// ============================================================================

export const TabButton: React.FC<{
  active: boolean; onClick: () => void; icon: React.ReactNode; label: string;
}> = ({ active, onClick, icon, label }) => (
  <button onClick={onClick} className={cn(
    "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all",
    active ? "bg-surface-tertiary text-heading" : "text-secondary hover:bg-surface-tertiary"
  )}>
    {icon}{label}
  </button>
);

// Intent Card mit Interaktionsrate
export const IntentCard: React.FC<{
  intent: IntentCategory; sessions: number; conversions: number;
  conversionRate: number; avgEngagementTime: number; engagementRate: number;
  percentage: number; topPages: Array<{ path: string; sessions: number }>;
}> = ({ intent, sessions, conversions, conversionRate, engagementRate, percentage, topPages }) => (
  <div className="p-4 rounded-xl border border-border-subtle hover:border-border transition-all bg-surface"
    style={{ borderLeftColor: intent.color, borderLeftWidth: '4px' }}>
    <div className="flex items-center justify-between mb-3">
      <div className="flex items-center gap-2">
        <span style={{ color: intent.color }}>{getIntentIcon(intent.icon, 20)}</span>
        <span className="font-semibold text-heading">{intent.label}</span>
      </div>
      <span className="text-xs px-2 py-0.5 rounded-full font-medium"
        style={{ backgroundColor: `${intent.color}20`, color: intent.color }}>
        {percentage.toFixed(1)}%
      </span>
    </div>
    <div className="grid grid-cols-2 gap-3 mb-3">
      <div><div className="text-xs text-muted">Sessions</div>
        <div className="widget-metric-sm text-heading">{sessions.toLocaleString('de-DE')}</div></div>
      <div><div className="text-xs text-muted">Conversions</div>
        <div className="widget-metric-sm text-heading">{conversions}</div></div>
      <div><div className="text-xs text-muted">Conv. Rate</div>
        <div className={cn("widget-metric-sm", conversionRate > 5 ? "text-success" : conversionRate > 2 ? "text-warning" : "text-secondary")}>
          {conversionRate.toFixed(1)}%</div></div>
      <div><div className="text-xs text-muted">Interaktionsrate</div>
        <div className={cn("widget-metric-sm", engagementRate > 60 ? "text-success" : engagementRate > 40 ? "text-warning" : "text-secondary")}>
          {engagementRate.toFixed(1)}%</div></div>
    </div>
    {topPages.length > 0 && (
      <div className="pt-3 border-t border-border-subtle">
        <div className="text-xs font-semibold text-muted mb-2">Top Seiten</div>
        <div className="space-y-1">
          {topPages.slice(0, 3).map((page, i) => (
            <div key={i} className="flex items-center justify-between text-xs">
              <span className="text-secondary truncate max-w-[70%]" title={page.path}>
                {page.path === '/' ? '/ (Startseite)' : page.path}</span>
              <span className="text-faint font-medium">{page.sessions}</span>
            </div>
          ))}
        </div>
      </div>
    )}
  </div>
);

// Journey Card mit Interaktionsrate
export const JourneyFlowCard: React.FC<{
  landingPage: string; totalSessions: number; conversionRate: number;
  engagementRate: number; avgSessionDuration: number;
  nextPages: Array<{ path: string; sessions: number; percentage: number }>;
}> = ({ landingPage, totalSessions, conversionRate, engagementRate, avgSessionDuration, nextPages }) => (
  <div className="p-4 rounded-xl border border-border-subtle bg-surface transition-all">
    <div className="flex items-start justify-between mb-3">
      <div className="flex-1 min-w-0">
        <div className="text-xs text-muted mb-1">Einstiegsseite</div>
        <div className="font-semibold text-heading truncate" title={landingPage}>
          {landingPage === '/' ? '/ (Startseite)' : landingPage}</div>
      </div>
      <div className="text-right ml-4">
        <div className="widget-metric-sm text-accent">{totalSessions}</div>
        <div className="text-xs text-muted">Sessions</div>
      </div>
    </div>
    <div className="flex items-center gap-4 mb-3 text-xs">
      <div className="flex items-center gap-1">
        <CheckCircle className="text-success" size={12} />
        <span className="text-secondary">Conv: </span>
        <span className="font-semibold">{conversionRate.toFixed(1)}%</span>
      </div>
      <div className="flex items-center gap-1">
        <Activity className="text-purple-500" size={12} />
        <span className="text-secondary">Interaktion: </span>
        <span className="font-semibold">{engagementRate.toFixed(1)}%</span>
      </div>
      <div className="flex items-center gap-1">
        <Clock className="text-accent" size={12} />
        <span className="text-secondary">Zeit: </span>
        <span className="font-semibold">{formatDuration(avgSessionDuration)}</span>
      </div>
    </div>
    {nextPages.length > 0 && (
      <div className="pt-3 border-t border-border-subtle">
        <div className="text-xs font-semibold text-muted mb-2 flex items-center gap-1">
          <ArrowRight size={10} />Nächste Seiten</div>
        <div className="space-y-2">
          {nextPages.slice(0, 4).map((page, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="h-1.5 rounded-full bg-purple-500" style={{ width: `${Math.max(page.percentage, 5)}%` }} />
              <span className="text-xs text-secondary truncate flex-1" title={page.path}>
                {page.path === '/' ? 'Startseite' : page.path}</span>
              <span className="text-xs text-faint font-medium">{page.percentage.toFixed(0)}%</span>
            </div>
          ))}
        </div>
      </div>
    )}
  </div>
);
