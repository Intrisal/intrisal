"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, type ReactNode } from "react";
import { MotionSettings } from "@/components/MotionSettings";

/** A dialog that stays open until its closing animation ends. */
export function MotionDialog({ open, onClose, onClosed, className, label, labelledBy, children }: {
  open: boolean;
  /** Called when the person asks to close it. */
  onClose: () => void;
  /** Called once it has left the screen. */
  onClosed?: () => void;
  className: string;
  label?: string;
  labelledBy?: string;
  children: ReactNode;
}) {
  const bind = useCallback((node: HTMLDialogElement | null) => {
    if (!node || node.open) return;
    // A modal dialog would make the walkthrough controls inert.
    if (document.querySelector(".walkthrough-layer")) node.show();
    else node.showModal();
  }, []);
  return (
    <MotionSettings>
      <AnimatePresence onExitComplete={onClosed}>
        {open && <motion.dialog key="dialog" ref={bind} className={className} data-motion aria-label={label} aria-labelledby={labelledBy}
          initial={{ opacity: 0, y: 14, "--backdrop": 0 }} animate={{ opacity: 1, y: 0, "--backdrop": 1 }}
          exit={{ opacity: 0, y: 12, "--backdrop": 0, transition: { duration: 0.2, ease: "easeIn" } }}
          transition={{ duration: 0.32, ease: "easeOut" }}
          onCancel={event => { event.preventDefault(); onClose(); }}
          onClose={onClose}
          onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
          {children}
        </motion.dialog>}
      </AnimatePresence>
    </MotionSettings>
  );
}
