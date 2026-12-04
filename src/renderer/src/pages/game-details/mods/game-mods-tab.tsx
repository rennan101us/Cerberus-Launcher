import { useState } from "react";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Package,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type { GameModItem, GameShop } from "@types";
import { Button } from "@renderer/components";
import { useToast } from "@renderer/hooks";
import "./game-mods-tab.scss";

export interface GameModsTabProps {
  shop: GameShop;
  objectId: string;
  mods: GameModItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onModsChange: (nextMods: GameModItem[]) => void;
}

export function GameModsTab({
  shop,
  objectId,
  mods,
  isLoading,
  onRefresh,
  onModsChange,
}: Readonly<GameModsTabProps>) {
  const { showSuccessToast, showErrorToast } = useToast();
  const [busyModId, setBusyModId] = useState<string | null>(null);
  const [filterText, setFilterText] = useState("");

  const filteredMods = filterText.trim()
    ? mods.filter(
        (m) =>
          m.name.toLowerCase().includes(filterText.trim().toLowerCase()) ||
          m.author.toLowerCase().includes(filterText.trim().toLowerCase()) ||
          (m.category ?? "")
            .toLowerCase()
            .includes(filterText.trim().toLowerCase())
      )
    : mods;

  const handleInstall = async (mod: GameModItem) => {
    setBusyModId(mod.id);
    try {
      const res = await window.electron.modsInstall(shop, objectId, mod);
      if (res.ok && res.mod) {
        onModsChange(mods.map((m) => (m.id === mod.id ? res.mod! : m)));
        showSuccessToast(`Mod "${mod.name}" instalado pela Cerberus.`);
      } else {
        showErrorToast(res.error || "Não foi possível instalar o mod.");
      }
    } catch {
      showErrorToast("Erro ao baixar ou instalar o mod.");
    } finally {
      setBusyModId(null);
    }
  };

  const handleUninstall = async (mod: GameModItem) => {
    setBusyModId(mod.id);
    try {
      const res = await window.electron.modsUninstall(shop, objectId, mod.id);
      if (res.ok) {
        onModsChange(
          mods.map((m) =>
            m.id === mod.id
              ? { ...m, installed: false, enabled: false, installPath: null }
              : m
          )
        );
        showSuccessToast(`Mod "${mod.name}" removido.`);
      } else {
        showErrorToast(res.error || "Não foi possível remover o mod.");
      }
    } catch {
      showErrorToast("Erro ao remover o mod.");
    } finally {
      setBusyModId(null);
    }
  };

  return (
    <section className="game-mods-tab">
      <header className="game-mods-tab__header">
        <div className="game-mods-tab__title-group">
          <Package size={18} />
          <div>
            <h3>Mods Compatíveis ({mods.length})</h3>
            <p>
              Baixe e instale mods compatíveis diretamente pela Cerberus.
            </p>
          </div>
        </div>

        <div className="game-mods-tab__controls">
          <input
            type="search"
            className="game-mods-tab__search"
            placeholder="Filtrar mods..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
          />
          <Button theme="outline" onClick={onRefresh} disabled={isLoading}>
            <RefreshCw
              size={14}
              className={isLoading ? "game-mods-tab__spin" : undefined}
            />
            Atualizar
          </Button>
        </div>
      </header>

      <div className="game-mods-tab__grid">
        {filteredMods.map((mod) => {
          const isBusy = busyModId === mod.id;
          return (
            <article key={mod.id} className="game-mods-tab__card">
              {mod.thumbnailUrl ? (
                <img
                  src={mod.thumbnailUrl}
                  alt={mod.name}
                  className="game-mods-tab__thumb"
                  loading="lazy"
                />
              ) : (
                <div className="game-mods-tab__thumb game-mods-tab__thumb--placeholder">
                  <Package size={24} />
                </div>
              )}

              <div className="game-mods-tab__body">
                <div className="game-mods-tab__meta">
                  <span className="game-mods-tab__source">
                    {mod.source === "gamebanana" ? "GameBanana" : "Modrinth"}
                  </span>
                  {mod.category && (
                    <span className="game-mods-tab__category">
                      {mod.category}
                    </span>
                  )}
                  {mod.installed && (
                    <span className="game-mods-tab__installed-badge">
                      <CheckCircle2 size={12} />
                      Instalado
                    </span>
                  )}
                </div>

                <h4 className="game-mods-tab__name">{mod.name}</h4>
                <p className="game-mods-tab__author">por {mod.author}</p>

                <div className="game-mods-tab__actions">
                  {mod.installed ? (
                    <Button
                      theme="outline"
                      disabled={isBusy}
                      onClick={() => void handleUninstall(mod)}
                    >
                      <Trash2 size={14} />
                      {isBusy ? "Removendo..." : "Remover"}
                    </Button>
                  ) : (
                    <Button
                      theme="primary"
                      disabled={isBusy}
                      onClick={() => void handleInstall(mod)}
                    >
                      <Download size={14} />
                      {isBusy ? "Instalando..." : "Baixar e Instalar"}
                    </Button>
                  )}

                  <button
                    type="button"
                    className="game-mods-tab__ext-link"
                    onClick={() => window.electron.openExternal(mod.pageUrl)}
                    title="Abrir página do mod"
                  >
                    <ExternalLink size={14} />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
