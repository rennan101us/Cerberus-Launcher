import { useTranslation } from "react-i18next";
import {
  Button,
  FocusItem,
  HorizontalFocusGroup,
  Modal,
  VerticalFocusGroup,
} from "../../components";

export const DISCORD_INVITE_URL = "https://discord.gg/9773AJNVf";

const DISCORD_MODAL_LINK_ID = "discord-community-modal-link";
const DISCORD_MODAL_OPEN_BUTTON_ID = "discord-community-modal-open-button";
const DISCORD_MODAL_CLOSE_BUTTON_ID = "discord-community-modal-close-button";

export function DiscordIcon({ size = 20 }: Readonly<{ size?: number }>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 127.14 96.36"
      fill="#FFFFFF"
      aria-hidden="true"
    >
      <path d="M107.7,8.07A105.15,105.15,0,0,0,81.47,0a72.06,72.06,0,0,0-3.36,6.83A97.68,97.68,0,0,0,49,6.83,72.37,72.37,0,0,0,45.64,0,105.89,105.89,0,0,0,19.39,8.09C2.79,32.65-1.71,56.6.54,80.21h0A105.73,105.73,0,0,0,32.71,96.36,77.7,77.7,0,0,0,39.6,85.25a68.42,68.42,0,0,1-10.85-5.18c.91-.66,1.8-1.34,2.66-2a75.57,75.57,0,0,0,64.32,0c.87.71,1.76,1.39,2.66,2a68.68,68.68,0,0,1-10.87,5.19,77,77,0,0,0,6.89,11.1A105.25,105.25,0,0,0,126.6,80.22h0C129.24,52.84,122.09,29.11,107.7,8.07ZM42.45,65.69C36.18,65.69,31,60,31,53s5-12.74,11.43-12.74S54,46,53.89,53,48.84,65.69,42.45,65.69Zm42.24,0C78.41,65.69,73.25,60,73.25,53s5-12.74,11.44-12.74S96.23,46,96.12,53,91.08,65.69,84.69,65.69Z" />
    </svg>
  );
}

interface DiscordCommunityModalProps {
  visible: boolean;
  onClose: () => void;
}

export function DiscordCommunityModal({
  visible,
  onClose,
}: Readonly<DiscordCommunityModalProps>) {
  const { t } = useTranslation("big_picture");

  const handleOpenDiscord = () => {
    void globalThis.window.electron.openExternal(DISCORD_INVITE_URL);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      onClose={onClose}
      className="discord-community-modal"
      title={t("discord_community_title", {
        defaultValue: 'Discord Community — "The Gates"',
      })}
      description={t("discord_community_description", {
        defaultValue:
          "Join our official Discord server to get the most out of Cerberus.app.",
      })}
      initialFocusId={DISCORD_MODAL_OPEN_BUTTON_ID}
      closeOnB
      closeOnEscape
      closeOnBackdrop
    >
      <style>{`
        .discord-community-modal .modal__header-close-button {
          top: 10px !important;
          transform: translateY(-4px);
        }
        .discord-community-modal .modal__header-description {
          margin-top: 10px;
        }
        .discord-community-modal__link {
          align-self: flex-start;
          background: transparent;
          border: 2px solid transparent;
          border-radius: 8px;
          color: var(--bp-highlight, #5865f2);
          cursor: pointer;
          font-size: 14px;
          font-weight: 600;
          padding: 4px 8px;
          margin-left: -8px;
          text-decoration: underline;
          word-break: break-all;
          transition: border-color 140ms ease, background-color 140ms ease;
        }
        .discord-community-modal__link:hover,
        .discord-community-modal__link[data-focused="true"],
        .discord-community-modal__link[data-focus-visible="true"],
        .discord-community-modal__link:focus-visible {
          border-color: var(--bp-highlight, #5865f2);
          background-color: rgba(88, 101, 242, 0.14);
          outline: none;
        }
      `}</style>
      <VerticalFocusGroup
        id="discord-community-modal-content"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "16px",
          paddingTop: "8px",
        }}
      >
        <ul
          style={{
            margin: 0,
            paddingLeft: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            lineHeight: 1.5,
          }}
        >
          <li>
            {t("discord_community_help_setup", {
              defaultValue: "Configure Cerberus.app properly.",
            })}
          </li>
          <li>
            {t("discord_community_help_bugs", {
              defaultValue:
                "Report bugs and errors directly to the team for faster fixes.",
            })}
          </li>
          <li>
            {t("discord_community_help_features", {
              defaultValue:
                "Suggest and request new features for upcoming launcher updates.",
            })}
          </li>
        </ul>

        <FocusItem
          id={DISCORD_MODAL_LINK_ID}
          actions={{ primary: handleOpenDiscord }}
          asChild
        >
          <button
            type="button"
            className="discord-community-modal__link"
            onClick={handleOpenDiscord}
          >
            {DISCORD_INVITE_URL}
          </button>
        </FocusItem>

        <HorizontalFocusGroup
          id="discord-community-modal-actions"
          style={{
            display: "flex",
            gap: "12px",
            justifyContent: "flex-end",
            marginTop: "8px",
          }}
        >
          <Button
            focusId={DISCORD_MODAL_CLOSE_BUTTON_ID}
            theme="outline"
            onClick={onClose}
          >
            {t("discord_community_close", { defaultValue: "Close" })}
          </Button>
          <Button
            focusId={DISCORD_MODAL_OPEN_BUTTON_ID}
            theme="primary"
            onClick={handleOpenDiscord}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <DiscordIcon size={18} />
              {t("discord_community_open", {
                defaultValue: "Open Discord in Cerberus",
              })}
            </span>
          </Button>
        </HorizontalFocusGroup>
      </VerticalFocusGroup>
    </Modal>
  );
}
