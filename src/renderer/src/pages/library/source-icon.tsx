import EpicLogo from "@renderer/assets/epic-integration-logo.svg?react";
import GogLogo from "@renderer/assets/gog-integration-logo.svg?react";
import LunaLogo from "@renderer/assets/luna-integration-logo.svg?react";
import XboxLogo from "@renderer/assets/Xbox Logo.svg?react";
import CerberusBrandMark from "@renderer/assets/cerberus-brand-mark.svg?react";
import { SteamIcon } from "@renderer/components/steam-library-badge/steam-library-badge";
import type { LibrarySource } from "./library-category";
import "./source-icon.scss";

interface SourceIconProps {
  source: LibrarySource;
  size?: number;
}

export function SourceIcon({ source, size = 14 }: Readonly<SourceIconProps>) {
  if (source === "geforce_now") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className="library-source-icon library-source-icon--geforce-now"
        aria-hidden="true"
      >
        <rect width="24" height="24" rx="5" fill="#76B900" />
        <path
          d="M5.5 12.2c1.6-3.1 4.5-4.7 7.8-4.7 2.5 0 4.6 1 5.9 2.7-1.4 2.8-4.1 4.4-7.3 4.4-1.8 0-3.3-.6-4.4-1.6l1.4-1.3c.8.6 1.8 1 3 1 1.9 0 3.5-.9 4.5-2.3-.9-.9-2.2-1.4-3.7-1.4-2.1 0-3.9 1.1-5 3.1l-2.2.1z"
          fill="#0B1204"
        />
        <circle cx="12.5" cy="12" r="1.7" fill="#0B1204" />
      </svg>
    );
  }
  if (source === "xbox") {
    return (
      <XboxLogo
        width={size}
        height={size}
        className="library-source-icon library-source-icon--xbox"
        aria-hidden="true"
      />
    );
  }
  if (source === "luna") {
    return (
      <LunaLogo
        width={size}
        height={size}
        className="library-source-icon library-source-icon--luna"
        aria-hidden="true"
      />
    );
  }
  if (source === "gog") {
    return (
      <GogLogo
        width={size}
        height={size}
        className="library-source-icon"
        aria-hidden="true"
      />
    );
  }
  if (source === "epic")
    return (
      <EpicLogo
        width={size}
        height={size}
        className="library-source-icon"
        aria-hidden="true"
      />
    );
  if (source === "steam") {
    return <SteamIcon size={size} className="library-source-icon" />;
  }

  return (
    <CerberusBrandMark
      width={size}
      height={size}
      className="library-source-icon library-source-icon--cerberus"
      aria-hidden="true"
    />
  );
}
