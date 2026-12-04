import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "framer-motion";
import { IS_DESKTOP } from "../../../../constants";
import { useBigPictureToastStore } from "../../../../stores";
import "../styles.scss";
import { INITIAL_PROGRESS, BigPictureToastCard, fireToastConfetti } from "./index-part-1";
import type { BigPictureToastProps } from "./index-part-1";

export function BigPictureToast({
  visible,
  title,
  message,
  imageUrl,
  color,
  fallbackVisual,
  action,
  duration,
  version,
  onClose,
}: Readonly<BigPictureToastProps>) {
  const [progress, setProgress] = useState(INITIAL_PROGRESS);

  const progressAnimation = useRef(-1);

  const closeCurrentToast = useCallback(() => {
    onClose(version);
  }, [onClose, version]);

  useLayoutEffect(() => {
    if (!visible) return;

    setProgress(INITIAL_PROGRESS);
    const zero = performance.now();
    progressAnimation.current = requestAnimationFrame(
      function animateProgress(time) {
        const elapsed = time - zero;
        const progress = Math.min(elapsed / duration, 1);
        const currentValue =
          INITIAL_PROGRESS + (0 - INITIAL_PROGRESS) * progress;

        setProgress(currentValue);

        if (progress < 1) {
          progressAnimation.current = requestAnimationFrame(animateProgress);
        } else {
          cancelAnimationFrame(progressAnimation.current);
          closeCurrentToast();
        }
      }
    );

    return () => {
      setProgress(INITIAL_PROGRESS);
      cancelAnimationFrame(progressAnimation.current);
    };
  }, [closeCurrentToast, duration, visible]);

  if (!visible) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.985 }}
      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
    >
      <BigPictureToastCard
        title={title}
        message={message}
        imageUrl={imageUrl}
        color={color}
        fallbackVisual={fallbackVisual}
        action={action}
        progress={progress}
        onClose={closeCurrentToast}
      />
    </motion.div>
  );
}

export function BigPictureToastHost() {
  const visible = useBigPictureToastStore((state) => state.visible);
  const title = useBigPictureToastStore((state) => state.title);
  const message = useBigPictureToastStore((state) => state.message);
  const type = useBigPictureToastStore((state) => state.type);
  const imageUrl = useBigPictureToastStore((state) => state.imageUrl);
  const color = useBigPictureToastStore((state) => state.color);
  const fallbackVisual = useBigPictureToastStore(
    (state) => state.fallbackVisual
  );
  const celebration = useBigPictureToastStore((state) => state.celebration);
  const action = useBigPictureToastStore((state) => state.action);
  const duration = useBigPictureToastStore((state) => state.duration);
  const version = useBigPictureToastStore((state) => state.version);
  const closeToast = useBigPictureToastStore((state) => state.closeToast);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toastContainerRef = useRef<HTMLDivElement | null>(null);
  const confettiInstanceRef = useRef<ReturnType<typeof confetti.create> | null>(
    null
  );
  const lastForwardedVersionRef = useRef<number>(0);

  const shouldRouteToSoundwave =
    IS_DESKTOP &&
    !action &&
    type !== "error" &&
    type !== "warning" &&
    Boolean(globalThis.window.electron?.updateSoundwaveState);

  useEffect(() => {
    if (!visible || !shouldRouteToSoundwave || !title) return;
    if (lastForwardedVersionRef.current === version) return;
    lastForwardedVersionRef.current = version;

    globalThis.window.dispatchEvent(
      new CustomEvent("cerberus:announcement", {
        detail: {
          id: `bp-toast-${version}-${Date.now()}`,
          title,
          description: message,
          variant: type,
          durationMs: Math.max(3000, duration),
        },
      })
    );
    closeToast(version);
  }, [
    closeToast,
    duration,
    message,
    shouldRouteToSoundwave,
    title,
    type,
    version,
    visible,
  ]);

  useEffect(() => {
    const canvas = confettiCanvasRef.current;
    if (!canvas || confettiInstanceRef.current) return;

    confettiInstanceRef.current = confetti.create(canvas, {
      resize: true,
      useWorker: false,
      disableForReducedMotion: true,
    });

    return () => {
      confettiInstanceRef.current?.reset();
      confettiInstanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!visible || shouldRouteToSoundwave || celebration !== "confetti") return;

    fireToastConfetti(confettiInstanceRef.current, toastContainerRef.current);
  }, [celebration, shouldRouteToSoundwave, version, visible]);

  const showFallbackCard = visible && !shouldRouteToSoundwave;

  return (
    <div className="big-picture-toast-host" aria-hidden={!showFallbackCard}>
      <canvas
        ref={confettiCanvasRef}
        className="big-picture-toast-host__confetti-canvas"
        aria-hidden="true"
      />

      <div ref={toastContainerRef} className="big-picture-toast-host__toast">
        <AnimatePresence mode="wait">
          {showFallbackCard ? (
            <BigPictureToast
              key={version}
              visible={showFallbackCard}
              title={title}
              message={message}
              imageUrl={imageUrl}
              color={color}
              fallbackVisual={fallbackVisual}
              action={action}
              duration={duration}
              version={version}
              onClose={closeToast}
            />
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
