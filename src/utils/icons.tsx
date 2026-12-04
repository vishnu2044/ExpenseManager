import type { ComponentType } from 'react';
import {
  BookOpen,
  Briefcase,
  Car,
  CircleDot,
  Coffee,
  Dumbbell,
  Film,
  Fuel,
  Gift,
  HeartPulse,
  Home,
  Laptop,
  Plane,
  Receipt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  TrendingUp,
  Utensils,
} from 'lucide-react';

const ICON_MAP: Record<string, ComponentType<{ size?: number; className?: string }>> = {
  utensils: Utensils,
  fuel: Fuel,
  'shopping-basket': ShoppingBasket,
  receipt: Receipt,
  'shopping-bag': ShoppingBag,
  car: Car,
  'heart-pulse': HeartPulse,
  film: Film,
  briefcase: Briefcase,
  laptop: Laptop,
  'trending-up': TrendingUp,
  gift: Gift,
  'circle-dot': CircleDot,
  coffee: Coffee,
  home: Home,
  smartphone: Smartphone,
  book: BookOpen,
  plane: Plane,
  dumbbell: Dumbbell,
};

export const CATEGORY_ICON_OPTIONS = Object.keys(ICON_MAP);

export const CATEGORY_COLOR_OPTIONS = [
  '#f97316',
  '#ef4444',
  '#22c55e',
  '#eab308',
  '#a855f7',
  '#06b6d4',
  '#ec4899',
  '#6366f1',
  '#10b981',
  '#3b82f6',
  '#8b5cf6',
  '#64748b',
];

export function CategoryIcon({
  name,
  size = 18,
  className = '',
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const Icon = ICON_MAP[name] ?? CircleDot;
  return <Icon size={size} className={className} />;
}
