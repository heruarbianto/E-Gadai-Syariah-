"use client";

import React, { ReactNode } from "react";
import { motion, AnimatePresence, type HTMLMotionProps } from "framer-motion";

export const SPRING_SMOOTH = {
  type: "spring" as const,
  stiffness: 320,
  damping: 30,
  mass: 0.8,
};

export const EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;

export function PageTransition({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: EASE_SMOOTH }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerContainer({
  children,
  className = "",
  staggerDelay = 0.05,
}: {
  children: ReactNode;
  className?: string;
  staggerDelay?: number;
}) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: staggerDelay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 14, scale: 0.985 },
        visible: {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: { duration: 0.34, ease: EASE_SMOOTH },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedCard({
  children,
  className = "",
  hoverLift = true,
  ...rest
}: HTMLMotionProps<"div"> & { hoverLift?: boolean }) {
  return (
    <motion.div
      whileHover={hoverLift ? { y: -2 } : undefined}
      transition={{ duration: 0.2, ease: EASE_SMOOTH }}
      className={`rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-[0_10px_28px_-12px_rgba(7,89,133,0.16)] transition-shadow ${className}`}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedProgressBar({
  percent,
  colorClass = "bg-gradient-to-r from-[#075985] to-[#0EA5A4]",
  heightClass = "h-2.5",
}: {
  percent: number;
  colorClass?: string;
  heightClass?: string;
}) {
  const clamped = Math.min(100, Math.max(0, percent));
  return (
    <div className={`w-full overflow-hidden rounded-full bg-slate-100 ${heightClass}`}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.65, ease: EASE_SMOOTH }}
        className={`h-full rounded-full ${colorClass}`}
      />
    </div>
  );
}

export function FeedbackBanner({
  message,
  type = "info",
  onClose,
}: {
  message: string | null;
  type?: "success" | "error" | "info";
  onClose?: () => void;
}) {
  const styles = {
    success: "border-emerald-200 bg-emerald-50/95 text-emerald-900",
    error: "border-red-200 bg-red-50/95 text-red-900",
    info: "border-sky-200 bg-sky-50/95 text-[#075985]",
  };

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          initial={{ opacity: 0, y: -8, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.99 }}
          transition={{ duration: 0.22, ease: EASE_SMOOTH }}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-xs ${styles[type]}`}
        >
          <span>{message}</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-bold opacity-70 hover:opacity-100"
            >
              ✕
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
