import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

export interface AnimatedCoverArtProps {
  artworkUrl: string;
  motionArtworkUrl?: string | null;
  alt: string;
  className?: string;
}

export function AnimatedCoverArt({
  artworkUrl,
  motionArtworkUrl,
  alt,
  className = "",
}: AnimatedCoverArtProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);

  useEffect(() => {
    setVideoReady(false);
    const video = videoRef.current;
    if (!video || !motionArtworkUrl) return;

    let hls: Hls | null = null;
    if (motionArtworkUrl.endsWith(".m3u8") && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hls.loadSource(motionArtworkUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        void video.play().catch(() => {});
      });
    } else {
      video.src = motionArtworkUrl;
      void video.play().catch(() => {});
    }

    return () => {
      if (hls) hls.destroy();
    };
  }, [motionArtworkUrl]);

  return (
    <div className={`bp-music-cover ${className}`.trim()}>
      {artworkUrl ? (
        <img
          src={artworkUrl}
          alt={alt}
          className="bp-music-cover__img"
          loading="lazy"
        />
      ) : (
        <div className="bp-music-cover__placeholder" />
      )}
      {motionArtworkUrl && (
        <video
          ref={videoRef}
          className={`bp-music-cover__video ${videoReady ? "is-ready" : ""}`}
          autoPlay
          loop
          muted
          playsInline
          onPlaying={() => setVideoReady(true)}
          onError={() => setVideoReady(false)}
        />
      )}
    </div>
  );
}
