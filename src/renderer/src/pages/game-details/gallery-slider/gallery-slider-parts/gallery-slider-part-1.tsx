export interface GalleryVideoSource {
  label: string;
  src: string;
  type: string;
}

export interface GalleryMediaItem {
  id: string;
  type: "video" | "image";
  src?: string;
  thumbnail?: string;
  poster?: string;
  videoSrc?: string;
  videoType?: string;
  sources?: GalleryVideoSource[];
  alt: string;
}
