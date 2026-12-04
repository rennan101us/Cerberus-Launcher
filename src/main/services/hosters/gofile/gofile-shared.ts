export interface GofileAccountsReponse {
  id: string;
  token: string;
}

export interface GofileContentChild {
  id: string;
  type: string;
  name?: string;
  link?: string;
  canAccess?: boolean;
}

export interface GofileContentsResponse {
  id: string;
  type: string;
  name?: string;
  link?: string;
  children?: Record<string, GofileContentChild>;
  canAccess?: boolean;
  password?: boolean;
  passwordStatus?: string;
  public?: boolean;
  expire?: number;
}

export interface GofileContentMetadata {
  page?: number;
  totalPages?: number;
  pageSize?: number;
}

export interface GofileGuestTokenCache {
  version: number;
  token: string;
  createdAt: number;
}

export class RequestTimeoutError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export const RATE_LIMIT_MESSAGE =
  "RATE_LIMIT:Gofile rate limit reached. Please enable a VPN and try again in a few minutes.";
