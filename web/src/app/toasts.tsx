/** Short notices at the bottom of the page, with an optional action such as "撤销". */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { cn } from "@/ui/cn";

export interface ToastOptions {
  readonly message: string;
  readonly action?: { readonly label: string; readonly onClick: () => void };
  readonly tone?: "default" | "error";
  readonly durationMs?: number;
}

interface ToastItem extends ToastOptions {
  readonly id: number;
}

interface ToastApi {
  readonly show: (options: ToastOptions) => number;
  readonly dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export const DEFAULT_TOAST_MS = 4200;
const MAX_TOASTS = 3;

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [items, setItems] = useState<readonly ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      const id = nextId.current;
      nextId.current += 1;
      setItems((current) => [...current, { ...options, id }].slice(-MAX_TOASTS));
      timers.current.set(
        id,
        setTimeout(() => {
          dismiss(id);
        }, options.durationMs ?? DEFAULT_TOAST_MS),
      );
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) {
        clearTimeout(timer);
      }
    };
  }, []);

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext value={api}>
      {children}
      <div
        className="fixed bottom-[calc(24px+env(safe-area-inset-bottom,0px))] left-1/2 z-50 grid w-max max-w-[calc(100%-32px)] -translate-x-1/2 gap-2"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] shadow-overlay",
              item.tone === "error" ? "bg-err text-white" : "bg-text text-canvas",
            )}
          >
            <span>{item.message}</span>
            {item.action !== undefined && (
              <button
                type="button"
                className={cn(
                  "font-semibold",
                  item.tone === "error" ? "text-white underline" : "text-primary-hover",
                )}
                onClick={() => {
                  dismiss(item.id);
                  item.action?.onClick();
                }}
              >
                {item.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (api === null) {
    throw new Error("useToast needs a ToastProvider");
  }
  return api;
}
