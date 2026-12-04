export interface LocalProfileStoreLinks {
  steam?: string | null;
  epic?: string | null;
  gog?: string | null;
  xbox?: string | null;
  luna?: string | null;
}

export interface LocalProfile {
  id: string;
  name: string;
  avatarUrl?: string | null;
  avatarColor: string;
  shareGamesByDefault: boolean;
  primaryStoreAccounts?: LocalProfileStoreLinks;
  createdAt: number;
  updatedAt: number;
}

export interface LocalProfileGameState {
  favorite?: boolean;
  isPinned?: boolean;
  isConcealed?: boolean;
  playTimeInMilliseconds?: number;
  lastTimePlayed?: Date | string | null;
  unlockedAchievementCount?: number;
  collectionIds?: string[];
  ownerProfileId?: string;
  shared?: boolean;
}

export interface LocalProfilesState {
  activeProfileId: string;
  profiles: LocalProfile[];
}

export interface CreateLocalProfileInput {
  name: string;
  avatarColor?: string;
  avatarUrl?: string | null;
  shareGamesByDefault?: boolean;
  primaryStoreAccounts?: LocalProfileStoreLinks;
}

export interface UpdateLocalProfileInput {
  name?: string;
  avatarColor?: string;
  avatarUrl?: string | null;
  shareGamesByDefault?: boolean;
  primaryStoreAccounts?: LocalProfileStoreLinks;
}
