import React from 'react';
import {
  Users, MapPin, Flag, CalendarClock, Gem, Sparkles, NotebookPen, BookOpen, Sword, Crown, Shield,
  Scroll, Landmark, Compass, Feather, TreePine, Castle, Anchor, Key, Eye, Heart, Star, Moon, Sun,
  CircleDot, Bookmark, FileText, StickyNote, Layers, Globe, type LucideIcon,
} from 'lucide-react';

export const ICONS: Record<string, LucideIcon> = {
  Users, MapPin, Flag, CalendarClock, Gem, Sparkles, NotebookPen, BookOpen, Sword, Crown, Shield,
  Scroll, Landmark, Compass, Feather, TreePine, Castle, Anchor, Key, Eye, Heart, Star, Moon, Sun,
  CircleDot, Bookmark, FileText, StickyNote, Layers, Globe,
};
export const ICON_NAMES = Object.keys(ICONS);

export function TypeIcon({ name, size = 16, style }: { name: string; size?: number; style?: React.CSSProperties }) {
  const Cmp = ICONS[name] || FileText;
  return <Cmp size={size} strokeWidth={1.5} style={style} />;
}

export function typeColorDot(color: string) {
  return <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />;
}
