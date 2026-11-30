import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';

interface PlaceholderPageProps {
  title: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
}

export function PlaceholderPage({ title, description, icon: Icon, badge }: PlaceholderPageProps) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center px-6 pb-nav pt-10 text-center">
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, type: 'spring', stiffness: 200, damping: 20 }}
        className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-bg-card text-brand shadow-card"
      >
        <Icon className="h-7 w-7" />
      </motion.div>
      <h1 className="mt-5 text-xl font-semibold md:text-2xl">{title}</h1>
      <p className="mt-2 max-w-sm text-sm text-muted">{description}</p>
      {badge && (
        <span className="mt-4 rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
          {badge}
        </span>
      )}
    </div>
  );
}
