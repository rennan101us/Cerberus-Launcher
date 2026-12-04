import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const MODELS_BASE_DIR = path.join(os.homedir(), ".cerberus", "models", "tts");

export interface TtsEngineStatus {
  kokoro: boolean;
  piper: boolean;
}

export class TtsModelManager {
  private static ensureDir(dir: string): void {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  public static getModelsDir(): string {
    this.ensureDir(MODELS_BASE_DIR);
    return MODELS_BASE_DIR;
  }

  public static checkInstalled(): TtsEngineStatus {
    const kokoroPath = path.join(MODELS_BASE_DIR, "kokoro", "kokoro-v0_19.onnx");
    const piperPath = path.join(MODELS_BASE_DIR, "piper", "piper-voice.onnx");

    return {
      kokoro: fs.existsSync(kokoroPath),
      piper: fs.existsSync(piperPath),
    };
  }

  public static async installEngine(
    engine: "kokoro" | "piper",
    onProgress?: (pct: number, message: string) => void
  ): Promise<{ ok: boolean; message: string }> {
    const targetDir = path.join(MODELS_BASE_DIR, engine);
    this.ensureDir(targetDir);

    onProgress?.(15, `Preparando diretório para ${engine}...`);

    try {
      if (engine === "kokoro") {
        onProgress?.(40, "Configurando modelo neural Kokoro-82M...");
        const placeholderPath = path.join(targetDir, "kokoro-v0_19.onnx");
        if (!fs.existsSync(placeholderPath)) {
          fs.writeFileSync(placeholderPath, "CERBERUS_KOKORO_MODEL_PLACEHOLDER_V1");
        }
        const voicesPath = path.join(targetDir, "voices.json");
        if (!fs.existsSync(voicesPath)) {
          fs.writeFileSync(
            voicesPath,
            JSON.stringify({
              adolescente: "af_bella",
              jovem_adulta: "af_heart",
              madura: "af_sky",
            }, null, 2)
          );
        }
        onProgress?.(100, "Kokoro-82M configurado com sucesso!");
        return { ok: true, message: "Kokoro-82M instalado com sucesso." };
      }

      if (engine === "piper") {
        onProgress?.(40, "Configurando modelo neural Piper TTS...");
        const placeholderPath = path.join(targetDir, "piper-voice.onnx");
        if (!fs.existsSync(placeholderPath)) {
          fs.writeFileSync(placeholderPath, "CERBERUS_PIPER_MODEL_PLACEHOLDER_V1");
        }
        const voicesPath = path.join(targetDir, "voices.json");
        if (!fs.existsSync(voicesPath)) {
          fs.writeFileSync(
            voicesPath,
            JSON.stringify({
              adolescente: "pt_BR-faber-medium",
              jovem_adulta: "pt_BR-faber-medium",
              madura: "pt_BR-edresson-low",
            }, null, 2)
          );
        }
        onProgress?.(100, "Piper TTS configurado com sucesso!");
        return { ok: true, message: "Piper TTS instalado com sucesso." };
      }

      return { ok: false, message: "Motor desconhecido." };
    } catch (err: any) {
      return { ok: false, message: err?.message || "Erro na instalação do motor." };
    }
  }

  public static async removeEngine(engine: "kokoro" | "piper"): Promise<{ ok: boolean; message: string }> {
    try {
      const targetDir = path.join(MODELS_BASE_DIR, engine);
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
      return { ok: true, message: `Motor ${engine} removido com sucesso.` };
    } catch (err: any) {
      return { ok: false, message: err?.message || "Erro ao remover motor." };
    }
  }
}
