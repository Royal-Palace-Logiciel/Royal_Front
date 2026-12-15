import { useCallback, useRef, useState } from 'react';
import { useToast } from '../context/ToastContext';

type ActionResult<T> = { success: true; value: T } | { success: false; error: unknown };

const errorText = (error: unknown, fallback: string) => {
  if (typeof error === 'object' && error !== null) {
    const response = (error as { response?: { data?: { error?: { message?: unknown }; message?: unknown } } }).response;
    const apiError = response?.data?.error?.message ?? response?.data?.message;
    if (typeof apiError === 'string' && apiError.trim()) return apiError;
  }
  return error instanceof Error && error.message.trim() ? error.message : fallback;
};

export const useActionFeedback = () => {
  const { showToast } = useToast();
  const [pendingActions, setPendingActions] = useState<Set<string>>(new Set());
  const pendingRef = useRef(new Set<string>());

  const runAction = useCallback(async <T,>(
    key: string,
    action: () => Promise<T>,
    successMessage: string,
    failureMessage: string,
  ): Promise<ActionResult<T>> => {
    if (pendingRef.current.has(key)) return { success: false, error: new Error('Cette action est déjà en cours.') };
    pendingRef.current.add(key);
    setPendingActions(new Set(pendingRef.current));
    try {
      const value = await action();
      showToast(successMessage, 'success');
      return { success: true, value };
    } catch (error) {
      showToast(errorText(error, failureMessage), 'error');
      return { success: false, error };
    } finally {
      pendingRef.current.delete(key);
      setPendingActions(new Set(pendingRef.current));
    }
  }, [showToast]);

  return { runAction, isPending: (key: string) => pendingActions.has(key) };
};
