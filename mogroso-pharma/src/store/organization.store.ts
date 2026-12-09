// src/store/organization.store.ts
import { create } from 'zustand';

export type Organization = {
    id: number | null;
    name: string | null;
    currency: string | null;
};

type OrganizationState = {
    organization: Organization | null;
    setOrganization: (org: Organization | null) => void;
};

const DEFAULT_ORG: Organization = {
    id: null,
    name: null,
    currency: 'CDF',
};

/** La pharmacie courante. Rechargée depuis SQLite à chaque démarrage. */
export const useOrganizationStore = create<OrganizationState>()((set) => ({
    organization: DEFAULT_ORG,
    setOrganization: (org) => set({ organization: org ?? DEFAULT_ORG }),
}));
