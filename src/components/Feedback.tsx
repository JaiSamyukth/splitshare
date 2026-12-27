import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Modal } from './ui';

interface ConfirmOptions {
  title: string;
  text: string;
  confirmLabel: string;
}

interface FeedbackContextType {
  toast: (message: string, kind?: 'success' | 'error') => void;
  /** Resolves true when the user confirms. For actions that can't be undone. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackContextType | undefined>(undefined);

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState<{ id: number; text: string; kind: 'success' | 'error' } | null>(null);
  const [question, setQuestion] = useState<(ConfirmOptions & { answer: (yes: boolean) => void }) | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const toast = useCallback((text: string, kind: 'success' | 'error' = 'success') => {
    window.clearTimeout(timer.current);
    setMessage({ id: Date.now(), text, kind });
    timer.current = window.setTimeout(() => setMessage(null), kind === 'error' ? 6000 : 3000);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>(resolve => {
    setQuestion({
      ...options,
      answer: yes => {
        setQuestion(null);
        resolve(yes);
      },
    });
  }), []);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}

      {question && (
        <Modal
          size="sm"
          title={question.title}
          onClose={() => question.answer(false)}
          footer={
            <>
              <button type="button" className="btn-secondary flex-1" onClick={() => question.answer(false)}>Cancel</button>
              <button type="button" className="btn-danger flex-1" onClick={() => question.answer(true)}>{question.confirmLabel}</button>
            </>
          }
        >
          <p className="text-slate-600">{question.text}</p>
        </Modal>
      )}

      {createPortal(
        <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[70] flex justify-center px-4 md:bottom-8">
          <AnimatePresence>
            {message && (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg"
              >
                {message.kind === 'error'
                  ? <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  : <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />}
                {message.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>,
        document.body
      )}
    </FeedbackContext.Provider>
  );
}

export const useFeedback = () => {
  const context = useContext(FeedbackContext);
  if (context === undefined) {
    throw new Error('useFeedback must be used within a FeedbackProvider');
  }
  return context;
};
