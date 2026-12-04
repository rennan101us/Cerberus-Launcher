import { motion } from "framer-motion";
import { useCallback, useEffect, useRef } from "react";
import "../styles.scss";
import { getBackgroundColor, getCoverCrop, createLayer, withAlpha } from "./index-part-1";
import type { AnimatedHeroImageProps } from "./index-part-1";

export function AnimatedHeroImage({
  imageUrl,
  alt = "",
  className = "",
  onLoad,
  onError,
  ...props
}: Readonly<AnimatedHeroImageProps>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const blendCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number | null>(null);

  const clearBlendCanvas = useCallback(() => {
    const canvas = blendCanvasRef.current;

    if (!canvas) return;

    const context = canvas.getContext("2d");

    if (!context) return;

    context.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const renderBlend = useCallback(() => {
    const container = containerRef.current;
    const image = imageRef.current;
    const canvas = blendCanvasRef.current;

    if (
      !container ||
      !image ||
      !canvas ||
      !image.complete ||
      !image.naturalWidth
    ) {
      clearBlendCanvas();
      return;
    }

    const bounds = container.getBoundingClientRect();
    const width = bounds.width;
    const height = bounds.height;

    if (width <= 0 || height <= 0) {
      clearBlendCanvas();
      return;
    }

    const devicePixelRatio = Math.min(globalThis.devicePixelRatio || 1, 1.5);
    const expectedWidth = Math.round(width * devicePixelRatio);
    const expectedHeight = Math.round(height * devicePixelRatio);

    if (canvas.width !== expectedWidth || canvas.height !== expectedHeight) {
      canvas.width = expectedWidth;
      canvas.height = expectedHeight;
    }

    const context = canvas.getContext("2d");

    if (!context) return;

    context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);

    const backgroundColor = getBackgroundColor(container);
    const { sourceX, sourceY, sourceWidth, sourceHeight } = getCoverCrop(
      image.naturalWidth,
      image.naturalHeight,
      width,
      height
    );

    // Render blur passes at 0.25x resolution: visually identical for 32px-64px blur
    // while avoiding multi-hundred-ms Retina main-thread stalls on macOS.
    const blurScale = 0.25;
    const bottomLayer = createLayer(width, height, blurScale);
    if (!bottomLayer) return;

    const bottomSourceHeight = sourceHeight * 0.34;

    bottomLayer.context.save();
    bottomLayer.context.filter = `blur(${Math.max(8, height * 0.08 * blurScale)}px) saturate(1.08)`;
    bottomLayer.context.globalAlpha = 0.56;
    bottomLayer.context.drawImage(
      image,
      sourceX,
      sourceY + sourceHeight - bottomSourceHeight,
      sourceWidth,
      bottomSourceHeight,
      -width * 0.03,
      height * 0.28,
      width * 1.06,
      height * 0.9
    );
    bottomLayer.context.filter = `blur(${Math.max(16, height * 0.13 * blurScale)}px)`;
    bottomLayer.context.globalAlpha = 0.28;
    bottomLayer.context.drawImage(
      image,
      sourceX,
      sourceY + sourceHeight - bottomSourceHeight * 0.8,
      sourceWidth,
      bottomSourceHeight * 0.8,
      -width * 0.06,
      height * 0.36,
      width * 1.12,
      height * 0.84
    );
    bottomLayer.context.restore();

    bottomLayer.context.globalCompositeOperation = "destination-in";
    const bottomMask = bottomLayer.context.createLinearGradient(
      0,
      0,
      0,
      height
    );
    bottomMask.addColorStop(0, "rgba(0, 0, 0, 0)");
    bottomMask.addColorStop(0.22, "rgba(0, 0, 0, 0)");
    bottomMask.addColorStop(0.42, "rgba(0, 0, 0, 0.03)");
    bottomMask.addColorStop(0.62, "rgba(0, 0, 0, 0.16)");
    bottomMask.addColorStop(0.78, "rgba(0, 0, 0, 0.42)");
    bottomMask.addColorStop(0.92, "rgba(0, 0, 0, 0.72)");
    bottomMask.addColorStop(1, "rgba(0, 0, 0, 1)");
    bottomLayer.context.fillStyle = bottomMask;
    bottomLayer.context.fillRect(0, 0, width, height);
    bottomLayer.context.globalCompositeOperation = "destination-out";

    const seamSoftener = bottomLayer.context.createLinearGradient(
      0,
      height * 0.2,
      0,
      height * 0.58
    );
    seamSoftener.addColorStop(0, "rgba(0, 0, 0, 1)");
    seamSoftener.addColorStop(0.38, "rgba(0, 0, 0, 0.4)");
    seamSoftener.addColorStop(1, "rgba(0, 0, 0, 0)");
    bottomLayer.context.fillStyle = seamSoftener;
    bottomLayer.context.fillRect(0, height * 0.2, width, height * 0.38);
    bottomLayer.context.globalCompositeOperation = "source-over";

    context.drawImage(bottomLayer.canvas, 0, 0, width, height);

    const verticalFade = context.createLinearGradient(
      0,
      height * 0.32,
      0,
      height
    );
    verticalFade.addColorStop(0, withAlpha(backgroundColor, 0));
    verticalFade.addColorStop(0.14, withAlpha(backgroundColor, 0.022));
    verticalFade.addColorStop(0.32, withAlpha(backgroundColor, 0.088));
    verticalFade.addColorStop(0.54, withAlpha(backgroundColor, 0.198));
    verticalFade.addColorStop(0.72, withAlpha(backgroundColor, 0.418));
    verticalFade.addColorStop(0.86, withAlpha(backgroundColor, 0.748));
    verticalFade.addColorStop(0.94, withAlpha(backgroundColor, 0.99));
    verticalFade.addColorStop(1, backgroundColor);
    context.fillStyle = verticalFade;
    context.fillRect(0, height * 0.32, width, height * 0.68);
  }, [clearBlendCanvas]);

  const scheduleRender = useCallback(() => {
    if (frameRef.current != null) {
      globalThis.cancelAnimationFrame(frameRef.current);
    }

    frameRef.current = globalThis.requestAnimationFrame(() => {
      renderBlend();
      frameRef.current = null;
    });
  }, [renderBlend]);

  useEffect(() => {
    if (!imageUrl) {
      clearBlendCanvas();
      return;
    }

    const container = containerRef.current;

    if (!container) return;

    const resizeObserver = new ResizeObserver(() => {
      scheduleRender();
    });

    resizeObserver.observe(container);
    scheduleRender();

    return () => {
      resizeObserver.disconnect();

      if (frameRef.current != null) {
        globalThis.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [clearBlendCanvas, imageUrl, scheduleRender]);

  return (
    <div
      ref={containerRef}
      className={`animated-hero-image ${className}`.trim()}
    >
      {imageUrl ? (
        <motion.img
          ref={imageRef}
          src={imageUrl}
          alt={alt}
          className="animated-hero-image__main"
          initial={{ scale: 1, x: 0, y: 0 }}
          animate={{
            scale: 1.1,
            x: -10,
            y: -10,
          }}
          transition={{
            duration: 20,
            ease: "easeInOut",
            repeat: Infinity,
            repeatType: "mirror",
          }}
          onLoad={(event) => {
            scheduleRender();
            onLoad?.(event);
          }}
          onError={(event) => {
            clearBlendCanvas();
            onError?.(event);
          }}
          {...props}
        />
      ) : null}

      <div className="animated-hero-image__blend-wrap" aria-hidden="true">
        <canvas ref={blendCanvasRef} className="animated-hero-image__blend" />
      </div>
    </div>
  );
}
