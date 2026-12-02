'use client';

import { Star } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Badge } from '@/components/ui/Card';
import {
  COMMENT_RATING_MAX,
  COMMENT_RATING_MIN,
  COMMENT_RATING_STEP,
} from '@/shared/constants';
import { VI_MESSAGES } from '@/shared/messages/vi';
import { TEST_IDS } from '@/shared/testids';

const STAR_INDICES = [1, 2, 3, 4, 5] as const;

function StarGlyph({
  star,
  rating,
  sizeClass,
}: {
  star: number;
  rating: number;
  sizeClass: string;
}) {
  const snapped = Math.max(0, Math.min(5, Math.round(rating * 2) / 2));

  if (snapped >= star) {
    return (
      <Star
        className={`${sizeClass} fill-warning text-warning`}
        strokeWidth={2}
        aria-hidden="true"
      />
    );
  }

  if (snapped >= star - 0.5) {
    return (
      <span className={`relative inline-flex shrink-0 ${sizeClass}`}>
        <Star className={`${sizeClass} text-border-strong`} strokeWidth={2} aria-hidden="true" />
        <span className="absolute inset-y-0 left-0 w-1/2 overflow-hidden">
          <Star
            className={`${sizeClass} fill-warning text-warning`}
            strokeWidth={2}
            aria-hidden="true"
          />
        </span>
      </span>
    );
  }

  return (
    <Star className={`${sizeClass} text-border-strong`} strokeWidth={2} aria-hidden="true" />
  );
}

export interface StarRatingDisplayProps {
  rating: number;
  size?: 'sm' | 'md';
  className?: string;
}

export function StarRatingDisplay({
  rating,
  size = 'sm',
  className = '',
}: StarRatingDisplayProps) {
  const sizeClass = size === 'md' ? 'h-5 w-5' : 'h-4 w-4';

  return (
    <span
      role="img"
      aria-label={VI_MESSAGES.catalog.comments.ratingValueLabel(rating)}
      className={`inline-flex items-center gap-0.5 ${className}`}
    >
      {STAR_INDICES.map((star) => (
        <StarGlyph key={star} star={star} rating={rating} sizeClass={sizeClass} />
      ))}
    </span>
  );
}

export interface StarRatingInputProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

export function StarRatingInput({
  value,
  onChange,
  disabled = false,
}: StarRatingInputProps) {
  const [hoveredValue, setHoveredValue] = useState<number | null>(null);
  const activeRating = hoveredValue ?? value;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;

    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(Math.min(COMMENT_RATING_MAX, value + COMMENT_RATING_STEP));
      return;
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(Math.max(COMMENT_RATING_MIN, value - COMMENT_RATING_STEP));
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      onChange(COMMENT_RATING_MIN);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      onChange(COMMENT_RATING_MAX);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div
        role="radiogroup"
        aria-label={VI_MESSAGES.catalog.comments.ratingLabel}
        onKeyDown={handleKeyDown}
        onMouseLeave={() => setHoveredValue(null)}
        className="inline-flex items-center"
      >
        {STAR_INDICES.map((star) => {
          if (star === 1) {
            return (
              <button
                key={star}
                type="button"
                role="radio"
                aria-checked={value === 1}
                aria-label={VI_MESSAGES.catalog.comments.ratingValueLabel(1)}
                data-testid={TEST_IDS.detail.commentRatingStar(1)}
                disabled={disabled}
                onClick={() => onChange(1)}
                onMouseEnter={() => !disabled && setHoveredValue(1)}
                className="relative inline-flex h-9 w-8 cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-50"
              >
                <StarGlyph star={1} rating={activeRating} sizeClass="h-6 w-6" />
              </button>
            );
          }

          const halfStep = star - 0.5;
          return (
            <div
              key={star}
              className={`relative inline-flex h-9 w-8 items-center justify-center ${
                disabled ? 'opacity-50' : ''
              }`}
            >
              <span className="pointer-events-none inline-flex items-center justify-center">
                <StarGlyph star={star} rating={activeRating} sizeClass="h-6 w-6" />
              </span>
              <button
                type="button"
                role="radio"
                aria-checked={value === halfStep}
                aria-label={VI_MESSAGES.catalog.comments.ratingValueLabel(halfStep)}
                data-testid={TEST_IDS.detail.commentRatingStar(halfStep)}
                disabled={disabled}
                onClick={() => onChange(halfStep)}
                onMouseEnter={() => !disabled && setHoveredValue(halfStep)}
                className="absolute inset-y-0 left-0 w-1/2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-signal disabled:cursor-not-allowed"
              />
              <button
                type="button"
                role="radio"
                aria-checked={value === star}
                aria-label={VI_MESSAGES.catalog.comments.ratingValueLabel(star)}
                data-testid={TEST_IDS.detail.commentRatingStar(star)}
                disabled={disabled}
                onClick={() => onChange(star)}
                onMouseEnter={() => !disabled && setHoveredValue(star)}
                className="absolute inset-y-0 right-0 w-1/2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-signal disabled:cursor-not-allowed"
              />
            </div>
          );
        })}
      </div>

      <Badge className="font-mono tabular-nums">{`${value} / 5`}</Badge>
    </div>
  );
}
