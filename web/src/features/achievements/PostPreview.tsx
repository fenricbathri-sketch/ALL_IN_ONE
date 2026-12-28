/** An academy achievement as families see it in the app: the card of Home, and the opened post (the app draws its own). */
import React, { useEffect, useState } from 'react';
import { Award, Crown, Globe2, GraduationCap, Medal, Milestone, Star, Trophy, type LucideIcon } from 'lucide-react';
import { cx } from '../../components/ui';
import { CATEGORIES, plainDay, type Category, type Focus } from './postForm';

const ICON: Record<Category, LucideIcon> = {
  tournament_winner: Trophy, student_achievement: Medal, academy_milestone: Milestone, championship: Crown,
  international_recognition: Globe2, coach_achievement: GraduationCap, special_recognition: Star,
};
const AT: Record<Focus, string> = { top: 'object-top', center: 'object-center', bottom: 'object-bottom' };

/** The picture at 16:9, or a drawing of the category when there is none (or it does not load). */
export const PostPicture: React.FC<{ src: string | null; category: Category | ''; focus: Focus; className?: string }> = ({ src, category, focus, className }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const Icon = category ? ICON[category] : Award;
  return (
    <div className={cx('aspect-video overflow-hidden bg-surface-muted flex items-center justify-center', className)}>
      {src && !broken
        ? <img src={src} alt="" loading={src.startsWith('data:') ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(true)} className={cx('w-full h-full object-cover', AT[focus])} />
        : <Icon className="w-8 h-8 text-fg-subtle" aria-hidden />}
    </div>
  );
};

export interface PreviewPost {
  title: string;
  summary: string;
  details: string;
  category: Category | '';
  achieved_on: string;
  image: string | null;
  image_focus: Focus;
  /** first names, only when the post shows them */
  students: string[];
}

export const PostPreview: React.FC<{ post: PreviewPost }> = ({ post }) => {
  const [opened, setOpened] = useState(false);
  const about = post.students.join(', ');
  return (
    <section aria-label="Preview" className="mx-auto w-full max-w-xs">
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="text-xs font-medium text-fg">As families see it</h3>
        <button type="button" className="text-xs font-medium text-primary-700 underline cursor-pointer" onClick={() => setOpened((o) => !o)}>
          {opened ? 'Show the card' : 'Show it opened'}
        </button>
      </div>
      <div className="rounded-xl border border-border bg-surface overflow-hidden shadow-sm">
        <PostPicture src={post.image} category={post.category} focus={post.image_focus} />
        <div className="p-4 space-y-1.5">
          <p className="text-xs text-fg-muted">
            {[post.category && CATEGORIES[post.category], /^\d{4}-\d{2}-\d{2}$/.test(post.achieved_on) && plainDay(post.achieved_on)].filter(Boolean).join(' · ') || 'Category and date'}
          </p>
          <p className={cx('font-semibold text-fg break-words', !opened && 'line-clamp-2')}>{post.title.trim() || 'The title'}</p>
          {post.summary.trim() && <p className={cx('text-sm text-fg-muted break-words', !opened && 'line-clamp-2')}>{post.summary}</p>}
          {about && <p className={cx('text-xs text-fg-muted break-words', !opened && 'truncate')}>{about}</p>}
          {opened && post.details.trim() && <p className="text-sm text-fg whitespace-pre-line break-words pt-2 border-t border-border">{post.details}</p>}
        </div>
      </div>
    </section>
  );
};
