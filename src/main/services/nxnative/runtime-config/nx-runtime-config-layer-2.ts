import type { NxGamePreset } from "@types";
import { createDefaultRuntimeConfig } from "./default-runtime-config";
import { NxRuntimeConfigServiceLayer1 } from "./nx-runtime-config-layer-1";

export class NxRuntimeConfigServiceLayer2 extends NxRuntimeConfigServiceLayer1 {
  public static getBuiltInPresets(
    titleId: string,
    gameTitle?: string
  ): NxGamePreset[] {
    const isOot = this.isOotGame(titleId, gameTitle);
    const now = new Date().toISOString();

    if (isOot) {
      return [
        {
          id: "builtin_oot_lightest",
          name: "Mais Leve (30 FPS · 50% · Menor Consumo)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Mais Leve: 30 FPS estáveis, escala 50%, MetalFX duplo, Aniso 16x, Texture Memory Saver e Modo Arquivo (~7,5 GB RAM).",
          config: {
            ...createDefaultRuntimeConfig(true),
            selectedPresetId: "builtin_oot_lightest",
            enable60FPS: false,
            fpsTarget: 30,
            isDockedMode: false,
            renderScale: 0.5,
            enableMetalFXUpscale: true,
            anisotropicFiltering: 16,
            textureMipSkip: 512,
            ootUpscalerMode: "metalfx",
            oot16GBRamMode: true,
            ootExperimentalFrameGen: false,
          },
        },
        {
          id: "builtin_oot_8gb",
          name: "Mac 8 GB (60 FPS · 50% · Modo Arquivo)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Mac 8 GB: 60 FPS reais, escala 50%, MetalFX duplo, Aniso 16x, Texture Memory Saver e Modo Arquivo (~7,6–7,9 GB RAM).",
          config: {
            ...createDefaultRuntimeConfig(true),
            selectedPresetId: "builtin_oot_8gb",
            enable60FPS: true,
            fpsTarget: 60,
            isDockedMode: false,
            renderScale: 0.5,
            enableMetalFXUpscale: true,
            anisotropicFiltering: 16,
            textureMipSkip: 512,
            ootUpscalerMode: "metalfx",
            oot16GBRamMode: true,
            ootExperimentalFrameGen: false,
          },
        },
        {
          id: "builtin_oot_balanced",
          name: "Balanceado (Recomendado · 60 FPS · 67% + MetalFX)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Balanceado (padrão testado para ≥12 GB): 60 FPS reais, Handheld 67% (960×540) + MetalFX duplo + Aniso 16x + Texture Memory Saver.",
          config: {
            ...createDefaultRuntimeConfig(true),
            selectedPresetId: "builtin_oot_balanced",
            enable60FPS: true,
            fpsTarget: 60,
            isDockedMode: false,
            renderScale: 0.67,
            enableMetalFXUpscale: true,
            anisotropicFiltering: 16,
            textureMipSkip: 512,
            ootUpscalerMode: "metalfx",
            oot16GBRamMode: false,
            ootExperimentalFrameGen: false,
          },
        },
        {
          id: "builtin_oot_sharp",
          name: "Nítido 720p (60 FPS · 89% · Texturas Full)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Nítido 720p: 60 FPS reais, 720p (89%) com texturas completas + MetalFX duplo + Aniso 16x (~1 ms extra de GPU).",
          config: {
            ...createDefaultRuntimeConfig(true),
            selectedPresetId: "builtin_oot_sharp",
            enable60FPS: true,
            fpsTarget: 60,
            isDockedMode: false,
            renderScale: 0.89,
            enableMetalFXUpscale: true,
            anisotropicFiltering: 16,
            textureMipSkip: 0,
            ootUpscalerMode: "metalfx",
            oot16GBRamMode: false,
            ootExperimentalFrameGen: false,
          },
        },
        {
          id: "builtin_oot_best",
          name: "Melhor Imagem (60 FPS · 100% Nativo · ≥16 GB)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Melhor Imagem: 60 FPS reais em 100% nativo (1440×810) com texturas completas, MetalFX duplo e Aniso 16x (até 14 GB RAM).",
          config: {
            ...createDefaultRuntimeConfig(true),
            selectedPresetId: "builtin_oot_best",
            enable60FPS: true,
            fpsTarget: 60,
            isDockedMode: false,
            renderScale: 1.0,
            enableMetalFXUpscale: true,
            anisotropicFiltering: 16,
            textureMipSkip: 0,
            ootUpscalerMode: "metalfx",
            oot16GBRamMode: false,
            ootExperimentalFrameGen: false,
          },
        },
        {
          id: "builtin_oot_1080p_native",
          name: "1080p/60fps Nativo (Docked · Sem MetalFX Duplo)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Melhor dos dois mundos: 60 FPS reais em Docked 1080p nativo (100%), sem MetalFX duplo e sem FrameGen, com Aniso 16x e texturas completas.",
          config: {
            ...createDefaultRuntimeConfig(true),
            selectedPresetId: "builtin_oot_1080p_native",
            enable60FPS: true,
            fpsTarget: 60,
            isDockedMode: true,
            renderScale: 1.0,
            enableMetalFXUpscale: false,
            anisotropicFiltering: 16,
            textureMipSkip: 0,
            ootUpscalerMode: "off",
            ootSharpen: 0.25,
            ootFixedResolution: true,
            ootFixedScale: 1.0,
            ootGfxScaleTier: 0,
            oot16GBRamMode: false,
            ootExperimentalFrameGen: false,
          },
        },
      ];
    }

    if (this.isOrbitalsGame(titleId, gameTitle)) {
      return [
        {
          id: "builtin_orbitals_1080p60_drs",
          name: "1080p/60fps (DRS 85%-100% + TSR)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Dock 1080p nativo, 60 FPS com VSync Interval 1, MetalFX desativado, TSR interno e DRS 85%-100% para 60 FPS estáveis no Apple M4.",
          config: {
            ...createDefaultRuntimeConfig(false, true),
            selectedPresetId: "builtin_orbitals_1080p60_drs",
            enable60FPS: true,
            isDockedMode: true,
            renderScale: 1.0,
            enableMetalFXUpscale: false,
            enableGameMode: true,
            enableGamepadProfile: true,
            ootExperimentalFrameGen: true,
          },
        },
        {
          id: "builtin_orbitals_1080p60_pure",
          name: "1080p/60fps Nativo Fixo (Sem DRS)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes:
            "Dock 1080p nativo fixo a 60 FPS sem ajuste dinâmico de resolução.",
          config: {
            ...createDefaultRuntimeConfig(false, true),
            selectedPresetId: "builtin_orbitals_1080p60_pure",
            enable60FPS: true,
            isDockedMode: true,
            renderScale: 1.0,
            enableMetalFXUpscale: false,
            enableGameMode: true,
            enableGamepadProfile: true,
            ootExperimentalFrameGen: true,
          },
        },
        {
          id: "builtin_orbitals_720p60",
          name: "720p/60fps (Máxima Estabilidade)",
          titleId,
          isBuiltIn: true,
          createdAt: now,
          notes: "Modo portátil 720p a 60 FPS para máxima folga de GPU no M4.",
          config: {
            ...createDefaultRuntimeConfig(false, true),
            selectedPresetId: "builtin_orbitals_720p60",
            enable60FPS: true,
            isDockedMode: false,
            renderScale: 1.0,
            enableMetalFXUpscale: false,
            enableGameMode: true,
            enableGamepadProfile: true,
            ootExperimentalFrameGen: true,
          },
        },
      ];
    }

    return [
      {
        id: "builtin_default_60",
        name: "Padrão Recomendado (60 FPS)",
        titleId,
        isBuiltIn: true,
        createdAt: now,
        notes: "Perfil balanceado 1080p Dock a 60 FPS.",
        config: {
          ...createDefaultRuntimeConfig(false),
          selectedPresetId: "builtin_default_60",
        },
      },
      {
        id: "builtin_perf_720",
        name: "Alto Desempenho (720p / 60 FPS)",
        titleId,
        isBuiltIn: true,
        createdAt: now,
        notes: "Modo Portátil 720p para máxima estabilidade de quadros.",
        config: {
          ...createDefaultRuntimeConfig(false),
          selectedPresetId: "builtin_perf_720",
          isDockedMode: false,
        },
      },
      {
        id: "builtin_battery_30",
        name: "Economia de Bateria (30 FPS)",
        titleId,
        isBuiltIn: true,
        createdAt: now,
        notes: "30 FPS travados em modo Portátil com escala 85%.",
        config: {
          ...createDefaultRuntimeConfig(false),
          selectedPresetId: "builtin_battery_30",
          enable60FPS: false,
          isDockedMode: false,
          renderScale: 0.85,
        },
      },
      {
        id: "builtin_promotion_120",
        name: "Smooth ProMotion (Framegen 120 FPS)",
        titleId,
        isBuiltIn: true,
        createdAt: now,
        notes:
          "60 FPS dobrados para 120 FPS via Metal Framegen em telas ProMotion.",
        config: {
          ...createDefaultRuntimeConfig(false),
          selectedPresetId: "builtin_promotion_120",
          ootExperimentalFrameGen: true,
          ootFrameGenMaxK: 4,
        },
      },
    ];
  }
}
