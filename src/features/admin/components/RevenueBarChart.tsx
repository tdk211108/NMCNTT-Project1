'use client';

import { BarChart3 } from 'lucide-react';
import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { formatVnd } from '@/lib/format';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { AdminDailyRevenuePoint } from '@/shared/types';

export interface RevenueBarChartProps {
  dailyRevenue: AdminDailyRevenuePoint[];
}

function shouldShowDayTick(day: number, daysInMonth: number): boolean {
  if (day === 1 || day === daysInMonth) {
    return true;
  }
  return day % 5 === 0 && daysInMonth - day >= 2;
}

export function RevenueBarChart({ dailyRevenue }: RevenueBarChartProps) {
  const [selectedDay, setSelectedDay] = useState<number | null>(null);

  const maxRevenue = dailyRevenue.reduce((max, item) => Math.max(max, item.revenueVnd), 0);
  const peakPoint = dailyRevenue.reduce<AdminDailyRevenuePoint | null>(
    (best, item) => (!best || item.revenueVnd > best.revenueVnd ? item : best),
    null,
  );
  const activePoint =
    (selectedDay !== null ? dailyRevenue.find((item) => item.day === selectedDay) : null) ??
    peakPoint;

  return (
    <Card className="flex flex-col gap-4" data-testid={TEST_IDS.admin.revenueChart}>
      <div className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 shrink-0 text-signal" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-ink">
              {VI_MESSAGES.admin.stats.revenueChartTitle}
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            {VI_MESSAGES.admin.stats.revenueChartSubtitle}
          </p>
        </div>

        {activePoint && maxRevenue > 0 ? (
          <div className="rounded-control border border-border-strong bg-surface-subtle px-2.5 py-1.5 font-mono text-xs tabular-nums">
            <span className="font-bold text-ink">{activePoint.dateLabel}</span>
            <span className="mx-1.5 text-ink-muted">|</span>
            <span className="font-bold text-accent-ink">{formatVnd(activePoint.revenueVnd)}</span>
            <span className="ml-1.5 text-ink-muted">
              ({VI_MESSAGES.admin.stats.revenueChartDayOrders(activePoint.orderCount)})
            </span>
          </div>
        ) : null}
      </div>

      {maxRevenue === 0 ? (
        <div className="flex h-48 items-center justify-center rounded-control border border-dashed border-border-strong bg-surface-subtle/40 px-4 text-center text-sm text-ink-muted">
          {VI_MESSAGES.admin.stats.revenueChartEmpty}
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-stretch gap-2 sm:gap-3">
            <div className="flex w-20 shrink-0 flex-col justify-between py-0.5 text-right font-mono text-[10px] tabular-nums text-ink-muted sm:w-24 sm:text-xs">
              <span>{formatVnd(maxRevenue)}</span>
              <span>{formatVnd(Math.round(maxRevenue / 2))}</span>
              <span>{formatVnd(0)}</span>
            </div>

            <div className="relative flex h-48 min-w-0 flex-1 items-end gap-[2px] border-b-2 border-l-2 border-border-strong px-1 pt-2 sm:h-56 sm:gap-1 sm:px-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-2 border-t border-dashed border-border"
              />

              {dailyRevenue.map((point) => {
                const heightPct =
                  point.revenueVnd > 0
                    ? Math.max(6, Math.round((point.revenueVnd / maxRevenue) * 100))
                    : 0;
                const isSelected = activePoint?.day === point.day;

                return (
                  <button
                    key={point.day}
                    type="button"
                    data-testid={TEST_IDS.admin.revenueChartBar(point.day)}
                    aria-label={`${point.dateLabel}: ${formatVnd(point.revenueVnd)} (${VI_MESSAGES.admin.stats.revenueChartDayOrders(point.orderCount)})`}
                    onMouseEnter={() => setSelectedDay(point.day)}
                    onFocus={() => setSelectedDay(point.day)}
                    onClick={() => setSelectedDay(point.day)}
                    className="group relative z-10 flex h-full min-w-0 flex-1 cursor-pointer items-end focus-visible:outline-2 focus-visible:outline-signal"
                  >
                    <span
                      style={{ height: point.revenueVnd > 0 ? `${heightPct}%` : '2px' }}
                      className={`block w-full transition-colors duration-100 ${
                        point.revenueVnd > 0
                          ? isSelected
                            ? 'border border-ink bg-signal'
                            : 'border border-border-strong bg-primary group-hover:bg-signal'
                          : 'bg-border/60'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2 sm:gap-3">
            <div className="w-20 shrink-0 sm:w-24" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 gap-[2px] px-1 sm:gap-1 sm:px-2">
              {dailyRevenue.map((point) => (
                <span
                  key={point.day}
                  className="min-w-0 flex-1 text-center font-mono text-[10px] tabular-nums text-ink-muted"
                >
                  {shouldShowDayTick(point.day, dailyRevenue.length) ? point.day : ''}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
