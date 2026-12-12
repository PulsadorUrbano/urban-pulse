import { useState } from 'react';
import { ChevronRight } from 'lucide-react';

import { DEMO_USERS } from '../hooks/use-auth';
import type { MockUser } from '../types/user';

interface DemoAccountsProps {
  onSelect: (user: MockUser) => void;
}

// Cuentas de prueba para rellenar el login; solo existen en desarrollo.
export function DemoAccounts({ onSelect }: DemoAccountsProps) {
  const [showDemoAccounts, setShowDemoAccounts] = useState(false);

  if (DEMO_USERS.length === 0) return null;

  const handleSelect = (user: MockUser) => {
    setShowDemoAccounts(false);
    onSelect(user);
  };

  return (
    <div className="mt-5 border-t border-zinc-100 pt-4 dark:border-zinc-800">
      <button
        type="button"
        aria-expanded={showDemoAccounts}
        onClick={() => setShowDemoAccounts((open) => !open)}
        className="up-pressable flex w-full items-center justify-between rounded-md py-0.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 dark:focus-visible:outline-zinc-100"
      >
        <span>Cuentas institucionales para pruebas</span>
        <ChevronRight
          aria-hidden="true"
          className={`h-3.5 w-3.5 transition-transform duration-150 ease-out-quint ${showDemoAccounts ? 'rotate-90' : ''}`}
        />
      </button>

      {showDemoAccounts && (
        <div className="up-enter mt-2.5 space-y-1.5">
          {DEMO_USERS.map((account) => (
            <button
              key={account.id}
              type="button"
              onClick={() => handleSelect(account)}
              className="up-surface-l1 up-pressable flex w-full items-center justify-between rounded-md border border-zinc-200/90 bg-zinc-50/70 px-2.5 py-2 text-left hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <span>{account.fullName}</span>
                  {account.role === 'admin' && (
                    <span
                      className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium leading-none text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                      title="También existe en el backend (dev-seed)"
                    >
                      Seed NestJS
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {account.role} · {account.username}
                </div>
              </div>
              <span className="shrink-0 rounded border border-zinc-200/90 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                Cargar
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
