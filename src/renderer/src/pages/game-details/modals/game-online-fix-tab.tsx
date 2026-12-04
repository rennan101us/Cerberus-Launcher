import { useState, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, Badge } from "@renderer/components";
import {
  CheckCircle2,
  AlertCircle,
  UploadCloud,
  Undo2,
  Sparkles,
} from "lucide-react";
import type { GameFixStatus, GameShop } from "@types";

interface GameOnlineFixTabProps {
  shop: GameShop;
  objectId: string;
  gameTitle?: string;
  status: GameFixStatus | null;
  onRefreshStatus: () => void;
}

export function GameOnlineFixTab({
  shop,
  objectId,
  gameTitle: _gameTitle,
  status,
  onRefreshStatus,
}: Readonly<GameOnlineFixTabProps>) {
  const { t } = useTranslation("game_multiplayer");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleApplyCurated = async () => {
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const res = await window.electron.applyCuratedGameFix(shop, objectId);
      if (res.success) {
        setMessage(res.message);
        onRefreshStatus();
      } else {
        setError(res.message);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleApplyZip = async (filePath: string) => {
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const res = await window.electron.applyCustomZipGameFix(
        shop,
        objectId,
        filePath
      );
      if (res.success) {
        setMessage(res.message);
        onRefreshStatus();
      } else {
        setError(res.message);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRollback = async () => {
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const res = await window.electron.rollbackGameFix(shop, objectId);
      if (res.success) {
        setMessage(res.message);
        onRefreshStatus();
      } else {
        setError(res.message);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && (file as any).path) {
      void handleApplyZip((file as any).path);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && (file as any).path) {
      void handleApplyZip((file as any).path);
    }
  };

  return (
    <div className="game-multiplayer-modal__tab-content">
      {status?.hasFixApplied ? (
        <div className="game-multiplayer-modal__card">
          <div className="game-multiplayer-modal__badge-row">
            <span style={{ fontWeight: 600, color: "#fff" }}>
              {t("status_title")}
            </span>
            <Badge>
              <CheckCircle2 size={13} style={{ marginRight: 4, color: "#10b981" }} />
              {t("fix_active", { appId: status.donorAppId ?? 480 })}
            </Badge>
          </div>

          <p style={{ margin: 0, fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
            {t("fix_desc")}
          </p>

          {status.isCrossOverBottle && (
            <div style={{ fontSize: 12, color: "#10b981" }}>
              {t("crossover_env", { bottle: status.bottleName ?? "Windows" })}
            </div>
          )}

          <div style={{ marginTop: 8 }}>
            <Button
              theme="outline"
              disabled={loading}
              onClick={handleRollback}
            >
              <Undo2 size={14} style={{ marginRight: 6 }} />
              {t("restore_original")}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {status?.availableCuratedFix && (
            <div className="game-multiplayer-modal__card">
              <div className="game-multiplayer-modal__badge-row">
                <span style={{ fontWeight: 600, color: "#fff" }}>
                  Fix Curado Recomendado
                </span>
                <Badge>
                  <Sparkles size={13} style={{ marginRight: 4, color: "#f59e0b" }} />
                  {status.availableCuratedFix.version}
                </Badge>
              </div>

              <p style={{ margin: 0, fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                {status.availableCuratedFix.description}
              </p>

              <div>
                <Button
                  disabled={loading}
                  onClick={handleApplyCurated}
                >
                  <Sparkles size={14} style={{ marginRight: 6 }} />
                  Instalar Fix Oficial (Spacewar 480)
                </Button>
              </div>
            </div>
          )}

          <div
            className={`game-multiplayer-modal__dropzone ${
              isDragging ? "game-multiplayer-modal__dropzone--active" : ""
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              ref={fileInputRef}
              accept=".zip"
              style={{ display: "none" }}
              onChange={handleFileChange}
            />
            <UploadCloud size={28} color="#10b981" />
            <p>
              <strong>Arraste e solte o arquivo ZIP do Fix aqui</strong>
            </p>
            <p style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}>
              ou clique para selecionar um arquivo .zip baixado do Online-Fix
            </p>
          </div>
        </>
      )}

      {message && (
        <div style={{ color: "#10b981", fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
          <CheckCircle2 size={16} />
          {message}
        </div>
      )}

      {error && (
        <div style={{ color: "#ef4444", fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
          <AlertCircle size={16} />
          {error}
        </div>
      )}

      <div className="game-multiplayer-modal__info-callout">
        <strong>Como funciona o Coop Online:</strong> O fix substitui as chamadas
        do Steamworks pelo AppID 480 (Spacewar), que toda conta Steam possui
        gratuitamente. Você e seus amigos criam e entram em lobbies oficiais da
        Valve via Steam Chat ou overlay (Shift+Tab) sem precisar abrir portas no
        roteador ou usar VPNs.
      </div>
    </div>
  );
}
