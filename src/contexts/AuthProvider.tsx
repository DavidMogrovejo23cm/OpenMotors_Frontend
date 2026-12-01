/* ─────────────────────────────────────────────
   OpenMotors — Proveedor visual de Autenticación
   ───────────────────────────────────────────── */

import type { ReactNode } from 'react';
import { AuthContext, useAuthProviderState } from './AuthContext';

export function AuthProvider({ children }: { children: ReactNode }) {
  const value = useAuthProviderState();
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
