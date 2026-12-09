// src/store/session.store.ts
// Session en mémoire uniquement : il faut se reconnecter à chaque démarrage de l'application.
import { create } from 'zustand';

export type AuthRole = {
    name: string;
};

export type AuthUser = {
    id: number;
    name: string;
    email: string;
    roles: AuthRole[];
    permissions: string[];
};

type SessionState = {
    user: AuthUser | null;
    /** Vrai quand l'application a été verrouillée après une inactivité */
    locked: boolean;
    signIn: (user: AuthUser) => void;
    signOut: () => void;
    lock: () => void;
    unlock: () => void;
};

export const useSessionStore = create<SessionState>()((set) => ({
    user: null,
    locked: false,
    signIn: (user) => set({ user, locked: false }),
    signOut: () => set({ user: null, locked: false }),
    lock: () => set((s) => (s.user ? { locked: true } : s)),
    unlock: () => set({ locked: false }),
}));
