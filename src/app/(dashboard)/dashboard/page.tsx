'use client';

import React from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useTranslations } from 'next-intl';
import { useProjects, useViolationStats, useViolations, useScans, useTrendData } from '@/hooks/useApi';
import { useDashboardSSE } from '@/hooks/useSSE';
import { ConnectionStatus } from '@/components/ui/connection-status';
import dynamic from 'next/dynamic';
import { StatsGrid } from '@/components/dashboard/stats-grid';
import { RecentViolations } from '@/components/dashboard/recent-violations';
import { RecentScans } from '@/components/dashboard/recent-scans';
import { ScanStatusWidget } from '@/components/dashboard/scan-status-widget';
import { RegressionAlerts } from '@/components/dashboard/regression-alerts';
import { UsageMeter } from '@/components/dashboard/usage-meter';

const TrendChart = dynamic(() => import('@/components/dashboard/trend-chart').then(m => ({ default: m.TrendChart })), { ssr: false });
const SeverityPie = dynamic(() => import('@/components/dashboard/severity-pie').then(m => ({ default: m.SeverityPie })), { ssr: false });
const AIFixRate = dynamic(() => import('@/components/dashboard/ai-fix-rate').then(m => ({ default: m.AIFixRate })), { ssr: false });

export default function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const t = useTranslations('dashboard');
  const tc = useTranslations('common');
  const orgSlug = user?.orgSlug ?? undefined;
  const { data: projects, isLoading: projectsLoading } = useProjects(orgSlug);
  const { data: statsData } = useViolationStats(undefined, user?.orgSlug ?? undefined);
  const { data: violationsData } = useViolations({ limit: 5 });
  const { data: scansData } = useScans(undefined, 5);
  const [trendDays, setTrendDays] = React.useState(30);
  const { data: trendData } = useTrendData(undefined, trendDays);
  const { isConnected, reconnect } = useDashboardSSE(user?.orgId);

  const stats = statsData?.severity || { critical: 0, serious: 0, moderate: 0, minor: 0, total: 0 };
  const avgRiskScore = projects && projects.length > 0
    ? Math.round(projects.reduce((acc, p) => acc + (p.riskScore || 0), 0) / projects.length)
    : 0;
  // Week-over-week open-violation delta, derived from real trend buckets:
  // open count only changes via creates/fixes, so "open 7 days ago" ≈
  // current open − created(last 7d) + fixed(last 7d). Hidden when <7d of data.
  const previousWeekTotal = (() => {
    if (!trendData || trendData.length < 7) return null;
    const last7 = trendData.slice(-7);
    const created = last7.reduce((a, d) => a + (d.violations ?? 0), 0);
    const fixed = last7.reduce((a, d) => a + (d.fixed ?? 0), 0);
    return stats.total - created + fixed;
  })();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl tracking-tight">{t('title')}</h1>
            <p className="text-muted-foreground">{t('subtitle')}</p>
          </div>
          <ConnectionStatus isConnected={isConnected} onReconnect={reconnect} />
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => {
            window.open('/api/violations/export', '_blank');
          }}>
            <Download className="h-4 w-4 mr-2" />
            {t('exportCsv')}
          </Button>
          <Button className="bg-coral hover:bg-coral/90 text-coral-foreground" onClick={async () => {
            try {
              const res = await fetch('/api/projects');
              const data = await res.json();
              if (data.success && data.data) {
                const projects = data.data;
                let count = 0;
                for (const p of projects) {
                  await fetch('/api/scans', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ projectId: p.id }),
                  });
                  count++;
                }
                toast({ title: t('title'), description: t('scansStarted', { count }) });
              }
            } catch {
              toast({ title: tc('error'), description: t('failedStartScans'), variant: 'destructive' });
            }
          }}>
            <RefreshCw className="h-4 w-4 mr-2" />
            {t('scanAll')}
          </Button>
        </div>
      </div>

      <StatsGrid avgRiskScore={avgRiskScore} stats={stats} projectsCount={projects?.length || 0} previousWeekTotal={previousWeekTotal} />

      {user?.orgId && <UsageMeter orgId={user.orgId} compact />}

      <div className="grid gap-6 lg:grid-cols-3">
        <TrendChart trendData={trendData || []} days={trendDays} onDaysChange={setTrendDays} />
        <SeverityPie stats={stats} />
        <AIFixRate fixRate={statsData?.fixRate} />
      </div>

      <RegressionAlerts projects={projects || []} />

      <div className="grid gap-6 lg:grid-cols-3">
        <RecentViolations violations={violationsData || []} />
        <RecentScans scans={scansData || []} />
        <ScanStatusWidget scans={scansData || []} />
      </div>
    </div>
  );
}
