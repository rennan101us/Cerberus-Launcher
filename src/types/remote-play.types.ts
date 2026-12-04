export interface SendRemotePlayInviteParams {
  friendSteamId64: string;
  inviteUrl: string;
}

export type SendRemotePlayInviteResult =
  | { success: true; messageSent: true }
  | {
      success: false;
      messageSent: false;
      error: "invalid_invite" | "send_failed";
    };
