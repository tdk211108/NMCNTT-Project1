'use client';

import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';
import type { WheelOutcome } from '@/shared/types';

export interface WheelSegmentConfig {
  outcome: WheelOutcome;
  label: string;
  rateLabel: string;
  fill: string;
  textFill: string;
  accentStroke?: string;
}

export const LUCKY_WHEEL_SEGMENTS: readonly WheelSegmentConfig[] = [
  {
    outcome: 'hatsune_miku_5080',
    label: VI_MESSAGES.voucher.wheelSegments.hatsune_miku_5080,
    rateLabel: '0,1%',
    fill: '#0891B2',
    textFill: '#ECFEFF',
    accentStroke: '#22D3EE',
  },
  {
    outcome: 'discount_15',
    label: VI_MESSAGES.voucher.wheelSegments.discount_15,
    rateLabel: '5%',
    fill: '#D71920',
    textFill: '#FFFFFF',
  },
  {
    outcome: 'none',
    label: VI_MESSAGES.voucher.wheelSegments.none,
    rateLabel: '69,9%',
    fill: '#1E222B',
    textFill: '#CBD5E1',
  },
  {
    outcome: 'discount_10',
    label: VI_MESSAGES.voucher.wheelSegments.discount_10,
    rateLabel: '10%',
    fill: '#F59E0B',
    textFill: '#111827',
  },
  {
    outcome: 'discount_5',
    label: VI_MESSAGES.voucher.wheelSegments.discount_5,
    rateLabel: '15%',
    fill: '#334155',
    textFill: '#F8FAFC',
  },
] as const;

const SEGMENT_ANGLE_DEG = 360 / LUCKY_WHEEL_SEGMENTS.length;
const EXTRA_SPIN_TURNS = 5;

/**
 * Computes a monotonically increasing clockwise rotation angle so the target
 * outcome segment lands centered beneath the top 12-o'clock pointer.
 */
export function computeNextWheelRotation(
  currentRotationDeg: number,
  outcome: WheelOutcome,
): number {
  const index = LUCKY_WHEEL_SEGMENTS.findIndex((seg) => seg.outcome === outcome);
  const resolvedIndex = index >= 0 ? index : 2;
  const currentMod = ((currentRotationDeg % 360) + 360) % 360;
  const targetMod = (360 - resolvedIndex * SEGMENT_ANGLE_DEG) % 360;
  const deltaMod = (targetMod - currentMod + 360) % 360;
  return currentRotationDeg + EXTRA_SPIN_TURNS * 360 + deltaMod;
}

function buildWedgePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  return `M ${cx} ${cy} L ${x1.toFixed(3)} ${y1.toFixed(3)} A ${r} ${r} 0 0 1 ${x2.toFixed(3)} ${y2.toFixed(3)} Z`;
}

export interface LuckyWheelProps {
  rotationDeg: number;
  isSpinning: boolean;
  spinCredits: number;
  prefersReducedMotion: boolean;
  lastOutcome: WheelOutcome | null;
  onSpin: () => void;
}

export function LuckyWheel({
  rotationDeg,
  isSpinning,
  spinCredits,
  prefersReducedMotion,
  lastOutcome,
  onSpin,
}: LuckyWheelProps) {
  const canSpin = !isSpinning && spinCredits > 0;

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative flex items-center justify-center pt-4">
        {/* Top 12-o'clock pointer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 z-20 -translate-x-1/2 drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)]"
        >
          <svg width="34" height="30" viewBox="0 0 34 30" fill="none">
            <path
              d="M17 29L3 4C2.2 2.6 3.2 1 4.8 1H29.2C30.8 1 31.8 2.6 31 4L17 29Z"
              fill="#D71920"
              stroke="#FFFFFF"
              strokeWidth="2.5"
            />
          </svg>
        </div>

        {/* Outer cyber bezel */}
        <div className="relative rounded-full border-4 border-border-strong bg-surface-elevated p-2 shadow-[0_0_28px_rgba(215,25,32,0.2)] sm:p-2.5">
          <div
            data-testid={TEST_IDS.voucher.wheel}
            style={{
              transform: `rotate(${rotationDeg}deg)`,
              transition: prefersReducedMotion
                ? 'none'
                : 'transform 4000ms cubic-bezier(0.12, 0.85, 0.2, 1)',
              willChange: isSpinning && !prefersReducedMotion ? 'transform' : 'auto',
            }}
            className="h-64 w-64 rounded-full sm:h-80 sm:w-80"
          >
            <svg
              viewBox="0 0 400 400"
              role="img"
              aria-label={VI_MESSAGES.voucher.pageTitle}
              className="h-full w-full select-none"
            >
              <circle cx="200" cy="200" r="196" fill="#0F172A" stroke="#D71920" strokeWidth="4" />

              {LUCKY_WHEEL_SEGMENTS.map((segment, index) => {
                const centerAngle = index * SEGMENT_ANGLE_DEG;
                const startDeg = centerAngle - SEGMENT_ANGLE_DEG / 2 - 90;
                const endDeg = centerAngle + SEGMENT_ANGLE_DEG / 2 - 90;
                const pathData = buildWedgePath(200, 200, 186, startDeg, endDeg);

                return (
                  <g key={segment.outcome}>
                    <path
                      d={pathData}
                      fill={segment.fill}
                      stroke={segment.accentStroke ?? '#0F172A'}
                      strokeWidth="2.5"
                    />
                    <g transform={`rotate(${centerAngle} 200 200)`}>
                      <text
                        x="200"
                        y="78"
                        textAnchor="middle"
                        fill={segment.textFill}
                        fontSize="16"
                        fontWeight="800"
                        fontFamily="var(--font-display), sans-serif"
                        letterSpacing="0.03em"
                      >
                        {segment.label}
                      </text>
                      <text
                        x="200"
                        y="102"
                        textAnchor="middle"
                        fill={segment.textFill}
                        fillOpacity="0.88"
                        fontSize="12"
                        fontWeight="700"
                        fontFamily="var(--font-mono), monospace"
                      >
                        {segment.rateLabel}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* Center hub */}
              <circle cx="200" cy="200" r="38" fill="#111827" stroke="#D71920" strokeWidth="4" />
              <circle cx="200" cy="200" r="24" fill="#D71920" />
              <text
                x="200"
                y="205"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="13"
                fontWeight="800"
                fontFamily="var(--font-mono), monospace"
              >
                CR
              </text>
            </svg>
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-2.5 text-center">
        <Button
          variant="primary"
          size="lg"
          disabled={!canSpin}
          isLoading={isSpinning}
          data-testid={TEST_IDS.voucher.spinButton}
          onClick={onSpin}
          className="min-w-48"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{isSpinning ? VI_MESSAGES.voucher.spinningButton : VI_MESSAGES.voucher.spinButton}</span>
        </Button>

        {lastOutcome && !isSpinning ? (
          <p
            role="status"
            className={`rounded-control border-2 px-3 py-1.5 font-mono text-xs font-semibold ${
              lastOutcome === 'none'
                ? 'border-border bg-surface-subtle text-ink-muted'
                : 'border-signal bg-highlight text-highlight-fg'
            }`}
          >
            {VI_MESSAGES.voucher.prizes[lastOutcome]}
          </p>
        ) : null}

        {spinCredits <= 0 && !isSpinning ? (
          <p className="max-w-md text-xs text-ink-muted">{VI_MESSAGES.voucher.noSpinsLeft}</p>
        ) : null}
      </div>
    </div>
  );
}
